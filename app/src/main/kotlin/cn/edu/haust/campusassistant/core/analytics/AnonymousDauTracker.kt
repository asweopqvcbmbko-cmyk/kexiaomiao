package cn.edu.haust.campusassistant.core.analytics

import android.content.Context
import android.content.SharedPreferences
import android.os.SystemClock
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.campusassistant.core.network.readResponse
import cn.edu.haust.campusassistant.core.network.recoverable
import java.time.LocalDate
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.Call
import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/** Only the fixed launch event. Never pass a page, account, free-form text or device identifier. */
object AnonymousDauTracker {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    @Volatile private var instance: DailyActiveReporter? = null

    private fun reporter(context: Context) = instance ?: synchronized(this) {
        instance ?: DailyActiveReporter(
            context.applicationContext.getSharedPreferences("haust_anonymous_dau_v1", Context.MODE_PRIVATE),
        ).also { instance = it }
    }

    fun isEnabled(context: Context) = reporter(context).isEnabled()

    fun setEnabled(context: Context, enabled: Boolean) {
        reporter(context).setEnabled(enabled)
        if (enabled) reportDailyActive(context)
    }

    fun reportDailyActive(context: Context, delayMs: Long = 0L) {
        if (BuildConfig.DEBUG) return
        val reporter = reporter(context)
        scope.launch {
            delay(delayMs)
            reporter.report()
        }
    }
}

internal class DailyActiveReporter(
    private val prefs: SharedPreferences,
    private val client: OkHttpClient = OkHttpClient(),
    private val day: () -> String = { LocalDate.now().toString() },
    private val elapsedMs: () -> Long = { SystemClock.elapsedRealtime() },
) {
    private companion object {
        const val KEY_ENABLED = "dau_enabled"
        const val KEY_LAST_DAY = "dau_last_day"
        const val RETRY_COOLDOWN_MS = 60_000L
    }

    private val transport by lazy {
        client.newBuilder()
            .cookieJar(CookieJar.NO_COOKIES)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .callTimeout(8, TimeUnit.SECONDS)
            .build()
    }
    private var pending: Call? = null
    private var lastAttemptMs: Long? = null

    init {
        // Older releases cached a server token and page names. Neither is used for daily counts.
        prefs.edit().remove("dau_cache_day").remove("dau_cache_token")
            .remove("dau_events_day").remove("dau_events_set").apply()
    }

    fun isEnabled() = prefs.getBoolean(KEY_ENABLED, true)

    @Synchronized
    fun setEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_ENABLED, enabled).apply()
        if (!enabled) {
            pending?.cancel()
            pending = null
            lastAttemptMs = null
        }
    }

    suspend fun report() {
        val today = day()
        val call = synchronized(this) {
            if (!isEnabled() || pending != null || prefs.getString(KEY_LAST_DAY, null) == today) return
            val now = elapsedMs()
            if (lastAttemptMs?.let { now - it < RETRY_COOLDOWN_MS } == true) return
            lastAttemptMs = now
            transport.newCall(launchRequest()).also { pending = it }
        }
        try {
            val accepted = recoverable { call.readResponse { it.isSuccessful } }.getOrDefault(false)
            synchronized(this) {
                if (accepted && pending === call && isEnabled()) {
                    prefs.edit().putString(KEY_LAST_DAY, today).apply()
                    lastAttemptMs = null
                }
            }
        } finally {
            synchronized(this) { if (pending === call) pending = null }
        }
    }

    private fun launchRequest(): Request {
        val payload = JSONObject().apply {
            put("website", "ff2f33c4-5a34-4789-b055-b695148e5eb8")
            put("hostname", "kexiaomiao.app")
            put("url", "/launch")
            put("title", "应用启动")
            put("name", "应用启动")
            put("tag", "v${BuildConfig.VERSION_NAME}")
        }
        val body = JSONObject().put("type", "event").put("payload", payload)
        return Request.Builder()
            .url("https://gateway.umami.is/api/send")
            .header("User-Agent", "Mozilla/5.0 (Linux; Android; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36")
            .post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
    }
}
