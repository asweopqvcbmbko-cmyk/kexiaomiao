package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.os.Bundle;
import android.os.Process;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.Set;

public final class ParcelNotificationListener extends NotificationListenerService {
    static volatile boolean connected;
    private ParcelInbox inbox;

    @Override public void onCreate() {
        super.onCreate();
        inbox = new ParcelInbox(this);
    }

    @Override public void onListenerConnected() {
        connected = true;
        ParcelImportPlugin.changed();
    }

    @Override public void onListenerDisconnected() {
        connected = false;
        if (!inbox.granted()) inbox.setEnabled(false);
        ParcelImportPlugin.changed();
    }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !connected || !Process.myUserHandle().equals(sbn.getUser())) return;
        String source = ParcelNotificationParser.source(sbn.getPackageName());
        if (source == null || !inbox.enabled()) return;

        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0
                || Notification.CATEGORY_MESSAGE.equals(n.category) || n.extras == null) return;
        // 先检查来源及开关，再看标题和展开内容。不打开通知、不回读历史、不向网页发送原文。
        try {
            Bundle extras = n.extras;
            String title = field(extras, Notification.EXTRA_TITLE);
            String body = field(extras, Notification.EXTRA_BIG_TEXT);
            if (body.isEmpty()) body = field(extras, Notification.EXTRA_TEXT);
            boolean added = accept(source, title, body);
            CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null) {
                for (int i = 0; i < Math.min(lines.length, 10); i++) {
                    if (lines[i] != null) added |= accept(source, title, lines[i].toString());
                }
            }
            if (added) ParcelImportPlugin.changed();
        } catch (RuntimeException ignored) {
            // 兼容第三方通知中不规范的字段，异常信息可能携带原文，禁止记录。
        }
    }

    private static String field(Bundle extras, String key) {
        CharSequence value = extras.getCharSequence(key);
        return value == null ? "" : value.toString();
    }

    private boolean accept(String source, String title, String body) {
        String message = title + "\n" + body;
        Set<String> codes = ParcelNotificationParser.codes(message);
        return !codes.isEmpty() && inbox.enqueue(source, codes, ParcelNotificationParser.station(message));
    }
}
