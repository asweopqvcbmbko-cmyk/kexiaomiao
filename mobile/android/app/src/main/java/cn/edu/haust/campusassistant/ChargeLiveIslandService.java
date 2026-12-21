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

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 充电灵动岛实况前台服务：
 * - 按分钟边界刷新已充时长与 12 小时封顶进度条
 * - 每 5 分钟（或用户点「立即刷新」）在后台线程同步一次 /api/v1/site，充电口变空闲时发送提醒并自动停止
 * - 最长运行 24 小时自动止损退出，不永久常驻耗电
 */
public class ChargeLiveIslandService extends Service {
    public static final String ACTION_START_OR_UPDATE = "cn.edu.haust.campusassistant.CHARGE_LIVE_SVC_START";
    public static final String ACTION_REFRESH = "cn.edu.haust.campusassistant.CHARGE_LIVE_SVC_REFRESH";
    public static final String ACTION_STOP = "cn.edu.haust.campusassistant.CHARGE_LIVE_SVC_STOP";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService syncExecutor = Executors.newSingleThreadExecutor();
    private final Runnable tickRunnable = () -> refreshTick(false);
    private volatile boolean syncing = false;
    private volatile boolean destroyed = false;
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
        boolean forceSync = ACTION_REFRESH.equals(action);
        refreshTick(forceSync);
        return START_NOT_STICKY;
    }

    private void ensureMinimalForegroundBeforeStop() {
        if (promotedToForeground) return;
        try {
            ChargeLiveIslandController.ensureChannel(this);
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, ChargeLiveIslandController.CHANNEL_LIVE_ISLAND)
                    : new Notification.Builder(this);
            Notification placeholder = b.setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                    .setContentTitle("充电实况")
                    .setContentText("正在结束实况")
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .build();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                        ChargeLiveIslandController.LIVE_NOTIFICATION_ID,
                        placeholder,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(ChargeLiveIslandController.LIVE_NOTIFICATION_ID, placeholder);
            }
            promotedToForeground = true;
        } catch (Exception ignored) {}
    }

    private void refreshTick(boolean forceBackendSync) {
        if (destroyed) return;
        handler.removeCallbacks(tickRunnable);
        long now = System.currentTimeMillis();
        ChargeLiveIslandController.LiveTarget target = ChargeLiveIslandController.loadTarget(this);
        if (target == null || !NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            ensureMinimalForegroundBeforeStop();
            stopAndClear();
            return;
        }

        Notification notification = ChargeLiveIslandController.buildLiveNotification(this, target, now);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                        ChargeLiveIslandController.LIVE_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(ChargeLiveIslandController.LIVE_NOTIFICATION_ID, notification);
            }
            promotedToForeground = true;
        } catch (Exception e) {
            stopAndClear();
            return;
        }

        boolean shouldSync = forceBackendSync
                || (now - target.lastSyncAtMs >= ChargeLiveIslandController.BACKEND_SYNC_INTERVAL_MS);
        if (shouldSync && !syncing) {
            syncing = true;
            syncExecutor.execute(() -> {
                boolean keepRunning = true;
                try {
                    keepRunning = ChargeLiveIslandController.syncTargetFromBackend(getApplicationContext());
                } finally {
                    syncing = false;
                }
                final boolean stay = keepRunning;
                if (destroyed) return;
                handler.post(() -> {
                    if (destroyed) return;
                    if (!stay) {
                        stopAndClear();
                    } else {
                        ChargeLiveIslandController.LiveTarget updated = ChargeLiveIslandController.loadTarget(this);
                        if (updated == null) {
                            stopAndClear();
                            return;
                        }
                        if (NotificationManagerCompat.from(this).areNotificationsEnabled()) {
                            Notification next = ChargeLiveIslandController.buildLiveNotification(
                                    this, updated, System.currentTimeMillis()
                            );
                            try {
                                NotificationManagerCompat.from(this).notify(
                                        ChargeLiveIslandController.LIVE_NOTIFICATION_ID, next
                                );
                            } catch (SecurityException ignored) {}
                        }
                    }
                });
            });
        }

        long delayMs = 60_000L - (now % 60_000L) + 250L;
        handler.postDelayed(tickRunnable, Math.max(5_000L, Math.min(61_000L, delayMs)));
    }

    private void stopAndClear() {
        handler.removeCallbacksAndMessages(null);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {}
        try {
            NotificationManagerCompat.from(this).cancel(ChargeLiveIslandController.LIVE_NOTIFICATION_ID);
        } catch (Exception ignored) {}
        stopSelf();
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        handler.removeCallbacksAndMessages(null);
        syncExecutor.shutdownNow();
        super.onDestroy();
    }
}
