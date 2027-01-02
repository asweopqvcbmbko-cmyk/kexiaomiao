package cn.edu.haust.campusassistant.core.network

import java.io.ByteArrayOutputStream
import java.io.IOException
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Test

class CampusDownloadsTest {
    private val requests = mutableListOf<Request>()
    private val cookieLookups = mutableListOf<String>()
    private val host = "https://tzcs.haust.edu.cn"
    private val ref = "$host/Home/Index?ticket=FAKE_TICKET#FAKE_SECRET"

    private fun fixture(vararg redirects: String): CampusDownloads {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            val location = redirects.getOrNull(requests.size)
            requests += request
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
                .code(if (location == null) 200 else 302)
                .apply { if (location != null) header("Location", location) }
                .message("Fixture").body("ok".toResponseBody()).build()
        }.build()
        return CampusDownloads(client) { url ->
            cookieLookups += url
            if (url.endsWith("/no-session")) null else "sid=FAKE_" + cookieLookups.size
        }
    }

    private suspend fun CampusDownloads.fetch(target: String, requireCookie: Boolean = false) =
        read(target, ref, 1000, 1000, requireCookie) { it.body?.string() }

    @Test
    fun sameOriginRedirectResolvesFreshCookiesAndDropsRefererQuery() = runBlocking {
        assertEquals("ok", fixture("/score").fetch("$host/start", true))
        assertEquals(listOf("$host/start", "$host/score"), cookieLookups)
        assertEquals(listOf("sid=FAKE_1", "sid=FAKE_2"), requests.map { it.header("Cookie") })
        assertTrue(requests.all { it.header("Referer") == "$host/Home/Index" })
    }

    @Test
    fun rejectsCrossHostDowngradeAndUserInfoWithoutSecondRequest() = runBlocking {
        for (target in listOf(
            "https://public.example.invalid/external", "//other.haust.edu.cn/",
            "http://tzcs.haust.edu.cn/insecure", "$host:8443/port", "https://user@tzcs.haust.edu.cn/",
        )) {
            requests.clear()
            cookieLookups.clear()
            val outcome = runCatching { fixture(target).fetch("$host/start", true) }
            assertTrue(outcome.exceptionOrNull() is IOException)
            assertEquals(1, requests.size)
            assertEquals(listOf("$host/start"), cookieLookups)
        }
    }

    @Test
    fun externalResourcesNeverReadOrSendWebViewState() = runBlocking {
        val url = "https://tzcs.haust.edu.cn.example.invalid/image"
        assertEquals("ok", fixture().fetch(url))
        val req = requests.single()
        assertNull(req.header("Cookie"))
        assertNull(req.header("Referer"))
        assertNull(req.header("Authorization"))
        assertTrue(cookieLookups.isEmpty())
        assertTrue(runCatching { fixture().fetch(url, true) }.exceptionOrNull() is CampusCookieUnavailable)
        assertTrue(runCatching { fixture().fetch("$host/no-session", true) }.exceptionOrNull() is CampusCookieUnavailable)
        assertEquals(1, requests.size)
    }

    @Test
    fun refusesRedirectLoopsAndNonHttpsExternalUrls() = runBlocking {
        assertTrue(runCatching { fixture().fetch("http://example.invalid/a") }.isFailure)
        assertTrue(runCatching { fixture().fetch("file:///local") }.isFailure)
        assertTrue(requests.isEmpty())
        assertTrue(runCatching { fixture(*Array(6) { "/loop" }).fetch("$host/start") }.isFailure)
        assertEquals(5, requests.size)
    }

    @Test
    fun onlyOfficialSecureCasLoginCanReceiveAnIdentityToken() {
        assertTrue(isFitnessCasLogin("https://cas.haust.edu.cn/cas/login?service=fixture"))
        assertTrue(isFitnessCasLogin("https://cas-haust-edu-cn-s.haust.edu.cn/cas/login/"))
        for (url in listOf(
            "http://cas.haust.edu.cn/cas/login", "https://cas.haust.edu.cn:444/cas/login",
            "https://someone@cas.haust.edu.cn/cas/login", "https://other.haust.edu.cn/cas/login",
            "https://cas.haust.edu.cn.invalid/cas/login", "https://cas.haust.edu.cn/different",
            "javascript:alert(1)", "data:text/html,fixture", "about:blank",
        )) assertFalse(url, isFitnessCasLogin(url))
        assertEquals("https://tzcs.haust.edu.cn/start", campusHttpsUrl("http://tzcs.haust.edu.cn/start").toString())
    }

    @Test
    fun sanitizesDecodedNamesAndLimitsBytesBeforeWriting() {
        assertEquals("通知附件", noticeFileName("..", null))
        assertEquals("_.._example.pdf", noticeFileName("", "../../example.pdf"))
        assertEquals("a_b_c.pdf", noticeFileName("a\\b\u202Ec.pdf", null))
        val output = ByteArrayOutputStream()
        val bytes = ByteArray(33_000)
        assertThrows(IOException::class.java) { bytes.inputStream().copyBoundedTo(output, 16_384) }
        assertEquals(16_384, output.size())
        assertThrows(IOException::class.java) { bytes.inputStream().readBounded(32_999) }
        assertArrayEquals(bytes, bytes.inputStream().readBounded(33_000))
    }
}
