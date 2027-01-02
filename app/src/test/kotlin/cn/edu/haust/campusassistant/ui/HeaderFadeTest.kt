package cn.edu.haust.campusassistant.ui

import android.view.View
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToKeyAction
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToKey
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.dp
import androidx.core.view.drawToBitmap
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import kotlin.math.abs
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

internal fun ComposeTestRule.scrollUnderHeader(key: String, offsetDp: Int) {
    val vertical = SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)
    val offset = with(density) { offsetDp.dp.toPx() }
    onNode(hasScrollToKeyAction() and vertical).performScrollToKey(key)
        .performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, offset) }
    waitForIdle()
}

// The side gutters stay clear of text and cards. A divider spans both, even at fractional density.
internal fun ComposeTestRule.assertSmoothHeaderEdges(checkContrast: Boolean = false) {
    // Robolectric has no hardware frame callback for PixelCopy. Draw the active content on the UI thread.
    val bitmap = runOnIdle {
        val activity = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).single()
        activity.findViewById<View>(android.R.id.content).drawToBitmap()
    }
    try {
        val end = with(density) { 220.dp.roundToPx() }.coerceAtMost(bitmap.height - 1)
        for (x in listOf(2, bitmap.width - 3)) {
            fun green(y: Int) = android.graphics.Color.green(bitmap.getPixel(x, y))
            if (checkContrast) {
                val top = green(2)
                val body = green(end)
                assertTrue("Expected header/body contrast at x=$x, top=$top, body=$body", abs(top - body) > 178)
            }
            for (y in 2..end) {
                val jump = abs(green(y) - green(y - 1))
                assertTrue("Abrupt header edge at ($x, $y), delta=$jump", jump < 13)
            }
        }
    } finally {
        bitmap.recycle()
    }
}

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h640dp-xhdpi")
class HeaderFadeTest {
    @get:Rule val rule = createComposeRule()

    @Test fun headerFadesIntoContrastingContentInBothThemes() {
        var dark by mutableStateOf(false)
        var style by mutableStateOf(UiStyle.CLASSIC)
        var progress by mutableFloatStateOf(0f)
        rule.setContent {
            // Bitmap canvases can't sample the GPU blur. Exercise the app's gradient fallback here.
            KeXiaoMiaoTheme(darkTheme = dark, visualEffectMode = VisualEffectMode.LOW_POWER, uiStyle = style) {
                LiquidDetailScaffold(
                    title = "上滑列表",
                    winterHeader = style == UiStyle.WINTER,
                    scrollCollapseProgress = { progress },
                ) {
                    Box(Modifier.fillMaxSize().background(if (dark) Color.White else Color.Black))
                }
            }
        }
        for (variant in UiStyle.entries) {
            for (night in listOf(false, true)) {
                rule.runOnIdle {
                    style = variant
                    dark = night
                }
                for (p in listOf(0f, 0.5f, 1f, 0f)) {
                    rule.runOnIdle { progress = p }
                    rule.onNodeWithText("上滑列表").assertIsDisplayed()
                    rule.assertSmoothHeaderEdges(checkContrast = true)
                }
            }
        }
    }
}
