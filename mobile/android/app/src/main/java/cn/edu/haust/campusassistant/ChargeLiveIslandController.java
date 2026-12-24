package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Stage 3 充电灵动岛实况控制器。
 *
 * - Android 16 (API 36+) 使用 Notification.ProgressStyle + setRequestPromotedOngoing(true) + setShortCriticalText
 * - Android 8–15 自动降级为高可见度常驻进度通知
 * - 严格遵守 CONTRACT §4.1（插口原号不补零不 +1）与 §4.2（预计最多充 12 小时 / 超 12 小时如实展示）
 * - 通知渠道与 ID（2_100_000_001）与课程实况（20260901）完全隔离，互不覆盖
 */
public final class ChargeLiveIslandController {
    private static final String TAG = "ChargeLiveIsland";

    public static final String CHANNEL_LIVE_ISLAND = "charge_live_island";
    public static final int LIVE_NOTIFICATION_ID = 2_100_000_001;
    public static final int DONE_ALERT_NOTIFICATION_ID = 2_100_000_002;

    public static final String ACTION_STOP_LIVE = "cn.edu.haust.campusassistant.CHARGE_LIVE_STOP";
    public static final String ACTION_REFRESH_LIVE = "cn.edu.haust.campusassistant.CHARGE_LIVE_REFRESH";

    private static final String KEY_LIVE_TARGET = "live_target_json";
    private static final String KEY_LIVE_GENERATION = "live_target_gen";
    private static final int CAP_MINUTES = 720;
    static final long MAX_WATCH_DURATION_MS = 24L * 60L * 60L * 1000L;
    static final long BACKEND_SYNC_INTERVAL_MS = 5L * 60L * 1000L;

    private ChargeLiveIslandController() {}

    public static final class LiveTarget {
        public final String provider;
        public final String stationName;
        public final String displayName;
        public final String stationId;
        public final String connectorId;
        public final String status;
        public final int baseElapsedMinutes; // -1 表示时长未知
        public final long anchorAtMs;
        public final long startedWatchAtMs;
        public final int powerW; // -1 表示无功率
        public final long lastSyncAtMs;

        public LiveTarget(
                String provider,
                String stationName,
                String displayName,
                String stationId,
                String connectorId,
                String status,
                int baseElapsedMinutes,
                long anchorAtMs,
                long startedWatchAtMs,
                int powerW,
                long lastSyncAtMs
        ) {
            this.provider = provider == null ? "" : provider.trim();
            this.stationName = stationName == null ? "" : stationName.trim();
            this.displayName = displayName == null || displayName.trim().isEmpty() ? this.stationName : displayName.trim();
            this.stationId = stationId == null ? "" : stationId.trim();
            this.connectorId = connectorId == null ? "" : connectorId.trim();
            this.status = status == null || status.trim().isEmpty() ? "CHARGING" : status.trim().toUpperCase();
            this.baseElapsedMinutes = baseElapsedMinutes;
            this.anchorAtMs = anchorAtMs;
            this.startedWatchAtMs = startedWatchAtMs;
            this.powerW = powerW;
            this.lastSyncAtMs = lastSyncAtMs;
        }

        public boolean isValid() {
            return !provider.isEmpty() && !stationId.isEmpty() && !connectorId.isEmpty();
        }

        public int computeElapsedMinutes(long nowMs) {
            if (!"CHARGING".equals(status) || baseElapsedMinutes < 0) return -1;
            long deltaMin = Math.max(0L, (nowMs - anchorAtMs) / 60_000L);
            long total = (long) baseElapsedMinutes + deltaMin;
            return total > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) total;
        }

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("provider", provider);
                o.put("stationName", stationName);
                o.put("displayName", displayName);
                o.put("stationId", stationId);
                o.put("connectorId", connectorId);
                o.put("status", status);
                o.put("baseElapsedMinutes", baseElapsedMinutes);
                o.put("anchorAtMs", anchorAtMs);
                o.put("startedWatchAtMs", startedWatchAtMs);
                o.put("powerW", powerW);
                o.put("lastSyncAtMs", lastSyncAtMs);
            } catch (Exception ignored) {}
            return o;
        }

        public JSObject toJsObject(long nowMs) {
            JSObject o = new JSObject();
            o.put("provider", provider);
            o.put("stationName", stationName);
            o.put("displayName", displayName);
            o.put("stationId", stationId);
            o.put("connectorId", connectorId);
            o.put("status", status);
            int elapsed = computeElapsedMinutes(nowMs);
            if (elapsed >= 0) o.put("elapsedMinutes", elapsed);
            if (powerW >= 0) o.put("power", powerW);
            o.put("startedWatchAtMs", startedWatchAtMs);
            o.put("lastSyncAtMs", lastSyncAtMs);
            return o;
        }

        public static LiveTarget fromJson(String raw) {
            if (raw == null || raw.isEmpty()) return null;
            try {
                JSONObject o = new JSONObject(raw);
                LiveTarget t = new LiveTarget(
                        o.optString("provider", ""),
                        o.optString("stationName", ""),
                        o.optString("displayName", ""),
                        o.optString("stationId", ""),
                        o.optString("connectorId", ""),
                        o.optString("status", "CHARGING"),
                        o.optInt("baseElapsedMinutes", -1),
                        o.optLong("anchorAtMs", System.currentTimeMillis()),
                        o.optLong("startedWatchAtMs", System.currentTimeMillis()),
                        o.optInt("powerW", -1),
                        o.optLong("lastSyncAtMs", 0L)
                );
                return t.isValid() ? t : null;
            } catch (Exception ignored) {
                return null;
            }
        }
    }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_LIVE_ISLAND) != null) return;
        // Android 16 实况胶囊要求 IMPORTANCE_DEFAULT 及以上；关闭提示音和震动以免每分钟刷新打扰用户
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_LIVE_ISLAND,
                "充电灵动岛实况",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        ch.setDescription("单插口充电时长与实时状态胶囊");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    public static boolean canPostPromotedLiveUpdates(Context ctx) {
        return LiveCourseController.canPostPromotedLiveUpdates(ctx);
    }

    public static LiveTarget loadTarget(Context ctx) {
        SharedPreferences p = ChargeNotifyWorker.prefs(ctx);
        LiveTarget t = LiveTarget.fromJson(p.getString(KEY_LIVE_TARGET, null));
        if (t == null) return null;
        if (System.currentTimeMillis() - t.startedWatchAtMs > MAX_WATCH_DURATION_MS) {
            clearTarget(ctx);
            return null;
        }
        return t;
    }

    public static synchronized void saveTarget(Context ctx, LiveTarget target) {
        SharedPreferences p = ChargeNotifyWorker.prefs(ctx);
        long nextGen = p.getLong(KEY_LIVE_GENERATION, 0L) + 1L;
        if (target == null || !target.isValid()) {
            p.edit().remove(KEY_LIVE_TARGET).putLong(KEY_LIVE_GENERATION, nextGen).apply();
        } else {
            p.edit().putString(KEY_LIVE_TARGET, target.toJson().toString()).putLong(KEY_LIVE_GENERATION, nextGen).apply();
        }
    }

    private static synchronized boolean saveTargetIfGenerationMatches(Context ctx, long expectedGen, LiveTarget updated) {
        SharedPreferences p = ChargeNotifyWorker.prefs(ctx);
        if (p.getLong(KEY_LIVE_GENERATION, 0L) != expectedGen) return false;
        if (!p.contains(KEY_LIVE_TARGET)) return false;
        p.edit().putString(KEY_LIVE_TARGET, updated.toJson().toString()).apply();
        return true;
    }

    public static synchronized void clearTarget(Context ctx) {
        SharedPreferences p = ChargeNotifyWorker.prefs(ctx);
        long nextGen = p.getLong(KEY_LIVE_GENERATION, 0L) + 1L;
        p.edit().remove(KEY_LIVE_TARGET).putLong(KEY_LIVE_GENERATION, nextGen).apply();
    }

    public static boolean startOrUpdate(Context ctx, LiveTarget target) {
        if (ctx == null || target == null || !target.isValid()) return false;
        ensureChannel(ctx);
        saveTarget(ctx, target);
        Intent svc = new Intent(ctx, ChargeLiveIslandService.class)
                .setAction(ChargeLiveIslandService.ACTION_START_OR_UPDATE);
        try {
            ContextCompat.startForegroundService(ctx, svc);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "startForegroundService failed: " + e.getMessage());
            return false;
        }
    }

    public static void stop(Context ctx) {
        if (ctx == null) return;
        clearTarget(ctx);
        try {
            ctx.stopService(new Intent(ctx, ChargeLiveIslandService.class));
        } catch (Exception ignored) {}
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(LIVE_NOTIFICATION_ID);
        } catch (Exception ignored) {}
    }

    /**
     * 在后台线程向 /api/v1/site 刷新被监控插口的实时状态。
     * 返回 true 表示继续保留灵动岛；返回 false 表示插口已由充电变为可用（已发提醒，应自动停止实况）。
     */
    public static boolean syncTargetFromBackend(Context ctx) {
        final long genBefore = ChargeNotifyWorker.prefs(ctx).getLong(KEY_LIVE_GENERATION, 0L);
        LiveTarget current = loadTarget(ctx);
        if (current == null || current.stationName.isEmpty()) return current != null;
        String token = DeviceAuthPlugin.loadTokenForWorker(ctx);
        if (token == null || DeviceAuthPlugin.TOKEN_REVOKED.equals(token)) {
            if (DeviceAuthPlugin.TOKEN_REVOKED.equals(token)) {
                clearTarget(ctx);
                return false;
            }
            return true;
        }
        try {
            String url = ChargeNotifyWorker.API_BASE + "/site?name="
                    + URLEncoder.encode(current.stationName, StandardCharsets.UTF_8.name())
                    + "&provider="
                    + URLEncoder.encode(current.provider, StandardCharsets.UTF_8.name())
                    + "&poll=1";
            ChargeNotifyWorker.HttpRes res = ChargeNotifyWorker.requestJson("GET", url, token, null);
            if (res.status == 401 || res.status == 403) {
                if ("DEVICE_REVOKED".equals(ChargeNotifyWorker.extractErrorCode(res.body))) {
                    DeviceAuthPlugin.markRevokedFromWorker(ctx);
                    clearTarget(ctx);
                    return false;
                }
                return true;
            }
            if (res.status < 200 || res.status >= 300 || res.body == null || res.body.isEmpty()) {
                return true;
            }
            JSONObject root = new JSONObject(res.body);
            JSONArray devices = root.optJSONArray("devices");
            if (devices == null) return true;
            long now = System.currentTimeMillis();
            for (int i = 0; i < devices.length(); i++) {
                JSONObject dev = devices.optJSONObject(i);
                if (dev == null) continue;
                String devId = dev.optString("stationId", "").trim();
                if (!current.stationId.equals(devId)) continue;
                JSONArray conns = dev.optJSONArray("connectors");
                if (conns == null) continue;
                for (int j = 0; j < conns.length(); j++) {
                    JSONObject c = conns.optJSONObject(j);
                    if (c == null) continue;
                    String cid = c.optString("connectorId", "").trim();
                    if (!current.connectorId.equals(cid)) continue;
                    String nextStatus = c.optString("status", current.status).trim().toUpperCase();
                    if ("CHARGING".equals(current.status) && "AVAILABLE".equals(nextStatus)) {
                        String doneTitle = current.displayName + " · " + current.connectorId + " 号口已空闲";
                        String doneBody = "设备 " + current.stationId + " 的 " + current.connectorId + " 号口已结束充电并变为可用。";
                        ChargeNotifyWorker.postIdleAlert(ctx, DONE_ALERT_NOTIFICATION_ID, doneTitle, doneBody);
                        clearTarget(ctx);
                        return false;
                    }
                    int nextElapsed = c.isNull("elapsedMinutes") ? current.baseElapsedMinutes : c.optInt("elapsedMinutes", -1);
                    int nextPower = c.isNull("power") ? current.powerW : (int) Math.round(c.optDouble("power", -1));
                    LiveTarget updated = new LiveTarget(
                            current.provider,
                            current.stationName,
                            current.displayName,
                            current.stationId,
                            current.connectorId,
                            nextStatus,
                            nextElapsed,
                            now,
                            current.startedWatchAtMs,
                            nextPower,
                            now
                    );
                    return saveTargetIfGenerationMatches(ctx, genBefore, updated);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "syncTargetFromBackend failed: " + e.getClass().getSimpleName());
        }
        return true;
    }

    public static Notification buildLiveNotification(Context ctx, LiveTarget target, long nowMs) {
        ensureChannel(ctx);

        String title = target.displayName + " · " + target.connectorId + " 号口";
        int elapsed = target.computeElapsedMinutes(nowMs);
        boolean charging = "CHARGING".equals(target.status);
        String subtitle;
        String shortChip;
        Integer progressPercent = null;

        if (charging) {
            if (elapsed >= 0) {
                progressPercent = Math.min(100, Math.round(Math.min(elapsed, CAP_MINUTES) * 100f / CAP_MINUTES));
                if (elapsed > CAP_MINUTES) {
                    subtitle = "已充 " + durationText(elapsed) + "（已超过 12 小时）";
                    shortChip = "超12h";
                } else {
                    int remain = Math.max(0, CAP_MINUTES - elapsed);
                    subtitle = "已充 " + durationText(elapsed) + " · 预计最多剩 " + durationText(remain);
                    shortChip = compactChip(elapsed);
                }
            } else {
                progressPercent = 0;
                subtitle = "正在充电 · 预计最多充 12 小时";
                shortChip = "充电中";
            }
        } else {
            subtitle = statusLabel(target.status) + " · 设备 " + target.stationId + " · 实况盯口中";
            shortChip = statusChip(target.status);
        }

        StringBuilder expanded = new StringBuilder(subtitle);
        expanded.append("\n设备 ").append(target.stationId);
        if (target.powerW >= 0) {
            expanded.append(" · 实时功率 ").append(target.powerW).append(" W");
        }

        Intent launch = new Intent(ctx, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra(NativePushReceiver.EXTRA_ROUTE, "chargers");
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(ctx, LIVE_NOTIFICATION_ID, launch, piFlags);

        PendingIntent stopPi = PendingIntent.getBroadcast(
                ctx,
                LIVE_NOTIFICATION_ID + 1,
                new Intent(ctx, ChargeLiveActionReceiver.class).setAction(ACTION_STOP_LIVE),
                piFlags
        );
        PendingIntent refreshPi = PendingIntent.getBroadcast(
                ctx,
                LIVE_NOTIFICATION_ID + 2,
                new Intent(ctx, ChargeLiveActionReceiver.class).setAction(ACTION_REFRESH_LIVE),
                piFlags
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, CHANNEL_LIVE_ISLAND)
                : new Notification.Builder(ctx);

        builder.setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(Icon.createWithResource(ctx, R.mipmap.ic_launcher))
                .setColor(charging ? 0xFFFF9500 : 0xFF34C759)
                .setContentTitle(title)
                .setContentText(subtitle)
                .setContentIntent(contentIntent)
                .setDeleteIntent(stopPi)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setUsesChronometer(false)
                .setCategory(Notification.CATEGORY_PROGRESS);

        int resolvedProgress = progressPercent != null
                ? progressPercent
                : ("AVAILABLE".equals(target.status) ? 100 : 12);

        if (Build.VERSION.SDK_INT >= 36) {
            Notification.ProgressStyle style = new Notification.ProgressStyle()
                    .setProgressTrackerIcon(Icon.createWithResource(ctx, R.drawable.ic_live_dot))
                    .setProgressSegments(Collections.singletonList(new Notification.ProgressStyle.Segment(100)))
                    .setProgress(resolvedProgress);
            builder.setStyle(style);
        } else {
            builder.setProgress(100, resolvedProgress, false);
            builder.setStyle(new Notification.BigTextStyle().bigText(expanded.toString()));
        }

        Icon actionIcon = Icon.createWithResource(ctx, R.drawable.ic_stat_kexiaomiao);
        builder.addAction(new Notification.Action.Builder(actionIcon, "立即刷新", refreshPi).build());
        builder.addAction(new Notification.Action.Builder(actionIcon, "关闭实况", stopPi).build());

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

        XiaomiFocusIslandHelper.attachFocusParams(
                ctx,
                builder,
                "kexiaomiao_charge",
                title,
                subtitle,
                shortChip,
                resolvedProgress,
                charging ? "#FF9500" : "#34C759"
        );

        return builder.build();
    }

    private static String durationText(int minutes) {
        int m = Math.max(0, minutes);
        if (m < 60) return m + " 分钟";
        int h = m / 60;
        int rest = m % 60;
        return rest == 0 ? (h + " 小时") : (h + " 小时 " + rest + " 分钟");
    }

    private static String compactChip(int minutes) {
        int m = Math.max(0, minutes);
        if (m < 60) return "充" + m + "分";
        int h = m / 60;
        int rest = m % 60;
        if (rest == 0) return "充" + h + "h";
        String text = "充" + h + "h" + rest + "m";
        return text.length() <= 7 ? text : ("充" + h + "h+");
    }

    private static String statusLabel(String status) {
        if ("AVAILABLE".equals(status)) return "空闲可用";
        if ("FAULT".equals(status)) return "故障";
        if ("OFFLINE".equals(status)) return "离线";
        return "状态未知";
    }

    private static String statusChip(String status) {
        if ("AVAILABLE".equals(status)) return "已空闲";
        if ("FAULT".equals(status)) return "故障";
        if ("OFFLINE".equals(status)) return "离线";
        return "盯口中";
    }
}
