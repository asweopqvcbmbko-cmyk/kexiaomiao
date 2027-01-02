package cn.edu.haust.campusassistant.feature.profile

import android.app.Application
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class ProfileDiagnosticPrivacyTest {
    @Test
    fun rejectsFreeTextAndMultipleCookiesBeforeExport() {
        val log = ProfileDiagnosticLog()
        log.recordNote("auth", "Cookie: sid=FAKE_ONE; other=FAKE_TWO; Path=/")
        log.recordNote("auth", """{"token":"FAKE_JSON", "password":"FAKE_PASS"}""")
        log.recordNote("auth", "Authorization: Bearer FAKE_SECRET\nSet-Cookie: a=FAKE_A; b=FAKE_B")
        log.recordNote("fitness", "portal finish url=https://example.invalid/path/FAKE_PATH?ticket=FAKE_Q#FAKE_FRAG")
        log.recordNote("fitness", "portal start\nFAKE_LINE")
        log.recordNote("fitness", "http parsed records=202312345678 tables=1")
        log.recordNote("sync", "FAKE_NAME 202312345678")
        log.recordNote("FAKE_TAG", "sync start")
        val report = log.report()
        assertFalse(report.contains("FAKE"))
        assertFalse(report.contains("example.invalid"))
        assertFalse(report.contains("202312345678"))
        assertTrue(report.contains("[REDACTED]"))
    }

    @Test
    fun keepsOnlyBoundedStatusAndCountsUntilCleared() {
        val log = ProfileDiagnosticLog()
        log.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
        log.recordNote("auth", "silent webview finish failed")
        log.recordNote("fitness", "http parsed records=3 tables=2")
        log.recordNote("fitness", "portal http=403")
        val report = log.report()
        assertTrue(report.contains("[sync] 教务认证过期"))
        assertTrue(report.contains("[auth] silent webview finish failed"))
        assertTrue(report.contains("[fitness] http parsed records=3 tables=2"))
        assertTrue(report.contains("[fitness] portal http=403"))
        log.clear()
        assertTrue(log.report().contains("暂无异常诊断记录"))
        assertFalse(log.report().contains("portal http=403"))
    }
}
