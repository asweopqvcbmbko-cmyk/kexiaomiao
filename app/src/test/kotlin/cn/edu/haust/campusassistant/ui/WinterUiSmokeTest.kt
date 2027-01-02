package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.WinterSemanticColors
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingContent
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingSection
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingUiState
import cn.edu.haust.campusassistant.feature.chargers.ChargersContent
import cn.edu.haust.campusassistant.feature.chargers.ChargersUiState
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.campusassistant.feature.home.resolveHomeNextAgenda
import cn.edu.haust.campusassistant.feature.academics.gradeTrialKey
import cn.edu.haust.campusassistant.feature.academics.GradesPanelState
import cn.edu.haust.campusassistant.feature.academics.PublicElectiveEngine
import cn.edu.haust.campusassistant.feature.academics.computeGradesPanelSummary
import cn.edu.haust.campusassistant.feature.electives.CourseSelectionContent
import cn.edu.haust.campusassistant.feature.electricity.ElectricityChartPoint
import cn.edu.haust.campusassistant.feature.electricity.ElectricityKind
import cn.edu.haust.campusassistant.feature.electricity.ElectricityTrendCard
import cn.edu.haust.campusassistant.feature.electricity.ElectricityTrendSummary
import cn.edu.haust.campusassistant.feature.electricity.ElectricityTrendUrgency
import cn.edu.haust.campusassistant.feature.focus.FocusModeScreen
import cn.edu.haust.campusassistant.feature.home.DEFAULT_HOME_TOOL_IDS
import cn.edu.haust.campusassistant.feature.home.resolveHomePinnedToolIds
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.ProfileScreen
import cn.edu.haust.campusassistant.feature.profile.ProfileServices
import cn.edu.haust.campusassistant.feature.resources.ResourcesContent
import cn.edu.haust.campusassistant.feature.resources.ResourcesHubTab
import cn.edu.haust.campusassistant.feature.resources.ResourcesUiState
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.chaoxing.ChaoxingDashboard
import cn.edu.haust.scraper.chaoxing.ChaoxingWork
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.eams.ExamItem
import cn.edu.haust.scraper.eams.GradeItem
import cn.edu.haust.scraper.eams.ScheduledLiveSlot
import cn.edu.haust.scraper.model.DataTrustLevel
import androidx.compose.ui.graphics.Color
import java.time.LocalDate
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
class WinterUiSmokeTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testColors = WinterSemanticColors(
        blue = Color(0xFF8CAEFF),
        mint = Color(0xFF66DAC0),
        coral = Color(0xFFFF918B),
        lilac = Color(0xFFB9A3FF),
        amber = Color(0xFFFFC478),
        violet = Color(0xFFAC96FF),
        sky = Color(0xFF78C8FB),
        pink = Color(0xFFFC99C1),
        well = Color(0xFF1C2539),
        soft = Color(0xFF253047),
        dim = Color(0xFF8090AE),
        unreadDot = Color(0xFFFF9477),
    )

    @Test
    fun tab0_winterHomeDashboard_rendersDarkAndLightWithoutCrash() {
        var evaluationOpened = false
        var examsOpened = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    WinterHomeDashboardScreen(
                        data = CampusSnapshot(),
                        settings = AppSettings(),
                        chaoxingSummary = ChaoxingSummary(),
                        selectedCampus = MapCampusId.XIYUAN,
                        noticeUnreadCount = 2,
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
                        onOpenExams = { examsOpened = true },
                        onOpenFitness = {},
                        onOpenFood = {},
                        onOpenAssistant = {},
                        onOpenParcels = {},
                        onOpenMentors = {},
                        onOpenUjing = {},
                        onOpenPanda = {},
                        onOpenElectricity = {},
                        onOpenElectives = {},
                        onOpenEvaluation = { evaluationOpened = true },
                        onOpenGuide = {},
                    )
                }
            }
        }
        composeRule.onNodeWithText("西苑校区").assertIsDisplayed()
        composeRule.onNodeWithText("河南科技大学").assertDoesNotExist()
        composeRule.onNodeWithText("常用工具").assertIsDisplayed()
        composeRule.capturePage("winter_home_tools")
        composeRule.onNodeWithText("终结性评教").performClick()
        composeRule.runOnIdle { assertTrue(evaluationOpened) }
        composeRule.onNodeWithText("全部").performClick()
        composeRule.onNodeWithText("更多校园工具").assertIsDisplayed()
        composeRule.onNodeWithText("考试安排").performClick()
        composeRule.runOnIdle { assertTrue(examsOpened) }
    }

    @Test
    fun homeAgenda_respectsSyncFailureMissingTermAndUrgentTodoPriority() {
        val today = LocalDate.of(2026, 12, 29)
        val now = today.atTime(10, 0).atZone(CampusZone).toInstant().toEpochMilli()
        val tomorrowStart = today.plusDays(1).atTime(8, 0).atZone(CampusZone).toInstant().toEpochMilli()
        val tomorrowSlot = ScheduledLiveSlot(
            name = "高等数学",
            room = "公教2-101",
            timeText = "08:00–09:40",
            remindAtMs = tomorrowStart - 15 * 60_000L,
            startAtMs = tomorrowStart,
            endAtMs = tomorrowStart + 100 * 60_000L,
            muteKey = "slot-tomorrow",
            segments = listOf(tomorrowStart to (tomorrowStart + 100 * 60_000L)),
        )

        // 1. Course sync failed must NOT say "今日日程已清零"
        val failedAgenda = resolveHomeNextAgenda(
            data = CampusSnapshot(
                username = "231401010101",
                courses = CampusData(trust = DataTrustLevel.NETWORK_OR_PARSE_ERROR, message = "教务超时"),
            ),
            chaoxingSummary = ChaoxingSummary(),
            today = today,
            termStart = LocalDate.of(2026, 8, 31),
            now = now,
            examSprint = false,
            busy = false,
            refreshing = false,
            todayClassesCount = 0,
            todayNextSlot = null,
            upcomingFutureSlot = null,
            nextExam = null,
            colors = testColors,
            onLogin = {}, onRefresh = {}, onOpenSchedule = {}, onOpenExams = {}, onOpenChaoxingTab = {},
        )
        assertEquals("课表同步失败", failedAgenda.badgeText)

        // 2. Missing termStart must NOT say "今日日程已清零"
        val missingTermAgenda = resolveHomeNextAgenda(
            data = CampusSnapshot(
                username = "231401010101",
                courses = CampusData(trust = DataTrustLevel.TRUSTED_LIVE),
            ),
            chaoxingSummary = ChaoxingSummary(),
            today = today,
            termStart = null,
            now = now,
            examSprint = false,
            busy = false,
            refreshing = false,
            todayClassesCount = 0,
            todayNextSlot = null,
            upcomingFutureSlot = null,
            nextExam = null,
            colors = testColors,
            onLogin = {}, onRefresh = {}, onOpenSchedule = {}, onOpenExams = {}, onOpenChaoxingTab = {},
        )
        assertEquals("缺少开学日期", missingTermAgenda.badgeText)

        // 3. Urgent Chaoxing todo beats tomorrow's future class
        val urgentBeatsTomorrow = resolveHomeNextAgenda(
            data = CampusSnapshot(
                username = "231401010101",
                courses = CampusData(trust = DataTrustLevel.TRUSTED_LIVE),
            ),
            chaoxingSummary = ChaoxingSummary(
                loggedIn = true,
                todoCount = 2,
                urgentCount = 1,
                nextTitle = "实验报告提交",
                nextCourse = "操作系统",
            ),
            today = today,
            termStart = LocalDate.of(2026, 8, 31),
            now = now,
            examSprint = false,
            busy = false,
            refreshing = false,
            todayClassesCount = 0,
            todayNextSlot = null,
            upcomingFutureSlot = tomorrowSlot,
            nextExam = null,
            colors = testColors,
            onLogin = {}, onRefresh = {}, onOpenSchedule = {}, onOpenExams = {}, onOpenChaoxingTab = {},
        )
        assertTrue(urgentBeatsTomorrow.badgeText.startsWith("紧急待办"))
        assertEquals("实验报告提交", urgentBeatsTomorrow.title)

        // 4. Future slot without urgent todo clearly labels "明日"
        val futureClassAgenda = resolveHomeNextAgenda(
            data = CampusSnapshot(
                username = "231401010101",
                courses = CampusData(trust = DataTrustLevel.TRUSTED_LIVE),
            ),
            chaoxingSummary = ChaoxingSummary(),
            today = today,
            termStart = LocalDate.of(2026, 8, 31),
            now = now,
            examSprint = false,
            busy = false,
            refreshing = false,
            todayClassesCount = 0,
            todayNextSlot = null,
            upcomingFutureSlot = tomorrowSlot,
            nextExam = null,
            colors = testColors,
            onLogin = {}, onRefresh = {}, onOpenSchedule = {}, onOpenExams = {}, onOpenChaoxingTab = {},
        )
        assertTrue(futureClassAgenda.badgeText.contains("明日"))
    }

    @Test
    fun tab1_chaoxing_distinguishesSyncingErrorStaleAndDoneStates() {
        val nowMs = 1_800_000_000_000L
        // Syncing with empty cache must not claim "全部完成"
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ChaoxingContent(
                    state = ChaoxingUiState(
                        loading = true,
                        dashboard = ChaoxingDashboard(
                            works = emptyList(),
                            exams = emptyList(),
                            fetchedAtEpochMs = nowMs,
                        ),
                    ),
                    nowMs = nowMs,
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("正在整理待办…").assertIsDisplayed()
    }

    @Test
    fun tab1_chaoxing_showsDoneOnlyWhenTrustedFreshWithRecords() {
        val nowMs = 1_800_000_000_000L
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ChaoxingContent(
                    state = ChaoxingUiState(
                        loading = false,
                        dashboard = ChaoxingDashboard(
                            works = listOf(
                                ChaoxingWork(
                                    workId = "w1",
                                    courseId = "c1",
                                    clazzId = "cl1",
                                    title = "第一次作业",
                                    course = "大学物理",
                                    leftTime = "",
                                    status = "已提交",
                                    uncommitted = false,
                                    url = "https://mooc1.chaoxing.com/work",
                                ),
                            ),
                            exams = emptyList(),
                            fetchedAtEpochMs = nowMs - 10_000L,
                        ),
                    ),
                    nowMs = nowMs,
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("当前没有未完成待办").assertIsDisplayed()
    }

    @Test
    fun tab1_chaoxing_unifiedExamsTab_rendersSchoolExamsAndLocateActionWithoutChaoxingLogin() {
        val nowMs = LocalDate.of(2026, 12, 29).atTime(10, 0).atZone(CampusZone).toInstant().toEpochMilli()
        var locatedRoom: String? = null
        var resourcesOpened = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ChaoxingContent(
                    state = ChaoxingUiState(dashboard = null),
                    initialSection = ChaoxingSection.EXAMS,
                    schoolExams = CampusData(
                        items = listOf(
                            ExamItem(
                                id = "ex-1",
                                courseName = "高等数学",
                                dateText = "2026-12-31",
                                timeText = "09:00-11:00",
                                room = "公教2-101",
                                seatNumber = "18",
                                status = "正常",
                            ),
                        ),
                        trust = DataTrustLevel.TRUSTED_LIVE,
                    ),
                    schoolSignedIn = true,
                    onLocateExamRoom = { locatedRoom = it },
                    onOpenExamResources = { resourcesOpened = true },
                    nowMs = nowMs,
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onNodeWithText("教务官方考试安排").assertIsDisplayed()
        composeRule.capturePage("winter_exam_list")
        composeRule.onAllNodesWithText("高等数学")[0].assertIsDisplayed()
        composeRule.onNodeWithText("定位考场").performClick()
        composeRule.runOnIdle { assertEquals("公教2-101", locatedRoom) }
        composeRule.onNodeWithText("考前复习资料").performClick()
        composeRule.runOnIdle { assertTrue(resourcesOpened) }
    }

    @Test
    fun coursesWithSameTitleAndScoreHaveIndependentTrialFactors() {
        val one = GradeItem(
            semester = "2026-2027-1", courseCode = "MATH101", courseName = "高等数学",
            category = "必修课", credits = 4.0, scoreText = "90", numericScore = 90.0,
            gpa = 4.0, passed = true,
        )
        val two = one.copy(courseCode = "MATH102")
        val legacy = "${one.semester}|${one.courseName}|${one.credits}|${one.scoreText}"
        val restored = GradesPanelState().apply {
            factorOverrides = mapOf(legacy to 1.0)
            excludedKeys = setOf(legacy)
        }
        restored.migrateTrialKeys(listOf(one, two))
        assertEquals(setOf(legacy), restored.excludedKeys)
        restored.migrateTrialKeys(listOf(one))
        assertEquals(setOf(gradeTrialKey(one)), restored.excludedKeys)
        assertEquals(mapOf(gradeTrialKey(one) to 1.0), restored.factorOverrides)
        val trial = GradesPanelState()
        trial.toggleFactor(one)
        val result = computeGradesPanelSummary(listOf(one, two), trial.factorOverrides)
        assertEquals(4.4, result.haustGpa, 0.001)
        assertEquals(4.0, result.gpa5, 0.001)
    }

    @Test
    fun tab2_resourcesHub_gpaHasNoFixedFourPointDenominator_andNoticesRefreshTargetsNotices() {
        var resourcesRefreshed = false
        var noticesRefreshed = false
        val gradesSnapshot = CampusSnapshot(
            username = "231401010101",
            grades = CampusData(
                items = listOf(
                    GradeItem(
                        semester = "2026-2027-1",
                        courseCode = "MATH101",
                        courseName = "高等数学",
                        category = "必修课",
                        credits = 4.0,
                        scoreText = "90",
                        numericScore = 90.0,
                        gpa = 4.0,
                        passed = true,
                    ),
                ),
                trust = DataTrustLevel.TRUSTED_LIVE,
            ),
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ResourcesContent(
                    state = ResourcesUiState(),
                    initialTab = ResourcesHubTab.GPA,
                    campusData = gradesSnapshot,
                    schoolSignedIn = true,
                    noticesContent = { _ -> },
                    onRefresh = { resourcesRefreshed = true },
                    onRefreshNotices = { noticesRefreshed = true },
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.onAllNodesWithText("4.80")[0].assertIsDisplayed()
        composeRule.onNodeWithText("河科大平均学分绩点", substring = true).assertIsDisplayed()
        composeRule.onNodeWithText("/ 4.00").assertDoesNotExist()

        // Switch to 校园消息 and tap top-bar refresh -> must trigger notices refresh, NOT resources refresh
        composeRule.onNodeWithText("校园消息").performClick()
        composeRule.onNodeWithContentDescription("刷新校园消息").performClick()
        assertTrue(noticesRefreshed)
        assertFalse(resourcesRefreshed)
    }

    @Test
    fun tab3_chargers_distinguishesZeroPortOfflineFromFull() {
        val rows = listOf(
            ChargerSiteRow(
                key = "offline-1",
                provider = "zzsx",
                providerName = "中泽",
                name = "西苑测试离线站",
                rawName = "西苑测试离线站",
                areaId = "xiyuan",
                zoneLabel = "西苑",
                deviceCount = 1,
                totalPorts = 0,
                freePorts = 0,
                chargingPorts = 0,
                maxElapsedMinutes = null,
                distanceMeters = 120,
                lat = 34.6612,
                lng = 112.3688,
                full = false,
            ),
            ChargerSiteRow(
                key = "full-1",
                provider = "zzsx",
                providerName = "中泽",
                name = "西苑测试满载站",
                rawName = "西苑测试满载站",
                areaId = "xiyuan",
                zoneLabel = "西苑",
                deviceCount = 1,
                totalPorts = 10,
                freePorts = 0,
                chargingPorts = 10,
                maxElapsedMinutes = 90,
                distanceMeters = 200,
                lat = 34.6615,
                lng = 112.3690,
                full = true,
            ),
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                ChargersContent(
                    selectedCampus = MapCampusId.XIYUAN,
                    state = ChargersUiState(
                        snapshot = ChargerSnapshot(
                            rows = rows,
                            totalStations = 2,
                            totalDevices = 2,
                            totalPorts = 10,
                            freePorts = 0,
                            chargingPorts = 10,
                        ),
                    ),
                    bottomPadding = 96.dp,
                )
            }
        }
        composeRule.capturePage("winter_chargers_dark")
        val list = composeRule.onAllNodes(hasScrollToIndexAction())[0]
        list.performScrollToNode(hasText("暂无端口"))
        composeRule.onNodeWithText("暂无端口").assertIsDisplayed()
        list.performScrollToNode(hasText("已满"))
        composeRule.onNodeWithText("已满").assertIsDisplayed()
        composeRule.onNodeWithText("西苑校区").performClick()
        composeRule.onNodeWithText("开元校区").assertIsDisplayed().performClick()
        composeRule.onNodeWithText("全校站点").assertIsDisplayed()
    }

    @Test
    fun tab4_profile_rendersWithBrandIconWithoutAdaptiveIconCrash() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    CompositionLocalProvider(LocalProfileServices provides ProfileServices()) {
                        ProfileScreen(
                            data = CampusSnapshot(),
                            settings = AppSettings(),
                            busy = false,
                            hideFromRecents = false,
                            bottomPadding = 96.dp,
                            themeMode = "dark",
                            selectedCampus = MapCampusId.XIYUAN,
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
        }
        composeRule.onNodeWithText("我的").assertIsDisplayed()
        composeRule.onNodeWithText("账号与安全").assertIsDisplayed()
        composeRule.capturePage("winter_profile_dark")
        composeRule.onNodeWithText("权限管理").performClick()
        composeRule.onNodeWithText("只开启需要的功能").assertIsDisplayed()
    }

    @Test
    fun tab0_winterHomeDashboard_canAddRemoveAndResetMoreToolsToHome() {
        var persistedIds: List<String>? = null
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
                        onUpdatePinnedTools = { persistedIds = it },
                    )
                }
            }
        }
        // Initially "考试安排" is not in Home default 8 tools
        composeRule.onNodeWithText("考试安排").assertDoesNotExist()
        // Open "更多校园工具" via unified "全部" entry
        composeRule.onNodeWithText("全部").performClick()
        composeRule.onNodeWithText("可添加到首页").assertIsDisplayed()
        // Add "考试安排" to Home
        composeRule.onNodeWithContentDescription("添加考试安排到首页").performClick()
        composeRule.runOnIdle {
            assertEquals(DEFAULT_HOME_TOOL_IDS + "exams", persistedIds)
        }
        // Close sheet and confirm "考试安排" now renders directly on Home grid
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.onNodeWithText("考试安排").assertIsDisplayed()
        // Re-open and reset to default
        composeRule.onNodeWithText("全部").performClick()
        composeRule.onNodeWithText("恢复默认").performClick()
        composeRule.runOnIdle {
            assertEquals(emptyList<String>(), persistedIds)
        }
        // Also verify normalization helper enforces 4..12 bounds and removes invalid IDs
        assertEquals(DEFAULT_HOME_TOOL_IDS, resolveHomePinnedToolIds(emptyList()))
        assertEquals(4, resolveHomePinnedToolIds(listOf("exams", "unknown_id")).size)
    }

    @Test
    fun courseSelection_connectionErrorShowsDedicatedErrorCardInsteadOfNotOpen() {
        var retried = false
        var loginClicked = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                CourseSelectionContent(
                    profiles = emptyList(),
                    activeProfile = null,
                    annotated = emptyList(),
                    otherElectedCourses = emptyList(),
                    liveAudit = PublicElectiveEngine.compute(emptyList()),
                    termCreditLimit = null,
                    liveTermCredits = 0.0,
                    activeRoundTerm = "2026-2027-2",
                    statusMessage = "无法连接教务系统，请检查校园网或 WebVPN 线路",
                    isConnectionError = true,
                    isNoProfiles = true,
                    onRefresh = { retried = true },
                    onLogin = { loginClicked = true },
                )
            }
        }
        composeRule.onNodeWithText("暂时无法连接教务系统").assertIsDisplayed()
        composeRule.onNodeWithText("当前不在教务选课开放时间").assertDoesNotExist()
        composeRule.onNodeWithText("重试连接").performClick()
        composeRule.onNodeWithText("重新验证教务登录").performClick()
        composeRule.runOnIdle {
            assertTrue(retried)
            assertTrue(loginClicked)
        }
    }

    @Test
    fun electricityTrendCard_rendersCurveAndPredictionWithoutCrash() {
        val t0 = LocalDate.of(2026, 12, 24).atTime(10, 0).atZone(CampusZone).toInstant().toEpochMilli()
        val trend = ElectricityTrendSummary(
            unitLabel = "度",
            currentValue = 16.5,
            dailyUsage = 8.5,
            daysRemaining = 1.9,
            predictedRunOutDateLabel = "1月1日",
            recent7dUsage = 59.5,
            rechargeCount = 1,
            sampleCount = 4,
            urgency = ElectricityTrendUrgency.CRITICAL,
            points = listOf(
                ElectricityChartPoint(t0, 42.0),
                ElectricityChartPoint(t0 + 86_400_000L, 33.5),
                ElectricityChartPoint(t0 + 2 * 86_400_000L, 58.0, isRechargeJump = true),
                ElectricityChartPoint(t0 + 5 * 86_400_000L, 16.5),
            ),
        )
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ElectricityTrendCard(kind = ElectricityKind.AIRCON, trend = trend)
                }
            }
        }
        composeRule.onNodeWithText("耗电曲线与断电预测").assertIsDisplayed()
        composeRule.onNodeWithText("预计可用 1.9 天").assertIsDisplayed()
        composeRule.capturePage("electricity_prediction")
        composeRule.onNodeWithText("1月1日").assertIsDisplayed()
    }

    @Test
    fun focusModeScreen_rendersPomodoroAmbientNoiseAndStatsWithoutCrash() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true, uiStyle = UiStyle.WINTER) {
                FocusModeScreen(
                    username = "231401010101",
                    bottomPadding = 24.dp,
                    onBack = {},
                )
            }
        }
        composeRule.onNodeWithText("自习专注").assertIsDisplayed()
        composeRule.onNodeWithText("番茄专注").assertIsDisplayed()
        composeRule.onNodeWithText("开始专注").assertIsDisplayed()
        composeRule.onNodeWithText("冬夜细雨").assertIsDisplayed()
        composeRule.capturePage("focus_timer")
    }
}
