package cn.edu.haust.campusassistant;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Set;
import java.util.UUID;

/** 系统可单独启动通知服务。网页尚未启动时，暂存最多 60 条待导入记录。 */
final class ParcelInbox {
    private static final long TTL = 48L * 60 * 60 * 1000;
    private static final int LIMIT = 60;
    private final SharedPreferences prefs;
    private final Context context;

    ParcelInbox(Context context) {
        this.context = context.getApplicationContext();
        prefs = this.context.getSharedPreferences("parcel_inbox_v1", Context.MODE_PRIVATE);
    }

    ComponentName component() {
        return new ComponentName(context, ParcelNotificationListener.class);
    }

    boolean granted() {
        if (Build.VERSION.SDK_INT >= 27) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            return manager != null && manager.isNotificationListenerAccessGranted(component());
        }
        return NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.getPackageName());
    }

    boolean enabled() {
        return prefs.getBoolean("enabled", false);
    }

    void setEnabled(boolean value) {
        synchronized (ParcelInbox.class) {
            if (value) prefs.edit().putBoolean("enabled", true).apply();
            else prefs.edit().clear().apply();
        }
    }

    private JSONArray read(long now, Set<String> acknowledged) {
        JSONArray pending = new JSONArray();
        try {
            JSONArray rows = new JSONArray(prefs.getString("pending", "[]"));
            for (int i = 0; i < rows.length() && pending.length() < LIMIT; i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null || now - row.optLong("time") >= TTL) continue;
                if (acknowledged == null || !acknowledged.contains(row.optString("id"))) pending.put(row);
            }
        } catch (JSONException ignored) {
            // 损坏的本地队列不能阻塞后续通知。
        }
        return pending;
    }

    private void save(JSONArray rows) {
        if (rows.length() == 0) prefs.edit().remove("pending").apply();
        else prefs.edit().putString("pending", rows.toString()).apply();
    }

    JSONArray pending(Set<String> acknowledged) {
        synchronized (ParcelInbox.class) {
            if (!enabled() || !granted()) {
                if (prefs.contains("pending")) prefs.edit().remove("pending").apply();
                return new JSONArray();
            }
            JSONArray rows = read(System.currentTimeMillis(), acknowledged);
            if (acknowledged != null || rows.length() == 0 || !rows.toString().equals(prefs.getString("pending", "[]"))) {
                save(rows);
            }
            return rows;
        }
    }

    boolean enqueue(String source, Set<String> codes, String station) {
        synchronized (ParcelInbox.class) {
            if (!enabled() || !granted()) return false;
            long now = System.currentTimeMillis();
            JSONArray rows = read(now, null);
            boolean changed = false;
            for (String code : codes) {
                boolean duplicate = false;
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject row = rows.optJSONObject(i);
                    if (code.equals(row.optString("code")) && station.equals(row.optString("station"))) {
                        duplicate = true;
                        break;
                    }
                }
                if (duplicate) continue;
                try {
                    rows.put(new JSONObject().put("id", UUID.randomUUID().toString())
                            .put("source", source).put("code", code).put("station", station).put("time", now));
                } catch (JSONException ignored) {
                    continue;
                }
                if (rows.length() > LIMIT) rows.remove(0);
                changed = true;
            }
            if (changed) save(rows);
            return changed;
        }
    }
}
