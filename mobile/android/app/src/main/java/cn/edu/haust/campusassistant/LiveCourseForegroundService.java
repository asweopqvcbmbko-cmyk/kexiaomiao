package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationManagerCompat;

/**
 * 课程实时活动前台服务：仅在课前提醒窗口至下课期间存活，按精确分钟边界更新胶囊倒计时与上课进度条，下课后自动退出不耗电。
 */
public class LiveCourseForegroundService extends Service {
    public static final String ACTION_START_OR_UPDATE = "cn.edu.haust.campusassistant.LIVE_START_OR_UPDATE";
    public static final String ACTION_STOP = "cn.edu.haust.campusassistant.LIVE_STOP";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tickRunnable = this::refreshTick;
    private boolean promotedToForeground = false;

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
        LiveCourseController.refreshQuiet(this, now);
        LiveCourseController.Session active = LiveCourseController.findActiveSession(this, now);
        if (active == null || !NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            ensureMinimalForegroundBeforeStop();
            stopAndClear();
            return;
        }

        Notification notification = LiveCourseController.buildLiveNotification(this, active, now);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                        LiveCourseController.LIVE_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(LiveCourseController.LIVE_NOTIFICATION_ID, notification);
            }
            promotedToForeground = true;
        } catch (Exception e) {
            stopAndClear();
            return;
        }

        long delayMs = LiveCourseController.nextRefreshDelayMs(active, now);
        long elapsedMs = System.currentTimeMillis() - now;
        handler.postDelayed(tickRunnable, Math.max(0L, delayMs - elapsedMs));
    }

    private void stopAndClear() {
        handler.removeCallbacks(tickRunnable);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {}
        try {
            NotificationManagerCompat.from(this).cancel(LiveCourseController.LIVE_NOTIFICATION_ID);
        } catch (Exception ignored) {}
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tickRunnable);
        super.onDestroy();
    }
}
