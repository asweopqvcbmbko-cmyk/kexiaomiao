package cn.edu.haust.campusassistant.core.network

import android.webkit.CookieManager
import java.util.Locale
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

interface CookieBridge {
    fun setCookie(url: String, setCookie: String)
    fun getCookie(url: String): String?
    fun removeAllCookies()
    fun flush()
}

class AndroidCookieManagerBridge : CookieBridge {
    override fun setCookie(url: String, setCookie: String) =
        CookieManager.getInstance().setCookie(url, setCookie)

    override fun getCookie(url: String): String? = CookieManager.getInstance().getCookie(url)

    // The synchronous API lets the jar flush only after deletion has completed.
    @Suppress("DEPRECATION")
    override fun removeAllCookies() = CookieManager.getInstance().removeAllCookie()

    override fun flush() = CookieManager.getInstance().flush()
}

class SyncedCookieJar(private val bridge: CookieBridge = AndroidCookieManagerBridge()) : CookieJar {
    private data class Snapshot(val header: String, val cookies: List<Cookie>)
    private data class Scope(val name: String, val domain: String, val path: String, val hostOnly: Boolean)

    private val lock = Any()
    private val mirror = LinkedHashMap<HttpUrl, Snapshot>(64, 0.75f, true)
    private val observedUrls = mutableSetOf<HttpUrl>()
    private val responseScopes = mutableMapOf<Scope, HttpUrl>()
    private var generation = 0L
    private var chaoxingGeneration = 0L

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) = synchronized(lock) {
        if (cookies.isEmpty()) return
        val endpoint = rememberUrl(url)
        for (cookie in cookies) {
            bridge.setCookie(url.toString(), cookie.toString())
            val scope = Scope(cookie.name, cookie.domain, cookie.path, cookie.hostOnly)
            if (cookie.expiresAt <= System.currentTimeMillis()) responseScopes.remove(scope)
            else responseScopes[scope] = endpoint
        }
        readCookies(url, endpoint)
        bridge.flush()
        Unit
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> = synchronized(lock) {
        readCookies(url, rememberUrl(url))
    }

    fun flush() = synchronized(lock) { bridge.flush() }

    /** Call on an IO thread after closing the auth WebView and cancelling old requests. */
    fun clearAllCookies() = synchronized(lock) {
        generation++
        mirror.clear()
        observedUrls.clear()
        responseScopes.clear()
        bridge.removeAllCookies()
        bridge.flush()
    }

    /** CookieManager only exposes URL-scoped headers. Use clearAllCookies for a full identity reset. */
    fun clearDomainCookies(domain: String) = synchronized(lock) {
        val host = domain.trim().trimStart('.').lowercase(Locale.ROOT)
        require(parseUri("https://$host")?.host == host) { "Expected a cookie domain" }
        // A study-only reset must not stop a concurrent school session from receiving cookies.
        if (host == "chaoxing.com") chaoxingGeneration++ else generation++
        mirror.clear()

        val removals = mutableSetOf<Pair<HttpUrl, Scope>>()
        val known = responseScopes.filterKeys {
            matchesDomain(it.domain, host) || (!it.hostOnly && matchesDomain(host, it.domain))
        }
        for ((scope, source) in known) removals += source to scope

        val endpoints = observedUrls.filter { matchesDomain(it.host, host) } + defaultProbes(host)
        for (endpoint in endpoints) {
            val root = endpoint.newBuilder().encodedPath("/").build()
            val sharedDomain = when {
                matchesDomain(endpoint.host, "haust.edu.cn") -> "haust.edu.cn"
                matchesDomain(endpoint.host, "chaoxing.com") -> "chaoxing.com"
                endpoint.host == "h5cloud.17wanxiao.com" -> "17wanxiao.com"
                else -> host
            }
            val domains = generateSequence(endpoint.host) { it.substringAfter('.', "").ifEmpty { null } }
                .takeWhile { matchesDomain(it, sharedDomain) }.toList()
            for (path in cookiePaths(endpoint.encodedPath)) {
                val probe = root.newBuilder().encodedPath(path).build()
                val header = bridge.getCookie(probe.toString()) ?: continue
                for (cookie in parseHeader(probe, header)) {
                    removals += root to Scope(cookie.name, endpoint.host, path, hostOnly = true)
                    for (parent in domains) {
                        removals += root to Scope(cookie.name, parent, path, hostOnly = false)
                    }
                }
            }
        }
        for ((url, scope) in removals) {
            val secureUrl = url.newBuilder().scheme("https").build()
            val domainAttribute = if (scope.hostOnly) "" else "; Domain=${scope.domain}"
            bridge.setCookie(
                secureUrl.toString(),
                "${scope.name}=; Max-Age=0; Path=${scope.path}$domainAttribute; Secure",
            )
        }
        responseScopes.keys.removeAll(known.keys)
        observedUrls.removeAll { matchesDomain(it.host, host) }
        bridge.flush()
    }

    internal fun observeWebViewUrl(url: String) = synchronized(lock) {
        url.toHttpUrlOrNull()?.let(::rememberUrl)
        Unit
    }

    internal fun invalidateSessions() {
        synchronized(lock) { generation++ }
    }

    internal fun forSession(): CookieJar = synchronized(lock) {
        val session = generation
        val studySession = chaoxingGeneration
        object : CookieJar {
            private fun current(url: HttpUrl) = session == generation &&
                (studySession == chaoxingGeneration || !matchesDomain(url.host, "chaoxing.com"))

            override fun loadForRequest(url: HttpUrl): List<Cookie> = synchronized(lock) {
                if (current(url)) this@SyncedCookieJar.loadForRequest(url) else emptyList()
            }

            override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) = synchronized(lock) {
                if (current(url)) this@SyncedCookieJar.saveFromResponse(url, cookies)
            }
        }
    }

    private fun rememberUrl(url: HttpUrl): HttpUrl = url.newBuilder()
        .username("").password("").query(null).fragment(null).build()
        .also { observedUrls += it }

    private fun readCookies(url: HttpUrl, endpoint: HttpUrl): List<Cookie> {
        val header = bridge.getCookie(url.toString())
        if (header.isNullOrEmpty()) {
            mirror.remove(endpoint)
            return emptyList()
        }
        mirror[endpoint]?.takeIf { it.header == header }?.let { return it.cookies }
        val cookies = parseHeader(url, header)
        mirror[endpoint] = Snapshot(header, cookies)
        if (mirror.size > 64) mirror.remove(mirror.keys.first())
        return cookies
    }

    private fun parseHeader(url: HttpUrl, header: String): List<Cookie> = header.split(';').mapNotNull { pair ->
        val separator = pair.indexOf('=')
        if (separator < 1) return@mapNotNull null
        val name = pair.substring(0, separator).trim()
        if (!cookieName.matches(name)) return@mapNotNull null
        Cookie.parse(url, "$pair; Path=/")
    }

    private fun defaultProbes(host: String): List<HttpUrl> {
        val hosts = when (host) {
            "haust.edu.cn" -> CampusService.entries.flatMap { listOf(it.directHost, it.webVpnHost) } +
                listOf(host, "vpn.$host", "webvpn.$host")
            "chaoxing.com" -> listOf(host, "passport2.$host", "mooc1.$host", "mooc2-ans.$host")
            else -> listOf(host)
        }
        return hosts.flatMap {
            val paths = when {
                matchesDomain(it, "haust.edu.cn") -> listOf("/", "/cas/", "/eams/", "/xysf/aAppPage/", "/xysf/api/")
                matchesDomain(it, "chaoxing.com") -> listOf("/", "/work/", "/exam-ans/", "/v2/", "/widget/", "/mycourse/")
                it == "h5cloud.17wanxiao.com" -> listOf("/CloudPayment/user/")
                else -> listOf("/")
            }
            paths.map { path -> "https://$it$path".toHttpUrl() }
        }
    }

    private fun cookiePaths(path: String): Set<String> = buildSet {
        add("/")
        path.forEachIndexed { index, character ->
            if (character == '/' && index > 0) {
                add(path.take(index))
                add(path.take(index + 1))
            }
        }
        add(path)
    }

    private fun matchesDomain(host: String, domain: String): Boolean = host == domain || host.endsWith(".$domain")

    private companion object {
        val cookieName = Regex("[!#\$%&'*+.^_`|~0-9A-Za-z-]+")
    }
}
