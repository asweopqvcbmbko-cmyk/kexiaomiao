package cn.edu.haust.campusassistant.ui

import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppPreferencesDataStore
import cn.edu.haust.campusassistant.core.database.LaunchGuide
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.feature.onboarding.OnboardingOverlay
import cn.edu.haust.campusassistant.feature.onboarding.OnboardingUiStyleStep
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class, qualifiers = "w411dp-h915dp-xxhdpi")
class OnboardingUiStyleTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun onboardingStyleStep_defaultsToClassicAndTogglesToWinter() {
        val selections = mutableListOf<UiStyle>()
        composeRule.setContent {
            var style by remember { mutableStateOf(UiStyle.CLASSIC) }
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = style) {
                OnboardingUiStyleStep(
                    selected = style,
                    onSelect = {
                        style = it
                        selections += it
                    },
                )
            }
        }

        val classicCard = composeRule.onNode(isSelectable() and hasText("经典 UI", substring = true))
        val winterCard = composeRule.onNode(isSelectable() and hasText("冬夜 UI", substring = true))

        classicCard.assertIsDisplayed().assertIsSelected()
        winterCard.assertIsDisplayed().assertIsNotSelected()

        winterCard.performScrollTo().performClick()
        composeRule.waitForIdle()
        assertEquals(listOf(UiStyle.WINTER), selections)
        winterCard.assertIsSelected()
        classicCard.assertIsNotSelected()

        classicCard.performScrollTo().performClick()
        composeRule.waitForIdle()
        assertEquals(listOf(UiStyle.WINTER, UiStyle.CLASSIC), selections)
        classicCard.assertIsSelected()
    }

    @Test
    fun preferencesFromFreshInstallThroughWinterUpgradeAndSwitchBack() = runBlocking {
        // The app uses one process-wide DataStore. Exercise the same install throughout
        // instead of treating a new Application wrapper as a fresh database.
        val context = ApplicationProvider.getApplicationContext<Context>()
        val prefs = AppPreferencesDataStore(context)
        val mirror = context.getSharedPreferences("kxm_ui_style_sync_v1", Context.MODE_PRIVATE)

        assertEquals(UiStyle.CLASSIC, prefs.readCachedUiStyle())
        assertEquals(UiStyle.CLASSIC.key, prefs.uiStyle.first())
        assertEquals(LaunchGuide.ONBOARDING, prefs.launchGuide.first())
        mirror.edit().putString("ui_style_v1", UiStyle.WINTER.key).commit()
        assertEquals(UiStyle.CLASSIC.key, prefs.uiStyle.first())
        assertFalse(mirror.contains("ui_style_v1"))

        prefs.setUiStyle(UiStyle.WINTER)
        prefs.setOnboardingCompleted(true)
        assertEquals(UiStyle.WINTER, prefs.readCachedUiStyle())
        assertEquals(UiStyle.WINTER.key, prefs.uiStyle.first())

        // Before the mirror was added, the explicit selection existed only in DataStore.
        mirror.edit().clear().commit()
        val upgraded = AppPreferencesDataStore(context)
        assertEquals(UiStyle.CLASSIC, upgraded.readCachedUiStyle())
        assertEquals(UiStyle.WINTER.key, upgraded.uiStyle.first())
        assertEquals(UiStyle.WINTER, upgraded.readCachedUiStyle())
        assertEquals(LaunchGuide.DONE, upgraded.launchGuide.first())

        upgraded.setUiStyle(UiStyle.CLASSIC)
        val restarted = AppPreferencesDataStore(context)
        assertEquals(UiStyle.CLASSIC, restarted.readCachedUiStyle())
        assertEquals(UiStyle.CLASSIC.key, restarted.uiStyle.first())
        assertEquals(LaunchGuide.DONE, restarted.launchGuide.first())
    }

    @Test
    @Config(qualifiers = "w360dp-h640dp-xhdpi")
    fun sevenStepsKeepStyleSelectionAcrossBackAndAllowDeferringPermissions() {
        var dark by mutableStateOf(false)
        val changes = mutableListOf<UiStyle>()
        composeRule.setContent {
            var style by remember { mutableStateOf(UiStyle.CLASSIC) }
            KeXiaoMiaoTheme(darkTheme = dark, uiStyle = style, visualEffectMode = VisualEffectMode.LOW_POWER) {
                OnboardingOverlay(
                    uiStyle = LocalUiStyle.current,
                    visualEffectMode = VisualEffectMode.LOW_POWER,
                    signedInUsername = "",
                    homeLayer = rememberGraphicsLayer(),
                    homeLayerReady = { true },
                    onRevealActive = {},
                    onSelectUiStyle = { style = it; changes += it },
                    onSelectVisualEffect = { error("Style must not change visual effects") },
                    onRequestLogin = { error("Login must stay optional") },
                    onComplete = {},
                )
            }
        }
        fun next(label: String) {
            composeRule.onNodeWithText(label).assertIsDisplayed().performClick()
            composeRule.waitForIdle()
        }
        fun back() {
            composeRule.onNodeWithContentDescription("返回上一步").performClick()
            composeRule.waitForIdle()
        }
        composeRule.onNodeWithContentDescription("开始设置科小喵").performClick()
        next("同意并继续")
        repeat(4) { next("下一步") }
        composeRule.onNodeWithContentDescription("第 4 步，共 7 步").assertIsDisplayed()
        composeRule.onNodeWithText("选择你的界面风格").assertIsDisplayed()
        composeRule.onNodeWithText("经典 UI").assertIsSelected()
        composeRule.onNodeWithText("冬夜 UI").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/onboarding_style_classic_light.png")
        next("使用经典 UI 并继续")
        composeRule.onNodeWithText("选择你的视觉风格").assertIsDisplayed()
        assertEquals(emptyList<UiStyle>(), changes)
        back()
        next("冬夜 UI")
        composeRule.runOnIdle { dark = true }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("冬夜 UI").assertIsSelected()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/onboarding_style_winter_dark.png")
        next("使用冬夜 UI 并继续")
        back()
        composeRule.onNodeWithText("冬夜 UI").assertIsSelected()
        next("使用冬夜 UI 并继续")
        next("应用视效并继续")
        composeRule.onNodeWithContentDescription("第 6 步，共 7 步").assertIsDisplayed()
        composeRule.onNodeWithText("权限与教务登录").assertIsDisplayed()
        next("继续，可稍后授权")
        composeRule.onNodeWithContentDescription("开启科小喵").assertIsDisplayed()
        assertEquals(listOf(UiStyle.WINTER), changes)
    }
}
