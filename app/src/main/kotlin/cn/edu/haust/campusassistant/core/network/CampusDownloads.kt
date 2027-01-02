package cn.edu.haust.campusassistant.core.network

import android.webkit.CookieManager
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.TimeUnit
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

private fun HttpUrl.isCampusHost() = host == "haust.edu.cn" || host.endsWith(".haust.edu.cn")

private fun HttpUrl.isSafeHttps() =
    isHttps && port == 443 && username.isEmpty() && password.isEmpty()

/** Only school links may be upgraded. Reject ambiguous authorities before opening a WebView. */
internal fun campusHttpsUrl(raw: String): HttpUrl? {
    if ('\\' in raw || raw.any { it.isISOControl() }) return null
    val url = raw.toHttpUrlOrNull()?.takeIf { it.isCampusHost() } ?: return null
    val secure = if (!url.isHttps && url.port == 80) url.newBuilder().scheme("https").port(443).build() else url
    return secure.takeIf { it.isSafeHttps() }
}

internal fun isFitnessCasLogin(raw: String): Boolean {
    val url = campusHttpsUrl(raw) ?: return false
    return raw.startsWith("https://", ignoreCase = true) &&
        url.host in setOf("cas.haust.edu.cn", "cas-haust-edu-cn-s.haust.edu.cn") &&
        url.encodedPath.trimEnd('/') == "/cas/login"
}

internal class CampusCookieUnavailable : IOException("校园登录状态不可用")

/** Never let the HTTP stack replay a WebView cookie across redirects. */
internal class CampusDownloads(
    client: OkHttpClient = OkHttpClient(),
    private val cookies: (String) -> String? = { CookieManager.getInstance().getCookie(it) },
) {
    companion object {
        val shared by lazy { CampusDownloads() }
    }

    private val transport = client.newBuilder()
        .cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    suspend fun <T> read(
        target: String,
        referer: String,
        connectMs: Long,
        readMs: Long,
        requireCookie: Boolean = false,
        accept: String? = null,
        userAgent: String = SchoolHttpClient.USER_AGENT,
        consume: (Response) -> T,
    ): T {
        val client = transport.newBuilder()
            .connectTimeout(connectMs, TimeUnit.MILLISECONDS)
            .readTimeout(readMs, TimeUnit.MILLISECONDS)
            .build()
        var current = (campusHttpsUrl(target) ?: target.toHttpUrlOrNull()?.takeIf { it.isSafeHttps() && !it.isCampusHost() })
            ?: throw IOException("下载地址无效")
        val ref = campusHttpsUrl(referer)
        repeat(5) {
            val url = current.newBuilder().fragment(null).build()
            val cookie = if (url.isCampusHost()) recoverable { cookies(url.toString()) }.getOrNull() else null
            if (requireCookie && cookie.isNullOrBlank()) throw CampusCookieUnavailable()
            val request = Request.Builder().url(url)
                .header("User-Agent", userAgent)
                .apply {
                    if (accept != null) header("Accept", accept)
                    if (!cookie.isNullOrBlank()) header("Cookie", cookie)
                    if (ref != null && ref.host == url.host) {
                        header("Referer", ref.newBuilder().query(null).fragment(null).build().toString())
                    }
                }.build()
            val result = client.newCall(request).readResponse { response ->
                if (!response.isRedirect) return@readResponse Result.success(consume(response))
                val next = response.header("Location")?.let { url.resolve(it) }
                if (next == null || !next.isSafeHttps() || next.host != url.host) {
                    throw IOException("已阻止跨站或不安全的下载跳转")
                }
                current = next
                null
            }
            if (result != null) return result.getOrThrow()
        }
        throw IOException("下载跳转次数过多")
    }
}

internal fun InputStream.copyBoundedTo(out: OutputStream, limit: Int) {
    val buffer = ByteArray(16 * 1024)
    var remaining = limit
    while (true) {
        val count = read(buffer)
        if (count < 0) return
        if (count > remaining) throw IOException("文件超过大小限制")
        out.write(buffer, 0, count)
        remaining -= count
    }
}

internal fun InputStream.readBounded(limit: Int): ByteArray = ByteArrayOutputStream().also {
    copyBoundedTo(it, limit)
}.toByteArray()

internal fun noticeFileName(displayName: String, decodedSegment: String?): String =
    displayName.trim().ifBlank { decodedSegment.orEmpty() }
        .replace(Regex("""[\\/:*?"<>|\p{Cc}\p{Cf}]"""), "_")
        .take(100).trim { it == '.' || it.isWhitespace() }.ifBlank { "通知附件" }
