package cn.edu.haust.campusassistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

/**
 * 接收充电灵动岛通知栏动作按钮（立即刷新 / 关闭实况）。
 * exported="false"，仅由本应用通知 PendingIntent 触发。
 */
public class ChargeLiveActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ChargeLiveIslandController.ACTION_STOP_LIVE.equals(action)) {
            ChargeLiveIslandController.stop(context.getApplicationContext());
        } else if (ChargeLiveIslandController.ACTION_REFRESH_LIVE.equals(action)) {
            ChargeLiveIslandController.LiveTarget current = ChargeLiveIslandController.loadTarget(context);
            if (current == null) {
                ChargeLiveIslandController.stop(context.getApplicationContext());
                return;
            }
            Intent svc = new Intent(context, ChargeLiveIslandService.class)
                    .setAction(ChargeLiveIslandService.ACTION_REFRESH);
            try {
                ContextCompat.startForegroundService(context.getApplicationContext(), svc);
            } catch (Exception ignored) {}
        }
    }
}
