package cn.edu.haust.campusassistant.feature.chaoxing

import android.app.Application
import android.os.Looper
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.viewModelScope
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.network.CookieBridge
import cn.edu.haust.campusassistant.core.network.CredentialSlot
import cn.edu.haust.campusassistant.core.network.CredentialStorage
import cn.edu.haust.campusassistant.core.network.CredentialsStore
import cn.edu.haust.campusassistant.core.network.SavedCredentials
import cn.edu.haust.campusassistant.core.network.SchoolAuthResult
import cn.edu.haust.campusassistant.core.network.SyncedCookieJar
import cn.edu.haust.campusassistant.core.network.WebVpnRouter
import cn.edu.haust.campusassistant.data.ChaoxingRepository
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import com.github.takahirom.roborazzi.captureRoboImage
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.cancel
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class, qualifiers = "w412dp-h1040dp-xhdpi")
class ChaoxingAccountTest {
    @get:Rule val rule = createComposeRule()
    private val router = WebVpnRouter()
    private val record = ChaoxingDownloadRecord("a1", "A.pdf", uri = "content://fixture/a")
    @Volatile private var studyCookie: String? = null
    private val cookies = SyncedCookieJar(object : CookieBridge {
        override fun getCookie(url: String) = studyCookie?.takeIf { url == "https://i.chaoxing.com/" }
        override fun setCookie(url: String, setCookie: String) {
            if (url == "https://i.chaoxing.com/" && "Max-Age=0" in setCookie) studyCookie = null
        }
        override fun removeAllCookies() = error("学习通不能清除教务 Cookie")
        override fun flush() = Unit
    })
    @Volatile private var failClear = false
    private val credentials = CredentialsStore(object : CredentialStorage {
        override fun read(slot: CredentialSlot): SavedCredentials? = null
        override fun write(slot: CredentialSlot, credentials: SavedCredentials) = error("Unexpected credential write")
        override fun clear(slot: CredentialSlot) {
            if (failClear) error("Simulated storage failure")
        }
    })
    @Volatile private var source = "A"
    private val requestStarted = CountDownLatch(1)
    private val releaseResponse = CountDownLatch(1)
    private lateinit var pendingCall: Call
    private val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val body = if (request.url.encodedPath.endsWith("backclazzdata")) {
            if (source == "pending") {
                pendingCall = chain.call()
                requestStarted.countDown()
                check(releaseResponse.await(10, TimeUnit.SECONDS))
            }
            """{"channelList":[{"cataid":"100000002","content":{"clazzId":"room",
               "course":{"data":[{"name":"Course-$source","id":"$source"}]}}}]}"""
        } else "<html><body>empty</body></html>"
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).message("offline")
            .code(if (source == "expired") 401 else 200).body(body.toResponseBody()).build()
    }.build()

    private fun repository() = ChaoxingRepository(RuntimeEnvironment.getApplication(), client, cookies, credentials, router)
    private lateinit var repo: ChaoxingRepository
    private lateinit var model: ChaoxingViewModel
    private val state get() = model.uiState.value

    private fun awaitState(condition: (ChaoxingUiState) -> Boolean) {
        val main = shadowOf(Looper.getMainLooper())
        rule.waitUntil(10_000) {
            main.idle()
            condition(state)
        }
    }

    private fun login(account: String) {
        model.openLogin()
        completeLogin(account)
    }

    private fun completeLogin(account: String) {
        awaitState { it.showLogin }
        assertTrue(studyCookie == null)
        source = account
        studyCookie = "fixture=$account"
        model.onAuthResult(state.sessionId, SchoolAuthResult.Completed("https://i.chaoxing.com/base"))
        awaitState { !it.loading }
        assertEquals("fixture=$account", studyCookie)
        assertEquals("Course-$account", state.dashboard?.courses?.singleOrNull()?.courseName)
    }

    @Before fun startWithAccountA() {
        repo = repository()
        repo.updateSettings { it.copy(autoLoadActivities = false, autoLoadProgress = false) }
        model = ChaoxingViewModel(repo, router, cookies)
        login("A")
        model.recordDownload(state.sessionId, record)
        model.toggleManualDone("a-work", "作业 A")
        model.toggleIgnoreCourse("课程 A")
        awaitState { it.downloadHistory == listOf(record) && it.manualDone.isNotEmpty() && it.settings.ignoredCourses.isNotEmpty() }
    }

    @After fun dispose() {
        if (::model.isInitialized) model.viewModelScope.cancel()
    }

    private fun assertIsolated() {
        assertTrue(state.downloadHistory.isEmpty())
        assertTrue(state.manualDone.isEmpty())
        assertTrue(state.settings.ignoredCourses.isEmpty())
        assertTrue(state.undoToast == null)
        for (current in listOf(repo, repository())) {
            assertTrue(current.downloadHistory.value.isEmpty())
            assertTrue(current.manualDone.value.isEmpty())
            assertTrue(current.settings.value.ignoredCourses.isEmpty())
            assertFalse(current.settings.value.autoLoadProgress)
            assertFalse(current.settings.value.autoLoadActivities)
        }
    }

    @Test fun directLoginDoesNotCarryLocalRecordsIntoAnotherAccount() {
        val oldSession = state.sessionId
        login("B")
        model.recordDownload(oldSession, record)
        model.restoreDownloadHistory(oldSession, listOf(record))
        assertIsolated()
        renderMaterials()
        rule.onNodeWithText(record.fileName).assertDoesNotExist()
        val fresh = record.copy(id = "b1", fileName = "B.pdf", uri = "content://fixture/b")
        model.recordDownload(state.sessionId, fresh)
        model.removeDownloadHistory(oldSession, fresh.id)
        model.clearDownloadHistory(oldSession)
        assertEquals(listOf(fresh), repository().downloadHistory.value)
    }

    @Test fun loginCancelsTheOldRefreshBeforeOpeningTheNewSession() {
        source = "pending"
        model.refresh()
        try {
            assertTrue(requestStarted.await(8, TimeUnit.SECONDS))
            model.requestLogin()
            assertTrue(state.confirmRelogin)
            model.openLogin()
            assertTrue(pendingCall.isCanceled())
            assertTrue(state.dashboard == null)
            assertTrue(state.downloadHistory.isEmpty())
            assertFalse(state.showLogin)
        } finally {
            releaseResponse.countDown()
        }
        completeLogin("B")
        assertIsolated()
    }

    @Test fun logoutStillClearsBusinessDataWhenCredentialDeletionFails() {
        failClear = true
        model.logout()
        awaitState { !it.loggingOut }
        assertNotNull(state.error)
        assertIsolated()
        assertFalse(repo.summary.value.loggedIn)
    }

    @Test fun ordinaryLogoutThenLoginStartsEmpty() {
        model.logout()
        awaitState { !it.loggingOut }
        assertTrue(state.error == null)
        login("B")
        assertIsolated()
    }

    @Test fun dismissingConfirmationAndRefreshingKeepsAccountData() {
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) { ChaoxingScreen(viewModel = model) }
        }
        model.requestLogin()
        assertTrue(state.confirmRelogin)
        rule.onNodeWithText("继续登录").assertIsDisplayed()
        rule.onNodeWithText("取消").performClick()
        model.refresh()
        awaitState { !it.loading }
        assertFalse(state.showLogin)
        assertFalse(state.confirmRelogin)
        assertEquals("fixture=A", studyCookie)
        assertEquals(listOf(record), state.downloadHistory)
        assertTrue("a-work" in state.manualDone)
        assertEquals(listOf("课程 A"), state.settings.ignoredCourses)
    }

    @Test fun cancelledLoginDropsPartialCookiesAndIgnoresLateCompletion() {
        model.openLogin()
        awaitState { it.showLogin }
        val cancelled = state.sessionId
        studyCookie = "fixture=partial"
        model.onAuthResult(cancelled, SchoolAuthResult.Cancelled)
        awaitState { !it.loggingOut }
        assertTrue(studyCookie == null)
        model.openLogin()
        awaitState { it.showLogin }
        model.onAuthResult(cancelled, SchoolAuthResult.Completed("https://i.chaoxing.com/base"))
        assertTrue(state.showLogin)
        assertTrue(state.dashboard == null)
        assertIsolated()
    }

    private fun renderMaterials() {
        rule.setContent {
            val current = model.uiState.collectAsState().value
            KeXiaoMiaoTheme(darkTheme = false) {
                ChaoxingContent(
                    state = current,
                    initialSection = ChaoxingSection.MATERIALS,
                    onClearDownloadHistory = { model.clearDownloadHistory(current.sessionId) },
                    onRemoveDownloadHistory = { model.removeDownloadHistory(current.sessionId, it) },
                    onRestoreDownloadHistory = { model.restoreDownloadHistory(current.sessionId, it) },
                )
            }
        }
    }

    private fun expireSession() {
        source = "expired"
        model.refresh()
        awaitState { !it.loading }
        assertTrue(state.authExpired)
        assertNotNull(state.dashboard)
    }

    @Test fun undoClearWorksWithAnExpiredLoginAndSurvivesReload() {
        expireSession()
        renderMaterials()
        rule.onNodeWithText("清空记录").performScrollTo().assertIsDisplayed().performClick()
        rule.runOnIdle { assertTrue(state.downloadHistory.isEmpty()) }
        rule.onNodeWithText("撤销").assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/chaoxing_history_undo_light.png")
        rule.onNodeWithText("撤销").performClick()
        rule.onNodeWithText(record.fileName).assertIsDisplayed()
        assertEquals(listOf(record), repository().downloadHistory.value)
        assertTrue(state.authExpired)
        assertTrue("a-work" in state.manualDone)
    }

    @Test fun undoSingleRecordWithAnActiveLogin() {
        renderMaterials()
        rule.onNodeWithContentDescription("移除记录：A.pdf").performScrollTo().performClick()
        rule.runOnIdle { assertTrue(state.downloadHistory.isEmpty()) }
        rule.onNodeWithText("撤销").assertIsDisplayed().performClick()
        rule.runOnIdle { assertEquals(listOf(record), state.downloadHistory) }
        assertTrue("a-work" in state.manualDone)
    }
}
