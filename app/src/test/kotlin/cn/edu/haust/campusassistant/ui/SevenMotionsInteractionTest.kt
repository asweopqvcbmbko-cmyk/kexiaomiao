package cn.edu.haust.campusassistant.ui

import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.BindNavChromeCollapse
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.DownloadIconState
import cn.edu.haust.campusassistant.core.designsystem.DownloadVisualState
import cn.edu.haust.campusassistant.core.designsystem.DynamicAmbientAtmosphereOverlay
import cn.edu.haust.campusassistant.core.designsystem.DynamicAmbientSkyBackdrop
import cn.edu.haust.campusassistant.core.designsystem.FavoriteIconStyle
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidExpandableSearchBar
import cn.edu.haust.campusassistant.core.designsystem.LocalNavChromeCollapse
import cn.edu.haust.campusassistant.core.designsystem.MorphingCheckIcon
import cn.edu.haust.campusassistant.core.designsystem.MorphingDownloadIcon
import cn.edu.haust.campusassistant.core.designsystem.MorphingFavoriteIcon
import cn.edu.haust.campusassistant.core.designsystem.NavChromeCollapseState
import cn.edu.haust.campusassistant.core.designsystem.ThemeRevealController
import cn.edu.haust.campusassistant.core.designsystem.ThemeRevealHost
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.feature.assistant.FloatingKxmCatOverlay
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackEvent
import cn.edu.haust.campusassistant.feature.assistant.KxmCatOneShotMemory
import cn.edu.haust.campusassistant.feature.assistant.KxmCatReaction
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingUiState
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.scraper.campusmap.MapCampusId
import com.github.takahirom.roborazzi.captureRoboImage
import java.time.LocalDate
import java.time.LocalTime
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
class SevenMotionsInteractionTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun navChromeTracksTheNewScrollSourceAndResetsOnExit() {
        val chrome = NavChromeCollapseState()
        var compactSource by mutableStateOf(false)
        var visible by mutableStateOf(true)
        val first by mutableStateOf(0.8f)
        val second by mutableStateOf(0.25f)
        rule.setContent {
            CompositionLocalProvider(LocalNavChromeCollapse provides chrome) {
                if (visible) {
                    val source = if (compactSource) ({ second }) else ({ first })
                    BindNavChromeCollapse(source)
                }
            }
        }
        rule.runOnIdle { assertEquals(0.8f, chrome.progress, 0.001f) }
        rule.runOnIdle { compactSource = true }
        rule.runOnIdle { assertEquals(0.25f, chrome.progress, 0.001f) }
        rule.runOnIdle { visible = false }
        rule.runOnIdle { assertEquals(0f, chrome.progress, 0.001f) }
    }

    @Test
    fun searchBarMorphPredictiveCancelPreservesQueryAndCommitCollapses() {
        var query by mutableStateOf("")
        var expanded by mutableStateOf(false)
        lateinit var dispatcher: OnBackPressedDispatcher

        rule.setContent {
            dispatcher = checkNotNull(LocalOnBackPressedDispatcherOwner.current).onBackPressedDispatcher
            KeXiaoMiaoTheme(darkTheme = false) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground).padding(16.dp)) {
                    LiquidExpandableSearchBar(
                        query = query,
                        onQueryChange = { query = it },
                        placeholder = "搜索课程或地点",
                        expanded = expanded,
                        onExpandedChange = { expanded = it },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
        rule.mainClock.autoAdvance = false
        rule.onNodeWithContentDescription("搜索").performClick()
        repeat(6) { rule.mainClock.advanceTimeByFrame() }
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_search_mid_light.png")
        rule.mainClock.advanceTimeBy(400)
        rule.waitForIdle()
        rule.runOnUiThread { query = "图书馆" }
        rule.waitForIdle()

        // Predictive back drag -> cancel preserves query and keeps expanded
        rule.runOnUiThread {
            dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 100f, 0f, BackEventCompat.EDGE_LEFT))
            dispatcher.dispatchOnBackProgressed(BackEventCompat(120f, 100f, 0.55f, BackEventCompat.EDGE_LEFT))
        }
        repeat(2) { rule.mainClock.advanceTimeByFrame() }
        rule.runOnUiThread { dispatcher.dispatchOnBackCancelled() }
        rule.mainClock.advanceTimeBy(400)
        rule.waitForIdle()
        assertTrue(expanded)
        assertEquals("图书馆", query)

        // Commit collapses search bar only
        rule.runOnUiThread {
            dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 100f, 0f, BackEventCompat.EDGE_LEFT))
            dispatcher.dispatchOnBackProgressed(BackEventCompat(160f, 100f, 0.8f, BackEventCompat.EDGE_LEFT))
            dispatcher.onBackPressed()
        }
        rule.mainClock.advanceTimeBy(400)
        rule.waitForIdle()
        assertFalse(expanded)
    }

    @Test
    fun morphingIconsShowcaseLightAndDarkAndRecycleGuard() {
        var favSelected by mutableStateOf(false)
        var favId by mutableStateOf("item-1")
        var checked by mutableStateOf(false)
        var dlState by mutableStateOf(DownloadIconState(DownloadVisualState.INDETERMINATE))
        var dark by mutableStateOf(false)

        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = dark) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground).padding(24.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            MorphingFavoriteIcon(favId, favSelected, { favSelected = !favSelected }, style = FavoriteIconStyle.HEART)
                            MorphingFavoriteIcon(favId, favSelected, { favSelected = !favSelected }, style = FavoriteIconStyle.BOOKMARK, activeTint = IrisKeepsake.palette.iris)
                            MorphingCheckIcon("t1", checked, if (checked) "撤销完成" else "标记完成", IrisKeepsake.palette.grey, IrisKeepsake.palette.hueTeal, { checked = !checked })
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            MorphingDownloadIcon("d1", DownloadIconState(DownloadVisualState.IDLE))
                            MorphingDownloadIcon("d2", dlState)
                            MorphingDownloadIcon("d3", DownloadIconState(DownloadVisualState.PROGRESS, 0.65f))
                            MorphingDownloadIcon("d4", DownloadIconState(DownloadVisualState.SUCCESS))
                            MorphingDownloadIcon("d5", DownloadIconState(DownloadVisualState.FAILED))
                        }
                    }
                }
            }
        }
        rule.mainClock.autoAdvance = false
        assertEquals(2, rule.onAllNodes(hasContentDescription("收藏资料")).fetchSemanticsNodes().size)
        // Trigger real toggle
        rule.runOnUiThread {
            favSelected = true
            checked = true
            dlState = DownloadIconState(DownloadVisualState.SUCCESS)
            Snapshot.sendApplyNotifications()
        }
        repeat(6) { rule.mainClock.advanceTimeByFrame() }
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_icons_mid_light.png")
        rule.mainClock.advanceTimeBy(400)
        rule.runOnUiThread {
            dark = true
            favId = "item-2" // recycled item must snap cleanly without crashing
            favSelected = false
            Snapshot.sendApplyNotifications()
        }
        rule.mainClock.advanceTimeBy(200)
        repeat(2) { rule.mainClock.advanceTimeByFrame() }
        rule.waitForIdle()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_icons_dark.png")
        rule.onAllNodes(hasContentDescription("收藏资料")).fetchSemanticsNodes().let {
            assertTrue("Expected >= 2 favorite icons, got ${it.size}", it.size >= 2)
        }
    }

    @Test
    fun collapsibleHeaderUpdatesNavChromeWithoutJumping() {
        val chrome = NavChromeCollapseState()
        val listStateRef = mutableStateOf<androidx.compose.foundation.lazy.LazyListState?>(null)
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                CompositionLocalProvider(LocalNavChromeCollapse provides chrome) {
                    val listState = rememberLazyListState()
                    listStateRef.value = listState
                    val collapse = rememberLazyListCollapseProgress(listState, collapseRange = 64.dp)
                    LiquidDetailScaffold(
                        title = "校园通知与公告聚合标题",
                        subtitle = "未读 5 条 · 订阅 3/6",
                        scrollCollapseProgress = { collapse.value },
                    ) { insets ->
                        LazyColumn(
                            state = listState,
                            contentPadding = PaddingValues(top = insets.calculateTopPadding() + 8.dp, bottom = 16.dp),
                        ) {
                            items(30) { idx ->
                                Box(Modifier.fillMaxWidth().height(72.dp).padding(horizontal = 16.dp, vertical = 6.dp)) {
                                    Text("通知条目 #$idx")
                                }
                            }
                        }
                    }
                }
            }
        }
        rule.waitForIdle()
        assertEquals(0f, chrome.progress, 0.01f)
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_header_expanded_light.png")

        rule.runOnUiThread {
            val state = checkNotNull(listStateRef.value)
            state.requestScrollToItem(index = 0, scrollOffset = 180)
        }
        rule.waitForIdle()
        assertTrue("Expected collapsed progress > 0.5, got ${chrome.progress}", chrome.progress > 0.5f)
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_header_collapsed_light.png")
    }

    @Test
    fun themeRevealSwitchesWithoutDuplicateTreeOrLeak() {
        var dark by mutableStateOf(false)
        val controller = ThemeRevealController()
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = dark) {
                ThemeRevealHost(darkTheme = dark, systemDark = false, controller = controller) {
                    Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground), contentAlignment = Alignment.Center) {
                        Text(if (dark) "暗色模式已生效" else "亮色模式已生效")
                    }
                }
            }
        }
        rule.waitForIdle()
        rule.mainClock.autoAdvance = false
        rule.onNodeWithText("亮色模式已生效").assertIsDisplayed()
        rule.runOnUiThread {
            controller.requestDarkToggle(nextDark = true, originInScreenPx = Offset(300f, 500f)) {
                dark = true
            }
            Snapshot.sendApplyNotifications()
        }
        repeat(6) { rule.mainClock.advanceTimeByFrame() }
        assertTrue("Expected dark theme to be applied via ThemeRevealHost", dark)
        rule.mainClock.advanceTimeBy(180)
        rule.mainClock.advanceTimeByFrame()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_theme_mid_reveal.png")
        rule.mainClock.advanceTimeBy(450)
        repeat(4) { rule.mainClock.advanceTimeByFrame() }
        rule.waitForIdle()
        rule.onNodeWithText("暗色模式已生效").assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_theme_dark.png")
    }

    @Test
    fun classicPullKeepsGestureAndDoesNotShowWinterArt() {
        var calls = 0
        var refreshing by mutableStateOf(false)
        var style by mutableStateOf(UiStyle.CLASSIC)
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = style) {
                CatPullToRefreshContainer(
                    refreshing = refreshing,
                    enabled = !refreshing,
                    onRefresh = {
                        calls++
                        refreshing = true
                    },
                ) {
                    LazyColumn(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                        items(24) { Text("资料 ${it + 1}", Modifier.padding(20.dp)) }
                    }
                }
            }
        }
        val pet = rule.onNodeWithTag("winter-refresh-pet", useUnmergedTree = true)
        rule.onRoot().performTouchInput {
            down(center)
            moveBy(Offset(0f, height * 0.09f))
            moveBy(Offset(0f, height * 0.22f))
        }
        rule.onNodeWithText("松开即可刷新").assertIsDisplayed()
        rule.onNodeWithContentDescription("松开即可刷新")
            .captureRoboImage("src/test/snapshots/images/refresh_classic_armed.png")
        pet.assertDoesNotExist()
        rule.runOnIdle { assertEquals(0, calls) }
        rule.onRoot().performTouchInput { up() }
        rule.onNodeWithText("正在同步…").assertIsDisplayed()
        rule.onNodeWithText("🐱").assertDoesNotExist()
        pet.assertDoesNotExist()
        rule.runOnIdle {
            assertEquals(1, calls)
            style = UiStyle.WINTER
        }
        rule.onNodeWithText("科小喵正在同步…").assertIsDisplayed()
        pet.assertIsDisplayed()
        rule.runOnIdle { style = UiStyle.CLASSIC }
        rule.onNodeWithText("正在同步…").assertIsDisplayed()
        pet.assertDoesNotExist()
        rule.runOnIdle { assertEquals(1, calls) }
    }

    @Test
    fun classicDarkRefreshRetainsFailureTextWithoutMascotOrFallback() {
        var refreshing by mutableStateOf(true)
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, visualEffectMode = VisualEffectMode.LOW_POWER) {
                CatPullToRefreshContainer(
                    refreshing = refreshing,
                    enabled = false,
                    outcome = CatRefreshOutcome.FAILURE,
                    onRefresh = { error("Refresh already in progress") },
                ) { Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) }
            }
        }
        rule.onNodeWithText("正在同步…").assertIsDisplayed()
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread {
            refreshing = false
            Snapshot.sendApplyNotifications()
        }
        rule.mainClock.advanceTimeBy(180)
        rule.onNodeWithText("同步未完成，保留旧内容").assertIsDisplayed()
        rule.onNodeWithTag("winter-refresh-pet", useUnmergedTree = true).assertDoesNotExist()
        rule.onNodeWithText("🐱").assertDoesNotExist()
        rule.onNodeWithContentDescription("同步未完成，保留旧内容")
            .captureRoboImage("src/test/snapshots/images/refresh_classic_failure_dark.png")
        rule.mainClock.advanceTimeBy(1500)
        rule.onNodeWithText("同步未完成，保留旧内容").assertDoesNotExist()
    }

    @Test
    fun winterHomeAmbientAndCatPullToRefreshStates() {
        var refreshing by mutableStateOf(false)
        var outcome by mutableStateOf(CatRefreshOutcome.IDLE)
        var event by mutableStateOf<KxmCatFeedbackEvent?>(null)
        KxmCatOneShotMemory.clearForTest()

        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize()) {
                    WinterHomeDashboardScreen(
                        data = CampusSnapshot(),
                        settings = AppSettings(),
                        chaoxingSummary = ChaoxingSummary(),
                        selectedCampus = MapCampusId.XIYUAN,
                        noticeUnreadCount = 1,
                        today = LocalDate.of(2027, 1, 1),
                        currentTime = LocalTime.of(20, 30),
                        termStart = LocalDate.of(2026, 8, 31),
                        week = 18,
                        busy = false,
                        refreshing = refreshing,
                        refreshOutcome = outcome,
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
                    )
                    FloatingKxmCatOverlay(
                        visible = true,
                        opened = false,
                        onOpenedChange = {},
                        onHidePet = {},
                        onOpenFullAssistant = {},
                        data = CampusSnapshot(),
                        study = ChaoxingUiState(),
                        selectedCampus = MapCampusId.XIYUAN,
                        today = LocalDate.of(2027, 1, 1),
                        week = 18,
                        bottomPadding = 96.dp,
                        externalEvent = event,
                    )
                }
            }
        }
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread {
            event = KxmCatFeedbackEvent("test-happy-1", KxmCatReaction.HAPPY_TODOS_DONE)
            Snapshot.sendApplyNotifications()
        }
        repeat(8) { rule.mainClock.advanceTimeByFrame() }
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_home_night_cat_dark.png")

        rule.runOnUiThread {
            refreshing = true
            outcome = CatRefreshOutcome.REFRESHING
            Snapshot.sendApplyNotifications()
        }
        repeat(10) { rule.mainClock.advanceTimeByFrame() }
        rule.mainClock.advanceTimeBy(180)
        rule.mainClock.advanceTimeByFrame()
        rule.onNodeWithText("科小喵正在同步…").assertIsDisplayed()
        rule.onNodeWithTag("winter-refresh-pet", useUnmergedTree = true).assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_cat_refresh_dark.png")

        rule.runOnUiThread {
            outcome = CatRefreshOutcome.FAILURE
            refreshing = false
            Snapshot.sendApplyNotifications()
        }
        repeat(10) { rule.mainClock.advanceTimeByFrame() }
        rule.mainClock.advanceTimeBy(180)
        rule.mainClock.advanceTimeByFrame()
        rule.onNodeWithText("同步未完成，保留旧内容").assertIsDisplayed()
        rule.mainClock.advanceTimeBy(1500)
        KxmCatOneShotMemory.clearForTest()
    }

    @Test
    fun lowPowerAmbientAndCatPullDoNotCrash() {
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, visualEffectMode = VisualEffectMode.LOW_POWER) {
                CatPullToRefreshContainer(refreshing = false, enabled = true, onRefresh = {}) {
                    Box(Modifier.fillMaxSize()) {
                        DynamicAmbientSkyBackdrop(
                            today = LocalDate.of(2027, 1, 1),
                            nowTime = LocalTime.of(12, 0),
                            darkTheme = false,
                            isVisible = true,
                        )
                        DynamicAmbientAtmosphereOverlay(
                            today = LocalDate.of(2027, 1, 1),
                            nowTime = LocalTime.of(12, 0),
                            darkTheme = false,
                            isVisible = true,
                        )
                        Text("低功耗模式就绪", Modifier.align(Alignment.Center), color = Color.White)
                    }
                }
            }
        }
        rule.onNodeWithText("低功耗模式就绪").assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/motion7_ambient_day_light.png")
    }
}
