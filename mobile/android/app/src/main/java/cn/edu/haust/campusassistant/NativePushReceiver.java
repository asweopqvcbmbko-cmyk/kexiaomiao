package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 接收 AlarmManager 定时广播，弹出对应渠道的 Android 原生通知。
 * exported="false"，仅由本应用 AlarmManager 触发。
 */
public class NativePushReceiver extends BroadcastReceiver {
    private static final String TAG = "NativePush";

    public static final String PREFS_NAME = "haust_native_push_v1";
    public static final String KEY_SCHEDULES = "schedules_json";

    public static final String CHANNEL_COURSE = "haust_course";
    public static final String CHANNEL_COURSE_LIVE = "haust_course_live";
    public static final String CHANNEL_EXAM = "haust_exam";
    public static final String CHANNEL_POWER = "haust_power";
    public static final String CHANNEL_DIGEST = "haust_digest";
    public static final String CHANNEL_DDL = "haust_ddl_v2";
    public static final String CHANNEL_DDL_LEGACY = "haust_ddl";
    public static final String CHANNEL_WAKEUP_ALARM = "haust_wakeup_alarm";

    public static final int DDL_NOTIFICATION_ID = 20260778;
    public static final int WAKEUP_NOTIFICATION_ID = 20268801;

    public static final String ACTION_FIRE_PUSH = "cn.edu.haust.campusassistant.ACTION_FIRE_PUSH";
    public static final String ACTION_SNOOZE_DDL = "cn.edu.haust.campusassistant.ACTION_SNOOZE_DDL";
    public static final String EXTRA_ID = "push_id";
    public static final String EXTRA_CHANNEL = "push_channel";
    public static final String EXTRA_TITLE = "push_title";
    public static final String EXTRA_BODY = "push_body";
    public static final String EXTRA_ROUTE = "haust_push_route";
    public static final String EXTRA_ONGOING = "push_ongoing";
    public static final String EXTRA_SNOOZE_MINUTES = "push_snooze_minutes";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ACTION_SNOOZE_DDL.equals(action)) {
            int id = intent.getIntExtra(EXTRA_ID, DDL_NOTIFICATION_ID);
            String title = intent.getStringExtra(EXTRA_TITLE);
            String body = intent.getStringExtra(EXTRA_BODY);
            cancelNotificationById(context, id);
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null && title != null && !title.trim().isEmpty()) {
                long triggerAt = System.currentTimeMillis() + 30 * 60_000L;
                PendingIntent pi = buildAlarmPendingIntent(
                        context, DDL_NOTIFICATION_ID, CHANNEL_DDL, title, body == null ? "" : body, "ddl-alert", true, PendingIntent.FLAG_UPDATE_CURRENT
                );
                scheduleSingleAlarm(context, am, triggerAt, pi, canUseExactAlarms(context), true);
            }
            return;
        }
        if (!ACTION_FIRE_PUSH.equals(action)) return;

        withShortWakeLock(context, "fire_push", 5_000L, () -> {
            int id = intent.getIntExtra(EXTRA_ID, (int) (System.currentTimeMillis() & 0x7fffffff));
            String channel = sanitizeChannel(intent.getStringExtra(EXTRA_CHANNEL));
            String title = intent.getStringExtra(EXTRA_TITLE);
            String body = intent.getStringExtra(EXTRA_BODY);
            String route = intent.getStringExtra(EXTRA_ROUTE);
            boolean ongoing = intent.getBooleanExtra(EXTRA_ONGOING, false);
            int snoozeMinutes = intent.getIntExtra(EXTRA_SNOOZE_MINUTES, 5);
            if (title == null || title.trim().isEmpty()) return;

            if (CHANNEL_WAKEUP_ALARM.equals(channel)) {
                CourseAlarmService.startRinging(context, id, title, body == null ? "" : body, snoozeMinutes);
                pruneExpiredSchedules(context);
                return;
            }

            int notifyId = CHANNEL_DDL.equals(channel) ? DDL_NOTIFICATION_ID : id;
            showNotification(context, notifyId, channel, title, body == null ? "" : body, route == null ? "home" : route, ongoing, true);
            pruneExpiredSchedules(context);
        });
    }

    /** 申请短时 PARTIAL_WAKE_LOCK，避免锁屏休眠唤醒发通知前 CPU 再次睡死 */
    public static void withShortWakeLock(Context context, String tagSuffix, long timeoutMs, Runnable task) {
        PowerManager.WakeLock wl = null;
        try {
            PowerManager pm = (PowerManager) context.getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Kexiaomiao:" + tagSuffix);
                wl.setReferenceCounted(false);
                wl.acquire(Math.max(1_000L, Math.min(20_000L, timeoutMs)));
            }
        } catch (Exception ignored) {}
        try {
            task.run();
        } finally {
            if (wl != null && wl.isHeld()) {
                try {
                    wl.release();
                } catch (Exception ignored) {}
            }
        }
    }

    public static String sanitizeChannel(String raw) {
        if (CHANNEL_DDL_LEGACY.equals(raw) || CHANNEL_DDL.equals(raw)) {
            return CHANNEL_DDL;
        }
        if (CHANNEL_COURSE.equals(raw) || CHANNEL_EXAM.equals(raw)
                || CHANNEL_POWER.equals(raw) || CHANNEL_DIGEST.equals(raw)
                || CHANNEL_WAKEUP_ALARM.equals(raw)) {
            return raw;
        }
        return CHANNEL_COURSE;
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        createChannel(nm, CHANNEL_COURSE, "上课提醒", "课前自动提醒课程名称、教室与开课时间", NotificationManager.IMPORTANCE_HIGH);
        createSilentLiveChannel(nm, CHANNEL_COURSE_LIVE, "课程实时活动", "状态栏实况胶囊、超级岛与上课进度条（静音刷新）");
        createChannel(nm, CHANNEL_EXAM, "考试与作业截止", "教务考试倒计时与学习通作业截止提醒", NotificationManager.IMPORTANCE_HIGH);
        createChannel(nm, CHANNEL_POWER, "低电量预警", "宿舍电费或空调电费低于设定阈值时提醒", NotificationManager.IMPORTANCE_HIGH);
        createChannel(nm, CHANNEL_DIGEST, "每日早报", "每日定时汇总今日课程安排与近期考试", NotificationManager.IMPORTANCE_DEFAULT);
        createDdlAlarmChannel(nm);
        createWakeupAlarmChannel(nm);
    }

    private static void createDdlAlarmChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(CHANNEL_DDL) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_DDL,
                "学习通 DDL 3 小时强制弹窗",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("作业或考试截止前 3 小时内弹出手机强提醒弹窗");
        ch.enableVibration(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }

    private static void createWakeupAlarmChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(CHANNEL_WAKEUP_ALARM) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_WAKEUP_ALARM,
                "每日课表自动闹钟（真响铃）",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("按每日课表自动叫醒并弹出锁屏全屏响铃闹钟，音频由闹钟专用通道控制");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setShowBadge(true);
        try {
            ch.setBypassDnd(true);
        } catch (Exception ignored) {
        }
        nm.createNotificationChannel(ch);
    }

    private static void createSilentLiveChannel(NotificationManager nm, String id, String name, String desc) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(id) != null) return;
        // Android 16 / 澎湃 3 实况胶囊要求 IMPORTANCE_DEFAULT 及以上，关闭提示音与震动避免按分钟刷新打扰
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription(desc);
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private static void createChannel(NotificationManager nm, String id, String name, String desc, int importance) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel existing = nm.getNotificationChannel(id);
        if (existing != null) return;
        NotificationChannel ch = new NotificationChannel(id, name, importance);
        ch.setDescription(desc);
        ch.enableVibration(importance >= NotificationManager.IMPORTANCE_HIGH);
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }

    public static boolean showNotification(
            Context context,
            int id,
            String channelId,
            String title,
            String body,
            String route
    ) {
        return showNotification(context, id, channelId, title, body, route, false, false);
    }

    public static boolean showNotification(
            Context context,
            int id,
            String channelId,
            String title,
            String body,
            String route,
            boolean ongoing,
            boolean launchNativePopup
    ) {
        ensureChannels(context);
        NotificationManagerCompat nm = NotificationManagerCompat.from(context);
        if (!nm.areNotificationsEnabled()) return false;

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra(EXTRA_ROUTE, route == null ? "home" : route);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(context, id, launch, piFlags);

        String safeChannel = sanitizeChannel(channelId);
        boolean isDdl = CHANNEL_DDL.equals(safeChannel);
        int priority = isDdl
                ? NotificationCompat.PRIORITY_MAX
                : CHANNEL_DIGEST.equals(safeChannel)
                ? NotificationCompat.PRIORITY_DEFAULT
                : NotificationCompat.PRIORITY_HIGH;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, safeChannel)
                .setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(BitmapFactory.decodeResource(context.getResources(), R.mipmap.ic_launcher))
                .setColor(isDdl ? 0xFFDC2626 : 0xFF5560F5)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(!ongoing)
                .setOngoing(ongoing)
                .setPriority(priority)
                .setCategory(isDdl
                        ? NotificationCompat.CATEGORY_ALARM
                        : CHANNEL_COURSE.equals(safeChannel) || CHANNEL_EXAM.equals(safeChannel)
                        ? NotificationCompat.CATEGORY_REMINDER
                        : NotificationCompat.CATEGORY_STATUS)
                .setContentIntent(contentIntent);

        Intent alertIntent = null;
        if (isDdl) {
            alertIntent = new Intent(context, DdlAlertActivity.class);
            alertIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            alertIntent.putExtra(EXTRA_ID, id);
            alertIntent.putExtra(EXTRA_TITLE, title);
            alertIntent.putExtra(EXTRA_BODY, body);
            PendingIntent fullScreenPi = PendingIntent.getActivity(context, id + 17, alertIntent, piFlags);
            try {
                builder.setFullScreenIntent(fullScreenPi, true);
            } catch (Exception ignored) {
            }
        }

        try {
            nm.notify(id, builder.build());
        } catch (SecurityException e) {
            Log.w(TAG, "notify permission denied: " + e.getMessage());
            return false;
        }

        if (isDdl && launchNativePopup && alertIntent != null) {
            boolean canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
            if (canOverlay) {
                try {
                    context.startActivity(alertIntent);
                } catch (Exception e) {
                    Log.w(TAG, "direct DdlAlertActivity launch skipped: " + e.getMessage());
                }
            }
        }
        return true;
    }

    public static void cancelNotificationById(Context context, int id) {
        try {
            NotificationManagerCompat.from(context).cancel(id);
        } catch (Exception ignored) {
        }
    }

    public static boolean canUseExactAlarms(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return am.canScheduleExactAlarms();
        }
        return true;
    }

    public static PendingIntent buildAlarmPendingIntent(
            Context context,
            int id,
            String channel,
            String title,
            String body,
            String route,
            int flags
    ) {
        return buildAlarmPendingIntent(context, id, channel, title, body, route, false, 5, flags);
    }

    public static PendingIntent buildAlarmPendingIntent(
            Context context,
            int id,
            String channel,
            String title,
            String body,
            String route,
            boolean ongoing,
            int flags
    ) {
        return buildAlarmPendingIntent(context, id, channel, title, body, route, ongoing, 5, flags);
    }

    public static PendingIntent buildAlarmPendingIntent(
            Context context,
            int id,
            String channel,
            String title,
            String body,
            String route,
            int snoozeMinutes,
            int flags
    ) {
        return buildAlarmPendingIntent(context, id, channel, title, body, route, false, snoozeMinutes, flags);
    }

    public static PendingIntent buildAlarmPendingIntent(
            Context context,
            int id,
            String channel,
            String title,
            String body,
            String route,
            boolean ongoing,
            int snoozeMinutes,
            int flags
    ) {
        Intent intent = new Intent(context, NativePushReceiver.class);
        intent.setAction(ACTION_FIRE_PUSH);
        intent.putExtra(EXTRA_ID, id);
        intent.putExtra(EXTRA_CHANNEL, sanitizeChannel(channel));
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);
        intent.putExtra(EXTRA_ROUTE, route == null ? "home" : route);
        intent.putExtra(EXTRA_ONGOING, ongoing);
        intent.putExtra(EXTRA_SNOOZE_MINUTES, Math.max(3, Math.min(30, snoozeMinutes)));
        return PendingIntent.getBroadcast(context, id, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    public static int rescheduleFromStorage(Context context) {
        ensureChannels(context);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SCHEDULES, "[]");
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;

        long now = System.currentTimeMillis();
        int scheduled = 0;
        JSONArray kept = new JSONArray();
        boolean exact = canUseExactAlarms(context);

        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", 0);
                long triggerAt = item.optLong("triggerAt", 0L);
                String channel = sanitizeChannel(item.optString("channel", CHANNEL_COURSE));
                String title = item.optString("title", "");
                String body = item.optString("body", "");
                String route = item.optString("route", "home");
                boolean ongoing = item.optBoolean("ongoing", false);
                int snoozeMinutes = item.optInt("snoozeMinutes", 5);
                if (id <= 0 || triggerAt <= now + 5_000 || title.isEmpty()) continue;

                PendingIntent pi = buildAlarmPendingIntent(
                        context, id, channel, title, body, route, ongoing, snoozeMinutes, PendingIntent.FLAG_UPDATE_CURRENT
                );
                scheduleSingleAlarm(context, am, triggerAt, pi, exact, true);
                kept.put(item);
                scheduled++;
            }
        } catch (Exception e) {
            Log.w(TAG, "rescheduleFromStorage failed: " + e.getMessage());
        }

        prefs.edit().putString(KEY_SCHEDULES, kept.toString()).apply();
        return scheduled;
    }

    public static void cancelAllStored(Context context, boolean clearNotifications) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SCHEDULES, "[]");
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        if (am != null) {
            try {
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject item = arr.optJSONObject(i);
                    if (item == null) continue;
                    int id = item.optInt("id", 0);
                    if (id <= 0) continue;
                    PendingIntent pi = buildAlarmPendingIntent(
                            context, id, CHANNEL_COURSE, "", "", "home", PendingIntent.FLAG_NO_CREATE
                    );
                    if (pi != null) {
                        am.cancel(pi);
                        pi.cancel();
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "cancelAllStored failed: " + e.getMessage());
            }
        }

        prefs.edit().putString(KEY_SCHEDULES, "[]").apply();
        if (clearNotifications) {
            if (am != null) {
                try {
                    PendingIntent snoozePi = buildAlarmPendingIntent(
                            context, WAKEUP_NOTIFICATION_ID, CHANNEL_WAKEUP_ALARM, "", "", "schedule", PendingIntent.FLAG_NO_CREATE
                    );
                    if (snoozePi != null) {
                        am.cancel(snoozePi);
                        snoozePi.cancel();
                    }
                } catch (Exception ignored) {
                }
            }
            CourseAlarmService.dismiss(context);
            try {
                NotificationManagerCompat.from(context).cancelAll();
            } catch (Exception ignored) {
            }
        }
    }

    public static void scheduleSingleAlarm(AlarmManager am, long triggerAt, PendingIntent pi, boolean exact) {
        scheduleSingleAlarm(null, am, triggerAt, pi, exact, false);
    }

    /**
     * 强唤醒闹钟调度：当已授权精确闹钟且 highPriority=true 时使用 setAlarmClock，
     * 可穿透 Android 12–16 深度 Doze 休眠并享有后台拉起前台服务豁免；无精确闹钟权限时平滑降级。
     */
    public static void scheduleSingleAlarm(
            Context context,
            AlarmManager am,
            long triggerAt,
            PendingIntent pi,
            boolean exact,
            boolean highPriority
    ) {
        try {
            if (exact) {
                if (highPriority && context != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    Intent showIntent = new Intent(context, MainActivity.class)
                            .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
                    PendingIntent showPi = PendingIntent.getActivity(
                            context, 20260999, showIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showPi), pi);
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                }
            }
        } catch (SecurityException se) {
            // 部分系统在精确闹钟权限撤销瞬间抛 SecurityException，自动降级普通闹钟
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
        }
    }

    private static void pruneExpiredSchedules(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SCHEDULES, "[]");
        long now = System.currentTimeMillis();
        JSONArray kept = new JSONArray();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item != null && item.optLong("triggerAt", 0L) > now + 5_000) {
                    kept.put(item);
                }
            }
            prefs.edit().putString(KEY_SCHEDULES, kept.toString()).apply();
        } catch (Exception ignored) {
        }
    }
}
