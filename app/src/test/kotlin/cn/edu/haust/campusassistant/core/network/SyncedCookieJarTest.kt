package cn.edu.haust.campusassistant.core.network

import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Test

class SyncedCookieJarTest {
    private class FakeCookieBridge : CookieBridge {
        val store = mutableMapOf<String, String>()
        var flushCount = 0

        override fun setCookie(url: String, setCookie: String) {
            val pair = setCookie.substringBefore(';')
            store[url] = pair
        }

        override fun getCookie(url: String): String? = store[url]

        override fun removeAllCookies() {
            store.clear()
        }

        override fun flush() {
            flushCount++
        }
    }

    @Test
    fun studyResetRejectsOldStudyResponsesButKeepsInFlightSchoolSessions() {
        val bridge = FakeCookieBridge()
        val jar = SyncedCookieJar(bridge)
        val session = jar.forSession()
        val school = "https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/".toHttpUrl()
        val study = "https://i.chaoxing.com/".toHttpUrl()
        val old = Cookie.parse(study, "fixture=old; Path=/; Secure")!!
        val fresh = Cookie.parse(study, "fixture=new; Path=/; Secure")!!
        val schoolCookie = Cookie.parse(school, "fixture=school; Path=/; Secure")!!
        session.saveFromResponse(study, listOf(old))
        jar.clearDomainCookies("chaoxing.com")
        jar.forSession().saveFromResponse(study, listOf(fresh))
        session.saveFromResponse(study, listOf(old))
        session.saveFromResponse(school, listOf(schoolCookie))
        assertEquals(emptyList<Cookie>(), session.loadForRequest(study))
        assertEquals("new", jar.loadForRequest(study).single().value)
        assertEquals("school", session.loadForRequest(school).single().value)
    }

    @Test
    fun flushesWhenCookiesAreSavedAndSkipsWhenEmpty() {
        val bridge = FakeCookieBridge()
        val jar = SyncedCookieJar(bridge)
        val url = "https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/homeExt.action".toHttpUrl()

        jar.saveFromResponse(url, emptyList())
        assertEquals(0, bridge.flushCount)

        val cookie = Cookie.parse(url, "JSESSIONID=abc123; Path=/eams; Secure")!!
        jar.saveFromResponse(url, listOf(cookie))
        assertEquals(1, bridge.flushCount)
    }
}
