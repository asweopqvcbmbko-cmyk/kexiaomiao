package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * 课程实况、静音窗口和明日课程睡前提醒的排程。
 */
public final class LiveCourseController {
    private static final String TAG = "LiveCourse";

    public static final int LIVE_NOTIFICATION_ID = 20260901;
    private static final int BOUNDARY_ALARM_REQ = 20260902;
    private static final int RECOVERY_ALARM_REQ = 20260903;
    private static final int BEDTIME_ALARM_REQ = 20260904;
    private static final int BEDTIME_NOTIFICATION_ID = 20260905;
    private static final long RECOVERY_INTERVAL_MS = 6L * 60L * 60L * 1000L;

    private static final String KEY_LIVE_ENABLED = "live_enabled";
    private static final String KEY_LIVE_CHIP_MODE = "live_chip_mode"; // countdown | room | course
    private static final String KEY_SHOW_ACTIONS = "live_show_actions";
    private static final String KEY_DURING_CLASS = "live_during_class";
    private static final String KEY_BREAK_STATUS = "live_break_status";
    private static final String KEY_BEDTIME_ENABLED = "bedtime_enabled";
    private static final String KEY_BEDTIME_TIME = "bedtime_time";
    private static final String KEY_BEDTIME_TRIGGER = "bedtime_trigger";
    private static final String KEY_LIVE_SESSIONS = "live_sessions_json";
    private static final String KEY_MUTED_KEYS = "live_muted_keys_json";
    private static final String KEY_PREVIEW_SESSION = "live_preview_session_json";

    public static final String ACTION_LIVE_BOUNDARY = "cn.edu.haust.campusassistant.ACTION_LIVE_BOUNDARY";
    public static final String ACTION_MUTE_CURRENT = "cn.edu.haust.campusassistant.ACTION_LIVE_MUTE";
    public static final String ACTION_TOGGLE_DND = "cn.edu.haust.campusassistant.ACTION_LIVE_TOGGLE_DND";
    public static final String ACTION_BEDTIME = "cn.edu.haust.campusassistant.ACTION_BEDTIME";
    static final String EXTRA_BEDTIME_TRIGGER = "bedtime_trigger";
    public static final String EXTRA_MUTE_KEY = "mute_key";

    private LiveCourseController() {}

    public static final class Segment {
        public final long startAt;
        public final long endAt;

        Segment(long startAt, long endAt) {
            this.startAt = startAt;
            this.endAt = endAt;
        }
    }

    public static final class Session {
        public final String name;
        public final String room;
        public final String timeText;
        public final long remindAt;
        public final long startAt;
        public final long endAt;
        public final String muteKey;
        public final boolean preview;
        public final List<Segment> segments;

        Session(String name, String room, String timeText, long remindAt, long startAt, long endAt,
                        String muteKey, boolean preview, List<Segment> segments) {
            this.name = name;
            this.room = room == null ? "" : room;
            this.timeText = timeText == null ? "" : timeText;
            this.remindAt = remindAt;
            this.startAt = startAt;
            this.endAt = endAt;
            this.muteKey = muteKey == null ? "" : muteKey;
            this.preview = preview;
            this.segments = Collections.unmodifiableList(segments);
        }

        public JSONObject toJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("name", name);
                obj.put("room", room);
                obj.put("timeText", timeText);
                obj.put("remindAt", remindAt);
                obj.put("startAt", startAt);
                obj.put("endAt", endAt);
                obj.put("muteKey", muteKey);
                obj.put("preview", preview);
                JSONArray periods = new JSONArray();
                for (Segment segment : segments) {
                    periods.put(new JSONObject().put("startAt", segment.startAt).put("endAt", segment.endAt));
                }
                obj.put("segments", periods);
            } catch (Exception ignored) {}
            return obj;
        }

        public static Session fromJson(JSONObject obj) {
            if (obj == null) return null;
            String name = obj.optString("name", "").trim();
            long remindAt = obj.optLong("remindAt", 0L);
            long startAt = obj.optLong("startAt", 0L);
            long endAt = obj.optLong("endAt", 0L);
            if (name.isEmpty() || startAt <= 0L || endAt <= startAt) return null;
            if (remindAt <= 0L || remindAt > startAt) remindAt = startAt - 15L * 60_000L;
            List<Segment> segments = new ArrayList<>();
            JSONArray periods = obj.optJSONArray("segments");
            if (periods != null) {
                long previousEnd = startAt;
                for (int i = 0; i < periods.length(); i++) {
                    JSONObject period = periods.optJSONObject(i);
                    if (period == null) continue;
                    long start = period.optLong("startAt");
                    long end = period.optLong("endAt");
                    if (start >= previousEnd && end > start && end <= endAt) {
                        segments.add(new Segment(start, end));
                        previousEnd = end;
                    }
                }
            }
            if (segments.isEmpty() || segments.get(0).startAt != startAt
                    || segments.get(segments.size() - 1).endAt != endAt) {
                segments = Collections.singletonList(new Segment(startAt, endAt));
            }
            return new Session(
                    name,
                    obj.optString("room", "").trim(),
                    obj.optString("timeText", "").trim(),
                    remindAt,
                    startAt,
                    endAt,
                    obj.optString("muteKey", name + ":" + startAt),
                    obj.optBoolean("preview", false),
                    segments
            );
        }
    }

    public enum Phase { BEFORE_CLASS, IN_CLASS, BREAK, FINISHED }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void saveConfigAndSessions(
            Context ctx, JSONObject liveConfig, JSONObject bedtimeConfig, JSONArray sessions
    ) {
        String chipMode = liveConfig.optString("chipMode", "countdown");
        String safeMode = ("room".equals(chipMode) || "course".equals(chipMode)) ? chipMode : "countdown";
        String bedtimeTime = bedtimeConfig.optString("time", "22:00").trim();
        if (!bedtimeTime.matches("(?:[01]?\\d|2[0-3]):[0-5]\\d")) bedtimeTime = "22:00";
        JSONArray clean = new JSONArray();
        if (sessions != null) {
            int limit = Math.min(sessions.length(), 80);
            for (int i = 0; i < limit; i++) {
                Session s = Session.fromJson(sessions.optJSONObject(i));
                if (s != null && !s.preview) clean.put(s.toJson());
            }
        }
        SharedPreferences.Editor edit = prefs(ctx).edit()
                .putBoolean(KEY_LIVE_ENABLED, liveConfig.optBoolean("enabled", false))
                .putString(KEY_LIVE_CHIP_MODE, safeMode)
                .putBoolean(KEY_SHOW_ACTIONS, liveConfig.optBoolean("showActions", true))
                .putBoolean(KEY_DURING_CLASS, liveConfig.optBoolean("duringClass", true))
                .putBoolean(KEY_BREAK_STATUS, liveConfig.optBoolean("breakStatus", true))
                .putBoolean(KEY_BEDTIME_ENABLED, bedtimeConfig.optBoolean("enabled", false))
                .putString(KEY_BEDTIME_TIME, bedtimeTime)
                .putString(KEY_LIVE_SESSIONS, clean.toString());
        CourseQuietController.saveConfig(edit, liveConfig.optBoolean("autoDnd", false),
                liveConfig.optBoolean("autoMuteMedia", false), liveConfig.optString("soundMode", "silent"),
                liveConfig.optInt("quietLeadMinutes", 0), liveConfig.optInt("quietDelayRestoreMinutes", 0));
        edit.apply();
        refreshNow(ctx);
        scheduleBedtime(ctx);
    }

    public static synchronized void clearAll(Context ctx) {
        SharedPreferences p = prefs(ctx);
        SharedPreferences.Editor edit = p.edit()
                .putBoolean(KEY_LIVE_ENABLED, false)
                .putBoolean(KEY_BEDTIME_ENABLED, false)
                .putString(KEY_LIVE_SESSIONS, "[]")
                .remove(KEY_PREVIEW_SESSION)
                .remove(KEY_MUTED_KEYS);
        CourseQuietController.saveConfig(edit, false, false, "silent", 0, 0);
        edit.apply();
        cancelBoundaryAlarms(ctx);
        scheduleBedtime(ctx);
        CourseQuietController.update(ctx, p, false);
        stopService(ctx);
    }

    public static void startPreview(Context ctx) {
        long now = System.currentTimeMillis();
        // 前 20 秒展示课前倒计时，后 40 秒展示上课中实时进度条，60 秒后自动收起
        Session preview = new Session(
                "高等数学（实况预览）",
                "开元公教1-201",
                "08:00-09:40",
                now - 1_000L,
                now + 20_000L,
                now + 60_000L,
                "preview:" + now,
                true,
                Collections.singletonList(new Segment(now + 20_000L, now + 60_000L))
        );
        prefs(ctx).edit().putString(KEY_PREVIEW_SESSION, preview.toJson().toString()).apply();
        refreshNow(ctx);
    }

    public static synchronized void muteSession(Context ctx, String muteKey) {
        if (muteKey == null || muteKey.isEmpty()) return;
        SharedPreferences p = prefs(ctx);
        if (muteKey.startsWith("preview:")) {
            p.edit().remove(KEY_PREVIEW_SESSION).apply();
        } else {
            try {
                JSONObject map = new JSONObject(p.getString(KEY_MUTED_KEYS, "{}"));
                long now = System.currentTimeMillis();
                // 清理超过 24 小时的旧静音记录
                JSONArray names = map.names();
                if (names != null) {
                    for (int i = 0; i < names.length(); i++) {
                        String k = names.optString(i);
                        if (now - map.optLong(k, 0L) > 24L * 3600_000L) map.remove(k);
                    }
                }
                map.put(muteKey, now);
                p.edit().putString(KEY_MUTED_KEYS, map.toString()).apply();
            } catch (Exception ignored) {}
        }
        refreshNow(ctx);
    }

    public static boolean isMuted(Context ctx, String muteKey) {
        if (muteKey == null || muteKey.isEmpty()) return false;
        try {
            JSONObject map = new JSONObject(prefs(ctx).getString(KEY_MUTED_KEYS, "{}"));
            long at = map.optLong(muteKey, 0L);
            return at > 0L && (System.currentTimeMillis() - at) < 24L * 3600_000L;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isDndAccessGranted(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        return nm != null && nm.isNotificationPolicyAccessGranted();
    }

    public static boolean isDndCurrentlyOn(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        int f = nm.getCurrentInterruptionFilter();
        return f != NotificationManager.INTERRUPTION_FILTER_ALL && f != NotificationManager.INTERRUPTION_FILTER_UNKNOWN;
    }

    public static synchronized void toggleManualDnd(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null || !nm.isNotificationPolicyAccessGranted()) return;
        try {
            if (isDndCurrentlyOn(ctx)) {
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
            } else {
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY);
            }
            CourseQuietController.onManualDndChange(prefs(ctx));
        } catch (Exception e) {
            Log.w(TAG, "toggleManualDnd failed: " + e.getMessage());
        }
    }

    static synchronized void refreshQuiet(Context ctx, long now) {
        SharedPreferences p = prefs(ctx);
        boolean inQuietWindow = false;
        if (CourseQuietController.isEnabled(p)) {
            long lead = CourseQuietController.leadMs(p);
            long delay = CourseQuietController.restoreDelayMs(p);
            for (Session s : readSessions(p)) {
                if (now >= s.startAt - lead && now < s.endAt + delay && !isMuted(ctx, s.muteKey)) {
                    inQuietWindow = true;
                    break;
                }
            }
        }
        CourseQuietController.update(ctx, p, inQuietWindow);
    }

    private static List<Session> readSessions(SharedPreferences p) {
        List<Session> sessions = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(p.getString(KEY_LIVE_SESSIONS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                Session s = Session.fromJson(arr.optJSONObject(i));
                if (s != null && !s.preview) sessions.add(s);
            }
        } catch (Exception ignored) {}
        return sessions;
    }

    public static boolean canPostPromotedLiveUpdates(Context ctx) {
        if (Build.VERSION.SDK_INT < 36) return false;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        return nm != null && nm.canPostPromotedNotifications();
    }

    public static int countFutureLiveSessions(Context ctx) {
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean(KEY_LIVE_ENABLED, false)) return 0;
        long now = System.currentTimeMillis();
        int count = 0;
        for (Session s : readSessions(p)) {
            if (s.endAt > now) count++;
        }
        return count;
    }

    public static Session findActiveSession(Context ctx, long now) {
        SharedPreferences p = prefs(ctx);
        // 预览优先
        String previewRaw = p.getString(KEY_PREVIEW_SESSION, "");
        if (previewRaw != null && !previewRaw.isEmpty()) {
            try {
                Session preview = Session.fromJson(new JSONObject(previewRaw));
                if (preview != null && now < preview.endAt) {
                    return preview;
                }
                p.edit().remove(KEY_PREVIEW_SESSION).apply();
            } catch (Exception ignored) {
                p.edit().remove(KEY_PREVIEW_SESSION).apply();
            }
        }
        if (!p.getBoolean(KEY_LIVE_ENABLED, false)) return null;
        Session best = null;
        for (Session s : readSessions(p)) {
            if (now < s.remindAt || now >= s.endAt || isMuted(ctx, s.muteKey)) continue;
            Phase phase = phaseAt(s, now);
            if (phase == Phase.IN_CLASS && !p.getBoolean(KEY_DURING_CLASS, true)) continue;
            if (phase == Phase.BREAK && !p.getBoolean(KEY_BREAK_STATUS, true)) continue;
            if (best == null || s.startAt < best.startAt) best = s;
        }
        return best;
    }

    public static long findNextBoundary(Context ctx, long now) {
        SharedPreferences p = prefs(ctx);
        long next = Long.MAX_VALUE;
        String previewRaw = p.getString(KEY_PREVIEW_SESSION, "");
        if (previewRaw != null && !previewRaw.isEmpty()) {
            try {
                Session preview = Session.fromJson(new JSONObject(previewRaw));
                if (preview != null) {
                    if (preview.startAt > now) next = Math.min(next, preview.startAt);
                    if (preview.endAt > now) next = Math.min(next, preview.endAt);
                }
            } catch (Exception ignored) {}
        }
        boolean liveEnabled = p.getBoolean(KEY_LIVE_ENABLED, false);
        boolean quietEnabled = CourseQuietController.isEnabled(p);
        if (liveEnabled || quietEnabled) {
            for (Session s : readSessions(p)) {
                if (isMuted(ctx, s.muteKey)) continue;
                if (liveEnabled && s.endAt > now) {
                    if (s.remindAt > now) next = Math.min(next, s.remindAt);
                    for (Segment segment : s.segments) {
                        if (segment.startAt > now) next = Math.min(next, segment.startAt);
                        if (segment.endAt > now) next = Math.min(next, segment.endAt);
                    }
                }
                if (quietEnabled) {
                    long quietStart = s.startAt - CourseQuietController.leadMs(p);
                    long quietEnd = s.endAt + CourseQuietController.restoreDelayMs(p);
                    if (quietStart > now) next = Math.min(next, quietStart);
                    if (quietEnd > now) next = Math.min(next, quietEnd);
                }
            }
        }
        return next == Long.MAX_VALUE ? 0L : next;
    }

    /**
     * 核心驱动入口：重新按当前时间评估活跃实况课程、更新前台服务、同步自动勿扰、并排程下一次边界闹钟与 6 小时自愈闹钟。
     */
    public static synchronized void refreshNow(Context ctx) {
        NativePushReceiver.ensureChannels(ctx);
        long now = System.currentTimeMillis();
        Session active = findActiveSession(ctx, now);
        refreshQuiet(ctx, now);

        boolean canNotify = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        long fallbackTickAt = 0L;
        if (active != null && canNotify) {
            try {
                Intent svc = new Intent(ctx, LiveCourseForegroundService.class);
                svc.setAction(LiveCourseForegroundService.ACTION_START_OR_UPDATE);
                ContextCompat.startForegroundService(ctx, svc);
            } catch (Exception e) {
                // 部分后台启动受限场景下直接降级发普通实况通知，并预约下一分钟边界续刷，避免倒计时卡死
                Log.w(TAG, "startForegroundService fallback: " + e.getMessage());
                Notification n = buildLiveNotification(ctx, active, now);
                try {
                    NotificationManagerCompat.from(ctx).notify(LIVE_NOTIFICATION_ID, n);
                } catch (SecurityException ignored) {}
                long delay = nextRefreshDelayMs(active, now);
                if (delay > 0L) fallbackTickAt = now + Math.max(15_000L, delay);
            }
        } else {
            stopService(ctx);
        }

        scheduleNextBoundaryAlarm(ctx, now, fallbackTickAt);
    }

    public static void stopService(Context ctx) {
        try {
            Intent stop = new Intent(ctx, LiveCourseForegroundService.class);
            stop.setAction(LiveCourseForegroundService.ACTION_STOP);
            ctx.stopService(stop);
        } catch (Exception ignored) {}
        try {
            NotificationManagerCompat.from(ctx).cancel(LIVE_NOTIFICATION_ID);
        } catch (Exception ignored) {}
    }

    private static void scheduleNextBoundaryAlarm(Context ctx, long now, long fallbackTickAt) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        boolean exact = NativePushReceiver.canUseExactAlarms(ctx);
        long nextBoundary = findNextBoundary(ctx, now);
        if (fallbackTickAt > now && (nextBoundary <= now || fallbackTickAt < nextBoundary)) {
            nextBoundary = fallbackTickAt;
        }

        Intent boundaryIntent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_LIVE_BOUNDARY);
        PendingIntent pi = PendingIntent.getBroadcast(
                ctx, BOUNDARY_ALARM_REQ, boundaryIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        if (nextBoundary > now) {
            NativePushReceiver.scheduleSingleAlarm(ctx, am, nextBoundary, pi, exact, true);
        } else {
            am.cancel(pi);
        }

        // 实况或静音开启时保留低频巡检，恢复被系统回收的闹钟。
        PendingIntent recPi = PendingIntent.getBroadcast(
                ctx, RECOVERY_ALARM_REQ, boundaryIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        SharedPreferences p = prefs(ctx);
        if (p.getBoolean(KEY_LIVE_ENABLED, false) || CourseQuietController.isEnabled(p)) {
            NativePushReceiver.scheduleSingleAlarm(am, now + RECOVERY_INTERVAL_MS, recPi, false);
        } else {
            am.cancel(recPi);
        }
    }

    private static void cancelBoundaryAlarms(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent boundaryIntent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_LIVE_BOUNDARY);
        for (int req : new int[]{BOUNDARY_ALARM_REQ, RECOVERY_ALARM_REQ}) {
            PendingIntent pi = PendingIntent.getBroadcast(
                    ctx, req, boundaryIntent, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
    }

    public static synchronized void scheduleBedtime(Context ctx) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        SharedPreferences p = prefs(ctx);
        Intent intent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_BEDTIME);
        if (!p.getBoolean(KEY_BEDTIME_ENABLED, false)) {
            PendingIntent existing = PendingIntent.getBroadcast(ctx, BEDTIME_ALARM_REQ, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (existing != null) {
                am.cancel(existing);
                existing.cancel();
            }
            p.edit().remove(KEY_BEDTIME_TRIGGER).apply();
            return;
        }

        String[] time = p.getString(KEY_BEDTIME_TIME, "22:00").split(":");
        long now = System.currentTimeMillis();
        Calendar bedtime = Calendar.getInstance();
        bedtime.setTimeInMillis(now);
        bedtime.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
        bedtime.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        bedtime.set(Calendar.SECOND, 0);
        bedtime.set(Calendar.MILLISECOND, 0);
        if (bedtime.getTimeInMillis() <= now) {
            bedtime.add(Calendar.DATE, 1);
            bedtime.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
            bedtime.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        }
        long triggerAt = bedtime.getTimeInMillis();
        p.edit().putLong(KEY_BEDTIME_TRIGGER, triggerAt).apply();
        intent.putExtra(EXTRA_BEDTIME_TRIGGER, triggerAt);
        PendingIntent pending = PendingIntent.getBroadcast(ctx, BEDTIME_ALARM_REQ, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NativePushReceiver.scheduleSingleAlarm(ctx, am, triggerAt, pending, NativePushReceiver.canUseExactAlarms(ctx), true);
    }

    public static synchronized void onBedtimeAlarm(Context ctx, long triggerAt) {
        SharedPreferences p = prefs(ctx);
        long now = System.currentTimeMillis();
        if (!p.getBoolean(KEY_BEDTIME_ENABLED, false) || triggerAt <= 0 || triggerAt > now
                || triggerAt != p.getLong(KEY_BEDTIME_TRIGGER, 0L)) return;
        scheduleBedtime(ctx);

        Calendar day = Calendar.getInstance();
        day.setTimeInMillis(triggerAt);
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        day.add(Calendar.DATE, 1);
        long tomorrow = day.getTimeInMillis();
        if (now >= tomorrow) return;
        day.add(Calendar.DATE, 1);
        long dayAfterTomorrow = day.getTimeInMillis();
        Session first = null;
        int count = 0;
        for (Session s : readSessions(p)) {
            if (s.startAt < tomorrow || s.startAt >= dayAfterTomorrow) continue;
            count++;
            if (first == null || s.startAt < first.startAt) first = s;
        }
        if (first == null) return;
        String firstTime = new SimpleDateFormat("HH:mm", Locale.ROOT).format(first.startAt);
        String room = first.room.isEmpty() ? "" : "（" + first.room + "）";
        NativePushReceiver.showNotification(ctx, BEDTIME_NOTIFICATION_ID, NativePushReceiver.CHANNEL_DIGEST,
                "明日课程睡前提醒",
                "明日有 " + count + " 节课 · 首节 " + firstTime + " " + first.name + room + "，记得定闹钟",
                "schedule");
    }

    static boolean isBedtimeEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_BEDTIME_ENABLED, false);
    }

    public static boolean isLiveOrQuietActive(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String previewRaw = p.getString(KEY_PREVIEW_SESSION, "");
        return p.getBoolean(KEY_LIVE_ENABLED, false)
                || CourseQuietController.isEnabled(p)
                || (previewRaw != null && !previewRaw.isEmpty());
    }

    public static Phase phaseAt(Session s, long now) {
        if (now < s.startAt) return Phase.BEFORE_CLASS;
        for (Segment segment : s.segments) {
            if (now < segment.startAt) return Phase.BREAK;
            if (now < segment.endAt) return Phase.IN_CLASS;
        }
        return Phase.FINISHED;
    }

    // The progress interval is the current period or the break before the next period.
    private static Segment intervalAt(Session s, long now) {
        long previousEnd = s.startAt;
        for (Segment segment : s.segments) {
            if (now < segment.startAt) return new Segment(previousEnd, segment.startAt);
            if (now < segment.endAt) return segment;
            previousEnd = segment.endAt;
        }
        return s.segments.get(s.segments.size() - 1);
    }

    public static long nextRefreshDelayMs(Session s, long now) {
        Phase phase = phaseAt(s, now);
        if (phase == Phase.FINISHED) return -1L;
        long target = phase == Phase.BEFORE_CLASS ? s.startAt : intervalAt(s, now).endAt;
        long remaining = Math.max(1L, target - now);
        if (s.preview) return Math.min(1_000L, remaining);
        // 精确对齐到分钟变更边界（参照 SleepDown-Schedule）
        long tickDelay = ((remaining - 1L) % 60_000L) + 1L;
        return Math.min(remaining, Math.max(1_000L, tickDelay));
    }

    public static Notification buildLiveNotification(Context ctx, Session s, long now) {
        return buildLiveNotification(ctx, s, now, liveDisplay(ctx, s, now));
    }

    static final class LiveDisplay {
        final String statusLine, shortChip;
        final int progressPercent;

        LiveDisplay(String statusLine, String shortChip, int progressPercent) {
            this.statusLine = statusLine;
            this.shortChip = shortChip;
            this.progressPercent = progressPercent;
        }

        // 同一分钟内换课、改教室或切换勿扰也必须刷新。
        List<Object> notificationKey(Context ctx, Session s) {
            return java.util.Arrays.asList(statusLine, shortChip, progressPercent, s.muteKey,
                    s.startAt, s.endAt, s.name, s.room, s.timeText, prefs(ctx).getBoolean(KEY_SHOW_ACTIONS, true),
                    isDndAccessGranted(ctx), isDndCurrentlyOn(ctx));
        }
    }

    static LiveDisplay liveDisplay(Context ctx, Session s, long now) {
        return liveDisplay(s, now, prefs(ctx).getString(KEY_LIVE_CHIP_MODE, "countdown"));
    }

    static LiveDisplay liveDisplay(Session s, long now, String chipMode) {
        Phase phase = phaseAt(s, now);

        int minutesLeft;
        String statusLine;
        String shortChip;
        int progressPercent;

        if (phase == Phase.BEFORE_CLASS) {
            minutesLeft = (int) Math.max(0, Math.ceil((s.startAt - now) / 60_000.0));
            long preWindow = Math.max(60_000L, s.startAt - s.remindAt);
            long preElapsed = Math.max(0L, Math.min(preWindow, now - s.remindAt));
            progressPercent = (int) (preElapsed * 100L / preWindow);
            statusLine = minutesLeft <= 0 ? "准备上课" : "还有 " + minutesLeft + " 分钟上课";
            if ("room".equals(chipMode) && !s.room.isEmpty()) {
                shortChip = trimChip(s.room);
            } else if ("course".equals(chipMode)) {
                shortChip = trimChip(s.name);
            } else {
                shortChip = minutesLeft <= 0 ? "准备上课" : (minutesLeft + "分钟");
            }
        } else {
            Segment interval = intervalAt(s, now);
            minutesLeft = (int) Math.max(0, Math.ceil((interval.endAt - now) / 60_000.0));
            long duration = Math.max(1L, interval.endAt - interval.startAt);
            long elapsed = Math.max(0L, Math.min(duration, now - interval.startAt));
            progressPercent = (int) (elapsed * 100L / duration);
            statusLine = phase == Phase.BREAK ? "课间休息 · 还有 " + minutesLeft + " 分钟上课"
                    : "上课中 · 还有 " + minutesLeft + " 分钟下课";
            shortChip = minutesLeft + "分钟";
        }

        return new LiveDisplay(statusLine, shortChip, progressPercent);
    }

    static Notification buildLiveNotification(Context ctx, Session s, long now, LiveDisplay display) {
        NativePushReceiver.ensureChannels(ctx);
        String statusLine = display.statusLine;
        String shortChip = display.shortChip;
        int progressPercent = display.progressPercent;
        String subtitle = statusLine + (s.timeText.isEmpty() ? "" : " · " + s.timeText);
        String expanded = s.room.isEmpty() ? subtitle : (subtitle + "\n教室：" + s.room);

        Intent launch = new Intent(ctx, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra(NativePushReceiver.EXTRA_ROUTE, "schedule");
        PendingIntent contentIntent = PendingIntent.getActivity(
                ctx, LIVE_NOTIFICATION_ID, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent muteIntent = new Intent(ctx, LiveCourseActionReceiver.class)
                .setAction(ACTION_MUTE_CURRENT)
                .putExtra(EXTRA_MUTE_KEY, s.muteKey);
        PendingIntent mutePi = PendingIntent.getBroadcast(
                ctx, LIVE_NOTIFICATION_ID + 10, muteIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, NativePushReceiver.CHANNEL_COURSE_LIVE)
                : new Notification.Builder(ctx);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setTimeoutAfter(Math.max(1_000L, s.endAt - now));
        }
        builder.setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(Icon.createWithResource(ctx, R.mipmap.ic_launcher))
                .setColor(0xFF5560F5)
                .setContentTitle(s.name)
                .setContentText(subtitle)
                .setContentIntent(contentIntent)
                .setDeleteIntent(mutePi)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                // 避免 ColorOS / HyperOS 吞掉 Chronometer，使用前台服务按分钟精确刷新纯文本
                .setShowWhen(false)
                .setUsesChronometer(false)
                .setCategory(Notification.CATEGORY_PROGRESS);

        // Android 16 / 澎湃 3 课前倒计时与上课中全程统一 ProgressStyle，提升超级岛/流体云晋升稳定性
        if (Build.VERSION.SDK_INT >= 36) {
            Notification.ProgressStyle style = new Notification.ProgressStyle()
                    .setProgressTrackerIcon(Icon.createWithResource(ctx, R.drawable.ic_live_dot))
                    .setProgressSegments(Collections.singletonList(new Notification.ProgressStyle.Segment(100)))
                    .setProgress(progressPercent);
            builder.setStyle(style);
        } else {
            builder.setProgress(100, progressPercent, false);
            builder.setStyle(new Notification.BigTextStyle().bigText(expanded));
        }

        if (prefs(ctx).getBoolean(KEY_SHOW_ACTIONS, true)) {
            String dndLabel;
            PendingIntent dndPi;
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            if (isDndAccessGranted(ctx)) {
                dndLabel = isDndCurrentlyOn(ctx) ? "关闭勿扰" : "开启勿扰";
                Intent toggleIntent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_TOGGLE_DND);
                dndPi = PendingIntent.getBroadcast(ctx, LIVE_NOTIFICATION_ID + 11, toggleIntent, flags);
            } else {
                dndLabel = "授权勿扰";
                Intent settingsIntent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                dndPi = PendingIntent.getActivity(ctx, LIVE_NOTIFICATION_ID + 12, settingsIntent, flags);
            }
            Icon actionIcon = Icon.createWithResource(ctx, R.drawable.ic_stat_kexiaomiao);
            builder.addAction(new Notification.Action.Builder(actionIcon, "取消本次提醒", mutePi).build());
            builder.addAction(new Notification.Action.Builder(actionIcon, dndLabel, dndPi).build());
        }

        // Android 16 (API 36) 原生实况活动（Promoted Live Updates）
        if (Build.VERSION.SDK_INT >= 36) {
            try {
                builder.getClass()
                        .getMethod("setRequestPromotedOngoing", boolean.class)
                        .invoke(builder, true);
            } catch (Exception ignored) {}
            builder.setShortCriticalText(shortChip);
        }
        builder.getExtras().putBoolean("android.requestPromotedOngoing", true);
        builder.getExtras().putCharSequence("android.shortCriticalText", shortChip);

        // 小米澎湃 OS 焦点通知 / 超级岛 param_v2 双轨兼容（非小米设备自动跳过）
        XiaomiFocusIslandHelper.attachFocusParams(
                ctx,
                builder,
                "kexiaomiao_course",
                s.name,
                s.room.isEmpty() ? statusLine : (statusLine + " · " + s.room),
                shortChip,
                progressPercent,
                "#5560F5"
        );

        return builder.build();
    }

    private static String trimChip(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.length() <= 5) return s;
        return s.substring(0, 5);
    }
}
