package cn.edu.haust.campusassistant.ui

import android.os.Looper
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.AppTab
import cn.edu.haust.campusassistant.core.designsystem.DampedDragAnimation
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.LiquidFloatingTabBar
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.home.FastCodeDialog
import cn.edu.haust.campusassistant.feature.home.HomeDrawerContent
import cn.edu.haust.campusassistant.feature.home.HomePowerTab
import cn.edu.haust.scraper.eams.CourseItem
import com.github.takahirom.roborazzi.captureRoboImage
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class HomeVisualParityTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun bottomTabBar_lightAndInteractiveSwitch() {
        var currentTab = AppTab.HOME
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                var selected by remember { mutableStateOf(AppTab.HOME) }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(IrisKeepsake.palette.ground)
                        .padding(16.dp),
                ) {
                    LiquidFloatingTabBar(
                        tabs = AppTab.entries,
                        selected = selected,
                        onSelect = {
                            selected = it
                            currentTab = it
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }

        listOf("首页", "学习通", "资料", "充电桩", "我的").forEach { label ->
            composeRule.onNodeWithText(label).assertIsDisplayed()
        }
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/tabbar_light_home.png")

        composeRule.onNodeWithText("学习通").performClick()
        composeRule.waitForIdle()
        assertEquals(AppTab.STUDY, currentTab)
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/tabbar_light_study.png")
    }

    @Test
    fun bottomTabBar_quickRetargetReturnsToRest() {
        lateinit var motion: DampedDragAnimation
        composeRule.setContent {
            val scope = rememberCoroutineScope()
            motion = remember(scope) { DampedDragAnimation(scope, 0f, AppTab.entries.lastIndex) }
        }
        composeRule.mainClock.autoAdvance = false
        composeRule.runOnUiThread { motion.animateToValue(1f) }
        composeRule.mainClock.advanceTimeBy(64)
        composeRule.runOnUiThread { motion.animateToValue(3f) }
        // release() awaits a platform Choreographer frame, independent of Compose's clock.
        composeRule.mainClock.advanceTimeByFrame()
        shadowOf(Looper.getMainLooper()).idleFor(32, TimeUnit.MILLISECONDS)
        composeRule.mainClock.autoAdvance = true
        composeRule.mainClock.advanceTimeBy(2_000)
        composeRule.runOnIdle {
            assertEquals(3f, motion.value, 0.001f)
            assertEquals(0f, motion.velocity, 0.001f)
            assertEquals(1f, motion.scaleX, 0.001f)
            assertEquals(1f, motion.scaleY, 0.001f)
        }
    }

    @Test
    fun bottomTabBar_darkTheme() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(IrisKeepsake.palette.ground)
                        .padding(16.dp),
                ) {
                    LiquidFloatingTabBar(
                        tabs = AppTab.entries,
                        selected = AppTab.HOME,
                        onSelect = {},
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/tabbar_dark_home.png")
    }

    @Test
    fun fastCodeDialog_rendersAllPlatforms() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                FastCodeDialog(onDismiss = {})
            }
        }
        listOf(
            "取件快码",
            "淘宝 / 菜鸟身份码",
            "拼多多身份码",
            "淘宝待收货",
            "拼多多待收货",
            "京东订单",
            "抖音订单",
            "快手订单",
            "得物订单",
        ).forEach { label ->
            composeRule.onNodeWithText(label).assertIsDisplayed()
        }
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/fastcode_dialog_light.png")
    }

    @Test
    fun homeDrawerCards_lightAndDarkTheme() {
        var dark by mutableStateOf(false)
        val today = LocalDate.of(2026, 12, 16)
        val nowMs = LocalDateTime.of(2026, 12, 16, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val courses = listOf(
            CourseItem(
                id = "ME01",
                name = "机械精度设计与检测",
                teacher = "张教授",
                room = "公教2-304",
                dayOfWeek = 3,
                startPeriod = 1,
                endPeriod = 2,
                weeks = listOf(15),
                weeksText = "15周",
            ),
            CourseItem(
                id = "EE02",
                name = "单片机原理及应用",
                teacher = "李老师",
                room = "工科1-402",
                dayOfWeek = 3,
                startPeriod = 5,
                endPeriod = 6,
                weeks = listOf(15),
                weeksText = "15周",
            ),
        )
        val chaoxing = ChaoxingSummary(
            loggedIn = true,
            todoCount = 4,
            urgentCount = 1,
            nextTitle = "第六章 尺寸链计算作业",
            nextCourse = "机械精度设计与检测",
        )
        val chargers = ChargerSnapshot(totalStations = 81, totalPorts = 1752, freePorts = 642, chargingPorts = 1088)

        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = dark) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    HomeDrawerContent(
                        data = CampusSnapshot(username = "test-user"),
                        chaoxingSummary = chaoxing,
                        chargerSnapshot = chargers,
                        today = today,
                        now = nowMs,
                        week = 15,
                        signedIn = true,
                        busy = false,
                        refreshing = false,
                        canRefresh = true,
                        todayClasses = courses,
                        nextSlot = null,
                        nextExam = null,
                        powerTab = HomePowerTab.AIRCON,
                        onPowerTabChange = {},
                        bottomPadding = 96.dp,
                        onCloseSheet = {},
                        onRefresh = {},
                        onLogin = {},
                        onOpenSchedule = {},
                        onOpenExams = {},
                        onOpenFitness = {},
                        onOpenFood = {},
                        onOpenParcels = {},
                        onOpenUjing = {},
                        onOpenAssistant = {},
                        onOpenNotices = {},
                        onOpenElectricity = {},
                        onOpenClassrooms = {},
                        onOpenChargers = {},
                        onOpenChaoxing = {},
                    )
                }
            }
        }
        val cards = composeRule.onNode(hasScrollToIndexAction() and
            SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
        cards.performScrollToNode(hasText("4 项"))
        composeRule.onNodeWithText("学习通待办").assertIsDisplayed()
        composeRule.onNodeWithText("4 项").assertIsDisplayed()
        composeRule.onNodeWithText("642 空闲 / 81 站").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/home_drawer_light.png")
        composeRule.onNodeWithText("校园通知").performTouchInput { longClick() }
        composeRule.onNodeWithText("移到工具").performClick()
        composeRule.runOnIdle { dark = true }
        composeRule.onNodeWithText("工具").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("校园工具箱").assertIsDisplayed()
        composeRule.onNodeWithText("自习专注").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/home_tools_dark.png")
        cards.performScrollToNode(hasText("校园通知"))
        composeRule.onNodeWithText("校园通知").performTouchInput { longClick() }
        composeRule.onNodeWithText("添加到常用").performClick()
        composeRule.onNodeWithText("常用").performClick()
        composeRule.waitForIdle()
        cards.performScrollToNode(hasText("校园通知"))
        composeRule.onNodeWithText("校园通知").assertIsDisplayed()
    }
}
