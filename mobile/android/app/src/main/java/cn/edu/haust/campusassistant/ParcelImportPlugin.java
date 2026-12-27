package cn.edu.haust.campusassistant;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.lang.ref.WeakReference;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "ParcelImport")
public final class ParcelImportPlugin extends Plugin {
    private static volatile WeakReference<ParcelImportPlugin> active = new WeakReference<>(null);
    private ParcelInbox inbox;

    @Override public void load() {
        inbox = new ParcelInbox(getContext());
        active = new WeakReference<>(this);
    }

    @Override protected void handleOnDestroy() {
        if (active.get() == this) active.clear();
    }

    @Override protected void handleOnResume() {
        maybeRequestRebind();
        changed();
    }

    private void maybeRequestRebind() {
        if (inbox == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        if (inbox.granted() && inbox.enabled() && !ParcelNotificationListener.connected) {
            try {
                NotificationListenerService.requestRebind(inbox.component());
            } catch (RuntimeException ignored) {
            }
        }
    }

    // 事件仅用于唤醒，数据经网页确认保存后再从队列中删除。
    static void changed() {
        ParcelImportPlugin plugin = active.get();
        if (plugin != null && plugin.getBridge() != null) {
            plugin.getBridge().execute(() -> {
                if (active.get() == plugin) plugin.notifyListeners("parcelChanged", new JSObject());
            });
        }
    }

    @PluginMethod public void snapshot(PluginCall call) {
        maybeRequestRebind();
        JSObject result = new JSObject();
        result.put("granted", inbox.granted());
        result.put("enabled", inbox.enabled());
        result.put("connected", ParcelNotificationListener.connected);
        result.put("pending", inbox.pending(null));
        call.resolve(result);
    }

    @PluginMethod public void acknowledge(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) seen.add(ids.optString(i));
        inbox.pending(seen);
        call.resolve();
    }

    @PluginMethod public void setEnabled(PluginCall call) {
        boolean next = call.getBoolean("enabled", false);
        inbox.setEnabled(next);
        if (next) maybeRequestRebind();
        call.resolve();
    }

    @PluginMethod public void openSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("请在系统设置中搜索「通知使用权」，选择河科汇。");
            return;
        }
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 30) {
                try {
                    Intent detail = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
                    detail.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, inbox.component().flattenToString());
                    activity.startActivity(detail);
                    call.resolve();
                    return;
                } catch (RuntimeException ignored) {
                    // 部分系统没有单应用授权页，继续尝试通知使用权列表。
                }
            }
            try {
                activity.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                call.resolve();
            } catch (RuntimeException ignored) {
                call.reject("请在系统设置中搜索「通知使用权」，选择河科汇。");
            }
        });
    }
}
