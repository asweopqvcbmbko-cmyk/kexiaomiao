package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HttpsURLConnection;

/**
 * Stage 3 充电空闲提醒后台轮询 Worker（WorkManager，15 分钟周期）。
 *
 * 安全与业务红线：
 * - 仅请求 https://charge.qianze.top/api/v1，禁止重定向，不携带任何教务 Cookie
 * - 使用 DeviceAuthPlugin 托管的 Android Keystore AES-GCM 匿名令牌
 * - 401/403 DEVICE_REVOKED 持久化吊销终态并自动停止后续后台轮询
 * - 无通知权限或投递失败时不 ACK，避免吞掉服务端事件
 * - 通知 ID 与前台 charge-notify-poller.ts 保持一致（2_000_000_000 + id % 100_000_000），天然去重且不与课程推送冲突
 */
public class ChargeNotifyWorker extends Worker {
    private static final String TAG = "ChargeNotifyWorker";
    static final String API_BASE = "https://charge.qianze.top/api/v1";
    static final String TRUSTED_HOST = "charge.qianze.top";

    static final String PREFS_NAME = "charge_stage3_prefs";
    static final String KEY_BG_POLL_ENABLED = "bg_poll_enabled";
    static final String KEY_LAST_POLL_AT = "last_poll_at";
    static final String KEY_LAST_POLL_DELIVERED = "last_poll_delivered";
    static final String KEY_LAST_POLL_STATUS = "last_poll_status";

    static final String UNIQUE_PERIODIC_WORK = "charge_idle_poll_15m";
    static final String CHANNEL_IDLE_ALERTS = "charge_idle_alerts";

    private static final int MAX_BATCH = 5;
    private static final int CHARGE_ID_BASE = 2_000_000_000;
    private static final int CHARGE_ID_MOD = 100_000_000;

    public ChargeNotifyWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static boolean isPeriodicEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_BG_POLL_ENABLED, false);
    }

    public static long getLastPollAt(Context ctx) {
        return prefs(ctx).getLong(KEY_LAST_POLL_AT, 0L);
    }

    public static int getLastPollDelivered(Context ctx) {
        return prefs(ctx).getInt(KEY_LAST_POLL_DELIVERED, 0);
    }

    public static String getLastPollStatus(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_POLL_STATUS, "");
    }

    public static void setPeriodicEnabled(Context ctx, boolean enabled) {
        Context appCtx = ctx.getApplicationContext();
        prefs(appCtx).edit().putBoolean(KEY_BG_POLL_ENABLED, enabled).apply();
        WorkManager wm = WorkManager.getInstance(appCtx);
        if (!enabled) {
            wm.cancelUniqueWork(UNIQUE_PERIODIC_WORK);
            return;
        }
        ensureAlertChannel(appCtx);
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                ChargeNotifyWorker.class,
                15, TimeUnit.MINUTES
        )
                .setConstraints(constraints)
                .addTag(UNIQUE_PERIODIC_WORK)
                .build();
        wm.enqueueUniquePeriodicWork(
                UNIQUE_PERIODIC_WORK,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
        );
    }

    public static void enqueueOneShot(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        ensureAlertChannel(appCtx);
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ChargeNotifyWorker.class)
                .setConstraints(constraints)
                .addTag("charge_idle_poll_once")
                .build();
        WorkManager.getInstance(appCtx).enqueue(req);
    }

    public static void ensureAlertChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_IDLE_ALERTS) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_IDLE_ALERTS,
                "充电桩空闲提醒",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("关注的充电楼栋或插口变为空闲时及时提醒");
        ch.enableVibration(true);
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }

    public static boolean postIdleAlert(Context ctx, int notificationId, String title, String body) {
        ensureAlertChannel(ctx);
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) return false;

        Intent launch = new Intent(ctx, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra(NativePushReceiver.EXTRA_ROUTE, "chargers");

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(ctx, notificationId, launch, piFlags);

        Notification notification = new NotificationCompat.Builder(ctx, CHANNEL_IDLE_ALERTS)
                .setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(BitmapFactory.decodeResource(ctx.getResources(), R.mipmap.ic_launcher))
                .setColor(0xFF34C759)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setContentIntent(contentIntent)
                .build();

        try {
            nm.notify(notificationId, notification);
            return true;
        } catch (SecurityException se) {
            Log.w(TAG, "postIdleAlert permission denied");
            return false;
        }
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        long now = System.currentTimeMillis();

        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            recordResult(ctx, now, 0, "no_permission");
            return Result.success();
        }

        String token = DeviceAuthPlugin.loadTokenForWorker(ctx);
        if (token == null) {
            recordResult(ctx, now, 0, "no_token");
            return Result.success();
        }
        if (DeviceAuthPlugin.TOKEN_REVOKED.equals(token)) {
            setPeriodicEnabled(ctx, false);
            recordResult(ctx, now, 0, "revoked");
            return Result.success();
        }

        try {
            HttpRes pending = requestJson("GET", API_BASE + "/notify/pending", token, null);
            if (pending.status == 401 || pending.status == 403) {
                String code = extractErrorCode(pending.body);
                if ("DEVICE_REVOKED".equals(code)) {
                    DeviceAuthPlugin.markRevokedFromWorker(ctx);
                    setPeriodicEnabled(ctx, false);
                    recordResult(ctx, now, 0, "revoked");
                } else {
                    recordResult(ctx, now, 0, "auth_error");
                }
                return Result.success();
            }
            if (pending.status == 429 || pending.status >= 500) {
                recordResult(ctx, now, 0, "retry_" + pending.status);
                return Result.retry();
            }
            if (pending.status < 200 || pending.status >= 300) {
                recordResult(ctx, now, 0, "http_" + pending.status);
                return Result.success();
            }

            JSONObject json = new JSONObject(pending.body == null || pending.body.isEmpty() ? "{}" : pending.body);
            JSONArray items = json.optJSONArray("items");
            if (items == null || items.length() == 0) {
                recordResult(ctx, now, 0, "ok");
                return Result.success();
            }

            Map<Integer, JSONObject> batchByNotifyId = new LinkedHashMap<>();
            for (int i = 0; i < items.length() && batchByNotifyId.size() < MAX_BATCH; i++) {
                JSONObject ev = items.optJSONObject(i);
                if (ev == null) continue;
                long eventId = ev.optLong("id", -1L);
                if (eventId <= 0L) continue;
                int notifyId = CHARGE_ID_BASE + (int) (eventId % CHARGE_ID_MOD);
                if (!batchByNotifyId.containsKey(notifyId)) {
                    batchByNotifyId.put(notifyId, ev);
                }
            }

            List<Long> deliveredIds = new ArrayList<>();
            for (Map.Entry<Integer, JSONObject> entry : batchByNotifyId.entrySet()) {
                int notifyId = entry.getKey();
                JSONObject ev = entry.getValue();
                long eventId = ev.optLong("id", -1L);
                String title = ev.optString("title", "").trim();
                String body = ev.optString("body", "").trim();
                String stationName = ev.optString("stationName", "").trim();
                String connectorId = ev.isNull("connectorId") ? "" : ev.optString("connectorId", "").trim();

                if (title.isEmpty()) title = "有插口空出来了";
                if (body.isEmpty()) {
                    body = (stationName.isEmpty() ? "充电桩" : stationName)
                            + (connectorId.isEmpty() ? "" : " " + connectorId + " 号口")
                            + " 现在空闲";
                }
                if (postIdleAlert(ctx, notifyId, title, body)) {
                    deliveredIds.add(eventId);
                }
            }

            if (!deliveredIds.isEmpty()) {
                JSONArray ackIds = new JSONArray();
                for (Long id : deliveredIds) ackIds.put(id);
                JSONObject ackPayload = new JSONObject();
                ackPayload.put("ids", ackIds);
                HttpRes ack = requestJson("POST", API_BASE + "/notify/pending/ack", token, ackPayload.toString());
                if (ack.status < 200 || ack.status >= 300) {
                    Log.w(TAG, "ack returned HTTP " + ack.status);
                }
            }

            recordResult(ctx, now, deliveredIds.size(), "ok");
            return Result.success();
        } catch (Exception e) {
            Log.w(TAG, "background poll failed: " + e.getClass().getSimpleName());
            recordResult(ctx, now, 0, "network_retry");
            return Result.retry();
        }
    }

    private static void recordResult(Context ctx, long atMs, int delivered, String status) {
        prefs(ctx).edit()
                .putLong(KEY_LAST_POLL_AT, atMs)
                .putInt(KEY_LAST_POLL_DELIVERED, delivered)
                .putString(KEY_LAST_POLL_STATUS, status)
                .apply();
    }

    static String extractErrorCode(String body) {
        if (body == null || body.isEmpty()) return "";
        try {
            return new JSONObject(body).optString("code", "");
        } catch (Exception ignored) {
            return "";
        }
    }

    static final class HttpRes {
        final int status;
        final String body;
        HttpRes(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    static HttpRes requestJson(String method, String urlString, String bearerToken, String jsonBody) throws Exception {
        URL url = new URL(urlString);
        if (!"https".equalsIgnoreCase(url.getProtocol()) || !TRUSTED_HOST.equalsIgnoreCase(url.getHost())) {
            throw new SecurityException("Untrusted charge backend host");
        }
        HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
        try {
            conn.setRequestMethod(method);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(8_000);
            conn.setReadTimeout(10_000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
            conn.setRequestProperty("User-Agent", "KeXiaoMiao/0.3.4 (Android)");
            conn.setRequestProperty("X-Client-Source", "kexiaomiao-android");
            conn.setRequestProperty("X-Poll", "1");
            if (jsonBody != null) {
                byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            if (stream != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }
            }
            return new HttpRes(status, sb.toString());
        } finally {
            conn.disconnect();
        }
    }
}
