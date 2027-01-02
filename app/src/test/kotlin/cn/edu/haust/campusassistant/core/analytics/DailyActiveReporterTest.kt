package cn.edu.haust.campusassistant.core.analytics

import android.app.Application
import android.content.Context
import cn.edu.haust.campusassistant.BuildConfig
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class DailyActiveReporterTest {
    private val prefs = RuntimeEnvironment.getApplication()
        .getSharedPreferences("fixture_daily", Context.MODE_PRIVATE)
    private val requests = mutableListOf<Request>()
    private var day = "2027-01-02"
    private var elapsed = 0L
    private var status = 200

    private fun reporter(onSend: () -> Unit = {}): DailyActiveReporter {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            requests += chain.request()
            onSend()
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
                .code(status).message("Fixture").body("""{"cache":"FAKE_NEW_TOKEN"}""".toResponseBody())
                .build()
        }.build()
        return DailyActiveReporter(prefs, client, { day }, { elapsed })
    }

    @Test
    fun oneFixedLaunchEventPerDayEvenAfterRestart() = runBlocking {
        prefs.edit().putString("dau_cache_token", "FAKE_OLD_TOKEN")
            .putStringSet("dau_events_set", setOf("FAKE_PAGE")).commit()
        val first = reporter()
        assertTrue(first.isEnabled())
        first.report()
        first.report()
        reporter().report()
        val req = requests.single()
        assertEquals("https://gateway.umami.is/api/send", req.url.toString())
        assertEquals("POST", req.method)
        assertEquals(setOf("User-Agent"), req.headers.names())
        val json = JSONObject(Buffer().apply { req.body!!.writeTo(this) }.readUtf8())
        assertEquals(setOf("type", "payload"), json.keys().asSequence().toSet())
        assertEquals("event", json.getString("type"))
        val payload = json.getJSONObject("payload")
        assertEquals(setOf("website", "hostname", "url", "title", "name", "tag"), payload.keys().asSequence().toSet())
        assertEquals("/launch", payload.getString("url"))
        assertEquals("应用启动", payload.getString("name"))
        assertEquals("v${BuildConfig.VERSION_NAME}", payload.getString("tag"))
        assertEquals(setOf("dau_last_day"), prefs.all.keys)
        day = "2027-01-03"
        first.report()
        assertEquals(2, requests.size)
    }

    @Test
    fun honorsExistingOptOutAndDoesNotDoubleCountOnReenable() = runBlocking {
        prefs.edit().putBoolean("dau_enabled", false).commit()
        val reporter = reporter()
        reporter.report()
        assertTrue(requests.isEmpty())
        reporter.setEnabled(true)
        reporter.report()
        reporter.setEnabled(false)
        reporter.setEnabled(true)
        reporter.report()
        assertEquals(1, requests.size)
        reporter.setEnabled(false)
        day = "2027-01-03"
        reporter.report()
        assertEquals(1, requests.size)
    }

    @Test
    fun unsuccessfulRequestBacksOffWithoutCountingTheDay() = runBlocking {
        val reporter = reporter()
        status = 503
        reporter.report()
        status = 200
        elapsed = 59_999L
        reporter.report()
        assertEquals(1, requests.size)
        assertFalse(prefs.contains("dau_last_day"))
        elapsed++
        reporter.report()
        assertEquals(2, requests.size)
        assertEquals(day, prefs.getString("dau_last_day", null))
    }

    @Test
    fun concurrentLaunchAndOptOutDoNotSaveLateResponse() = runBlocking {
        val sending = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val reporter = reporter {
            sending.complete(Unit)
            runBlocking { release.await() }
        }
        val pending = launch { reporter.report() }
        try {
            kotlinx.coroutines.withTimeout(10_000L) { sending.await() }
            reporter.report()
            reporter.setEnabled(false)
        } finally {
            release.complete(Unit)
        }
        pending.join()
        assertEquals(1, requests.size)
        assertFalse(prefs.contains("dau_last_day"))
    }
}
