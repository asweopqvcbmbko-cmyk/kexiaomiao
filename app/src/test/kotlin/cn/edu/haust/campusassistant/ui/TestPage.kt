package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertTrue

@Composable
internal fun TestPage(
    dark: Boolean,
    scale: Float = 1.3f,
    uiStyle: UiStyle = UiStyle.CLASSIC,
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, scale)) {
        KeXiaoMiaoTheme(darkTheme = dark, uiStyle = uiStyle) {
            Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) { content() }
        }
    }
}

internal fun ComposeTestRule.capturePage(name: String) {
    waitForIdle()
    onRoot().captureRoboImage("src/test/snapshots/images/$name.png")
}

/** Inspect painted labels (segments have a separate touch target with the same accessible name). */
internal fun ComposeTestRule.assertFullText(vararg labels: String) {
    for (label in labels) {
        val targets = onAllNodes(
            hasText(label) and SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),
            useUnmergedTree = true,
        )
        val n = targets.fetchSemanticsNodes().size
        assertTrue("Missing label: $label", n > 0)
        repeat(n) { i ->
            val result = mutableListOf<TextLayoutResult>()
            targets[i].assertIsDisplayed().performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(result) }
            assertTrue("Missing layout: $label", result.isNotEmpty())
            for (layout in result) {
                val last = layout.lineCount - 1
                val fits = last >= 0 && layout.getLineEnd(last) == label.length &&
                    (0..last).none { layout.isLineEllipsized(it) || layout.getLineRight(it) > layout.size.width + 1 } &&
                    layout.getLineBottom(last) <= layout.size.height + 1
                assertTrue("Truncated label $label in ${layout.size}, lines ${layout.lineCount}, " +
                    "right ${layout.getLineRight(last)}, bottom ${layout.getLineBottom(last)}", fits)
            }
        }
    }
}
