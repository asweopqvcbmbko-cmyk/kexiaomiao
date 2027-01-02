package cn.edu.haust.campusassistant.ui

import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToKeyAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToKey
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.AppTab
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.chargers.ChargersContent
import cn.edu.haust.campusassistant.feature.chargers.ChargersUiState
import cn.edu.haust.campusassistant.feature.main.TabBackPolicy
import cn.edu.haust.scraper.chargers.ChargerAppConfig
import cn.edu.haust.scraper.chargers.ChargerConnector
import cn.edu.haust.scraper.chargers.ChargerJump
import cn.edu.haust.scraper.chargers.ChargerSiteContentItem
import cn.edu.haust.scraper.chargers.ChargerSiteDetailResponse
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.chargers.ChargerStationItem
import com.github.takahirom.roborazzi.captureRoboImage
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
class ChargersVisualParityTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun sampleState(withDetail: Boolean = false): ChargersUiState {
        val rows = listOf(
            ChargerSiteRow(
                key = "zzsx|河科大开元校区乾园8|a1",
                provider = "zzsx",
                providerName = "双新电器",
                name = "乾园8号楼",
                rawName = "河科大开元校区乾园8",
                areaId = "a1",
                zoneLabel = "北区",
                deviceCount = 3,
                totalPorts = 30,
                freePorts = 12,
                chargingPorts = 18,
                maxElapsedMinutes = 240,
                distanceMeters = 180,
                lat = 34.607,
                lng = 112.416,
                full = false,
                jump = ChargerJump("双新电器", "wx1234567890"),
            ),
            ChargerSiteRow(
                key = "isfdz|河科大小北门大功率1|a2",
                provider = "isfdz",
                providerName = "大功率快充",
                name = "小北门大功率1",
                rawName = "河科大小北门大功率1",
                areaId = "a2",
                zoneLabel = null,
                deviceCount = 2,
                totalPorts = 16,
                freePorts = 0,
                chargingPorts = 16,
                maxElapsedMinutes = 510,
                distanceMeters = 420,
                lat = 34.611,
                lng = 112.418,
                full = true,
            ),
        )
        val detail = if (withDetail) {
            ChargerSiteDetailResponse(
                name = "河科大开元校区乾园8",
                provider = "zzsx",
                totalPorts = 10,
                freePorts = 4,
                chargingPorts = 4,
                generatedAt = "2026-12-29T04:05:00Z",
                devices = listOf(
                    ChargerStationItem(
                        provider = "zzsx",
                        stationId = "QY8-01",
                        name = "河科大开元校区乾园8",
                        zone = "north",
                        totalPorts = 10,
                        freePorts = 4,
                        chargingPorts = 4,
                        jump = ChargerJump("双新电器", "wx1234567890"),
                        connectors = listOf(
                            ChargerConnector("01", "AVAILABLE"),
                            ChargerConnector("02", "CHARGING", elapsedMinutes = 120.0, chargingSince = "2026-12-29T02:05:00Z"),
                            ChargerConnector("03", "CHARGING", elapsedMinutes = 420.0, chargingSince = "2026-12-28T21:05:00Z"),
                            ChargerConnector("04", "AVAILABLE"),
                            ChargerConnector("05", "FAULT"),
                            ChargerConnector("06", "OFFLINE"),
                            ChargerConnector("07", "CHARGING", elapsedMinutes = 300.0),
                            ChargerConnector("08", "AVAILABLE"),
                            ChargerConnector("09", "CHARGING", elapsedMinutes = 540.0),
                            ChargerConnector("10", "AVAILABLE"),
                        ),
                    ),
                ),
            )
        } else null
        val config = ChargerAppConfig(
            siteContent = ChargerSiteContentItem(
                bannerTitle = "校内电动自行车安全充电提示",
                rate = "约 0.55 元/度 · 充满自停",
                rateDetails = listOf("按实际充电功率阶梯计费，预付费退余款", "单次充电上限 12 小时自动断电保护"),
                noticeTitle = "充电须知",
                noticeLines = listOf("请确认插口指示灯亮起后再离开", "状态存在数秒采集延迟，以现场为准"),
            ),
        )
        return ChargersUiState(
            snapshot = ChargerSnapshot(
                rows = rows,
                totalStations = 2,
                totalDevices = 5,
                totalPorts = 46,
                freePorts = 12,
                chargingPorts = 34,
                ageSec = 14,
                syncedAt = "2026-12-29T04:05:00Z",
            ),
            appConfig = config,
            favorites = setOf(rows[0].key),
            selectedSite = if (withDetail) rows[0] else null,
            siteDetail = detail,
        )
    }

    @Test
    @Config(qualifiers = "w412dp-h915dp-560dpi")
    fun chargerSearchScrollsUnderTheCollapsedHeader() {
        val base = sampleState()
        val rows = List(10) { i ->
            base.snapshot.rows.first().copy(key = "site-$i", name = "乾园${i + 1}号楼")
        }
        val state = base.copy(snapshot = base.snapshot.copy(rows = rows), favorites = emptySet())
        composeRule.setContent {
            TestPage(dark = false, scale = 1f) { ChargersContent(state = state) }
        }
        composeRule.scrollUnderHeader("search_bar", 32)
        composeRule.onNodeWithText("充电桩").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("搜索充电楼栋").assertIsDisplayed()
        composeRule.capturePage("chargers_header_search_light")
        composeRule.assertSmoothHeaderEdges()
        composeRule.onNodeWithText("有空闲").performClick()
        composeRule.onNodeWithText("乾园1号楼").assertIsDisplayed()
    }

    @Test
    fun chargersList_lightThemeAndFilterSwitch() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChargersContent(state = sampleState())
                }
            }
        }
        composeRule.onNodeWithText("充电桩").assertIsDisplayed()
        composeRule.onNodeWithText("开元校区").assertIsDisplayed()
        composeRule.onNodeWithText("电桩遥测在线").assertIsDisplayed()
        composeRule.onNodeWithText("有空闲").assertIsDisplayed()
        composeRule.onNodeWithText("乾园8号楼").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chargers_list_light.png")

        composeRule.onNodeWithText("有空闲").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("乾园8号楼").assertIsDisplayed()
    }

    @Test
    fun chargersSiteDetail_darkTheme() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChargersContent(state = sampleState(withDetail = true))
                }
            }
        }
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.onNodeWithText("北侧区").assertIsDisplayed()
        composeRule.onNodeWithText("推荐 01 号").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chargers_detail_dark.png")
    }

    @Test
    fun visitSiteAndPortThenReturnOneLevelAtATime() {
        val list = sampleState()
        val site = sampleState(withDetail = true)
        var state by mutableStateOf(list)
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                ChargersContent(state = state, onOpenSite = { state = site }, onCloseSite = { state = list })
            }
        }
        composeRule.onNodeWithText("乾园8号楼").performClick()
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("03 号口，充电中", substring = true)
            .performScrollTo().performClick()
        composeRule.onNodeWithText("充电详情").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("返回").performClick()
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("返回").performClick()
        composeRule.onNodeWithText("乾园8号楼").assertIsDisplayed()
        composeRule.onNodeWithText("充电详情").assertDoesNotExist()
    }

    @Test
    fun middlePortRestoresFilteredListDuringBackPreviewAndAfterReturn() {
        val base = sampleState(withDetail = true)
        val detail = checkNotNull(base.siteDetail)
        val template = detail.devices.single()
        val devices = (1..30).map { id ->
            template.copy(
                stationId = "device-$id",
                zone = if (id % 2 == 0) "south" else "north",
                connectors = listOf(ChargerConnector("$id", "AVAILABLE")),
            )
        }
        val site = base.copy(siteDetail = detail.copy(devices = devices))
        lateinit var dispatcher: OnBackPressedDispatcher
        composeRule.setContent {
            dispatcher = checkNotNull(LocalOnBackPressedDispatcherOwner.current).onBackPressedDispatcher
            KeXiaoMiaoTheme(darkTheme = false) { ChargersContent(state = site) }
        }
        composeRule.onNodeWithText("南区").performScrollTo().performClick()
        composeRule.onNode(hasScrollToKeyAction()).performScrollToKey("zzsx|device-12")
            .performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 93f) }
        fun port() = composeRule.onNodeWithContentDescription("16 号口，空闲")
        val originalTop = port().assertIsDisplayed().fetchSemanticsNode().boundsInRoot.top
        port().performClick()
        fun detailButton() = composeRule.onNodeWithContentDescription("刷新插口详情")
        detailButton().assertIsDisplayed()
        port().assertDoesNotExist()

        fun preview() {
            composeRule.mainClock.autoAdvance = false
            composeRule.runOnUiThread {
                dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 100f, 0f, BackEventCompat.EDGE_LEFT))
                dispatcher.dispatchOnBackProgressed(BackEventCompat(120f, 100f, .55f, BackEventCompat.EDGE_LEFT))
            }
            repeat(8) {
                composeRule.mainClock.advanceTimeByFrame()
                composeRule.waitForIdle()
            }
            detailButton().assertExists()
            port().assertExists()
            composeRule.onNodeWithText("device-15").assertDoesNotExist()
        }
        fun checkRestored() {
            detailButton().assertDoesNotExist()
            assertEquals(originalTop, port().assertIsDisplayed().fetchSemanticsNode().boundsInRoot.top, 1f)
            composeRule.onNodeWithText("device-15").assertDoesNotExist()
        }

        preview()
        composeRule.runOnUiThread { dispatcher.dispatchOnBackCancelled() }
        composeRule.mainClock.autoAdvance = true
        detailButton().assertIsDisplayed()
        port().assertDoesNotExist()
        preview()
        composeRule.runOnUiThread { dispatcher.onBackPressed() }
        composeRule.mainClock.autoAdvance = true
        checkRestored()
        port().performClick()
        detailButton().assertIsDisplayed()
        composeRule.onNodeWithContentDescription("返回").performClick()
        checkRestored()
    }

    @Test
    fun stationRefreshFailureKeepsCachedRows() {
        val ready = sampleState()
        var state by mutableStateOf(ready)
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                ChargersContent(state = state)
            }
        }
        composeRule.onNodeWithText("乾园8号楼").assertIsDisplayed()
        composeRule.runOnIdle { state = ready.copy(refreshing = true) }
        composeRule.onNodeWithText("乾园8号楼").assertExists()
        composeRule.runOnIdle {
            state = ready.copy(snapshot = ready.snapshot.copy(error = "测试刷新失败", localCache = true))
        }
        composeRule.onNodeWithText("测试刷新失败，当前显示本机离线缓存。").assertIsDisplayed()
        composeRule.onNodeWithText("乾园8号楼").assertExists()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chargers_refresh_cached.png")
        composeRule.runOnIdle { state = ready }
        composeRule.onNodeWithText("测试刷新失败，当前显示本机离线缓存。").assertDoesNotExist()
        composeRule.onNodeWithText("乾园8号楼").assertIsDisplayed()
    }

    @Test
    fun switchingSitesKeepsEachStationsDevicesUntilExitCompletes() {
        val first = sampleState(withDetail = true)
        val detail = checkNotNull(first.siteDetail)
        val other = first.copy(
            selectedSite = checkNotNull(first.selectedSite).copy(key = "fixture-b", name = "乾园9号楼"),
            siteDetail = detail.copy(devices = listOf(detail.devices.single().copy(stationId = "QY9-01"))),
        )
        var state by mutableStateOf(first)
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) { ChargersContent(state = state) }
        }
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.mainClock.autoAdvance = false
        composeRule.runOnUiThread { state = other }
        repeat(9) {
            composeRule.mainClock.advanceTimeByFrame()
            composeRule.waitForIdle()
        }
        composeRule.onNodeWithText("QY8-01").assertExists()
        composeRule.onNodeWithText("QY9-01").assertExists()
        composeRule.mainClock.autoAdvance = true
        composeRule.onNodeWithText("QY8-01").assertDoesNotExist()
        composeRule.onNodeWithText("QY9-01").assertIsDisplayed()
    }

    @Test
    fun hiddenOrCoveredChargerPageCannotClaimBack() {
        val hidden = TabBackPolicy(AppTab.RESOURCES, covered = false, chargerDetailOpen = true, profileDetailOpen = false)
        assertFalse(hidden.chargerBackEnabled)
        assertFalse(hidden.detailVisible)
        assertTrue(hidden.returnHomeEnabled)
        val covered = TabBackPolicy(AppTab.CHARGERS, covered = true, chargerDetailOpen = true, profileDetailOpen = false)
        assertFalse(covered.chargerBackEnabled)
        assertFalse(covered.returnHomeEnabled)
    }

    @Test
    fun pagerBackClosesPortThenSiteBeforeHomeAndRetainsTheExitingDevice() {
        val list = sampleState()
        val site = sampleState(withDetail = true)
        var state by mutableStateOf(site)
        var homeRequests = 0
        lateinit var dispatcher: OnBackPressedDispatcher
        composeRule.setContent {
            dispatcher = checkNotNull(LocalOnBackPressedDispatcherOwner.current).onBackPressedDispatcher
            KeXiaoMiaoTheme(darkTheme = false) {
                val tabs = AppTab.entries
                val pager = rememberPagerState(initialPage = AppTab.CHARGERS.ordinal) { tabs.size }
                var open by remember { mutableStateOf(false) }
                val policy = TabBackPolicy(tabs[pager.currentPage], false, open, false)
                HorizontalPager(pager, userScrollEnabled = !policy.detailVisible, beyondViewportPageCount = tabs.lastIndex) { page ->
                    if (tabs[page] == AppTab.CHARGERS) ChargersContent(
                        state = state,
                        onCloseSite = { state = list },
                        detailBackEnabled = policy.chargerBackEnabled,
                        onDetailVisibilityChange = { open = it },
                    )
                }
                // Same registration order as MainShellScreen, where the parent is registered last.
                BackHandler(enabled = policy.returnHomeEnabled) { homeRequests++ }
            }
        }
        composeRule.onNodeWithContentDescription("03 号口，充电中", substring = true).performScrollTo().performClick()
        composeRule.onNodeWithText("充电详情").assertIsDisplayed()
        composeRule.runOnIdle { dispatcher.onBackPressed() }
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.runOnIdle { assertEquals(0, homeRequests) }
        composeRule.mainClock.autoAdvance = false
        composeRule.runOnUiThread { dispatcher.onBackPressed() }
        repeat(10) {
            composeRule.mainClock.advanceTimeByFrame()
            composeRule.waitForIdle()
        }
        composeRule.runOnUiThread {
            assertEquals(list, state)
            assertEquals(0, homeRequests)
        }
        composeRule.onNodeWithText("QY8-01").assertIsDisplayed()
        composeRule.mainClock.autoAdvance = true
        composeRule.onNodeWithText("QY8-01").assertDoesNotExist()
        composeRule.runOnIdle { dispatcher.onBackPressed() }
        composeRule.runOnIdle { assertEquals(1, homeRequests) }
    }

    @Test
    fun chargersPortDetail_darkTheme() {
        val state = sampleState(withDetail = true)
        val device = state.siteDetail!!.devices.first()
        val chargingPort = device.connectors!!.first { it.connectorId == "03" }
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChargersContent(
                        state = state,
                        initialPort = device to chargingPort,
                    )
                }
            }
        }
        composeRule.onNodeWithText("充电详情").assertIsDisplayed()
        composeRule.onNodeWithText("这个口空了提醒我一次").assertIsDisplayed()
        composeRule.onNodeWithText("复制设备与插口号").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chargers_port_detail_dark.png")
    }
}
