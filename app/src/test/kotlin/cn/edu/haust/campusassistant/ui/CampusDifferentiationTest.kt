package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.data.CampusDirectory
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.assistant.FloatingKxmCatOverlay
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingUiState
import cn.edu.haust.campusassistant.feature.chargers.ChargersContent
import cn.edu.haust.campusassistant.feature.chargers.ChargersUiState
import cn.edu.haust.campusassistant.feature.chargers.classifyChargerCampus
import cn.edu.haust.campusassistant.feature.food.FoodCampusScope
import cn.edu.haust.campusassistant.feature.food.FoodSpot
import cn.edu.haust.campusassistant.feature.food.FoodTab
import cn.edu.haust.campusassistant.feature.food.bundledFoodCatalog
import cn.edu.haust.campusassistant.feature.food.inferredCampus
import cn.edu.haust.campusassistant.feature.food.mapTarget
import cn.edu.haust.campusassistant.feature.food.matchesFilter
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.campusassistant.feature.main.AutoUpdatePushDialog
import cn.edu.haust.campusassistant.feature.main.shouldAutoShowUpdatePrompt
import cn.edu.haust.campusassistant.feature.notices.NoticeCampusScope
import cn.edu.haust.campusassistant.feature.notices.NoticeTimeRange
import cn.edu.haust.campusassistant.feature.notices.NoticeTopicFilter
import cn.edu.haust.campusassistant.feature.notices.matchesCampusNoticeFilters
import cn.edu.haust.campusassistant.feature.parcels.ParcelParser
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.ProfileScreen
import cn.edu.haust.campusassistant.feature.profile.ProfileServices
import cn.edu.haust.campusassistant.feature.profile.ProfileUpdateState
import cn.edu.haust.campusassistant.feature.resources.ResourcesContent
import cn.edu.haust.campusassistant.feature.resources.ResourcesHubTab
import cn.edu.haust.campusassistant.feature.resources.ResourcesUiState
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.electricity.DormOption
import cn.edu.haust.scraper.notices.NoticeListItem
import cn.edu.haust.scraper.notices.NoticeSourceKind
import cn.edu.haust.scraper.updater.UpdateManifest
import androidx.compose.material3.Text
import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
class CampusDifferentiationTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun campusDirectory_profilesRoomInferenceMatchingAndDormOrdering_areAccurate() {
        val xiyuan = CampusDirectory.profile(MapCampusId.XIYUAN)
        val kaiyuan = CampusDirectory.profile(MapCampusId.KAIYUAN)

        assertEquals("西苑路 48 号", xiyuan.address)
        assertEquals("开元大道 263 号", kaiyuan.address)
        assertTrue(xiyuan.expressStations.any { "49号" in it.label })
        assertTrue(kaiyuan.expressStations.any { "乾园商业街" in it.label })

        // Room -> Campus inference
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferCampusForRoom("西苑3号楼205", MapCampusId.KAIYUAN))
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferCampusForRoom("3号楼205", MapCampusId.KAIYUAN))
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferCampusForRoom("南院实验楼102", MapCampusId.KAIYUAN))
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferCampusForRoom("齿轮制造工程实验室", MapCampusId.KAIYUAN))
        assertEquals(MapCampusId.KAIYUAN, CampusDirectory.inferCampusForRoom("公教2-301", MapCampusId.XIYUAN))
        assertEquals(MapCampusId.KAIYUAN, CampusDirectory.inferCampusForRoom("工科4号楼202", MapCampusId.XIYUAN))
        assertEquals(MapCampusId.KAIYUAN, CampusDirectory.inferCampusForRoom("嘉园12号楼", MapCampusId.XIYUAN))
        // Ambiguous room respects active fallback campus
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferCampusForRoom("图书馆301", MapCampusId.XIYUAN))
        assertEquals(MapCampusId.KAIYUAN, CampusDirectory.inferCampusForRoom("图书馆301", MapCampusId.KAIYUAN))

        // Classroom fuzzy campus matching ("西苑" -> "西苑校区")
        val apiCampuses = listOf("开元校区", "西苑校区")
        assertEquals("西苑校区", CampusDirectory.matchClassroomCampus(apiCampuses, "西苑"))
        assertEquals("开元校区", CampusDirectory.matchClassroomCampus(apiCampuses, "开元"))
        assertEquals("开元校区", CampusDirectory.matchClassroomCampus(apiCampuses, null))

        // Dorm option prioritization preserves all items while putting active campus first
        val dorms = listOf(
            DormOption("1", "开元嘉园1号楼"),
            DormOption("2", "西苑南院3号楼"),
            DormOption("3", "开元乾园8号楼"),
            DormOption("4", "西苑北院10号楼"),
        )
        val xiyuanFirst = CampusDirectory.prioritizeDormOptionsForCampus(dorms, MapCampusId.XIYUAN)
        assertEquals(4, xiyuanFirst.size)
        assertEquals(listOf("西苑南院3号楼", "西苑北院10号楼", "开元嘉园1号楼", "开元乾园8号楼"), xiyuanFirst.map { it.name })

        val kaiyuanFirst = CampusDirectory.prioritizeDormOptionsForCampus(dorms, MapCampusId.KAIYUAN)
        assertEquals(4, kaiyuanFirst.size)
        assertEquals(listOf("开元嘉园1号楼", "开元乾园8号楼", "西苑南院3号楼", "西苑北院10号楼"), kaiyuanFirst.map { it.name })

        // Notice campus tagging
        assertEquals(MapCampusId.XIYUAN, CampusDirectory.inferNoticeCampus("关于西苑校区停水检修的通知", "后勤管理处"))
        assertEquals(MapCampusId.KAIYUAN, CampusDirectory.inferNoticeCampus("开元校区图书馆寒假开放时间", "图书馆"))
        assertNull(CampusDirectory.inferNoticeCampus("关于西苑与开元校区校车时刻表调整", "校办"))
        assertNull(CampusDirectory.inferNoticeCampus("全校本科生期末考试安排", "教务处"))
    }

    @Test
    fun foodCatalog_separatesXiyuanAndKaiyuanCanteensAndNearby() {
        val rawArray = JSONObject(bundledFoodCatalog).getJSONArray("items")
        val items = (0 until rawArray.length()).map { i ->
            val obj = rawArray.getJSONObject(i)
            FoodSpot(
                id = obj.getString("id"),
                name = obj.getString("name"),
                canteen = obj.optString("area"),
                category = obj.optString("category"),
                address = obj.optString("address"),
                campus = obj.optString("campus"),
                mapBuilding = obj.optString("mapBuilding"),
            )
        }

        val xiyuanCanteens = items.filter { it.matchesFilter(FoodTab.Canteen, FoodCampusScope.XIYUAN, 0, emptySet()) }
        val kaiyuanCanteens = items.filter { it.matchesFilter(FoodTab.Canteen, FoodCampusScope.KAIYUAN, 0, emptySet()) }
        assertTrue(xiyuanCanteens.isNotEmpty())
        assertTrue(kaiyuanCanteens.isNotEmpty())
        assertTrue(xiyuanCanteens.all { it.inferredCampus() == MapCampusId.XIYUAN })
        assertTrue(kaiyuanCanteens.all { it.inferredCampus() == MapCampusId.KAIYUAN })

        val xiyuanNearby = items.filter { it.matchesFilter(FoodTab.Nearby, FoodCampusScope.XIYUAN, 0, emptySet()) }
        val kaiyuanNearby = items.filter { it.matchesFilter(FoodTab.Nearby, FoodCampusScope.KAIYUAN, 0, emptySet()) }
        assertTrue(xiyuanNearby.any { "涧西" in "${it.canteen} ${it.address}" })
        assertFalse(xiyuanNearby.any { "龙翔街" in "${it.canteen} ${it.address}" })
        assertTrue(kaiyuanNearby.any { "龙翔街" in "${it.canteen} ${it.address}" })
        assertFalse(kaiyuanNearby.any { "涧西" in it.canteen })

        // Shared drink items appear in both campuses
        val xiyuanDrinks = items.filter { it.matchesFilter(FoodTab.Extra, FoodCampusScope.XIYUAN, 2, emptySet()) }
        val kaiyuanDrinks = items.filter { it.matchesFilter(FoodTab.Extra, FoodCampusScope.KAIYUAN, 2, emptySet()) }
        assertEquals(xiyuanDrinks.size, kaiyuanDrinks.size)
        assertTrue(xiyuanDrinks.isNotEmpty())

        // Map target mapping for 西苑 dining spots
        val southCanteen = FoodSpot("t1", "南院食堂盖浇饭", "西苑 · 南院食堂", "canteen")
        assertEquals("西苑", southCanteen.mapTarget()?.campus)
        assertEquals("南院食堂（南苑餐厅）", southCanteen.mapTarget()?.building)
        val snackStreet = FoodSpot("t2", "烤冷面", "青滇路小吃街", "offcampus")
        assertEquals("西苑", snackStreet.mapTarget()?.campus)
        assertEquals("青滇路小吃街", snackStreet.mapTarget()?.building)
    }

    @Test
    fun parcelParser_separatesXiyuanAndKaiyuanSamplesAndStations() {
        val xiyuanParcels = ParcelParser.parsePaste(ParcelParser.sampleSmsForCampus(MapCampusId.XIYUAN))
        assertTrue(xiyuanParcels.size >= 2)
        assertTrue(xiyuanParcels.all { ParcelParser.stationCampus(it.station) == MapCampusId.XIYUAN })

        val kaiyuanParcels = ParcelParser.parsePaste(ParcelParser.sampleSmsForCampus(MapCampusId.KAIYUAN))
        assertTrue(kaiyuanParcels.size >= 3)
        assertTrue(kaiyuanParcels.all { ParcelParser.stationCampus(it.station) == MapCampusId.KAIYUAN })

        assertNull(ParcelParser.stationCampus("菜鸟驿站"))
    }

    @Test
    fun chargers_separatesXiyuanAndKaiyuanStations() {
        assertEquals(MapCampusId.XIYUAN, classifyChargerCampus("河科大西苑3号楼", "西苑3号楼", 34.663))
        assertEquals(MapCampusId.XIYUAN, classifyChargerCampus("未知站点", "未知站点", 34.665))
        assertEquals(MapCampusId.KAIYUAN, classifyChargerCampus("河科大开元校区乾园8", "乾园8号楼", 34.602))

        val mixedRows = listOf(
            ChargerSiteRow(
                key = "xy-1",
                provider = "zzsx",
                providerName = "双新电器",
                name = "西苑3号楼",
                rawName = "河科大西苑3号楼",
                areaId = "xy",
                zoneLabel = "南区",
                deviceCount = 1,
                totalPorts = 10,
                freePorts = 4,
                chargingPorts = 6,
                maxElapsedMinutes = 60,
                distanceMeters = 120,
                lat = 34.663,
                lng = 112.367,
                full = false,
            ),
            ChargerSiteRow(
                key = "ky-1",
                provider = "zzsx",
                providerName = "双新电器",
                name = "乾园8号楼",
                rawName = "河科大开元校区乾园8",
                areaId = "ky",
                zoneLabel = "北区",
                deviceCount = 2,
                totalPorts = 20,
                freePorts = 7,
                chargingPorts = 13,
                maxElapsedMinutes = 90,
                distanceMeters = 300,
                lat = 34.602,
                lng = 112.422,
                full = false,
            ),
        )
        val snap = ChargerSnapshot(
            rows = mixedRows,
            totalStations = 2,
            totalDevices = 3,
            totalPorts = 30,
            freePorts = 11,
            chargingPorts = 19,
        )

        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ChargersContent(
                    state = ChargersUiState(snapshot = snap),
                    selectedCampus = MapCampusId.XIYUAN,
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("西苑校区 · 空闲接口").assertIsDisplayed()
        composeRule.onNodeWithText("西苑3号楼").assertIsDisplayed()
        composeRule.onNodeWithText("乾园8号楼").assertDoesNotExist()
    }

    @Test
    fun homeDashboard_showsXiyuanSpecificShortcutsAndRoutesBuilding() {
        var located: Pair<MapCampusId, String>? = null
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    WinterHomeDashboardScreen(
                        data = CampusSnapshot(),
                        settings = AppSettings(),
                        chaoxingSummary = ChaoxingSummary(),
                        selectedCampus = MapCampusId.XIYUAN,
                        noticeUnreadCount = 0,
                        today = LocalDate.of(2026, 12, 29),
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
                        onOpenEvaluation = {},
                        onOpenGuide = {},
                        onLocateCampusBuilding = { c, b -> located = c to b },
                    )
                }
            }
        }
        composeRule.onNodeWithText("西苑校区 · 西苑路 48 号").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("西苑澡堂").performScrollTo().performClick()
        assertEquals(MapCampusId.XIYUAN to "西苑澡堂", located)
        composeRule.onNodeWithText("乾园 / 嘉园浴池").assertDoesNotExist()
    }

    @Test
    fun homeDashboard_showsKaiyuanSpecificShortcutsAndRoutesBuilding() {
        var located: Pair<MapCampusId, String>? = null
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    WinterHomeDashboardScreen(
                        data = CampusSnapshot(),
                        settings = AppSettings(),
                        chaoxingSummary = ChaoxingSummary(),
                        selectedCampus = MapCampusId.KAIYUAN,
                        noticeUnreadCount = 0,
                        today = LocalDate.of(2026, 12, 29),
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
                        onOpenEvaluation = {},
                        onOpenGuide = {},
                        onLocateCampusBuilding = { c, b -> located = c to b },
                    )
                }
            }
        }
        composeRule.onNodeWithText("开元校区 · 开元大道 263 号").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("乾园 / 嘉园浴池").performScrollTo().performClick()
        assertEquals(MapCampusId.KAIYUAN to "乾园浴池", located)
        composeRule.onNodeWithText("西苑澡堂").assertDoesNotExist()
    }

    @Test
    fun profileScreen_allowsSwitchingDefaultCampus() {
        var chosen: MapCampusId? = null
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                CompositionLocalProvider(LocalProfileServices provides ProfileServices()) {
                    ProfileScreen(
                        data = CampusSnapshot(),
                        settings = AppSettings(),
                        busy = false,
                        hideFromRecents = false,
                        bottomPadding = 96.dp,
                        themeMode = "dark",
                        selectedCampus = MapCampusId.XIYUAN,
                        onSelectCampus = { chosen = it },
                        onThemeModeChange = {},
                        onLogin = {},
                        onSwitch = {},
                        onLogout = {},
                        onLiveChange = {},
                        onLeadChange = {},
                        onHideChange = {},
                        onRouteChange = {},
                        onTestAlarm = {},
                        onLivePreview = {},
                        onDiagnostics = {},
                    )
                }
            }
        }
        composeRule.onNodeWithText("默认校区").performScrollTo().performClick()
        composeRule.onNodeWithText("选择默认校区").assertIsDisplayed()
        composeRule.onNodeWithText("开元校区 · 开元大道 263 号").performClick()
        assertEquals(MapCampusId.KAIYUAN, chosen)
    }

    @Test
    fun floatingKxmCatOverlay_opensCampusAwareBubbleAndAnswersLocally() {
        var hiddenCalled = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                var opened by remember { mutableStateOf(false) }
                FloatingKxmCatOverlay(
                    visible = true,
                    opened = opened,
                    onOpenedChange = { opened = it },
                    onHidePet = { hiddenCalled = true },
                    onOpenFullAssistant = {},
                    data = CampusSnapshot(),
                    study = ChaoxingUiState(),
                    selectedCampus = MapCampusId.XIYUAN,
                    today = LocalDate.of(2026, 12, 29),
                    week = 18,
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("科小喵").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("与悬浮科小喵对话").performClick()
        composeRule.onNodeWithText("科小喵 · 西苑校区").assertIsDisplayed()
        composeRule.onNodeWithText("西苑食堂吃什么").performScrollTo().performClick()
        composeRule.onNodeWithText("北苑餐厅", substring = true).assertIsDisplayed()
        composeRule.onNodeWithText("本机问答 · 西苑").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("隐藏悬浮科小喵").performClick()
        assertTrue(hiddenCalled)
    }

    @Test
    fun campusNoticeFilters_filterByCampusTopicAndTimeRange() {
        val today = LocalDate.of(2026, 12, 29)
        val xiyuanWater = NoticeListItem(
            key = "n1",
            id = "n1",
            title = "关于西苑校区供水管道检修停水的通知",
            date = "2026-12-27",
            url = "https://www.haust.edu.cn/1",
            sourceId = "school",
            sourceName = "后勤管理处",
            sourceKind = NoticeSourceKind.SCHOOL,
        )
        val kaiyuanExam = NoticeListItem(
            key = "n2",
            id = "n2",
            title = "开元校区 2026 年期末考试考场安排通知",
            date = "2026-12-10",
            url = "https://www.haust.edu.cn/2",
            sourceId = "jwc",
            sourceName = "教务处",
            sourceKind = NoticeSourceKind.JWC,
        )
        val generalScholarship = NoticeListItem(
            key = "n3",
            id = "n3",
            title = "全校本科生国家奖学金评优公示",
            date = "2026-12-28",
            url = "https://www.haust.edu.cn/3",
            sourceId = "school",
            sourceName = "学生工作部",
            sourceKind = NoticeSourceKind.SCHOOL,
        )

        assertTrue(xiyuanWater.matchesCampusNoticeFilters(NoticeCampusScope.XIYUAN, NoticeTopicFilter.CAMPUS_LIFE, NoticeTimeRange.WEEK, today))
        assertFalse(kaiyuanExam.matchesCampusNoticeFilters(NoticeCampusScope.XIYUAN, NoticeTopicFilter.ALL, NoticeTimeRange.ALL, today))
        assertTrue(generalScholarship.matchesCampusNoticeFilters(NoticeCampusScope.XIYUAN, NoticeTopicFilter.AWARD, NoticeTimeRange.WEEK, today))
        assertTrue(kaiyuanExam.matchesCampusNoticeFilters(NoticeCampusScope.KAIYUAN, NoticeTopicFilter.ACADEMIC, NoticeTimeRange.MONTH, today))
        assertFalse(kaiyuanExam.matchesCampusNoticeFilters(NoticeCampusScope.KAIYUAN, NoticeTopicFilter.ACADEMIC, NoticeTimeRange.WEEK, today))
    }

    @Test
    fun resourcesHub_hostsMentorsTabAndNoticeFilterTrigger() {
        var filterOpened = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ResourcesContent(
                    state = ResourcesUiState(),
                    initialTab = ResourcesHubTab.RESOURCES,
                    noticesContent = { Text("校园消息内容区") },
                    mentorsContent = { Text("全校导师名录内嵌区") },
                    onOpenNoticeFilters = { filterOpened = true },
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("资料库").assertIsDisplayed()
        composeRule.onNodeWithText("AI 资讯").assertIsDisplayed()
        composeRule.capturePage("winter_hub_tabs")
        composeRule.onNodeWithText("导师").performClick()
        composeRule.onNodeWithText("全校导师名录内嵌区").assertIsDisplayed()

        composeRule.onNodeWithText("校园消息").performClick()
        composeRule.onNodeWithText("校园消息内容区").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("筛选校园信息").performClick()
        assertTrue(filterOpened)
    }

    @Test
    fun autoUpdatePushDialog_respectsIgnoreRulesAndTriggersInstall() {
        assertTrue(shouldAutoShowUpdatePrompt(availableVersionCode = 106, ignoredVersionCode = 105, dismissedInSession = false))
        assertFalse(shouldAutoShowUpdatePrompt(availableVersionCode = 106, ignoredVersionCode = 106, dismissedInSession = false))
        assertFalse(shouldAutoShowUpdatePrompt(availableVersionCode = 106, ignoredVersionCode = -1, dismissedInSession = true))

        var installClicked = false
        var laterClicked = false
        val manifest = UpdateManifest(
            versionCode = 106,
            versionName = "1.0.6",
            apkUrl = "https://github.com/yanm50408-ctrl/haust-campus-hub/releases/download/v1.0.6/hekehui-v1.0.6.apk",
            sizeBytes = 21_500_000L,
            sha256 = "0".repeat(64),
            releaseNotes = "1) 双校区功能区分\n2) 补回悬浮 AI 小猫",
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                AutoUpdatePushDialog(
                    manifest = manifest,
                    update = ProfileUpdateState(available = manifest, promptVisible = true),
                    onInstall = { installClicked = true },
                    onLater = { laterClicked = true },
                    onIgnoreVersion = {},
                )
            }
        }
        composeRule.onNodeWithText("发现新版本 v1.0.6").assertIsDisplayed()
        composeRule.onNodeWithText("立即下载并安装").performClick()
        assertTrue(installClicked)
        composeRule.onNodeWithText("稍后再说").performClick()
        assertTrue(laterClicked)
    }
}
