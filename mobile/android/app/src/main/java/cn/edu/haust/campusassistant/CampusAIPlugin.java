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

import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "CampusAI")
public class CampusAIPlugin extends Plugin {
    private static final String ALIAS = "campus-ai-v1";
    private final ExecutorService workers = Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String, HttpsURLConnection> active = new ConcurrentHashMap<>();

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(ALIAS, Context.MODE_PRIVATE);
    }

    private synchronized SecretKey secret() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    static URI endpoint(String raw) {
        URI uri = URI.create(raw);
        String host = uri.getHost();
        if (!raw.matches("https://[a-z0-9.-]+(:[0-9]+)?/[a-zA-Z0-9_./~-]*chat/completions")
                || host == null || !host.matches(".*\\.[a-z]{2,}")
                || host.matches("(.+\\.)?(edu(\\.cn)?|chaoxing\\.com|17wanxiao\\.com|luoyangcampus\\.cn|qianze\\.top|xueyinonline\\.com|cxstar\\.com|local|localhost)")
                || host.matches("(.*[.-])?(haust|cas|sso|authserver|webvpn|passport2|vpn|jwgl)([.-].*)?")) {
            throw new IllegalArgumentException();
        }
        return uri;
    }

    private String profile(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[a-z0-9-]{1,64}")) throw new IllegalArgumentException();
        return id;
    }

    private byte[] binding(String id, URI url) {
        return (id + ":" + url).getBytes(StandardCharsets.UTF_8);
    }

    @PluginMethod public void save(PluginCall call) {
        try {
            String id = profile(call);
            URI url = endpoint(call.getString("url", ""));
            String key = call.getString("key", "");
            if (key.isEmpty() || key.contains("\r") || key.contains("\n")) throw new IllegalArgumentException();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, secret());
            cipher.updateAAD(binding(id, url));
            String blob = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(cipher.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!prefs().edit().putString(id, blob).commit()) throw new IllegalStateException();
            call.resolve();
        } catch (Exception e) { call.reject("AI key save failed"); }
    }

    @PluginMethod public void remove(PluginCall call) {
        try {
            if (!prefs().edit().remove(profile(call)).commit()) throw new IllegalStateException();
            call.resolve();
        } catch (Exception e) { call.reject("AI key removal failed"); }
    }

    @PluginMethod public void stop(PluginCall call) {
        HttpsURLConnection connection = active.remove(call.getString("id", ""));
        if (connection != null) connection.disconnect();
        call.resolve();
    }

    @PluginMethod public void start(PluginCall call) {
        try {
            String id = profile(call);
            URI url = endpoint(call.getString("url", ""));
            String body = call.getString("body", "");
            if (body.isEmpty() || body.length() > 128000) throw new IllegalArgumentException();
            HttpsURLConnection conn = (HttpsURLConnection) url.toURL().openConnection();
            if (active.putIfAbsent(id, conn) != null) throw new IllegalStateException();
            workers.execute(() -> stream(call, id, url, body, conn));
        } catch (Exception e) { call.reject("AI request rejected"); }
    }

    private void stream(PluginCall call, String id, URI url, String body, HttpsURLConnection conn) {
        try {
            String[] parts = prefs().getString(id, "").split(":");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            cipher.updateAAD(binding(id, url));
            String key = new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(90000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Authorization", "Bearer " + key);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            if (active.get(id) != conn) throw new IllegalStateException();
            try (OutputStream out = conn.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
            if (conn.getResponseCode() != 200) throw new IllegalStateException();
            try (InputStreamReader reader = new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)) {
                char[] buffer = new char[4096];
                int size = 0;
                int count;
                while ((count = reader.read(buffer)) != -1) {
                    size += count;
                    if (size > 2000000 || active.get(id) != conn) throw new IllegalStateException();
                    JSObject chunk = new JSObject();
                    chunk.put("id", id);
                    chunk.put("text", new String(buffer, 0, count));
                    notifyListeners("chunk", chunk);
                }
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("AI request failed");
        } finally {
            active.remove(id, conn);
            conn.disconnect();
        }
    }

    @Override protected void handleOnDestroy() {
        for (HttpsURLConnection connection : active.values()) connection.disconnect();
        active.clear();
        workers.shutdownNow();
    }
}
