package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.util.List;

/**
 * 课程实时活动前台服务：仅在课前提醒窗口至下课期间存活，按精确分钟边界更新胶囊倒计时与上课进度条，下课后自动退出不耗电。
 */
public class LiveCourseForegroundService extends Service {
    public static final String ACTION_START_OR_UPDATE = "cn.edu.haust.campusassistant.LIVE_START_OR_UPDATE";
    public static final String ACTION_STOP = "cn.edu.haust.campusassistant.LIVE_STOP";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tickRunnable = this::refreshTick;
    private boolean promotedToForeground = false;

    private List<Object> lastDisplayKey;
    private long displayedEndAt;
    private final BroadcastReceiver clockReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (lastDisplayKey != null) refreshTick();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        IntentFilter filter = new IntentFilter(Intent.ACTION_TIME_TICK);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        ContextCompat.registerReceiver(this, clockReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START_OR_UPDATE;
        if (ACTION_STOP.equals(action)) {
            ensureMinimalForegroundBeforeStop();
            stopAndClear();
            return START_NOT_STICKY;
        }
        refreshTick();
        return START_NOT_STICKY;
    }

    private void ensureMinimalForegroundBeforeStop() {
        if (promotedToForeground) return;
        try {
            NativePushReceiver.ensureChannels(this);
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, NativePushReceiver.CHANNEL_COURSE_LIVE)
                    : new Notification.Builder(this);
            Notification placeholder = b.setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                    .setContentTitle("课程实况")
                    .setContentText("正在更新状态")
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .build();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                        LiveCourseController.LIVE_NOTIFICATION_ID,
                        placeholder,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(LiveCourseController.LIVE_NOTIFICATION_ID, placeholder);
            }
            promotedToForeground = true;
        } catch (Exception ignored) {}
    }

    private void refreshTick() {
        handler.removeCallbacks(tickRunnable);
        long now = System.currentTimeMillis();
        // findActiveSession 会直接跳过已结束课程，先处理上一次展示的边界。
        if (displayedEndAt > 0 && now >= displayedEndAt) {
            finishSession();
            return;
        }
        LiveCourseController.refreshQuiet(this, now);
        LiveCourseController.Session active = LiveCourseController.findActiveSession(this, now);
        if (active == null) {
            finishSession();
            return;
        }
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            ensureMinimalForegroundBeforeStop();
            stopAndClear();
            return;
        }

        LiveCourseController.LiveDisplay display = LiveCourseController.liveDisplay(this, active, now);
        List<Object> key = display.notificationKey(this, active);
        if (!key.equals(lastDisplayKey)) {
            try {
                Notification notification = LiveCourseController.buildLiveNotification(this, active, now, display);
                int id = LiveCourseController.LIVE_NOTIFICATION_ID;
                if (lastDisplayKey != null) {
                    getSystemService(NotificationManager.class).notify(id, notification);
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                    promotedToForeground = true;
                } else {
                    startForeground(id, notification);
                    promotedToForeground = true;
                }
                lastDisplayKey = key;
                displayedEndAt = active.endAt;
            } catch (Exception e) {
                stopAndClear();
                return;
            }
        }

        long refreshedAt = System.currentTimeMillis();
        if (refreshedAt >= active.endAt) {
            finishSession();
            return;
        }
        long delayMs = LiveCourseController.nextRefreshDelayMs(active, now);
        handler.postDelayed(tickRunnable, Math.max(0L, now + delayMs - refreshedAt));
    }

    private void finishSession() {
        ensureMinimalForegroundBeforeStop();
        stopAndClear();
        LiveCourseController.refreshNow(this);
    }

    private void stopAndClear() {
        handler.removeCallbacks(tickRunnable);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {}
        try {
            NotificationManagerCompat.from(this).cancel(LiveCourseController.LIVE_NOTIFICATION_ID);
        } catch (Exception ignored) {}
        lastDisplayKey = null;
        displayedEndAt = 0L;
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tickRunnable);
        unregisterReceiver(clockReceiver);
        super.onDestroy();
    }
}
