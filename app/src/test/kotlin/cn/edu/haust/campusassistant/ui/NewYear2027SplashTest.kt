package cn.edu.haust.campusassistant.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import com.github.takahirom.roborazzi.captureRoboImage
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.feature.profile.AboutAppPage
import cn.edu.haust.campusassistant.feature.profile.NEW_YEAR_2027_SQUAD
import cn.edu.haust.campusassistant.feature.profile.NEW_YEAR_GATHERED_MS
import cn.edu.haust.campusassistant.feature.profile.NEW_YEAR_REVEAL_MS
import cn.edu.haust.campusassistant.feature.profile.NewYearEntrance
import cn.edu.haust.campusassistant.feature.profile.NewYearFireworksEngine
import cn.edu.haust.campusassistant.feature.profile.NewYearSplashOverlay
import cn.edu.haust.campusassistant.feature.profile.NewYearSplashPhase
import cn.edu.haust.campusassistant.feature.profile.isNewYear2027SplashWindow
import java.time.LocalDate
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class NewYear2027SplashTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun newYear2027WindowStartsStrictlyAtJan1ThroughJan3() {
        assertFalse(isNewYear2027SplashWindow(LocalDate.of(2026, 12, 31)))
        assertTrue(isNewYear2027SplashWindow(LocalDate.of(2027, 1, 1)))
        assertTrue(isNewYear2027SplashWindow(LocalDate.of(2027, 1, 2)))
        assertTrue(isNewYear2027SplashWindow(LocalDate.of(2027, 1, 3)))
        assertFalse(isNewYear2027SplashWindow(LocalDate.of(2027, 1, 4)))
    }

    @Test
    fun squadAndFireworksEngineMatchSixCharacterYingtianmenShow() {
        assertEquals(6, NEW_YEAR_2027_SQUAD.size)
        assertEquals(2, NEW_YEAR_2027_SQUAD.count { it.entrance is NewYearEntrance.Fly })
        assertEquals(4, NEW_YEAR_2027_SQUAD.count { it.entrance is NewYearEntrance.Run })

        val engine = NewYearFireworksEngine(lowPowerInitial = false, random = Random(2027))
        engine.resize(wPx = 1080f, hPx = 2400f, density = 3f)
        engine.reset(previewMode = true)

        assertEquals(NewYearSplashPhase.ARRIVAL, engine.step(1000L, 16f))
        assertEquals(0, engine.activeRocketCount)

        assertEquals(NewYearSplashPhase.SALUTE, engine.step(NEW_YEAR_GATHERED_MS + 160L, 16f))
        assertTrue(engine.activeRocketCount > 0)

        var elapsed = NEW_YEAR_GATHERED_MS + 180L
        repeat(80) {
            elapsed += 16L
            engine.step(elapsed, 16f)
        }
        assertTrue("Rockets should burst into particles", engine.activeParticleCount > 0)
        assertEquals(NewYearSplashPhase.TITLE, engine.step(NEW_YEAR_REVEAL_MS + 100L, 16f))
    }

    @Test
    fun fullScreenPreviewOverlayRendersAndRespondsToControls() {
        var dismissed = false
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                NewYearSplashOverlay(
                    autoTriggered = false,
                    previewMode = true,
                    onDismiss = { dismissed = true },
                )
            }
        }
        composeRule.mainClock.advanceTimeBy(100L)
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("洛阳应天门 · 2027 新年快乐开屏").assertIsDisplayed()

        // 推进到角色落地会合 + 第一轮烟花齐射 + 标题揭幕阶段，并截图视觉验收
        repeat(60) { composeRule.mainClock.advanceTimeBy(80L) }
        composeRule.waitForIdle()

        composeRule.onNodeWithText("洛阳 · 应天门 · 科小喵 2027 跨年献礼").assertIsDisplayed()
        composeRule.onNodeWithText("喜羊羊").assertIsDisplayed().performClick()
        composeRule.mainClock.advanceTimeBy(480L)
        composeRule.waitForIdle()
        composeRule.onRoot().captureRoboImage("build/outputs/ny27_native_preview.png")

        composeRule.onNodeWithText("齐射烟花").assertIsDisplayed().performClick()
        composeRule.onNodeWithText("重播").assertIsDisplayed().performClick()
        composeRule.onNodeWithContentDescription("关闭跨年预览").assertIsDisplayed().performClick()

        composeRule.mainClock.advanceTimeBy(700L)
        composeRule.waitForIdle()
        assertTrue(dismissed)
    }

    @Test
    fun aboutAppPreviewDelegatesWithoutOpeningDuplicateLocalOverlay() {
        var externalCalls = 0
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                AboutAppPage(
                    versionTag = "v1.1.0",
                    termWeek = 18,
                    onReplayOnboarding = {},
                    onPreviewNewYearSplash = { externalCalls += 1 },
                    onOpenUpdate = {},
                    onBack = {},
                )
            }
        }

        composeRule.onNodeWithText("跨年开屏预览").performClick()
        composeRule.waitForIdle()
        assertEquals(1, externalCalls)
        assertEquals(
            0,
            composeRule.onAllNodesWithContentDescription("洛阳应天门 · 2027 新年快乐开屏").fetchSemanticsNodes().size,
        )
    }
}
