package cn.edu.haust.campusassistant;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
        name = "NativePush",
        permissions = {
                @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
        }
)
public class NativePushPlugin extends Plugin {
    private static volatile NativePushPlugin instance;
    private static volatile String pendingRoute = "";

    @Override
    public void load() {
        instance = this;
        NativePushReceiver.ensureChannels(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    /** 由 MainActivity.onCreate / onNewIntent 传入通知栏点击路由 */
    public static void captureIntent(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(NativePushReceiver.EXTRA_ROUTE);
        if (route == null || route.trim().isEmpty()) return;
        String clean = route.trim();
        intent.removeExtra(NativePushReceiver.EXTRA_ROUTE);
        pendingRoute = clean;
        NativePushPlugin p = instance;
        if (p != null) {
            JSObject payload = new JSObject();
            payload.put("route", clean);
            p.notifyListeners("pushRoute", payload, true);
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        JSObject ret = buildStatus(ctx);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            call.resolve(buildStatus(ctx));
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(buildStatus(ctx));
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        call.resolve(buildStatus(getContext()));
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context ctx = getContext();
        boolean preferPromoted = Boolean.TRUE.equals(call.getBoolean("promoted", false));
        String pkg = ctx.getPackageName();
        boolean opened = false;
        Intent[] candidates;
        if (preferPromoted && Build.VERSION.SDK_INT >= 36) {
            candidates = new Intent[]{
                    new Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS")
                            .putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
            };
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            candidates = new Intent[]{
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
            };
        } else {
            candidates = new Intent[]{
                    new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
            };
        }
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                opened = true;
                break;
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.fromParts("package", ctx.getPackageName(), null));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", ctx.getPackageName(), null));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openDndSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Context ctx = getContext();
        Intent directRequest = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + ctx.getPackageName()));
        Intent listSettings = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        Intent appDetails = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", ctx.getPackageName(), null));
        boolean opened = false;
        PowerManager pm = ctx.getSystemService(PowerManager.class);
        boolean alreadyIgnored = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        Intent[] candidates = alreadyIgnored
                ? new Intent[]{listSettings, appDetails}
                : new Intent[]{directRequest, listSettings, appDetails};
        for (Intent intent : candidates) {
            try {
                ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                opened = true;
                break;
            } catch (RuntimeException ignored) {
                // Some manufacturer builds only expose the list or application details screen.
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void setHideFromRecents(PluginCall call) {
        Context ctx = getContext();
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(MainActivity.KEY_HIDE_FROM_RECENTS, enabled)
                .apply();
        if (!enabled) {
            MainActivity.applyExcludeFromRecents(ctx, false);
        }
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleDelayedTest(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        int delaySec = Math.max(5, Math.min(60, call.getInt("delaySeconds", 10)));
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null || !NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            ret.put("exact", NativePushReceiver.canUseExactAlarms(ctx));
            call.resolve(ret);
            return;
        }
        boolean exact = NativePushReceiver.canUseExactAlarms(ctx);
        long triggerAt = System.currentTimeMillis() + delaySec * 1000L;
        int id = 20260988;
        String body = exact
                ? "后台强唤醒定时闹钟已准点送达（精确闹钟已生效）。"
                : "定时测试已送达，但未开启「精确闹钟」，锁屏后提醒可能会被系统延迟 5~15 分钟。";
        PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                ctx, id, NativePushReceiver.CHANNEL_COURSE, "科小喵定时闹钟测试", body, "schedule",
                PendingIntent.FLAG_UPDATE_CURRENT
        );
        NativePushReceiver.scheduleSingleAlarm(ctx, am, triggerAt, pi, exact, true);
        JSObject ret = new JSObject();
        ret.put("scheduled", true);
        ret.put("exact", exact);
        ret.put("triggerAt", triggerAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void sendLivePreview(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        LiveCourseController.startPreview(ctx);
        JSObject ret = new JSObject();
        ret.put("started", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void sendNoticeDigestTest(PluginCall call) {
        final Context appCtx = getContext().getApplicationContext();
        NativePushReceiver.ensureChannels(appCtx);
        new Thread(() -> {
            int count = DailyNoticeDigestController.runDigestSync(appCtx, true);
            JSObject ret = new JSObject();
            ret.put("sent", true);
            ret.put("count", count);
            call.resolve(ret);
        }).start();
    }

    @PluginMethod
    public void syncSchedules(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        JSArray items = call.getArray("items", new JSArray());
        JSArray liveSessions = call.getArray("liveSessions", new JSArray());
        JSObject liveConfig = call.getObject("liveConfig", new JSObject());
        JSObject bedtimeConfig = call.getObject("bedtimeConfig", new JSObject());

        // 先取消旧闹钟（保留当前通知栏已展示的通知）
        NativePushReceiver.cancelAllStored(ctx, false);

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis();
        boolean exact = NativePushReceiver.canUseExactAlarms(ctx);
        JSONArray stored = new JSONArray();
        int scheduled = 0;

        if (am != null && items != null) {
            int maxItems = Math.min(items.length(), 120);
            for (int i = 0; i < maxItems; i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", 0);
                long triggerAt = item.optLong("triggerAt", 0L);
                String channel = NativePushReceiver.sanitizeChannel(item.optString("channel", NativePushReceiver.CHANNEL_COURSE));
                String title = item.optString("title", "").trim();
                String body = item.optString("body", "").trim();
                String route = item.optString("route", "home").trim();
                boolean ongoing = item.optBoolean("ongoing", false);
                int snoozeMinutes = item.optInt("snoozeMinutes", 5);
                if (id <= 0 || triggerAt <= now + 5_000 || title.isEmpty()) continue;

                PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                        ctx, id, channel, title, body, route, ongoing, snoozeMinutes, PendingIntent.FLAG_UPDATE_CURRENT
                );
                NativePushReceiver.scheduleSingleAlarm(ctx, am, triggerAt, pi, exact, true);

                JSONObject clean = new JSONObject();
                try {
                    clean.put("id", id);
                    clean.put("triggerAt", triggerAt);
                    clean.put("channel", channel);
                    clean.put("title", title);
                    clean.put("body", body);
                    clean.put("route", route);
                    clean.put("ongoing", ongoing);
                    clean.put("snoozeMinutes", Math.max(3, Math.min(30, snoozeMinutes)));
                    stored.put(clean);
                    scheduled++;
                } catch (Exception ignored) {
                }
            }
        }

        SharedPreferences prefs = ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(NativePushReceiver.KEY_SCHEDULES, stored.toString()).apply();

        LiveCourseController.saveConfigAndSessions(ctx, liveConfig, bedtimeConfig, liveSessions);

        JSObject noticeDigestConfig = call.getObject("noticeDigestConfig", new JSObject());
        boolean ndEnabled = noticeDigestConfig != null && noticeDigestConfig.optBoolean("enabled", false);
        String ndTime = noticeDigestConfig != null ? noticeDigestConfig.optString("time", "12:00") : "12:00";
        JSArray ndColleges = call.getArray("noticeDigestColleges", new JSArray());
        JSArray ndFallback = call.getArray("noticeDigestFallback", new JSArray());
        DailyNoticeDigestController.saveConfig(ctx, ndEnabled, ndTime, ndColleges, ndFallback);

        int liveCount = LiveCourseController.countFutureLiveSessions(ctx);
        JSObject ret = new JSObject();
        ret.put("scheduled", scheduled + liveCount + (ndEnabled ? 1 : 0)
                + (LiveCourseController.isBedtimeEnabled(ctx) ? 1 : 0));
        ret.put("exact", exact);
        ret.put("liveCount", liveCount);
        call.resolve(ret);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        boolean opened = false;
        Intent[] candidates = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? new Intent[]{
                new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + pkg)),
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
        }
                : new Intent[]{
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
        };
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                opened = true;
                break;
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        boolean opened = false;
        Intent[] candidates = Build.VERSION.SDK_INT >= 34
                ? new Intent[]{
                new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + pkg)),
                new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
        }
                : new Intent[]{
                new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
        };
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                opened = true;
                break;
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleDdlPopupTest(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        int delaySec = Math.max(2, Math.min(60, call.getInt("delaySeconds", 5)));
        String title = call.getString("title", "DDL 抢救（剩 3 小时）· 作业提醒");
        String body = call.getString("body", "今晚截止，仅剩 3 小时，请及时提交作业！");
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            call.resolve(ret);
            return;
        }
        long triggerAt = System.currentTimeMillis() + delaySec * 1000L;
        boolean exact = NativePushReceiver.canUseExactAlarms(ctx);
        PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                ctx,
                NativePushReceiver.DDL_NOTIFICATION_ID,
                NativePushReceiver.CHANNEL_DDL,
                title,
                body,
                "ddl-alert",
                true,
                PendingIntent.FLAG_UPDATE_CURRENT
        );
        NativePushReceiver.scheduleSingleAlarm(ctx, am, triggerAt, pi, exact, true);
        JSObject ret = new JSObject();
        ret.put("scheduled", true);
        ret.put("exact", exact);
        ret.put("triggerAt", triggerAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleWakeupAlarmTest(PluginCall call) {
        Context ctx = getContext();
        NativePushReceiver.ensureChannels(ctx);
        int delaySec = Math.max(2, Math.min(60, call.getInt("delaySeconds", 5)));
        String title = call.getString("title", "07:20 课表闹钟 · 高等数学（上）");
        String body = call.getString("body", "08:00 开课 · 开元公教2-201（提前 40 分钟）");
        int snoozeMinutes = Math.max(3, Math.min(30, call.getInt("snoozeMinutes", 5)));
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            call.resolve(ret);
            return;
        }
        long triggerAt = System.currentTimeMillis() + delaySec * 1000L;
        boolean exact = NativePushReceiver.canUseExactAlarms(ctx);
        PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                ctx,
                NativePushReceiver.WAKEUP_NOTIFICATION_ID,
                NativePushReceiver.CHANNEL_WAKEUP_ALARM,
                title,
                body,
                "schedule",
                true,
                snoozeMinutes,
                PendingIntent.FLAG_UPDATE_CURRENT
        );
        NativePushReceiver.scheduleSingleAlarm(ctx, am, triggerAt, pi, exact, true);
        JSObject ret = new JSObject();
        ret.put("scheduled", true);
        ret.put("exact", exact);
        ret.put("triggerAt", triggerAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void notifyNow(PluginCall call) {
        Context ctx = getContext();
        int id = call.getInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
        String channel = NativePushReceiver.sanitizeChannel(call.getString("channel", NativePushReceiver.CHANNEL_COURSE));
        String title = call.getString("title", "");
        String body = call.getString("body", "");
        String route = call.getString("route", "home");
        boolean sent = !title.trim().isEmpty()
                && NativePushReceiver.showNotification(ctx, id, channel, title.trim(), body == null ? "" : body.trim(), route);
        JSObject ret = new JSObject();
        ret.put("sent", sent);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        boolean clearDelivered = call.getBoolean("clearDelivered", true);
        NativePushReceiver.cancelAllStored(getContext(), clearDelivered);
        LiveCourseController.clearAll(getContext());
        DailyNoticeDigestController.clearAll(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingRoute(PluginCall call) {
        String route = pendingRoute;
        pendingRoute = "";
        JSObject ret = new JSObject();
        ret.put("route", route);
        call.resolve(ret);
    }

    private JSObject buildStatus(Context ctx) {
        boolean notificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        boolean permissionGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED;
        boolean exactAlarmAllowed = NativePushReceiver.canUseExactAlarms(ctx);
        PowerManager power = ctx.getSystemService(PowerManager.class);

        int scheduledCount = 0;
        long now = System.currentTimeMillis();
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(prefs.getString(NativePushReceiver.KEY_SCHEDULES, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item != null && item.optLong("triggerAt", 0L) > now + 5_000) scheduledCount++;
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("notificationsEnabled", notificationsEnabled);
        ret.put("permissionGranted", permissionGranted);
        ret.put("exactAlarmAllowed", exactAlarmAllowed);
        boolean canDrawOverlays = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
        boolean canUseFullScreenIntent = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            canUseFullScreenIntent = nm != null && nm.canUseFullScreenIntent();
        }
        ret.put("canDrawOverlays", canDrawOverlays);
        ret.put("canUseFullScreenIntent", canUseFullScreenIntent);
        ret.put("liveUpdatesAllowed", LiveCourseController.canPostPromotedLiveUpdates(ctx));
        ret.put("dndAccessGranted", LiveCourseController.isDndAccessGranted(ctx));
        ret.put("ignoringBatteryOptimizations", power != null && power.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        boolean hideFromRecents = ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(MainActivity.KEY_HIDE_FROM_RECENTS, false);
        ret.put("hideFromRecents", hideFromRecents);
        int liveCount = LiveCourseController.countFutureLiveSessions(ctx);
        ret.put("liveSessionCount", liveCount);
        ret.put("scheduledCount", scheduledCount + liveCount + (LiveCourseController.isBedtimeEnabled(ctx) ? 1 : 0));
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("isXiaomiDevice", XiaomiFocusIslandHelper.isXiaomiDevice());
        ret.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        return ret;
    }
}
