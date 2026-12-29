package cn.edu.haust.campusassistant.feature.main

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import cn.edu.haust.campusassistant.core.designsystem.AmbientGlassBackground
import cn.edu.haust.campusassistant.core.designsystem.AppTab
import cn.edu.haust.campusassistant.core.analytics.AnonymousDauTracker
import cn.edu.haust.campusassistant.core.designsystem.FluidSubpageOverlay
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidFloatingTabBar
import cn.edu.haust.campusassistant.core.designsystem.LocalAmbientHaze
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.LocalNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.LocalTabSwitchPageIndex
import cn.edu.haust.campusassistant.core.designsystem.LocalTabSwitchWave
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.SleepDownTabMotionSpec
import cn.edu.haust.campusassistant.core.designsystem.TabSwitchWaveScope
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.rememberOpticalBackdrop
import cn.edu.haust.campusassistant.core.designsystem.rememberTabSwitchWaveMotion
import cn.edu.haust.campusassistant.core.designsystem.tabSwitchPaneSeam
import cn.edu.haust.campusassistant.feature.onboarding.OnboardingOverlay
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewHost
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.termMonday
import androidx.compose.ui.platform.LocalContext
import cn.edu.haust.campusassistant.core.shortcuts.AlipayShortcuts
import cn.edu.haust.campusassistant.core.shortcuts.AppShortcutsManager
import cn.edu.haust.campusassistant.feature.academics.AcademicsScreen
import cn.edu.haust.campusassistant.feature.academics.PublicElectiveBucketId
import cn.edu.haust.campusassistant.feature.assistant.LocalAssistantScreen
import cn.edu.haust.campusassistant.feature.auth.LocalManualSchoolLogin
import cn.edu.haust.campusassistant.feature.auth.LoginSheet
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingScreen
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingViewModel
import cn.edu.haust.campusassistant.feature.chargers.ChargersScreen
import cn.edu.haust.campusassistant.feature.classrooms.ClassroomsScreen
import cn.edu.haust.campusassistant.feature.diagnostics.Phase0DiagnosticsScreen
import cn.edu.haust.campusassistant.feature.electricity.ElectricityScreen
import cn.edu.haust.campusassistant.feature.electives.CourseSelectionScreen
import cn.edu.haust.campusassistant.feature.electives.ElectiveSessionStore
import cn.edu.haust.campusassistant.feature.evaluation.EvaluationRouteScreen
import cn.edu.haust.campusassistant.feature.fitness.FitnessScreen
import cn.edu.haust.campusassistant.feature.food.FoodPickerScreen
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.campusassistant.feature.home.HomeScreen
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.KxmPetFrame
import cn.edu.haust.campusassistant.core.designsystem.rememberKxmPetBitmap
import cn.edu.haust.campusassistant.feature.map.CampusMapScreen
import cn.edu.haust.campusassistant.feature.mentors.MentorsScreen
import cn.edu.haust.campusassistant.feature.notices.NoticesScreen
import cn.edu.haust.campusassistant.feature.parcels.ParcelsScreen
import cn.edu.haust.campusassistant.feature.profile.InAppWebGuidePage
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.NewYearSplashOverlay
import cn.edu.haust.campusassistant.feature.profile.ProfileScreen
import cn.edu.haust.campusassistant.feature.profile.ProfileServices
import cn.edu.haust.campusassistant.feature.resources.ResourcesScreen
import cn.edu.haust.campusassistant.feature.schedule.ScheduleScreen
import cn.edu.haust.scraper.model.DataTrustLevel
import com.kyant.backdrop.backdrops.layerBackdrop
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal enum class ShellRouteTarget {
    HOME,
    STUDY,
    RESOURCES,
    CHARGERS,
    PROFILE,
    NOTICES,
    SCHEDULE,
    MENTORS,
    EXAMS,
    GRADES,
    ELECTIVES,
    EVALUATION,
}

internal fun resolveShellRoute(rawRoute: String?): ShellRouteTarget? {
    val clean = rawRoute?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val key = clean.substringBefore('/').substringBefore('?').lowercase(java.util.Locale.ROOT)
    return when (key) {
        "notices", "notice" -> ShellRouteTarget.NOTICES
        "schedule", "courses" -> ShellRouteTarget.SCHEDULE
        "mentors", "mentor" -> ShellRouteTarget.MENTORS
        "exams", "exam" -> ShellRouteTarget.EXAMS
        "grades", "academics" -> ShellRouteTarget.GRADES
        "electives", "course_selection" -> ShellRouteTarget.ELECTIVES
        "evaluation", "evaluate" -> ShellRouteTarget.EVALUATION
        "chaoxing", "dashboard", "study" -> ShellRouteTarget.STUDY
        "resources" -> ShellRouteTarget.RESOURCES
        "chargers" -> ShellRouteTarget.CHARGERS
        "profile", "settings" -> ShellRouteTarget.PROFILE
        else -> ShellRouteTarget.HOME
    }
}

@Composable
fun MainShellScreen(
    themeMode: String,
    visualEffectMode: VisualEffectMode = VisualEffectMode.LIQUID_GLASS,
    onboardingCompleted: Boolean = true,
    onWinterHeroVisibilityChange: (Boolean) -> Unit = {},
    viewModel: MainShellViewModel = hiltViewModel(),
) {
    val winter = LocalUiStyle.current == UiStyle.WINTER
    var winterCampus by rememberSaveable { mutableStateOf(MapCampusId.KAIYUAN) }
    val data by viewModel.data.collectAsStateWithLifecycle()
    val chaoxingSummary by viewModel.chaoxingSummary.collectAsStateWithLifecycle()
    val chargerSnapshot by viewModel.chargerSnapshot.collectAsStateWithLifecycle()
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val activity by viewModel.activity.collectAsStateWithLifecycle()
    val update by viewModel.update.collectAsStateWithLifecycle()
    val login by viewModel.login.collectAsStateWithLifecycle()
    val webAuth by viewModel.webAuth.collectAsStateWithLifecycle()
    val authSessionVersion by viewModel.authSessionVersion.collectAsStateWithLifecycle()
    val hideFromRecents by viewModel.hideFromRecents.collectAsStateWithLifecycle()
    val route by viewModel.pendingRoute.collectAsStateWithLifecycle()
    val studyViewModel: ChaoxingViewModel = hiltViewModel()
    val tabs = AppTab.entries
    val pager = rememberPagerState { tabs.size }
    val dauContext = LocalContext.current
    LaunchedEffect(pager.currentPage) {
        val event = when (tabs.getOrNull(pager.currentPage)) {
            AppTab.HOME -> AnonymousDauTracker.Event.TAB_HOME
            AppTab.STUDY -> AnonymousDauTracker.Event.TAB_DASHBOARD
            AppTab.RESOURCES -> AnonymousDauTracker.Event.TAB_RESOURCES
            AppTab.CHARGERS -> AnonymousDauTracker.Event.TAB_CHARGERS
            AppTab.PROFILE -> AnonymousDauTracker.Event.TAB_PROFILE
            null -> null
        }
        if (event != null) AnonymousDauTracker.trackEvent(dauContext, event)
        if (tabs.getOrNull(pager.currentPage) == AppTab.CHARGERS) {
            AppShortcutsManager.reportUsed(dauContext, AppShortcutsManager.ROUTE_CHARGERS)
        }
    }
    var profileDetailOpen by remember { mutableStateOf(false) }
    val profileDetailVisible = profileDetailOpen && pager.currentPage == AppTab.PROFILE.ordinal
    val hardwareAccelerated = LocalView.current.isHardwareAccelerated
    val backdrop = rememberOpticalBackdrop()
    val haze = if (visualEffectMode != VisualEffectMode.LOW_POWER && hardwareAccelerated &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && backdrop == null
    ) {
        remember { HazeState() }
    } else {
        null
    }
    val pagerBackdrop = when {
        backdrop != null -> Modifier.layerBackdrop(backdrop)
        haze != null -> Modifier.hazeSource(haze)
        else -> Modifier
    }
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var showDiagnostics by rememberSaveable { mutableStateOf(false) }
    var showMap by rememberSaveable { mutableStateOf(false) }
    var showClassrooms by rememberSaveable { mutableStateOf(false) }
    var showNotices by rememberSaveable { mutableStateOf(false) }
    var showElectricity by rememberSaveable { mutableStateOf(false) }
    var showSchedule by rememberSaveable { mutableStateOf(false) }
    var showAcademics by rememberSaveable { mutableStateOf(false) }
    var showFitness by rememberSaveable { mutableStateOf(false) }
    var showFood by rememberSaveable { mutableStateOf(false) }
    var showParcels by rememberSaveable { mutableStateOf(false) }
    var showMentors by rememberSaveable { mutableStateOf(false) }
    var showAssistant by rememberSaveable { mutableStateOf(false) }
    var showElectives by rememberSaveable { mutableStateOf(false) }
    var showEvaluation by rememberSaveable { mutableStateOf(false) }
    var electiveInitialBucket by rememberSaveable { mutableStateOf<String?>(null) }
    var showGuide by rememberSaveable { mutableStateOf(false) }
    var showAutoNewYearSplash by rememberSaveable { mutableStateOf(false) }
    val appContext = LocalContext.current
    var mapCampusHint by rememberSaveable { mutableStateOf<String?>(null) }
    var mapBuildingHint by rememberSaveable { mutableStateOf<String?>(null) }
    var classroomCampusHint by rememberSaveable { mutableStateOf<String?>(null) }
    var classroomBuildingHint by rememberSaveable { mutableStateOf<String?>(null) }
    var showExams by rememberSaveable { mutableStateOf(false) }
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(15_000)
            value = System.currentTimeMillis()
        }
    }
    val today = Instant.ofEpochMilli(now).atZone(CampusZone).toLocalDate()
    val termStart = settings.termMonday()
    val week = termStart?.let { ChronoUnit.WEEKS.between(it, today).toInt() + 1 }
        ?.takeIf { today >= termStart && it in 1..52 }
    val signedIn = data.username.isNotBlank()
    val busy = activity.starting || activity.changingAccount
    val bottomPadding = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + 82.dp

    fun closeAllSubpages() {
        showMap = false
        showClassrooms = false
        showNotices = false
        showElectricity = false
        showSchedule = false
        showAcademics = false
        showFitness = false
        showFood = false
        showParcels = false
        showMentors = false
        showAssistant = false
        showElectives = false
        showEvaluation = false
        showGuide = false
        showDiagnostics = false
    }

    LaunchedEffect(route) {
        val target = resolveShellRoute(route) ?: return@LaunchedEffect
        closeAllSubpages()
        when (target) {
            ShellRouteTarget.NOTICES -> showNotices = true
            ShellRouteTarget.SCHEDULE -> {
                showSchedule = true
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_SCHEDULE)
            }
            ShellRouteTarget.MENTORS -> showMentors = true
            ShellRouteTarget.EXAMS -> {
                showExams = true
                showAcademics = true
            }
            ShellRouteTarget.GRADES -> {
                showExams = false
                showAcademics = true
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_GRADES)
            }
            ShellRouteTarget.ELECTIVES -> {
                showElectives = true
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_ELECTIVES)
            }
            ShellRouteTarget.EVALUATION -> showEvaluation = true
            ShellRouteTarget.STUDY -> pager.scrollToPage(AppTab.STUDY.ordinal)
            ShellRouteTarget.RESOURCES -> pager.scrollToPage(AppTab.RESOURCES.ordinal)
            ShellRouteTarget.CHARGERS -> {
                pager.scrollToPage(AppTab.CHARGERS.ordinal)
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_CHARGERS)
            }
            ShellRouteTarget.PROFILE -> pager.scrollToPage(AppTab.PROFILE.ordinal)
            ShellRouteTarget.HOME -> pager.scrollToPage(AppTab.HOME.ordinal)
        }
        viewModel.consumeRoute()
    }
    LaunchedEffect(activity.message) {
        activity.message?.let {
            snackbar.showSnackbar(it)
            viewModel.clearMessage()
        }
    }
    LaunchedEffect(viewModel) { viewModel.checkStartupUpdate() }
    LaunchedEffect(pager.currentPage, showAcademics, data.username, data.authExpired) {
        val viewingGradesArea = pager.currentPage == AppTab.RESOURCES.ordinal || showAcademics
        if (viewingGradesArea && data.username.isNotBlank() && !data.authExpired &&
            ElectiveSessionStore.roundElectedCourses.value.isEmpty()
        ) {
            viewModel.syncPublicElectiveSelectionsInBackground(force = false)
        }
    }

    var forceShowOnboarding by rememberSaveable { mutableStateOf(false) }
    var onboardingExitCommitted by rememberSaveable { mutableStateOf(false) }
    val showOnboarding = (!onboardingCompleted && !onboardingExitCommitted) || forceShowOnboarding
    LaunchedEffect(today, showOnboarding) {
        if (showOnboarding) return@LaunchedEffect
        val in2027Window = today.year == 2027 && today.monthValue == 1 && today.dayOfMonth in 1..3
        if (!in2027Window) return@LaunchedEffect
        val prefs = appContext.getSharedPreferences("kxm_new_year_splash", android.content.Context.MODE_PRIVATE)
        val dayKey = today.toString()
        if (prefs.getString("last_shown_day", null) != dayKey) {
            prefs.edit().putString("last_shown_day", dayKey).apply()
            showAutoNewYearSplash = true
        }
    }
    val homeLayer = rememberGraphicsLayer()
    var homeLayerReady by remember(showOnboarding) { mutableStateOf(false) }
    var drawingReveal by remember(showOnboarding) { mutableStateOf(false) }
    val anySubpageOpen = showMap || showClassrooms || showNotices || showElectricity ||
        showSchedule || showAcademics || showFitness || showFood || showParcels || showMentors ||
        showAssistant || showElectives || showEvaluation || showGuide || showDiagnostics
    val homeTabActive = pager.currentPage == AppTab.HOME.ordinal
    LaunchedEffect(winter, homeTabActive, anySubpageOpen, showOnboarding, login.visible) {
        onWinterHeroVisibilityChange(winter && homeTabActive && !anySubpageOpen && !showOnboarding && !login.visible)
    }
    val shellScale by animateFloatAsState(
        targetValue = when {
            anySubpageOpen && !homeTabActive -> 0.955f
            else -> 1f
        },
        animationSpec = SleepDownMotionSpecs.detailFloatSpec,
        label = "Shell depth scale",
    )
    val shellParallaxFraction by animateFloatAsState(
        targetValue = if (anySubpageOpen && !homeTabActive) -0.22f else 0f,
        animationSpec = SleepDownMotionSpecs.detailFloatSpec,
        label = "Shell parallax",
    )
    val allowBlur = visualEffectMode != VisualEffectMode.LOW_POWER &&
        hardwareAccelerated && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    val shellBlur by animateDpAsState(
        targetValue = when {
            anySubpageOpen && allowBlur -> 8.dp
            else -> 0.dp
        },
        animationSpec = androidx.compose.animation.core.spring(dampingRatio = 0.84f, stiffness = 380f),
        label = "Shell depth blur",
    )
    val shellCorner by animateDpAsState(
        targetValue = if (anySubpageOpen && !homeTabActive) 26.dp else 0.dp,
        animationSpec = androidx.compose.animation.core.spring(dampingRatio = 0.84f, stiffness = 380f),
        label = "Shell depth corner",
    )

    val shellDimAlpha by animateFloatAsState(
        targetValue = if (anySubpageOpen) 0.24f else 0f,
        animationSpec = SleepDownMotionSpecs.detailFloatSpec,
        label = "Shell depth dim",
    )
    val rootGround = if (LocalIsDarkTheme.current) Color.Black else IrisKeepsake.palette.ground
    val shellHaptics = rememberNativeHaptics()

    CompositionLocalProvider(LocalNativeHaptics provides shellHaptics) {
    Box(Modifier.fillMaxSize().background(rootGround)) {
        // 主容器随二级页弹出同步 SleepDown 视差退让 + 景深微缩 + 柔暗遮罩
        Box(
            modifier = Modifier
                .fillMaxSize()
                .then(
                    if (showOnboarding) Modifier.drawWithContent {
                        // The overlay reuses this display list while it animates the hardware outline.
                        if (!drawingReveal) {
                            homeLayer.record { this@drawWithContent.drawContent() }
                            homeLayerReady = true
                            drawLayer(homeLayer)
                        }
                    } else Modifier,
                )
                .graphicsLayer {
                    scaleX = shellScale
                    scaleY = shellScale
                    translationX = size.width * shellParallaxFraction
                }
                .let { mod -> if (shellCorner > 0.dp) mod.clip(RoundedCornerShape(shellCorner)) else mod },
        ) {
        // Page controls sample the ambient layer. The floating bar samples the full page beneath it.
        val tabWaveMotion = rememberTabSwitchWaveMotion(initialPage = pager.currentPage)
        var tabWaveJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
        var programmaticTabTarget by remember { mutableStateOf<Int?>(null) }
        LaunchedEffect(pager.currentPage, pager.isScrollInProgress) {
            if (!pager.isScrollInProgress) {
                val target = programmaticTabTarget
                if (target == null || target == pager.currentPage) {
                    programmaticTabTarget = null
                    if (target == null) tabWaveMotion.snapTo(pager.currentPage)
                }
            } else if (programmaticTabTarget == null) {
                // 用户手动左右滑页：立刻取消任何残余弹性波浪，1:1 跟手不抽搐
                tabWaveJob?.cancel()
                tabWaveMotion.snapTo(pager.currentPage)
            }
        }
        val pagerWidthPx = remember { mutableIntStateOf(0) }
        val waveDirection = if (LocalLayoutDirection.current == LayoutDirection.Rtl) -1f else 1f
        val tabWaveScope = remember(tabWaveMotion, waveDirection) {
            TabSwitchWaveScope(
                motion = tabWaveMotion,
                pagerPosition = { pager.currentPage + pager.currentPageOffsetFraction },
                pageWidth = pagerWidthPx,
                direction = waveDirection,
            )
        }
        AmbientGlassBackground(modifier = pagerBackdrop.onSizeChanged { pagerWidthPx.intValue = it.width }) {
            CompositionLocalProvider(LocalTabSwitchWave provides tabWaveScope) {
                HorizontalPager(
                    state = pager,
                    modifier = Modifier.fillMaxSize(),
                    beyondViewportPageCount = tabs.size - 1,
                    key = { tabs[it].name },
                    userScrollEnabled = (winter || pager.currentPage != AppTab.HOME.ordinal) && !profileDetailVisible,
                ) { page ->
                    Box(
                        Modifier
                            .fillMaxSize()
                            .drawWithContent {
                                // 常驻页面保活避免重建（零重组、零 WebView 重载），但彻底跳过不可见页的绘制调用，
                                // 让 layerBackdrop 每帧只录制当前可见页，实现满帧切页！
                                val pos = pager.currentPage + pager.currentPageOffsetFraction
                                if (kotlin.math.abs(pos - page) < 1.02f) {
                                    drawContent()
                                }
                            }
                            .tabSwitchPaneSeam({ pager.currentPage + pager.currentPageOffsetFraction }, page),
                    ) {
                        CompositionLocalProvider(LocalTabSwitchPageIndex provides page) {
                        when (tabs[page]) {
                    AppTab.HOME -> if (winter) WinterHomeDashboardScreen(
                        data = data, settings = settings, chaoxingSummary = chaoxingSummary,
                        selectedCampus = winterCampus, noticeUnreadCount = 0,
                        today = today, termStart = termStart, week = week, busy = busy,
                        refreshing = activity.refreshing, bottomPadding = bottomPadding,
                        onToggleCampus = { winterCampus = if (winterCampus == MapCampusId.KAIYUAN) MapCampusId.XIYUAN else MapCampusId.KAIYUAN },
                        onRefresh = viewModel::refresh, onLogin = viewModel::openLogin,
                        onOpenMap = { mapCampusHint = winterCampus.shortLabel; mapBuildingHint = null; showMap = true },
                        onOpenNoticesTab = { showNotices = true },
                        onOpenChaoxingTab = { scope.launch { pager.animateScrollToPage(AppTab.STUDY.ordinal) } },
                        onOpenGradesTab = { showExams = false; showAcademics = true },
                        onOpenResources = { scope.launch { pager.animateScrollToPage(AppTab.RESOURCES.ordinal) } },
                        onOpenChargersTab = { scope.launch { pager.animateScrollToPage(AppTab.CHARGERS.ordinal) } },
                        onOpenSchedule = { showSchedule = true },
                        onOpenClassrooms = { classroomCampusHint = winterCampus.shortLabel; classroomBuildingHint = null; showClassrooms = true },
                        onOpenExams = { showExams = true; showAcademics = true },
                        onOpenFitness = { showFitness = true }, onOpenFood = { showFood = true },
                        onOpenAssistant = { showAssistant = true }, onOpenParcels = { showParcels = true },
                        onOpenMentors = { showMentors = true },
                        onOpenUjing = {
                            if (!AlipayShortcuts.openAllowedAlipayUrl(appContext, AlipayShortcuts.UJING_ALIPAY_APP)) {
                                scope.launch { snackbar.showSnackbar("未检测到支付宝，请先安装支付宝后重试") }
                            }
                        },
                        onOpenPanda = {
                            if (!AlipayShortcuts.openAllowedAlipayUrl(appContext, AlipayShortcuts.ALIPAY_SCAN)) {
                                scope.launch { snackbar.showSnackbar("请安装支付宝后使用扫一扫扫描胖达生活设备码") }
                            }
                        },
                        onOpenElectricity = { showElectricity = true },
                        onOpenElectives = { electiveInitialBucket = null; showElectives = true },
                        onOpenEvaluation = { showEvaluation = true }, onOpenGuide = { showGuide = true },
                        onLocateCampusBuilding = { campus, building -> mapCampusHint = campus.shortLabel; mapBuildingHint = building; showMap = true },
                    ) else HomeScreen(
                        data = data,
                        chaoxingSummary = chaoxingSummary,
                        chargerSnapshot = chargerSnapshot,
                        today = today,
                        termStart = termStart,
                        week = week,
                        busy = busy,
                        refreshing = activity.refreshing,
                        bottomPadding = bottomPadding,
                        campusMapRepository = viewModel.campusMapRepository,
                        mapPaused = pager.currentPage != AppTab.HOME.ordinal || anySubpageOpen,
                        backHandlerEnabled = pager.currentPage == AppTab.HOME.ordinal && !anySubpageOpen && !showOnboarding && !login.visible,
                        onRefresh = viewModel::refresh,
                        onLogin = viewModel::openLogin,
                        onOpenMap = {
                            mapCampusHint = null
                            mapBuildingHint = null
                            showMap = true
                        },
                        onOpenClassrooms = {
                            classroomCampusHint = null
                            classroomBuildingHint = null
                            showClassrooms = true
                        },
                        onOpenClassroomsForBuilding = { campus, building ->
                            classroomCampusHint = campus
                            classroomBuildingHint = building
                            showClassrooms = true
                        },
                        onOpenNotices = { showNotices = true },
                        onOpenElectricity = { showElectricity = true },
                        onOpenSchedule = { showSchedule = true },
                        onOpenExams = {
                            showExams = true
                            showAcademics = true
                        },
                        onOpenFitness = { showFitness = true },
                        onOpenFood = { showFood = true },
                        onOpenParcels = { showParcels = true },
                        onOpenUjing = {
                            if (!AlipayShortcuts.openAllowedAlipayUrl(appContext, AlipayShortcuts.UJING_ALIPAY_APP)) {
                                scope.launch { snackbar.showSnackbar("未检测到支付宝，请先安装支付宝后重试") }
                            }
                        },
                        onOpenMentors = { showMentors = true },
                        onOpenAssistant = { showAssistant = true },
                        onOpenGrades = {
                            showExams = false
                            showAcademics = true
                        },
                        onOpenElectives = { showElectives = true },
                        onOpenEvaluation = { showEvaluation = true },
                        onOpenHekehui = {
                            scope.launch { pager.animateScrollToPage(AppTab.RESOURCES.ordinal) }
                        },
                        onOpenGuide = { showGuide = true },
                        onOpenChargers = {
                            scope.launch { pager.animateScrollToPage(AppTab.CHARGERS.ordinal) }
                        },
                        onOpenChaoxing = {
                            scope.launch { pager.animateScrollToPage(AppTab.STUDY.ordinal) }
                        },
                    )
                    AppTab.STUDY -> ChaoxingScreen(
                        timetableCourseNames = data.courses.items.map { it.name }.distinct(),
                        bottomPadding = bottomPadding,
                        viewModel = studyViewModel,
                    )
                    AppTab.RESOURCES -> ResourcesScreen(
                        bottomPadding = bottomPadding,
                        campusData = data,
                        schoolSignedIn = data.username.isNotBlank() && !data.authExpired,
                        onLogin = viewModel::openLogin,
                        onRefreshGrades = viewModel::refresh,
                        onOpenGrades = {
                            showExams = false
                            showAcademics = true
                        },
                        onOpenElectives = {
                            electiveInitialBucket = null
                            showElectives = true
                        },
                        onOpenElectivesForBucket = { bucket ->
                            electiveInitialBucket = bucket?.name
                            showElectives = true
                        },
                        onOpenAssistant = { showAssistant = true },
                    )
                    AppTab.CHARGERS -> ChargersScreen(
                        bottomPadding = bottomPadding,
                        onOpenMap = { campus ->
                            mapCampusHint = campus.shortLabel
                            mapBuildingHint = null
                            showMap = true
                        },
                        onLocateStation = { campus, building ->
                            mapCampusHint = campus.shortLabel
                            mapBuildingHint = building
                            showMap = true
                        },
                    )
                    AppTab.PROFILE -> CompositionLocalProvider(
                        LocalProfileServices provides ProfileServices(
                            onClearCache = {
                                viewModel.clearBusinessCache { studyViewModel.resetLocalData(endSession = false) }
                            },
                            onLogoutChaoxing = {
                                viewModel.logoutChaoxing { studyViewModel.resetLocalData(endSession = true) }
                            },
                            onClearAllCredentials = {
                                viewModel.clearAllCredentials { studyViewModel.resetLocalData(endSession = true, clearCredentials = true) }
                            },
                            maintenanceBusy = busy || login.visible || webAuth != null,
                            refreshing = activity.refreshing,
                            termWeek = week,
                            diagnostics = viewModel.profileDiagnosticLog,
                            update = update,
                            autoCheckUpdates = settings.autoCheckUpdates,
                            includeBetaUpdates = settings.includeBetaUpdates,
                            onAutoCheckChange = viewModel::setAutoCheckUpdates,
                            onIncludeBetaChange = viewModel::setIncludeBetaUpdates,
                            onInstallUpdate = viewModel::installUpdate,
                        ),
                    ) {
                        ProfileScreen(
                            data = data,
                            settings = settings,
                            busy = busy,
                            hideFromRecents = hideFromRecents,
                            bottomPadding = bottomPadding,
                            themeMode = themeMode,
                            visualEffectMode = visualEffectMode,
                            onThemeModeChange = viewModel::setThemeMode,
                            onVisualEffectModeChange = viewModel::setVisualEffectMode,
                            onUiStyleChange = viewModel::setUiStyle,
                            onReplayOnboarding = {
                                scope.launch {
                                    pager.scrollToPage(AppTab.HOME.ordinal)
                                    forceShowOnboarding = true
                                }
                            },
                            onPreviewNewYearSplash = { showAutoNewYearSplash = true },
                            onLogin = viewModel::openLogin,
                            onSwitch = { viewModel.logout(switchIdentity = true) },
                            onLogout = { viewModel.logout() },
                            onLiveChange = viewModel::setLiveCourseEnabled,
                            onLeadChange = viewModel::setRemindLeadMinutes,
                            onHideChange = viewModel::setHideFromRecents,
                            onRouteChange = viewModel::setRouteMode,
                            onTestAlarm = viewModel::testAlarm,
                            onLivePreview = viewModel::previewLiveCourse,
                            onCheckUpdate = viewModel::checkAppUpdate,
                            onOpenElectricity = { showElectricity = true },
                            onRefreshData = viewModel::refresh,
                            onDiagnostics = { showDiagnostics = true },
                            onDetailVisibilityChange = { profileDetailOpen = it },
                            detailBackEnabled = pager.currentPage == AppTab.PROFILE.ordinal && !anySubpageOpen && !showOnboarding,
                        )
                    }
                }
                        }
                    }
                }
            }
        }
        // 在非首页 Tab 按返回键时平滑回到首页（若从校园工具箱进入则保留工具箱展开状态），而不是直接退出应用
        BackHandler(
            enabled = pager.currentPage != AppTab.HOME.ordinal && !anySubpageOpen && !profileDetailVisible && !showOnboarding && !login.visible,
        ) {
            programmaticTabTarget = AppTab.HOME.ordinal
            tabWaveJob?.cancel()
            tabWaveJob = scope.launch { tabWaveMotion.animateTo(AppTab.HOME.ordinal) }
            scope.launch {
                if (pager.currentPage == 1) {
                    pager.animateScrollToPage(
                        page = AppTab.HOME.ordinal,
                        animationSpec = SleepDownTabMotionSpec.pageTween,
                    )
                } else {
                    pager.scrollToPage(AppTab.HOME.ordinal)
                }
            }
        }
        if (!profileDetailVisible) CompositionLocalProvider(LocalLiquidBackdrop provides backdrop, LocalAmbientHaze provides haze) {
            LiquidFloatingTabBar(
                tabs = tabs,
                selected = tabs[pager.currentPage],
                pagerPosition = pager.currentPage + pager.currentPageOffsetFraction,
                onSelect = { tab ->
                    val target = tab.ordinal
                    val current = pager.currentPage
                    if (target != current) {
                        programmaticTabTarget = target
                        tabWaveJob?.cancel()
                        tabWaveJob = scope.launch {
                            tabWaveMotion.animateTo(target)
                        }
                        scope.launch {
                            val dist = kotlin.math.abs(target - current)
                            if (dist == 1) {
                                pager.animateScrollToPage(
                                    page = target,
                                    animationSpec = SleepDownTabMotionSpec.pageTween,
                                )
                            } else {
                                // 高跨度切页直接直达目标页（零中间页预渲染/重组），仅由弹性波浪提供方向落位感
                                pager.scrollToPage(target)
                            }
                        }
                    }
                },
                modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 10.dp).widthIn(max = 420.dp),
            )
        }
        if (winter && homeTabActive && !anySubpageOpen && !showOnboarding && !login.visible && webAuth == null) {
            val pet = rememberKxmPetBitmap(KxmPetFrame.IDLE)
            if (pet != null) {
                IconButton(
                    onClick = { showAssistant = true },
                    modifier = Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = bottomPadding + 12.dp).size(58.dp),
                ) {
                    Image(pet, contentDescription = "打开科小喵 AI 助手", modifier = Modifier.fillMaxSize())
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPadding))
        if (shellDimAlpha > 0.005f) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = shellDimAlpha)))
        }
        }

        FluidSubpageOverlay(visible = showMap, onDismiss = { showMap = false }, enableEdgeSwipeBack = false) {
            AmbientGlassBackground {
                CampusMapScreen(
                    repository = viewModel.campusMapRepository,
                    initialCampusHint = mapCampusHint,
                    initialBuildingHint = mapBuildingHint,
                    onBack = { showMap = false },
                    onOpenClassroomsForBuilding = { campus, building ->
                        showMap = false
                        classroomCampusHint = campus
                        classroomBuildingHint = building
                        showClassrooms = true
                    },
                )
            }
        }
        FluidSubpageOverlay(visible = showClassrooms, onDismiss = { showClassrooms = false }) {
            AmbientGlassBackground {
                ClassroomsScreen(
                    initialCampusHint = classroomCampusHint,
                    initialBuildingHint = classroomBuildingHint,
                    onBack = { showClassrooms = false },
                    onLocateOnMap = { campus, building ->
                        showClassrooms = false
                        mapCampusHint = campus
                        mapBuildingHint = building
                        showMap = true
                    },
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                )
            }
        }
        FluidSubpageOverlay(visible = showNotices, onDismiss = { showNotices = false }) {
            AmbientGlassBackground {
                NoticesScreen(
                    onBack = { showNotices = false },
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                )
            }
        }
        FluidSubpageOverlay(visible = showElectricity, onDismiss = { showElectricity = false }) {
            IrisSubpageScaffold("宿舍电费", onBack = { showElectricity = false }) {
                ElectricityScreen(Modifier.fillMaxSize().navigationBarsPadding())
            }
        }
        FluidSubpageOverlay(visible = showSchedule, onDismiss = { showSchedule = false }) {
            AmbientGlassBackground {
                ScheduleScreen(
                    data = data.courses,
                    username = data.username,
                    today = today,
                    termStart = termStart,
                    currentWeek = week,
                    busy = busy,
                    bottomPadding = 24.dp,
                    onLogin = viewModel::openLogin,
                    onRefresh = viewModel::refresh,
                    onBack = { showSchedule = false },
                    onLocateRoom = { room ->
                        mapCampusHint = if (room.contains("西苑") || room.contains("南院") || room.contains("北院")) "西苑" else "开元"
                        mapBuildingHint = room
                        showSchedule = false
                        showMap = true
                    },
                )
            }
        }
        FluidSubpageOverlay(visible = showAcademics, onDismiss = { showAcademics = false }) {
            AmbientGlassBackground {
                AcademicsScreen(
                    data = data,
                    now = now,
                    busy = busy,
                    showExams = showExams,
                    selectExams = { showExams = it },
                    bottomPadding = 24.dp,
                    onLogin = viewModel::openLogin,
                    onRefresh = viewModel::refresh,
                    onBack = { showAcademics = false },
                    onOpenElectives = {
                        electiveInitialBucket = null
                        showElectives = true
                    },
                    onOpenElectivesForBucket = { bucket ->
                        electiveInitialBucket = bucket?.name
                        showElectives = true
                    },
                    onLocateRoom = { room ->
                        mapCampusHint = if (room.contains("西苑") || room.contains("南院") || room.contains("北院")) "西苑" else "开元"
                        mapBuildingHint = room
                        showAcademics = false
                        showMap = true
                    },
                )
            }
        }
        FluidSubpageOverlay(visible = showFitness, onDismiss = { showFitness = false }) {
            AmbientGlassBackground {
                FitnessScreen(
                    onBack = { showFitness = false },
                    diagnostics = viewModel.profileDiagnosticLog,
                    modifier = Modifier.navigationBarsPadding(),
                )
            }
        }
        FluidSubpageOverlay(visible = showFood, onDismiss = { showFood = false }) {
            AmbientGlassBackground {
                FoodPickerScreen(
                    onBack = { showFood = false },
                    onLocateBuilding = { campus, building ->
                        mapCampusHint = campus
                        mapBuildingHint = building
                        showFood = false
                        showMap = true
                    },
                )
            }
        }
        FluidSubpageOverlay(visible = showParcels, onDismiss = { showParcels = false }) {
            AmbientGlassBackground {
                ParcelsScreen(onBack = { showParcels = false }, modifier = Modifier.navigationBarsPadding())
            }
        }
        FluidSubpageOverlay(visible = showMentors, onDismiss = { showMentors = false }) {
            AmbientGlassBackground {
                MentorsScreen(onBack = { showMentors = false }, modifier = Modifier.navigationBarsPadding())
            }
        }
        FluidSubpageOverlay(visible = showAssistant, onDismiss = { showAssistant = false }) {
            IrisSubpageScaffold("科小喵助手", onBack = { showAssistant = false }) {
                LocalAssistantScreen(
                    data = data,
                    today = today,
                    week = week,
                    bottomPadding = 24.dp,
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                )
            }
        }
        FluidSubpageOverlay(visible = showElectives, onDismiss = { showElectives = false }) {
            AmbientGlassBackground {
                CourseSelectionScreen(
                    data = data,
                    bottomPadding = 24.dp,
                    initialBucket = electiveInitialBucket?.let { name ->
                        runCatching { PublicElectiveBucketId.valueOf(name) }.getOrNull()
                    },
                    authSessionVersion = authSessionVersion,
                    onLogin = viewModel::openLogin,
                    onOpenEvaluation = {
                        showElectives = false
                        showEvaluation = true
                    },
                    onRefreshGrades = viewModel::refresh,
                    onRefreshCourses = viewModel::refresh,
                    onBack = { showElectives = false },
                )
            }
        }
        FluidSubpageOverlay(visible = showEvaluation, onDismiss = { showEvaluation = false }) {
            AmbientGlassBackground {
                EvaluationRouteScreen(
                    loggedIn = signedIn,
                    bottomPadding = 24.dp,
                    authSessionVersion = authSessionVersion,
                    onBack = { showEvaluation = false },
                    onLogin = viewModel::openLogin,
                    onOpenElectives = {
                        showEvaluation = false
                        showElectives = true
                    },
                )
            }
        }
        FluidSubpageOverlay(visible = showGuide, onDismiss = { showGuide = false }) {
            AmbientGlassBackground {
                InAppWebGuidePage(onBack = { showGuide = false })
            }
        }
        FluidSubpageOverlay(visible = showDiagnostics, onDismiss = { showDiagnostics = false }) {
            IrisSubpageScaffold("底层诊断与自检", onBack = { showDiagnostics = false }, scrollUnderHeader = true) { insets ->
                Phase0DiagnosticsScreen(
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                    headerInset = insets.calculateTopPadding(),
                )
            }
        }

        if (showAutoNewYearSplash && !showOnboarding) {
            NewYearSplashOverlay(autoTriggered = true) { showAutoNewYearSplash = false }
        }
        if (showOnboarding) {
            OnboardingOverlay(
                visualEffectMode = visualEffectMode,
                signedInUsername = data.username,
                homeLayer = homeLayer,
                homeLayerReady = { homeLayerReady },
                onRevealActive = { drawingReveal = true },
                onSelectVisualEffect = viewModel::setVisualEffectMode,
                onRequestLogin = viewModel::openLogin,
                onComplete = {
                    onboardingExitCommitted = true
                    forceShowOnboarding = false
                    viewModel.setOnboardingCompleted(true)
                },
            )
        }
    }
    }

    if (login.visible) {
        val study by studyViewModel.uiState.collectAsStateWithLifecycle()
        CompositionLocalProvider(LocalManualSchoolLogin provides viewModel::openManualLogin) {
            LoginSheet(
                state = login,
                rememberPassword = settings.rememberPassword,
                onSubmit = viewModel::loginWithPassword,
                onDismiss = viewModel::closeLogin,
                onChaoxingLogin = {
                    studyViewModel.openLogin()
                    viewModel.closeLogin()
                    scope.launch { pager.scrollToPage(AppTab.STUDY.ordinal) }
                },
                chaoxingLoginUnavailableReason = when {
                    study.settings.examSafeMode -> "考试安全模式已开启"
                    study.loggingOut -> "正在退出学习通，请稍候"
                    study.loading -> "正在同步学习通，请稍候"
                    study.showLogin -> "学习通登录已打开"
                    else -> null
                },
            )
        }
    }
    webAuth?.let { auth ->
        SchoolAuthWebViewHost(
            controller = viewModel.authController,
            startUrl = auth.startUrl,
            credentials = auth.credentials,
            idToken = auth.idToken,
            silentOnly = auth.silentOnly,
            manual = auth.manual,
            onStatusText = viewModel::onWebAuthStatus,
            onResult = viewModel::onWebAuthResult,
        )
    }
}

@Composable
private fun IrisSubpageScaffold(
    title: String,
    onBack: () -> Unit,
    scrollUnderHeader: Boolean = false,
    content: @Composable BoxScope.(PaddingValues) -> Unit,
) {
    AmbientGlassBackground {
        LiquidDetailScaffold(title = title, onBack = onBack) { insets ->
            val bodyModifier = if (scrollUnderHeader) {
                Modifier.fillMaxSize()
            } else {
                Modifier.fillMaxSize().padding(insets).consumeWindowInsets(WindowInsets.statusBars)
            }
            Box(bodyModifier) {
                content(insets)
            }
        }
    }
}

@Composable
internal fun DataStatus(
    data: CampusData<*>,
    signedIn: Boolean,
    busy: Boolean,
    onLogin: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val trust = data.trust
    val label = when (trust) {
        DataTrustLevel.TRUSTED_LIVE -> "教务实时数据"
        DataTrustLevel.TRUSTED_EMPTY -> "教务已确认无记录"
        DataTrustLevel.STALE_CACHE -> "离线缓存"
        DataTrustLevel.AUTH_EXPIRED -> "登录已过期"
        DataTrustLevel.NETWORK_OR_PARSE_ERROR -> "读取失败"
        DataTrustLevel.NOT_INTEGRATED -> "尚未接入"
        null -> if (busy) "正在加载" else if (signedIn) "等待同步" else "未登录教务"
    }
    val error = trust == DataTrustLevel.AUTH_EXPIRED || trust == DataTrustLevel.NETWORK_OR_PARSE_ERROR ||
        (trust == DataTrustLevel.STALE_CACHE && data.message != null)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Surface(
            color = when {
                error -> colors.errorContainer
                trust == DataTrustLevel.TRUSTED_LIVE || trust == DataTrustLevel.TRUSTED_EMPTY -> colors.primaryContainer
                else -> colors.surfaceVariant
            },
            contentColor = when {
                error -> colors.onErrorContainer
                trust == DataTrustLevel.TRUSTED_LIVE || trust == DataTrustLevel.TRUSTED_EMPTY -> colors.onPrimaryContainer
                else -> colors.onSurfaceVariant
            },
            shape = MaterialTheme.shapes.extraLarge,
        ) {
            Text(label, Modifier.padding(horizontal = 12.dp, vertical = 5.dp), style = MaterialTheme.typography.labelMedium)
        }

        val detail = when (trust) {
            DataTrustLevel.STALE_CACHE -> data.message?.let { "刷新失败，正在显示上次同步的数据。$it" }
                ?: "正在显示上次同步的数据"
            DataTrustLevel.AUTH_EXPIRED -> if (data.hasSnapshot) "请重新登录。当前显示上次同步的数据。"
                else "请重新登录以查看教务数据"
            DataTrustLevel.NETWORK_OR_PARSE_ERROR -> data.message
            else -> null
        }
        if (detail != null) {
            Text(detail, style = MaterialTheme.typography.bodySmall,
                color = if (error) colors.error else colors.onSurfaceVariant)
        }
        when {
            !busy && (!signedIn || trust == DataTrustLevel.AUTH_EXPIRED) ->
                LiquidChip(text = if (signedIn) "重新登录" else "登录教务", selected = true, onClick = onLogin)
            !busy && (trust == null || data.message != null) ->
                LiquidChip(text = "刷新数据", selected = false, onClick = onRefresh)
        }
    }
}

internal fun LocalDate.weekDate(termStart: LocalDate?, week: Int, day: Int): LocalDate =
    termStart?.plusDays((week - 1) * 7L + day - 1) ?: plusDays((day - dayOfWeek.value).toLong())
