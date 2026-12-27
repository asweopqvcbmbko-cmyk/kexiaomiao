package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.lang.ref.WeakReference;

/**
 * 科小喵 · 每日课表自动真响铃闹钟前台服务。
 * 使用 Android 独立 USAGE_ALARM 闹钟音频通道渐强响铃 + 持续震动，
 * 并通过 FullScreenIntent 自动点亮锁屏拉起 CourseAlarmActivity。
 */
public class CourseAlarmService extends Service {
    private static final String TAG = "CourseAlarmService";

    public static final String ACTION_START_RING = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_RING";
    public static final String ACTION_DISMISS = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_DISMISS";
    public static final String ACTION_SNOOZE = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_SNOOZE";

    private static final long AUTO_STOP_TIMEOUT_MS = 120_000L;
    private static final long RAMP_STEP_MS = 500L;
    private static final int RAMP_STEPS = 18;

    private static volatile WeakReference<CourseAlarmActivity> activeActivityRef = new WeakReference<>(null);
    private static volatile boolean ringing = false;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private MediaPlayer mediaPlayer;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;

    private int currentAlarmId = NativePushReceiver.WAKEUP_NOTIFICATION_ID;
    private String currentTitle = "课表闹钟 · 该起床啦";
    private String currentBody = "即将开课，请及时起床准备";
    private int currentSnoozeMinutes = 5;
    private int rampStep = 0;

    public static void registerActiveActivity(CourseAlarmActivity activity) {
        activeActivityRef = new WeakReference<>(activity);
    }

    public static void unregisterActiveActivity(CourseAlarmActivity activity) {
        CourseAlarmActivity cur = activeActivityRef.get();
        if (cur == activity) {
            activeActivityRef.clear();
        }
    }

    public static void startRinging(Context context, int alarmId, String title, String body, int snoozeMinutes) {
        if (context == null) return;
        Intent intent = new Intent(context, CourseAlarmService.class);
        intent.setAction(ACTION_START_RING);
        intent.putExtra(NativePushReceiver.EXTRA_ID, alarmId);
        intent.putExtra(NativePushReceiver.EXTRA_TITLE, title);
        intent.putExtra(NativePushReceiver.EXTRA_BODY, body);
        intent.putExtra(NativePushReceiver.EXTRA_SNOOZE_MINUTES, Math.max(3, Math.min(30, snoozeMinutes)));
        try {
            ContextCompat.startForegroundService(context, intent);
        } catch (Exception e) {
            Log.w(TAG, "startForegroundService failed, falling back to notification: " + e.getMessage());
            NativePushReceiver.showNotification(
                    context,
                    NativePushReceiver.WAKEUP_NOTIFICATION_ID,
                    NativePushReceiver.CHANNEL_COURSE,
                    title == null ? "科小喵课表闹钟" : title,
                    body == null ? "" : body,
                    "schedule"
            );
        }
    }

    public static void dismiss(Context context) {
        if (context == null) return;
        if (!ringing && activeActivityRef.get() == null) {
            NativePushReceiver.cancelNotificationById(context, NativePushReceiver.WAKEUP_NOTIFICATION_ID);
            return;
        }
        try {
            Intent intent = new Intent(context, CourseAlarmService.class);
            intent.setAction(ACTION_DISMISS);
            context.startService(intent);
        } catch (Exception ignored) {
            ringing = false;
            closeActiveActivity();
            NativePushReceiver.cancelNotificationById(context, NativePushReceiver.WAKEUP_NOTIFICATION_ID);
        }
    }

    public static void snooze(Context context) {
        if (context == null) return;
        try {
            Intent intent = new Intent(context, CourseAlarmService.class);
            intent.setAction(ACTION_SNOOZE);
            context.startService(intent);
        } catch (Exception ignored) {
            closeActiveActivity();
        }
    }

    private static void closeActiveActivity() {
        CourseAlarmActivity act = activeActivityRef.get();
        if (act != null && !act.isFinishing()) {
            act.runOnUiThread(act::finishSafely);
        }
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopEverythingAndFinish();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_DISMISS.equals(action)) {
            stopEverythingAndFinish();
            return START_NOT_STICKY;
        }
        if (ACTION_SNOOZE.equals(action)) {
            scheduleSnooze();
            stopEverythingAndFinish();
            return START_NOT_STICKY;
        }

        // 默认按响铃启动处理
        ringing = true;
        currentAlarmId = intent.getIntExtra(NativePushReceiver.EXTRA_ID, NativePushReceiver.WAKEUP_NOTIFICATION_ID);
        String t = intent.getStringExtra(NativePushReceiver.EXTRA_TITLE);
        String b = intent.getStringExtra(NativePushReceiver.EXTRA_BODY);
        if (t != null && !t.trim().isEmpty()) currentTitle = t.trim();
        if (b != null && !b.trim().isEmpty()) currentBody = b.trim();
        currentSnoozeMinutes = Math.max(3, Math.min(30, intent.getIntExtra(NativePushReceiver.EXTRA_SNOOZE_MINUTES, 5)));

        NativePushReceiver.ensureChannels(this);
        acquireWakeLock();

        Notification notif = buildRingingNotification();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(
                        NativePushReceiver.WAKEUP_NOTIFICATION_ID,
                        notif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(NativePushReceiver.WAKEUP_NOTIFICATION_ID, notif);
            }
        } catch (Exception e) {
            Log.w(TAG, "startForeground failed: " + e.getMessage());
        }

        startAlarmSoundAndVibration();
        launchFullScreenActivityIfAllowed();

        // 2 分钟自动兜底停铃，避免手机无人时持续响铃耗电
        mainHandler.removeCallbacks(autoTimeoutRunnable);
        mainHandler.postDelayed(autoTimeoutRunnable, AUTO_STOP_TIMEOUT_MS);

        return START_NOT_STICKY;
    }

    private final Runnable autoTimeoutRunnable = () -> {
        String missedTitle = "未关闭的课表闹钟 · " + currentTitle;
        String missedBody = currentBody;
        stopEverythingAndFinish();
        NativePushReceiver.showNotification(
                getApplicationContext(),
                NativePushReceiver.WAKEUP_NOTIFICATION_ID + 1,
                NativePushReceiver.CHANNEL_COURSE,
                missedTitle,
                missedBody,
                "schedule",
                false,
                false
        );
    };

    private Notification buildRingingNotification() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent activityIntent = buildActivityIntent();
        PendingIntent fullScreenPi = PendingIntent.getActivity(
                this, NativePushReceiver.WAKEUP_NOTIFICATION_ID, activityIntent, piFlags
        );

        Intent dismissIntent = new Intent(this, CourseAlarmService.class).setAction(ACTION_DISMISS);
        PendingIntent dismissPi = PendingIntent.getService(
                this, NativePushReceiver.WAKEUP_NOTIFICATION_ID + 10, dismissIntent, piFlags
        );

        Intent snoozeIntent = new Intent(this, CourseAlarmService.class).setAction(ACTION_SNOOZE);
        PendingIntent snoozePi = PendingIntent.getService(
                this, NativePushReceiver.WAKEUP_NOTIFICATION_ID + 11, snoozeIntent, piFlags
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, NativePushReceiver.CHANNEL_WAKEUP_ALARM)
                .setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher))
                .setColor(0xFF007AFF)
                .setContentTitle(currentTitle)
                .setContentText(currentBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(currentBody))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setSilent(true)
                .setContentIntent(fullScreenPi)
                .addAction(0, "关闭闹钟", dismissPi)
                .addAction(0, "再睡 " + currentSnoozeMinutes + " 分钟", snoozePi);

        try {
            builder.setFullScreenIntent(fullScreenPi, true);
        } catch (Exception ignored) {
        }
        return builder.build();
    }

    private Intent buildActivityIntent() {
        Intent i = new Intent(this, CourseAlarmActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra(NativePushReceiver.EXTRA_ID, currentAlarmId);
        i.putExtra(NativePushReceiver.EXTRA_TITLE, currentTitle);
        i.putExtra(NativePushReceiver.EXTRA_BODY, currentBody);
        i.putExtra(NativePushReceiver.EXTRA_SNOOZE_MINUTES, currentSnoozeMinutes);
        return i;
    }

    private void launchFullScreenActivityIfAllowed() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            boolean screenInteractive = pm != null && pm.isInteractive();
            boolean canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
            // 息屏/锁屏时由 FullScreenIntent + 直接拉起双保险亮屏；亮屏时若已授悬浮权也直接弹出
            if (!screenInteractive || canOverlay) {
                startActivity(buildActivityIntent());
            }
        } catch (Exception e) {
            Log.w(TAG, "direct launch CourseAlarmActivity skipped: " + e.getMessage());
        }
    }

    private void startAlarmSoundAndVibration() {
        stopAudioAndVibration();

        // 1. 音频播放（独立 USAGE_ALARM 闹钟通道，穿透静音/震动）
        try {
            audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();

            if (audioManager != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                            .setAudioAttributes(attrs)
                            .build();
                    audioManager.requestAudioFocus(focusRequest);
                } else {
                    audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
                }
            }

            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (alarmUri == null) alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (alarmUri == null) alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

            if (alarmUri != null) {
                mediaPlayer = new MediaPlayer();
                mediaPlayer.setAudioAttributes(attrs);
                mediaPlayer.setDataSource(this, alarmUri);
                mediaPlayer.setLooping(true);
                mediaPlayer.setVolume(0.28f, 0.28f);
                mediaPlayer.prepare();
                mediaPlayer.start();
                rampStep = 0;
                mainHandler.postDelayed(volumeRampRunnable, RAMP_STEP_MS);
            }
        } catch (Exception e) {
            Log.w(TAG, "alarm ringtone playback failed: " + e.getMessage());
        }

        // 2. 循环规律震动
        try {
            long[] pattern = new long[]{0L, 500L, 350L, 500L, 700L};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    AudioAttributes vibAttrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build();
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), vibAttrs);
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "alarm vibration failed: " + e.getMessage());
        }
    }

    private final Runnable volumeRampRunnable = new Runnable() {
        @Override
        public void run() {
            if (mediaPlayer == null) return;
            try {
                if (!mediaPlayer.isPlaying()) return;
                rampStep++;
                float t = Math.min(1f, rampStep / (float) RAMP_STEPS);
                float vol = 0.28f + 0.72f * t;
                mediaPlayer.setVolume(vol, vol);
                if (rampStep < RAMP_STEPS) {
                    mainHandler.postDelayed(this, RAMP_STEP_MS);
                }
            } catch (Exception ignored) {
            }
        }
    };

    private void scheduleSnooze() {
        try {
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                long triggerAt = System.currentTimeMillis() + currentSnoozeMinutes * 60_000L;
                PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                        this,
                        NativePushReceiver.WAKEUP_NOTIFICATION_ID,
                        NativePushReceiver.CHANNEL_WAKEUP_ALARM,
                        currentTitle,
                        currentBody,
                        "schedule",
                        currentSnoozeMinutes,
                        PendingIntent.FLAG_UPDATE_CURRENT
                );
                NativePushReceiver.scheduleSingleAlarm(this, am, triggerAt, pi, NativePushReceiver.canUseExactAlarms(this), true);
            }
            mainHandler.post(() -> Toast.makeText(
                    getApplicationContext(),
                    "科小喵闹钟将在 " + currentSnoozeMinutes + " 分钟后再响",
                    Toast.LENGTH_SHORT
            ).show());
        } catch (Exception e) {
            Log.w(TAG, "scheduleSnooze failed: " + e.getMessage());
        }
    }

    private void stopAudioAndVibration() {
        mainHandler.removeCallbacks(volumeRampRunnable);
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
        if (audioManager != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                    audioManager.abandonAudioFocusRequest(focusRequest);
                } else {
                    audioManager.abandonAudioFocus(null);
                }
            } catch (Exception ignored) {
            }
            focusRequest = null;
        }
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {
            }
            vibrator = null;
        }
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) return;
            PowerManager pm = (PowerManager) getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Kexiaomiao:CourseAlarmRing");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(AUTO_STOP_TIMEOUT_MS + 15_000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        wakeLock = null;
    }

    private void stopEverythingAndFinish() {
        ringing = false;
        mainHandler.removeCallbacksAndMessages(null);
        stopAudioAndVibration();
        closeActiveActivity();
        releaseWakeLock();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
        }
        NativePushReceiver.cancelNotificationById(this, NativePushReceiver.WAKEUP_NOTIFICATION_ID);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        ringing = false;
        mainHandler.removeCallbacksAndMessages(null);
        stopAudioAndVibration();
        releaseWakeLock();
        super.onDestroy();
    }
}
