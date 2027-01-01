package cn.edu.haust.campusassistant.ui

import androidx.compose.material3.Button
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.rememberFavoriteToggleWithUndo
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class MotionFavoriteUndoTest {
    @get:Rule val rule = createComposeRule()

    @Test fun undoAppearsAfterTheRemovalIsObservedAndRestoresTheSameItem() {
        var favorites by mutableStateOf(setOf("station-a", "station-b"))
        val toggles = mutableListOf<String>()
        rule.setContent {
            val host = remember { SnackbarHostState() }
            val toggle = rememberFavoriteToggleWithUndo(favorites, toggles::add, host, "已取消收藏站点")
            Column {
                Button(onClick = { toggle("station-a") }) { Text("取消收藏 A") }
                SnackbarHost(host)
            }
        }
        rule.onNodeWithText("取消收藏 A").performClick()
        rule.onNodeWithText("撤销").assertDoesNotExist()
        rule.runOnIdle { favorites = setOf("station-b") }
        rule.onNodeWithText("撤销").assertIsDisplayed().performClick()
        rule.runOnIdle { assertEquals(listOf("station-a", "station-a"), toggles) }
    }
}
