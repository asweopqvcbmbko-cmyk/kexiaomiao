package cn.edu.haust.campusassistant;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.ProviderException;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 充电后端匿名设备凭证（cc_dev_...）的安全存储。
 *
 * 与 SchoolCredentialsPlugin 刻意分开：
 * - 独立的 Keystore 别名和 SharedPreferences 文件，互不覆盖 clear()
 * - AES-256-GCM 包裹后落盘，IV 与密文一起保存
 * - 仅用于 charge.qianze.top 的凭证，不混入教务/学习通凭据
 */
@CapacitorPlugin(name = "DeviceAuth")
public class DeviceAuthPlugin extends Plugin {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "top.qianze.campus.kxm.device-auth.v1";
    private static final String PREFS = "campus_device_auth";
    private static final String KEY_DATA = "data";
    private static final String KEY_IV = "iv";
    static final String DEFAULT_SLOT = "haust.charge.device.v1";
    static final String TOKEN_REVOKED = "__REVOKED__";
    private static final Object AUTH_LOCK = new Object();

    private static SharedPreferences preferences(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }

    private static SecretKey existingKey() throws Exception {
        KeyStore store = keyStore();
        return (SecretKey) store.getKey(KEY_ALIAS, null);
    }

    private static SecretKey getOrCreateKey(boolean reset) throws Exception {
        KeyStore store = keyStore();
        if (reset) {
            try {
                store.deleteEntry(KEY_ALIAS);
            } catch (Exception ignored) {}
        } else {
            SecretKey key = (SecretKey) store.getKey(KEY_ALIAS, null);
            if (key != null) return key;
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build());
        return generator.generateKey();
    }

    static boolean saveRawValue(Context ctx, String slotKey, String value) throws Exception {
        if (slotKey == null || slotKey.trim().isEmpty()) {
            throw new IllegalArgumentException("slotKey required");
        }
        synchronized (AUTH_LOCK) {
            byte[] plainBytes = value.getBytes(StandardCharsets.UTF_8);
            Cipher cipher;
            byte[] encrypted;
            try {
                cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey(false));
                encrypted = cipher.doFinal(plainBytes);
            } catch (GeneralSecurityException | ProviderException brokenKey) {
                preferences(ctx).edit().clear().commit();
                cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey(true));
                encrypted = cipher.doFinal(plainBytes);
            }
            return preferences(ctx).edit()
                    .putString(KEY_DATA, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                    .putString(KEY_IV, Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                    .putString("slot", slotKey)
                    .commit();
        }
    }

    static String loadRawValue(Context ctx, String slotKey) {
        if (slotKey == null || slotKey.trim().isEmpty()) return null;
        synchronized (AUTH_LOCK) {
            SharedPreferences prefs = preferences(ctx);
            try {
                String data = prefs.getString(KEY_DATA, null);
                String iv = prefs.getString(KEY_IV, null);
                String slot = prefs.getString("slot", null);
                if (data == null || iv == null || slot == null || !slotKey.equals(slot)) {
                    return null;
                }
                SecretKey key = existingKey();
                if (key == null) {
                    prefs.edit().clear().commit();
                    return null;
                }
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
                byte[] plain = cipher.doFinal(Base64.decode(data, Base64.NO_WRAP));
                return new String(plain, StandardCharsets.UTF_8);
            } catch (GeneralSecurityException | IllegalArgumentException | ProviderException e) {
                prefs.edit().clear().commit();
                return null;
            } catch (Exception e) {
                return null;
            }
        }
    }

    /**
     * 供 Stage 3 后台 WorkManager 与灵动岛服务只读获取匿名设备令牌（仅发往 charge.qianze.top）。
     * - 已吊销终态返回 TOKEN_REVOKED
     * - 未激活或格式异常返回 null
     */
    static String loadTokenForWorker(Context ctx) {
        if (ctx == null) return null;
        String raw = loadRawValue(ctx, DEFAULT_SLOT);
        if (raw == null || raw.isEmpty()) return null;
        try {
            JSONObject obj = new JSONObject(raw);
            if (obj.optBoolean("revoked", false)) return TOKEN_REVOKED;
            String token = obj.optString("token", "");
            if (token.startsWith("cc_dev_") && token.length() == 50) return token;
            return null;
        } catch (Exception e) {
            return null;
        }
    }

    /** 后台轮询收到 401/403 DEVICE_REVOKED 时持久化吊销终态，与前端共享状态。 */
    static boolean markRevokedFromWorker(Context ctx) {
        if (ctx == null) return false;
        try {
            return saveRawValue(ctx, DEFAULT_SLOT, "{\"revoked\":true}");
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.isEmpty() || value == null) {
            call.reject("缺少 key 或 value");
            return;
        }
        try {
            boolean saved = saveRawValue(getContext(), key, value);
            if (!saved) throw new GeneralSecurityException("write failed");
            call.resolve();
        } catch (Exception e) {
            call.reject("设备凭证保存失败");
        }
    }

    @PluginMethod
    public void load(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.trim().isEmpty()) {
            call.reject("缺少 key");
            return;
        }
        JSObject result = new JSObject();
        String plain = loadRawValue(getContext(), key);
        if (plain != null) {
            result.put("value", plain);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        synchronized (AUTH_LOCK) {
            try {
                boolean cleared = preferences(getContext()).edit().clear().commit();
                if (!cleared) throw new GeneralSecurityException("clear failed");
                try {
                    keyStore().deleteEntry(KEY_ALIAS);
                } catch (Exception ignored) {
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("设备凭证清除失败");
            }
        }
    }
}
