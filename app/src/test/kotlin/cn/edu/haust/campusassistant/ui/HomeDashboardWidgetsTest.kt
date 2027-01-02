package cn.edu.haust.campusassistant.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.database.ElectricityBalanceCache
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.home.DEFAULT_HOME_WIDGETS
import cn.edu.haust.campusassistant.feature.home.HOME_WIDGETS_EMPTY_SENTINEL
import cn.edu.haust.campusassistant.feature.home.HomeWidgetPlacement
import cn.edu.haust.campusassistant.feature.home.HomeWidgetSpan
import cn.edu.haust.campusassistant.feature.home.HomeWidgetType
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.campusassistant.feature.home.addHomeWidget
import cn.edu.haust.campusassistant.feature.home.encodeHomeWidgets
import cn.edu.haust.campusassistant.feature.home.moveHomeWidget
import cn.edu.haust.campusassistant.feature.home.packHomeWidgetRows
import cn.edu.haust.campusassistant.feature.home.parseHomeWidgets
import cn.edu.haust.campusassistant.feature.home.removeHomeWidget
import cn.edu.haust.campusassistant.feature.home.toggleHomeWidgetSpan
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.ExamItem
import cn.edu.haust.scraper.model.DataTrustLevel
import com.github.takahirom.roborazzi.captureRoboImage
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class HomeDashboardWidgetsTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun widgetSerializationAndEditingOperationsAreDeterministic() {
        assertEquals(DEFAULT_HOME_WIDGETS, parseHomeWidgets(""))
        assertEquals(emptyList<HomeWidgetPlacement>(), parseHomeWidgets(HOME_WIDGETS_EMPTY_SENTINEL))
        assertEquals(HOME_WIDGETS_EMPTY_SENTINEL, encodeHomeWidgets(emptyList()))
        assertEquals("", encodeHomeWidgets(DEFAULT_HOME_WIDGETS))

        val added = addHomeWidget(DEFAULT_HOME_WIDGETS, HomeWidgetType.CHARGERS)
        assertEquals(3, added.size)
        assertEquals(added, addHomeWidget(added, HomeWidgetType.CHARGERS))

        val toggled = toggleHomeWidgetSpan(added, HomeWidgetType.CHARGERS)
        assertEquals(HomeWidgetSpan.FULL, toggled.last().span)

        val moved = moveHomeWidget(toggled, HomeWidgetType.CHARGERS, -1)
        assertEquals(HomeWidgetType.CHARGERS, moved[1].type)

        val encoded = encodeHomeWidgets(moved)
        assertEquals(moved, parseHomeWidgets(encoded))

        // Tolerate corrupted or duplicate tokens gracefully
        val recovered = parseHomeWidgets("unknown:full,chargers:full,chargers:half,parcels:bad")
        assertEquals(
            listOf(
                HomeWidgetPlacement(HomeWidgetType.CHARGERS, HomeWidgetSpan.FULL),
                HomeWidgetPlacement(HomeWidgetType.PARCELS, HomeWidgetSpan.HALF),
            ),
            recovered,
        )

        val emptied = moved.fold(moved) { acc, item -> removeHomeWidget(acc, item.type) }
        assertTrue(emptied.isEmpty())
    }

    @Test
    fun rowPackingPairsAdjacentHalfWidgetsAndIsolatesFullWidgets() {
        val items = listOf(
            HomeWidgetPlacement(HomeWidgetType.TODAY_CLASSES, HomeWidgetSpan.FULL),
            HomeWidgetPlacement(HomeWidgetType.CHAOXING_TODO, HomeWidgetSpan.HALF),
            HomeWidgetPlacement(HomeWidgetType.ELECTRICITY, HomeWidgetSpan.HALF),
            HomeWidgetPlacement(HomeWidgetType.CHARGERS, HomeWidgetSpan.HALF),
            HomeWidgetPlacement(HomeWidgetType.EXAM_COUNTDOWN, HomeWidgetSpan.FULL),
        )
        val rows = packHomeWidgetRows(items)
        assertEquals(4, rows.size)
        assertEquals(listOf(HomeWidgetType.TODAY_CLASSES), rows[0].map { it.type })
        assertEquals(listOf(HomeWidgetType.CHAOXING_TODO, HomeWidgetType.ELECTRICITY), rows[1].map { it.type })
        assertEquals(listOf(HomeWidgetType.CHARGERS), rows[2].map { it.type })
        assertEquals(listOf(HomeWidgetType.EXAM_COUNTDOWN), rows[3].map { it.type })
    }

    @Test
    fun homeWidgetsSupportInlineEditingSizeToggleAndGalleryAddition() {
        var persistedRaw: String? = null
        val today = LocalDate.of(2027, 1, 1)
        val snapshot = CampusSnapshot(
            username = "202401010101",
            courses = CampusData(
                items = listOf(
                    CourseItem(
                        id = "c1",
                        name = "高等数学 A",
                        teacher = "王老师",
                        room = "公教2-301",
                        dayOfWeek = today.dayOfWeek.value,
                        startPeriod = 1,
                        endPeriod = 2,
                        weeks = listOf(18),
                        weeksText = "1-18周",
                    ),
                ),
                trust = DataTrustLevel.TRUSTED_LIVE,
            ),
            exams = CampusData(
                items = listOf(
                    ExamItem(
                        id = "e1",
                        courseName = "数据结构",
                        dateText = "2027-01-05",
                        timeText = "09:00-11:00",
                        room = "公教1-205",
                        seatNumber = "18",
                        status = "正常",
                    ),
                ),
                trust = DataTrustLevel.TRUSTED_LIVE,
            ),
        )
        val settings = AppSettings(
            activeUsername = "202401010101",
            dormBalance = ElectricityBalanceCache(yuan = 38.5, kwh = 64.0),
            airconBalance = ElectricityBalanceCache(yuan = 16.2, kwh = 28.0),
        )

        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                WinterHomeDashboardScreen(
                    data = snapshot,
                    settings = settings,
                    chaoxingSummary = ChaoxingSummary(
                        loggedIn = true,
                        todoCount = 3,
                        urgentCount = 1,
                        nextTitle = "链表实验报告",
                        nextCourse = "数据结构",
                    ),
                    chargerSnapshot = ChargerSnapshot(
                        totalStations = 42,
                        totalPorts = 920,
                        freePorts = 268,
                        chargingPorts = 640,
                    ),
                    selectedCampus = MapCampusId.KAIYUAN,
                    noticeUnreadCount = 2,
                    today = today,
                    termStart = LocalDate.of(2026, 8, 31),
                    week = 18,
                    busy = false,
                    refreshing = false,
                    bottomPadding = 96.dp,
                    onToggleCampus = {},
                    onRefresh = {},
                    onLogin = {},
                    onOpenMap = {},
                    onOpenNoticesTab = {},
                    onOpenChaoxingTab = {},
                    onOpenGradesTab = {},
                    onOpenChargersTab = {},
                    onOpenSchedule = {},
                    onOpenClassrooms = {},
                    onOpenExams = {},
                    onOpenFitness = {},
                    onOpenFood = {},
                    onOpenAssistant = {},
                    onOpenParcels = {},
                    onOpenMentors = {},
                    onOpenUjing = {},
                    onOpenPanda = {},
                    onOpenElectricity = {},
                    onOpenElectives = {},
                    onOpenGuide = {},
                    onUpdateHomeWidgets = { persistedRaw = it },
                )
            }
        }

        composeRule.onNodeWithText("首页小组件").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("今日课表").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("高等数学 A").assertIsDisplayed()
        composeRule.onNodeWithText("宿舍电费").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("build/outputs/home_widgets_normal.png")

        // 进入原地编辑模式，将今日课表从默认小卡切换为宽卡并截图验收
        composeRule.onNodeWithText("编辑").performScrollTo().performClick()
        composeRule.onNodeWithText("编辑中").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("切换今日课表尺寸").performScrollTo().performClick()
        composeRule.waitForIdle()
        assertTrue(persistedRaw.orEmpty().contains("today_classes:full"))
        composeRule.onRoot().captureRoboImage("build/outputs/home_widgets_editing.png")

        // 退出编辑模式，通过“添加”画廊新增“校园充电桩”小组件
        composeRule.onNodeWithText("完成").performScrollTo().performClick()
        composeRule.onNodeWithText("添加").performScrollTo().performClick()
        composeRule.onNodeWithText("编辑首页小组件").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("添加校园充电桩小组件到首页").performClick()
        composeRule.onNodeWithContentDescription("关闭小组件编辑").performClick()
        composeRule.waitForIdle()

        assertTrue(persistedRaw.orEmpty().contains("chargers:half"))
        composeRule.onNodeWithText("校园充电桩").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("268 空闲端口").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("U净").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("胖达生活").assertIsDisplayed()
        composeRule.onNodeWithText("学期报告").assertIsDisplayed()
        composeRule.onNodeWithText("期末突击模式").performScrollTo().assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("build/outputs/home_campus_life_bottom.png")
    }
}
