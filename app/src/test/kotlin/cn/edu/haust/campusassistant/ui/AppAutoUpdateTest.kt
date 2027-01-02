package cn.edu.haust.campusassistant.ui

import android.content.Context
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.data.AppUpdaterRepository
import cn.edu.haust.campusassistant.feature.main.AutoUpdatePushDialog
import cn.edu.haust.campusassistant.feature.main.shouldAutoShowUpdatePrompt
import cn.edu.haust.campusassistant.feature.profile.ProfileUpdateState
import cn.edu.haust.scraper.updater.UpdateManifest
import com.github.takahirom.roborazzi.captureRoboImage
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class AppAutoUpdateTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    @Test
    fun repository_reusesVerifiedCachedApk_deletesCorrupt_andCleansOutdated() {
        runBlocking {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val repo = AppUpdaterRepository(context, OkHttpClient())
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            updatesDir.listFiles()?.forEach { it.delete() }

            val validPayload = "kexiaomiao-verified-apk-payload-105".toByteArray()
            val validHash = sha256Hex(validPayload)
            val manifest = UpdateManifest(
                versionCode = 105,
                versionName = "1.1.1",
                apkUrl = "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/v1.1.1/kexiaomiao-v1.1.1.apk",
                sha256 = validHash,
                sizeBytes = validPayload.size.toLong(),
            )

            // 1. Corrupt/tampered file at target path must be rejected and deleted
            val target = repo.cachedApkFile(105)
            target.writeBytes("corrupted-bytes".toByteArray())
            assertNull(repo.findVerifiedCachedApk(manifest))
            assertFalse(target.exists())

            // 2. Valid SHA-256 cached file is returned and reused by downloadAndVerifyApk with 0 network IO
            target.writeBytes(validPayload)
            val verified = repo.findVerifiedCachedApk(manifest)
            assertNotNull(verified)
            assertEquals(target.canonicalPath, verified?.canonicalPath)

            val progressEvents = mutableListOf<Int>()
            val reused = repo.downloadAndVerifyApk(manifest) { progressEvents += it }
            assertTrue(reused.isSuccess)
            assertEquals(target.canonicalPath, reused.getOrNull()?.canonicalPath)
            assertTrue(progressEvents.contains(100))

            // 3. Cleanup removes old <= currentVersionCode APKs and part files while preserving newer ones
            val oldApk = File(updatesDir, "kexiaomiao-102.apk").apply { writeBytes("old".toByteArray()) }
            val oldPart = File(updatesDir, "kexiaomiao-101.apk.part").apply { writeBytes("part".toByteArray()) }
            repo.cleanupOutdatedCachedApks(currentVersionCode = 102)
            assertFalse(oldApk.exists())
            assertFalse(oldPart.exists())
            assertTrue(target.exists())

            // Clean up after test
            target.delete()
        }
    }

    @Test
    fun shouldAutoShowUpdatePrompt_enforcesForceUpdateEvenWhenIgnoredOrDismissed() {
        assertFalse(shouldAutoShowUpdatePrompt(105, ignoredVersionCode = 105, dismissedInSession = false, forceUpdate = false))
        assertFalse(shouldAutoShowUpdatePrompt(105, ignoredVersionCode = -1, dismissedInSession = true, forceUpdate = false))
        assertTrue(shouldAutoShowUpdatePrompt(105, ignoredVersionCode = 105, dismissedInSession = true, forceUpdate = true))
        assertFalse(shouldAutoShowUpdatePrompt(0, ignoredVersionCode = -1, dismissedInSession = false, forceUpdate = true))
    }

    @Test
    fun autoUpdatePushDialog_readyToInstallShowsZeroWaitCta() {
        var installed = false
        val manifest = UpdateManifest(
            versionCode = 105,
            versionName = "1.1.1",
            apkUrl = "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/v1.1.1/kexiaomiao-v1.1.1.apk",
            sizeBytes = 23_100_000L,
            sha256 = "a".repeat(64),
            releaseNotes = "1. 冬夜首页、充电桩与资料页极致瘦身\n2. Wi-Fi 后台静默预下载，点击 0 秒拉起安装",
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                AutoUpdatePushDialog(
                    manifest = manifest,
                    update = ProfileUpdateState(
                        available = manifest,
                        readyToInstall = true,
                        promptVisible = true,
                    ),
                    onInstall = { installed = true },
                    onLater = {},
                    onIgnoreVersion = {},
                )
            }
        }
        composeRule.onNodeWithText("Wi-Fi 已预下载并校验，点击 0 秒直装").assertIsDisplayed()
        composeRule.onNodeWithText("已就绪，立即安装").assertIsDisplayed().performClick()
        assertTrue(installed)
        composeRule.onNodeWithText("忽略此版本").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("build/outputs/auto_update_ready_dark.png")
    }

    @Test
    fun autoUpdatePushDialog_forceUpdateHidesDismissAndIgnoreActions() {
        val manifest = UpdateManifest(
            versionCode = 106,
            versionName = "1.1.2",
            apkUrl = "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/releases/download/v1.1.2/kexiaomiao-v1.1.2.apk",
            sizeBytes = 23_100_000L,
            sha256 = "b".repeat(64),
            releaseNotes = "修复关键安全与登录兼容性问题，请立即升级。",
            forceUpdate = true,
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = UiStyle.WINTER) {
                AutoUpdatePushDialog(
                    manifest = manifest,
                    update = ProfileUpdateState(
                        available = manifest,
                        readyToInstall = false,
                        preloading = true,
                        promptVisible = true,
                    ),
                    onInstall = {},
                    onLater = {},
                    onIgnoreVersion = {},
                )
            }
        }
        composeRule.onNodeWithText("重要更新", substring = true).assertIsDisplayed()
        composeRule.onNodeWithText("Wi-Fi 后台预下载中，可随时点下方安装").assertIsDisplayed()
        composeRule.onNodeWithText("忽略此版本").assertDoesNotExist()
        composeRule.onNodeWithText("稍后再说").assertDoesNotExist()
        composeRule.onNodeWithContentDescription("稍后更新").assertDoesNotExist()
        composeRule.onRoot().captureRoboImage("build/outputs/auto_update_force_light.png")
    }
}
