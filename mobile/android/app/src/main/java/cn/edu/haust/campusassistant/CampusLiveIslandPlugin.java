package cn.edu.haust.campusassistant;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.time.Instant;

/**
 * Stage 3 原生 Capacitor 插件：
 * - 后台 15 分钟空闲提醒轮询（WorkManager）
 * - Android 16 充电灵动岛（Promoted Live Updates / ProgressStyle）与 Android 8–15 常驻进度通知降级
 */
@CapacitorPlugin(
        name = "CampusLiveIsland",
        permissions = {
                @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
        }
)
public class CampusLiveIslandPlugin extends Plugin {
    @Override
    public void load() {
        ChargeNotifyWorker.ensureAlertChannel(getContext());
        ChargeLiveIslandController.ensureChannel(getContext());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatus(getContext()));
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Context ctx = getContext();
        ChargeNotifyWorker.ensureAlertChannel(ctx);
        ChargeLiveIslandController.ensureChannel(ctx);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(buildStatus(ctx));
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        call.resolve(buildStatus(getContext()));
    }

    @PluginMethod
    public void setBackgroundPoll(PluginCall call) {
        Context ctx = getContext();
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        ChargeNotifyWorker.setPeriodicEnabled(ctx, enabled);
        call.resolve(buildStatus(ctx));
    }

    @PluginMethod
    public void runBackgroundPollNow(PluginCall call) {
        Context ctx = getContext();
        ChargeNotifyWorker.enqueueOneShot(ctx);
        JSObject ret = buildStatus(ctx);
        ret.put("queued", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startChargeLive(PluginCall call) {
        Context ctx = getContext();
        String provider = call.getString("provider", "");
        String stationName = call.getString("stationName", "");
        String displayName = call.getString("displayName", stationName);
        String stationId = call.getString("stationId", "");
        String connectorId = call.getString("connectorId", "");
        String status = call.getString("status", "CHARGING");
        Integer elapsedObj = call.getInt("elapsedMinutes");
        String chargingSince = call.getString("chargingSince");
        Double powerObj = call.getDouble("power");

        if (provider == null || provider.trim().isEmpty()
                || stationId == null || stationId.trim().isEmpty()
                || connectorId == null || connectorId.trim().isEmpty()) {
            call.reject("缺少充电插口标识");
            return;
        }
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            call.reject("系统通知权限未开启，无法展示充电灵动岛");
            return;
        }

        long now = System.currentTimeMillis();
        int baseElapsed = -1;
        if (elapsedObj != null && elapsedObj >= 0) {
            baseElapsed = elapsedObj;
        } else if (chargingSince != null && !chargingSince.trim().isEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                long started = Instant.parse(chargingSince.trim()).toEpochMilli();
                baseElapsed = (int) Math.max(0L, (now - started) / 60_000L);
            } catch (Exception ignored) {}
        }
        int powerW = powerObj != null && !Double.isNaN(powerObj) && powerObj >= 0
                ? (int) Math.round(powerObj)
                : -1;

        ChargeLiveIslandController.LiveTarget target = new ChargeLiveIslandController.LiveTarget(
                provider,
                stationName,
                displayName,
                stationId,
                connectorId,
                status,
                baseElapsed,
                now,
                now,
                powerW,
                now
        );
        boolean started = ChargeLiveIslandController.startOrUpdate(ctx, target);
        JSObject ret = buildStatus(ctx);
        ret.put("started", started);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopChargeLive(PluginCall call) {
        Context ctx = getContext();
        ChargeLiveIslandController.stop(ctx);
        call.resolve(buildStatus(ctx));
    }

    @PluginMethod
    public void openPromotedSettings(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        boolean opened = false;
        Intent[] candidates;
        if (Build.VERSION.SDK_INT >= 36) {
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
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        boolean opened = false;
        Intent[] candidates = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Intent[]{
                        new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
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
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    private JSObject buildStatus(Context ctx) {
        long now = System.currentTimeMillis();
        boolean notificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        boolean permissionGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED;
        ChargeLiveIslandController.LiveTarget target = ChargeLiveIslandController.loadTarget(ctx);

        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("notificationsEnabled", notificationsEnabled);
        ret.put("permissionGranted", permissionGranted);
        ret.put("promotedAllowed", ChargeLiveIslandController.canPostPromotedLiveUpdates(ctx));
        ret.put("backgroundPollEnabled", ChargeNotifyWorker.isPeriodicEnabled(ctx));
        ret.put("lastPollAt", ChargeNotifyWorker.getLastPollAt(ctx));
        ret.put("lastPollDelivered", ChargeNotifyWorker.getLastPollDelivered(ctx));
        ret.put("lastPollStatus", ChargeNotifyWorker.getLastPollStatus(ctx));
        ret.put("liveActive", target != null);
        if (target != null) {
            ret.put("liveTarget", target.toJsObject(now));
        }
        return ret;
    }
}
