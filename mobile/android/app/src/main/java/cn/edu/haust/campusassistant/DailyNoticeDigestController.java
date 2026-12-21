package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 每日定时校园通知午报（默认 12:00）：
 * 唤醒后在后台线程抓取全校通知、校园新闻、教务处与订阅学院最新列表，
 * 筛出过去 24 小时内（昨日/今日）且未推送过的新通知，汇总为一条原生通知。
 */
public final class DailyNoticeDigestController {
    private static final String TAG = "DailyNoticeDigest";

    public static final String ACTION_DAILY_NOTICE_DIGEST = "cn.edu.haust.campusassistant.ACTION_DAILY_NOTICE_DIGEST";
    private static final int DIGEST_ALARM_REQ = 20260920;
    private static final int DIGEST_NOTIF_ID = 20260921;

    private static final String KEY_ENABLED = "notice_digest_enabled";
    private static final String KEY_TIME = "notice_digest_time";
    private static final String KEY_COLLEGES = "notice_digest_colleges_json";
    private static final String KEY_FALLBACK_NOTICES = "notice_digest_fallback_json";
    private static final String KEY_PUSHED_KEYS = "notice_digest_pushed_keys_json";

    private static final String UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

    private static final Pattern JWC_LI_RE = Pattern.compile("<li[^>]*>([\\s\\S]*?)</li>", Pattern.CASE_INSENSITIVE);
    private static final Pattern JWC_LINK_RE = Pattern.compile("href=[\"']([^\"']*wbnewsid=(\\d+)[^\"']*)[\"'][^>]*>([\\s\\S]*?)</a>", Pattern.CASE_INSENSITIVE);
    private static final Pattern CN_DATE_RE = Pattern.compile("(20\\d\\d)\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
    private static final Pattern ISO_DATE_RE = Pattern.compile("(20\\d\\d)[-/.](\\d{1,2})[-/.](\\d{1,2})");
    private static final Pattern COLLEGE_LINK_RE = Pattern.compile(
            "<a[^>]+href=[\"']([^\"']*(?:/info/\\d+/(\\d+)\\.htm|wbnewsid=(\\d+))[^\"']*)[\"'][^>]*>([\\s\\S]*?)</a>",
            Pattern.CASE_INSENSITIVE
    );

    private DailyNoticeDigestController() {}

    public static final class DigestItem {
        public final String key;
        public final String sourceName;
        public final String title;
        public final String date;

        public DigestItem(String key, String sourceName, String title, String date) {
            this.key = key;
            this.sourceName = sourceName;
            this.title = title;
            this.date = date;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveConfig(Context ctx, boolean enabled, String timeHm, JSONArray colleges, JSONArray fallbackNotices) {
        String safeTime = (timeHm != null && timeHm.matches("\\d{2}:\\d{2}")) ? timeHm : "12:00";
        SharedPreferences.Editor editor = prefs(ctx).edit()
                .putBoolean(KEY_ENABLED, enabled)
                .putString(KEY_TIME, safeTime);
        if (colleges != null) editor.putString(KEY_COLLEGES, colleges.toString());
        if (fallbackNotices != null) editor.putString(KEY_FALLBACK_NOTICES, fallbackNotices.toString());
        editor.apply();
        scheduleNext(ctx);
    }

    public static void clearAll(Context ctx) {
        prefs(ctx).edit()
                .putBoolean(KEY_ENABLED, false)
                .remove(KEY_FALLBACK_NOTICES)
                .remove(KEY_PUSHED_KEYS)
                .apply();
        cancelAlarm(ctx);
    }

    public static void scheduleNext(Context ctx) {
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean(KEY_ENABLED, false)) {
            cancelAlarm(ctx);
            return;
        }
        String hm = p.getString(KEY_TIME, "12:00");
        int hour = 12;
        int minute = 0;
        try {
            String[] parts = hm.split(":");
            hour = Math.max(0, Math.min(23, Integer.parseInt(parts[0])));
            minute = Math.max(0, Math.min(59, Integer.parseInt(parts[1])));
        } catch (Exception ignored) {}

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 10_000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_DAILY_NOTICE_DIGEST);
        PendingIntent pi = PendingIntent.getBroadcast(
                ctx, DIGEST_ALARM_REQ, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NativePushReceiver.scheduleSingleAlarm(ctx, am, cal.getTimeInMillis(), pi, NativePushReceiver.canUseExactAlarms(ctx), true);
    }

    private static void cancelAlarm(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_DAILY_NOTICE_DIGEST);
        PendingIntent pi = PendingIntent.getBroadcast(
                ctx, DIGEST_ALARM_REQ, intent, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    /** 在后台线程执行抓取、筛选过去 24h 新通知并发送原生通知；isManualTest=true 时即使无新通知也发预览 */
    public static int runDigestSync(Context ctx, boolean isManualTest) {
        try {
            Map<String, DigestItem> collected = new LinkedHashMap<>();

            // 1. i 科大 portal-api（全校通知 + 校园新闻）
            fetchPortalColumn(collected, "remote-1120073", "school", "全校通知");
            fetchPortalColumn(collected, "remote-1120074", "news", "校园新闻");

            // 2. 教务处（直连优先，失败回退 WebVPN）
            if (!fetchJwcList(collected, "https://jwc.haust.edu.cn/tzgg.htm", false)) {
                fetchJwcList(collected, "https://jwc-haust-edu-cn-s.haust.edu.cn/tzgg.htm", true);
            }

            // 3. 已订阅学院官网（公网直连）
            fetchSubscribedColleges(ctx, collected);

            // 4. 合并本地最近缓存作为离线/过期兜底
            mergeFallbackCache(ctx, collected);

            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Calendar cal = Calendar.getInstance();
            String today = fmt.format(cal.getTime());
            cal.add(Calendar.DAY_OF_YEAR, -1);
            String yesterday = fmt.format(cal.getTime());

            Set<String> pushed = readPushedKeys(ctx);
            List<DigestItem> fresh24h = new ArrayList<>();
            List<DigestItem> any24h = new ArrayList<>();

            for (DigestItem item : collected.values()) {
                if (today.equals(item.date) || yesterday.equals(item.date)) {
                    any24h.add(item);
                    if (!pushed.contains(item.key)) {
                        fresh24h.add(item);
                    }
                }
            }

            List<DigestItem> target = !fresh24h.isEmpty()
                    ? fresh24h
                    : (isManualTest ? (!any24h.isEmpty() ? any24h : new ArrayList<>(collected.values())) : new ArrayList<>());

            if (target.isEmpty()) {
                if (isManualTest) {
                    NativePushReceiver.showNotification(
                            ctx,
                            DIGEST_NOTIF_ID,
                            NativePushReceiver.CHANNEL_DIGEST,
                            "校园通知午报测试",
                            "过去 24 小时暂无新发布通知；有新通知时将在每日定时汇总推送。",
                            "notices"
                    );
                }
                return 0;
            }

            int showCount = Math.min(target.size(), 5);
            StringBuilder body = new StringBuilder();
            for (int i = 0; i < showCount; i++) {
                DigestItem it = target.get(i);
                if (i > 0) body.append('\n');
                body.append("· [").append(it.sourceName).append("] ").append(it.title);
            }
            if (target.size() > showCount) {
                body.append("\n… 等共 ").append(target.size()).append(" 条新通知，点击查看全部");
            }

            String title = isManualTest && fresh24h.isEmpty()
                    ? "校园通知午报（预览最近 " + showCount + " 条）"
                    : "校园通知午报 · 过去24h新增 " + target.size() + " 条";

            NativePushReceiver.showNotification(
                    ctx,
                    DIGEST_NOTIF_ID,
                    NativePushReceiver.CHANNEL_DIGEST,
                    title,
                    body.toString(),
                    "notices"
            );

            if (!isManualTest) {
                for (DigestItem it : fresh24h) pushed.add(it.key);
                savePushedKeys(ctx, pushed);
            }
            return target.size();
        } catch (Exception e) {
            Log.w(TAG, "runDigestSync failed: " + e.getMessage());
            return 0;
        } finally {
            if (!isManualTest) scheduleNext(ctx);
        }
    }

    private static void fetchPortalColumn(Map<String, DigestItem> out, String colId, String tag, String sourceName) {
        String base = "https://i-haust-edu-cn-s.haust.edu.cn";
        String cookie = "";
        try {
            cookie = CookieManager.getInstance().getCookie(base + "/");
        } catch (Exception ignored) {}
        if (cookie == null || cookie.trim().isEmpty()) return;

        String url = base + "/portal-api/v3/cms/content/getColumncontents?kw=&columnId=" + colId
                + "&pageNo=1&pageSize=15&loadContent=false&loadPicContents=true&sf_request_type=ajax";
        String resp = httpGet(url, cookie, base + "/main.html#/NewsCenter");
        if (resp == null || !resp.trim().startsWith("{")) return;
        try {
            JSONObject root = new JSONObject(resp);
            JSONObject data = root.optJSONObject("data");
            JSONArray arr = data != null ? data.optJSONArray("allContents") : null;
            if (arr == null) return;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject row = arr.optJSONObject(i);
                if (row == null) continue;
                String id = row.optString("id", "").trim();
                String title = cleanText(row.optString("title", ""));
                String rawDate = row.optString("releaseStartTime", row.optString("createTime", ""));
                String date = normalizeDate(rawDate);
                if (id.isEmpty() || title.isEmpty()) continue;
                String key = tag + ":" + id;
                if (!out.containsKey(key)) out.put(key, new DigestItem(key, sourceName, title, date));
            }
        } catch (Exception ignored) {}
    }

    private static boolean fetchJwcList(Map<String, DigestItem> out, String url, boolean useCookie) {
        String cookie = "";
        if (useCookie) {
            try { cookie = CookieManager.getInstance().getCookie(url); } catch (Exception ignored) {}
            if (cookie == null || cookie.trim().isEmpty()) return false;
        }
        String html = httpGet(url, cookie, url);
        if (html == null || html.isEmpty()) return false;
        int added = 0;
        Matcher liM = JWC_LI_RE.matcher(html);
        while (liM.find()) {
            String block = liM.group(1);
            if (block == null || !block.contains("wbnewsid=")) continue;
            Matcher linkM = JWC_LINK_RE.matcher(block);
            if (!linkM.find()) continue;
            String id = linkM.group(2);
            String title = cleanText(stripHtml(linkM.group(3)));
            if (id == null || title.length() < 4) continue;
            String date = extractDateFromText(block);
            String key = "jwc:" + id;
            if (!out.containsKey(key)) {
                out.put(key, new DigestItem(key, "教务处", title, date));
                added++;
            }
        }
        return added > 0;
    }

    private static void fetchSubscribedColleges(Context ctx, Map<String, DigestItem> out) {
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_COLLEGES, "[]"));
            int limit = Math.min(arr.length(), 4);
            for (int i = 0; i < limit; i++) {
                JSONObject col = arr.optJSONObject(i);
                if (col == null) continue;
                String id = col.optString("id", "").trim();
                String name = col.optString("shortName", "学院通知").trim();
                String listUrl = col.optString("listUrl", "").trim();
                if (id.isEmpty() || !isTrustedHaustHttpsUrl(listUrl)) continue;
                String html = httpGet(listUrl, "", listUrl);
                if (html == null || html.isEmpty()) continue;
                Matcher m = COLLEGE_LINK_RE.matcher(html);
                int count = 0;
                while (m.find() && count < 15) {
                    String artId = m.group(2) != null ? m.group(2) : m.group(3);
                    String title = cleanText(stripHtml(m.group(4)));
                    if (artId == null || title.length() < 5) continue;
                    int endPos = Math.min(html.length(), m.end() + 180);
                    int startPos = Math.max(0, m.start() - 80);
                    String date = extractDateFromText(html.substring(startPos, endPos));
                    String key = id + ":" + artId;
                    if (!out.containsKey(key)) {
                        out.put(key, new DigestItem(key, name, title, date));
                        count++;
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private static void mergeFallbackCache(Context ctx, Map<String, DigestItem> out) {
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_FALLBACK_NOTICES, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject row = arr.optJSONObject(i);
                if (row == null) continue;
                String key = row.optString("key", "").trim();
                String sourceName = row.optString("sourceName", "校园通知").trim();
                String title = cleanText(row.optString("title", ""));
                String date = normalizeDate(row.optString("date", ""));
                if (key.isEmpty() || title.isEmpty() || out.containsKey(key)) continue;
                out.put(key, new DigestItem(key, sourceName, title, date));
            }
        } catch (Exception ignored) {}
    }

    private static boolean isTrustedHaustHttpsUrl(String urlStr) {
        if (urlStr == null || urlStr.isEmpty()) return false;
        try {
            URL parsed = new URL(urlStr);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) return false;
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.ROOT);
            return "haust.edu.cn".equals(host) || host.endsWith(".haust.edu.cn");
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String httpGet(String urlStr, String cookie, String referer) {
        String currentUrl = urlStr;
        for (int hops = 0; hops < 4; hops++) {
            if (!isTrustedHaustHttpsUrl(currentUrl)) return null;
            HttpURLConnection conn = null;
            try {
                URL target = new URL(currentUrl);
                conn = (HttpURLConnection) target.openConnection();
                conn.setRequestMethod("GET");
                // 禁止自动跟随跨站重定向，防止向非校内域名泄露 Cookie
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(6_000);
                conn.setReadTimeout(7_000);
                conn.setRequestProperty("User-Agent", UA);
                if (cookie != null && !cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
                if (referer != null && !referer.isEmpty()) conn.setRequestProperty("Referer", referer);
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null || loc.trim().isEmpty()) return null;
                    URL resolved = new URL(target, loc.trim());
                    currentUrl = resolved.toString();
                    if (!isTrustedHaustHttpsUrl(currentUrl)) return null;
                    continue;
                }
                if (code < 200 || code >= 300) return null;
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[4096];
                    int n;
                    int total = 0;
                    while ((n = in.read(buf)) != -1 && total < 512 * 1024) {
                        out.write(buf, 0, n);
                        total += n;
                    }
                    return out.toString(StandardCharsets.UTF_8.name());
                }
            } catch (Exception ignored) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return null;
    }

    private static String stripHtml(String raw) {
        return raw == null ? "" : raw.replaceAll("<[^>]+>", " ").replace("&nbsp;", " ").replace("&amp;", "&");
    }

    private static String cleanText(String raw) {
        return raw == null ? "" : raw.replaceAll("\\s+", " ").trim();
    }

    private static String normalizeDate(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String extracted = extractDateFromText(raw);
        return extracted.isEmpty() ? raw.substring(0, Math.min(10, raw.length())) : extracted;
    }

    private static String extractDateFromText(String text) {
        if (text == null) return "";
        Matcher cn = CN_DATE_RE.matcher(text);
        if (cn.find()) {
            return String.format(Locale.US, "%s-%02d-%02d", cn.group(1), Integer.parseInt(cn.group(2)), Integer.parseInt(cn.group(3)));
        }
        Matcher iso = ISO_DATE_RE.matcher(text);
        if (iso.find()) {
            return String.format(Locale.US, "%s-%02d-%02d", iso.group(1), Integer.parseInt(iso.group(2)), Integer.parseInt(iso.group(3)));
        }
        return "";
    }

    private static Set<String> readPushedKeys(Context ctx) {
        Set<String> set = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_PUSHED_KEYS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) set.add(k);
            }
        } catch (Exception ignored) {}
        return set;
    }

    private static void savePushedKeys(Context ctx, Set<String> keys) {
        List<String> list = new ArrayList<>(keys);
        if (list.size() > 200) list = list.subList(list.size() - 200, list.size());
        JSONArray arr = new JSONArray();
        for (String k : list) arr.put(k);
        prefs(ctx).edit().putString(KEY_PUSHED_KEYS, arr.toString()).apply();
    }
}
