package cn.edu.haust.campusassistant.feature.main

import cn.edu.haust.campusassistant.core.database.LaunchGuide
import cn.edu.haust.campusassistant.feature.onboarding.PermissionPage
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.edu.haust.campusassistant.core.designsystem.LocalNavChromeCollapse
import cn.edu.haust.campusassistant.core.designsystem.NavChromeCollapseState
import cn.edu.haust.campusassistant.core.designsystem.TrustedAmbientWeather
import cn.edu.haust.campusassistant.data.CampusWeatherRepository
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingSection
import cn.edu.haust.campusassistant.data.CampusDirectory
import cn.edu.haust.campusassistant.feature.assistant.FloatingKxmCatOverlay
import cn.edu.haust.campusassistant.feature.focus.FocusModeScreen
import cn.edu.haust.campusassistant.feature.notices.NoticesViewModel
import cn.edu.haust.campusassistant.feature.notices.computeNoticeUnreadCount
import cn.edu.haust.campusassistant.feature.resources.ResourcesHubTab
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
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
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.core.designsystem.AmbientGlassBackground
import cn.edu.haust.campusassistant.core.designsystem.AppTab
import cn.edu.haust.campusassistant.core.designsystem.FluidSubpageOverlay
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidFloatingSideRail
import cn.edu.haust.campusassistant.core.designsystem.LiquidFloatingTabBar
import cn.edu.haust.campusassistant.core.designsystem.LocalAdaptiveLayout
import cn.edu.haust.campusassistant.core.designsystem.LocalAmbientHaze
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.LocalMiuixNavBackdrop
import cn.edu.haust.campusassistant.core.designsystem.LocalNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.MiuixNavBackdropState
import cn.edu.haust.campusassistant.core.designsystem.MiuixNavSpecs
import cn.edu.haust.campusassistant.core.designsystem.SideRailPosition
import cn.edu.haust.campusassistant.core.designsystem.computeMiuixSlideFrame
import cn.edu.haust.campusassistant.core.designsystem.rememberAdaptiveLayoutSpec
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.LocalMotionPageVisible
import cn.edu.haust.campusassistant.core.designsystem.LocalTabSwitchPageIndex
import cn.edu.haust.campusassistant.core.designsystem.LocalTabSwitchWave
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.SleepDownTabMotionSpec
import cn.edu.haust.campusassistant.core.designsystem.TabSwitchWaveScope
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.rememberOpticalBackdrop
import cn.edu.haust.campusassistant.core.designsystem.rememberTabSwitchWaveMotion
import cn.edu.haust.campusassistant.core.designsystem.tabSwitchPaneSeam
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewHost
import cn.edu.haust.campusassistant.core.shortcuts.AlipayShortcuts
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.data.termMonday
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
import cn.edu.haust.campusassistant.feature.electives.CourseSelectionScreen
import cn.edu.haust.campusassistant.feature.electricity.ElectricityScreen
import cn.edu.haust.campusassistant.feature.electives.ElectiveSessionStore
import cn.edu.haust.campusassistant.feature.evaluation.EvaluationRouteScreen
import cn.edu.haust.campusassistant.feature.fitness.FitnessScreen
import cn.edu.haust.campusassistant.feature.food.FoodPickerScreen
import cn.edu.haust.campusassistant.feature.home.HomeScreen
import cn.edu.haust.campusassistant.feature.home.WinterHomeDashboardScreen
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.KxmPetFrame
import cn.edu.haust.campusassistant.core.designsystem.rememberKxmPetBitmap
import cn.edu.haust.campusassistant.feature.map.CampusMapScreen
import cn.edu.haust.campusassistant.feature.map.campusForRoom
import cn.edu.haust.campusassistant.feature.mentors.MentorsScreen
import cn.edu.haust.campusassistant.feature.notices.NoticesScreen
import cn.edu.haust.campusassistant.feature.onboarding.OnboardingOverlay
import cn.edu.haust.campusassistant.feature.parcels.ParcelsScreen
import cn.edu.haust.campusassistant.feature.profile.InAppWebGuidePage
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.NewYearSplashOverlay
import cn.edu.haust.campusassistant.feature.profile.ProfileScreen
import cn.edu.haust.campusassistant.feature.profile.ProfileServices
import cn.edu.haust.campusassistant.feature.resources.ResourcesScreen
import cn.edu.haust.campusassistant.feature.schedule.ScheduleScreen
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.model.DataTrustLevel
import com.kyant.backdrop.backdrops.layerBackdrop
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Off-screen pager entries stay composed. Only the visible, uncovered tab can own back. */
internal class TabBackPolicy(
    tab: AppTab,
    covered: Boolean,
    chargerDetailOpen: Boolean,
    profileDetailOpen: Boolean,
) {
    val chargerBackEnabled = tab == AppTab.CHARGERS && !covered
    val profileBackEnabled = tab == AppTab.PROFILE && !covered
    val detailVisible = (tab == AppTab.CHARGERS && chargerDetailOpen) || (tab == AppTab.PROFILE && profileDetailOpen)
    val returnHomeEnabled = tab != AppTab.HOME && !covered && !detailVisible
}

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
    FOCUS,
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
        "focus", "pomodoro" -> ShellRouteTarget.FOCUS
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
    sideRailPosition: SideRailPosition = SideRailPosition.LEFT,
    launchGuide: LaunchGuide = LaunchGuide.DONE,
    onWinterHeroVisibilityChange: (Boolean) -> Unit = {},
    viewModel: MainShellViewModel = hiltViewModel(),
) {
    val winter = LocalUiStyle.current == UiStyle.WINTER
    val selectedCampus by viewModel.selectedCampus.collectAsStateWithLifecycle()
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
    val shortcutContext = LocalContext.current
    LaunchedEffect(pager.currentPage) {
        if (tabs.getOrNull(pager.currentPage) == AppTab.CHARGERS) {
            AppShortcutsManager.reportUsed(shortcutContext, AppShortcutsManager.ROUTE_CHARGERS)
        }
    }
    var chargerDetailOpen by remember { mutableStateOf(false) }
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
    var showFocus by rememberSaveable { mutableStateOf(false) }
    var showAssistant by rememberSaveable { mutableStateOf(false) }
    var showElectives by rememberSaveable { mutableStateOf(false) }
    var showEvaluation by rememberSaveable { mutableStateOf(false) }
    var electiveInitialBucket by rememberSaveable { mutableStateOf<String?>(null) }
    var showGuide by rememberSaveable { mutableStateOf(false) }
    var showNewYearSplash by rememberSaveable { mutableStateOf(false) }
    var newYearSplashPreview by rememberSaveable { mutableStateOf(false) }
    val appContext = LocalContext.current
    val floatingCatPrefs = remember(appContext) {
        appContext.getSharedPreferences("kxm_floating_cat", android.content.Context.MODE_PRIVATE)
    }
    var floatingCatOverride by remember(floatingCatPrefs) {
        mutableStateOf(
            if (floatingCatPrefs.contains("hidden")) !floatingCatPrefs.getBoolean("hidden", false) else null,
        )
    }
    val floatingCatEnabled = floatingCatOverride ?: winter
    var floatingCatOpened by rememberSaveable { mutableStateOf(false) }
    var noticeReadRevision by remember { mutableIntStateOf(0) }
    var requestedStudySection by remember { mutableStateOf<ChaoxingSection?>(null) }
    var requestedResourcesTab by remember { mutableStateOf<ResourcesHubTab?>(null) }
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
    var railCollapsed by rememberSaveable { mutableStateOf(false) }
    val adaptive = rememberAdaptiveLayoutSpec(
        sideRailPosition = sideRailPosition,
        sideRailCollapsed = railCollapsed,
    )
    val useSideRail = adaptive.isTablet
    val tabChromeStates = remember { AppTab.entries.associateWith { NavChromeCollapseState() } }
    val navBarBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val bottomPadding = navBarBottom + if (useSideRail) 16.dp else 82.dp
    // 列表向下滑动超过阈值时自动收起平板侧边栏贴边防遮挡，向上轻滑立即弹簧呼出
    val autoHideRailConnection = remember(useSideRail) {
        object : NestedScrollConnection {
            private var downAccum = 0f
            private var upAccum = 0f
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (!useSideRail || source != NestedScrollSource.UserInput) return Offset.Zero
                val dy = available.y
                if (dy < -2f) {
                    upAccum = 0f
                    downAccum += -dy
                    if (downAccum > 72f && !railCollapsed) {
                        railCollapsed = true
                        downAccum = 0f
                    }
                } else if (dy > 2f) {
                    downAccum = 0f
                    upAccum += dy
                    if (upAccum > 48f && railCollapsed) {
                        railCollapsed = false
                        upAccum = 0f
                    }
                }
                return Offset.Zero
            }
        }
    }
    LaunchedEffect(pager.currentPage) {
        if (railCollapsed) railCollapsed = false
    }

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
        showFocus = false
        showElectives = false
        showEvaluation = false
        showGuide = false
        showDiagnostics = false
    }

    LaunchedEffect(route) {
        val target = resolveShellRoute(route) ?: return@LaunchedEffect
        closeAllSubpages()
        when (target) {
            ShellRouteTarget.NOTICES -> if (winter) {
                requestedResourcesTab = ResourcesHubTab.NOTICES
                pager.scrollToPage(AppTab.RESOURCES.ordinal)
            } else showNotices = true
            ShellRouteTarget.SCHEDULE -> {
                showSchedule = true
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_SCHEDULE)
            }
            ShellRouteTarget.MENTORS -> if (winter) {
                requestedResourcesTab = ResourcesHubTab.MENTORS
                pager.scrollToPage(AppTab.RESOURCES.ordinal)
            } else showMentors = true
            ShellRouteTarget.EXAMS -> if (winter) {
                requestedStudySection = ChaoxingSection.EXAMS
                pager.scrollToPage(AppTab.STUDY.ordinal)
            } else {
                showExams = true
                showAcademics = true
            }
            ShellRouteTarget.GRADES -> {
                if (winter) {
                    requestedResourcesTab = ResourcesHubTab.GPA
                    pager.scrollToPage(AppTab.RESOURCES.ordinal)
                } else {
                    showExams = false
                    showAcademics = true
                }
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_GRADES)
            }
            ShellRouteTarget.ELECTIVES -> {
                showElectives = true
                AppShortcutsManager.reportUsed(appContext, AppShortcutsManager.ROUTE_ELECTIVES)
            }
            ShellRouteTarget.FOCUS -> showFocus = true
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
    val shellLifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(shellLifecycleOwner, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.checkForegroundUpdate()
            }
        }
        shellLifecycleOwner.lifecycle.addObserver(observer)
        onDispose { shellLifecycleOwner.lifecycle.removeObserver(observer) }
    }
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
    val showOnboarding = (launchGuide == LaunchGuide.ONBOARDING && !onboardingExitCommitted) || forceShowOnboarding
    val showPermissionGuide = launchGuide == LaunchGuide.PERMISSIONS && !onboardingExitCommitted && !showOnboarding
    LaunchedEffect(today, showOnboarding, showPermissionGuide) {
        if (showOnboarding || showPermissionGuide) return@LaunchedEffect
        val in2027Window = cn.edu.haust.campusassistant.feature.profile.isNewYear2027SplashWindow(today)
        if (!in2027Window) return@LaunchedEffect
        val prefs = appContext.getSharedPreferences("kxm_new_year_splash", android.content.Context.MODE_PRIVATE)
        val dayKey = today.toString()
        if (prefs.getString("last_shown_day", null) != dayKey) {
            prefs.edit().putString("last_shown_day", dayKey).apply()
            newYearSplashPreview = false
            showNewYearSplash = true
        }
    }
    val homeLayer = rememberGraphicsLayer()
    var homeLayerReady by remember(showOnboarding) { mutableStateOf(false) }
    var drawingReveal by remember(showOnboarding) { mutableStateOf(false) }
    val anySubpageOpen = showMap || showClassrooms || showNotices || showElectricity ||
        showSchedule || showAcademics || showFitness || showFood || showParcels || showMentors ||
        showFocus || showAssistant || showElectives || showEvaluation || showGuide || showDiagnostics
    val tabBack = TabBackPolicy(
        tab = tabs[pager.currentPage],
        covered = anySubpageOpen || showOnboarding || login.visible || showNewYearSplash || webAuth != null || update.promptVisible,
        chargerDetailOpen = chargerDetailOpen,
        profileDetailOpen = profileDetailOpen,
    )
    val homeTabActive = pager.currentPage == AppTab.HOME.ordinal
    LaunchedEffect(winter, homeTabActive, anySubpageOpen, showOnboarding, login.visible) {
        onWinterHeroVisibilityChange(winter && homeTabActive && !anySubpageOpen && !showOnboarding && !login.visible)
    }
    val navBackdropState = remember { MiuixNavBackdropState() }
    val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val allowParallax = !homeTabActive || winter
    val rootGround = if (LocalIsDarkTheme.current) Color.Black else IrisKeepsake.palette.ground
    val shellHaptics = rememberNativeHaptics()

    CompositionLocalProvider(
        LocalNativeHaptics provides shellHaptics,
        LocalAdaptiveLayout provides adaptive,
        LocalMiuixNavBackdrop provides navBackdropState,
    ) {
    Box(Modifier.fillMaxSize().background(rootGround)) {
        // 1:1 复刻 SukiSU-Nova (miuix-nav NavTransitions.MiuixDefault)：底层仅做 -25% 视差平移 + 0.90f 淡出，无缩放、无模糊、无圆角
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
                    val coverage = if (useSideRail) 0f else navBackdropState.coverage
                    val frame = computeMiuixSlideFrame(
                        depth = coverage,
                        widthPx = size.width,
                        rtl = isRtl,
                        dimAmount = MiuixNavSpecs.DIM_AMOUNT,
                    )
                    translationX = if (allowParallax) frame.coveredTranslationX else 0f
                    translationY = 0f
                    scaleX = 1f
                    scaleY = 1f
                    alpha = frame.coveredAlpha
                    clip = false
                    renderEffect = null
                },
        ) {
        // Page controls sample the ambient layer. The floating bar samples the full page beneath it.
        val tabWaveMotion = rememberTabSwitchWaveMotion(initialPage = pager.currentPage)
        var tabWaveJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
        var pagerScrollJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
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
        // 主壳顶层已使用 pagerBackdrop 录制，背景不再重复嵌套第二层离屏 layerBackdrop
        AmbientGlassBackground(
            modifier = pagerBackdrop.onSizeChanged { pagerWidthPx.intValue = it.width },
            recordBackdrop = false,
        ) {
            CompositionLocalProvider(LocalTabSwitchWave provides tabWaveScope) {
                HorizontalPager(
                    state = pager,
                    modifier = Modifier.fillMaxSize().then(if (useSideRail) Modifier.nestedScroll(autoHideRailConnection) else Modifier),
                    beyondViewportPageCount = tabs.size - 1,
                    key = { tabs[it].name },
                    userScrollEnabled = (winter || pager.currentPage != AppTab.HOME.ordinal) && !tabBack.detailVisible,
                ) { page ->
                    Box(
                        Modifier
                            .fillMaxSize()
                            .drawWithContent {
                                // 常驻页面保活避免重建（零重组、零 WebView 重载），但彻底跳过不可见页的绘制调用，
                                // 让 layerBackdrop 每帧只录制当前可见页，实现满帧切页！
                                val pos = pager.currentPage + pager.currentPageOffsetFraction
                                if (kotlin.math.abs(pos - page) < 1f) {
                                    drawContent()
                                }
                            }
                            .tabSwitchPaneSeam({ pager.currentPage + pager.currentPageOffsetFraction }, page),
                    ) {
                        CompositionLocalProvider(
                            LocalTabSwitchPageIndex provides page,
                            LocalMotionPageVisible provides (pager.currentPage == page || pager.targetPage == page),
                            LocalNavChromeCollapse provides tabChromeStates[tabs[page]].takeIf { tabs[page] != AppTab.HOME },
                        ) {
                        when (tabs[page]) {
                    AppTab.HOME -> if (winter) WinterHomeTabHost(
                        data = data, settings = settings, chaoxingSummary = chaoxingSummary,
                        chargerSnapshot = chargerSnapshot,
                        selectedCampus = selectedCampus, noticeReadRevision = noticeReadRevision,
                        today = today, termStart = termStart, week = week, busy = busy,
                        refreshing = activity.refreshing, bottomPadding = bottomPadding,
                        onToggleCampus = viewModel::toggleSelectedCampus,
                        onRefresh = viewModel::refresh, onLogin = viewModel::openLogin,
                        onOpenMap = { mapCampusHint = selectedCampus.shortLabel; mapBuildingHint = null; showMap = true },
                        onOpenNoticesTab = {
                            requestedResourcesTab = ResourcesHubTab.NOTICES
                            scope.launch { pager.scrollToPage(AppTab.RESOURCES.ordinal) }
                        },
                        onOpenChaoxingTab = { scope.launch { pager.animateScrollToPage(AppTab.STUDY.ordinal) } },
                        onOpenGradesTab = {
                            requestedResourcesTab = ResourcesHubTab.GPA
                            scope.launch { pager.scrollToPage(AppTab.RESOURCES.ordinal) }
                        },
                        onOpenFocus = { showFocus = true },
                        onUpdatePinnedTools = viewModel::setHomePinnedToolIds,
                        onUpdateHomeWidgets = viewModel::setHomeWidgetsRaw,
                        onOpenChargersTab = { scope.launch { pager.animateScrollToPage(AppTab.CHARGERS.ordinal) } },
                        onOpenSchedule = { showSchedule = true },
                        onOpenClassrooms = { classroomCampusHint = selectedCampus.shortLabel; classroomBuildingHint = null; showClassrooms = true },
                        onOpenExams = {
                            requestedStudySection = ChaoxingSection.EXAMS
                            scope.launch { pager.scrollToPage(AppTab.STUDY.ordinal) }
                        },
                        onOpenFitness = { showFitness = true }, onOpenFood = { showFood = true },
                        onOpenAssistant = { showAssistant = true }, onOpenParcels = { showParcels = true },
                        onOpenMentors = {
                            requestedResourcesTab = ResourcesHubTab.MENTORS
                            scope.launch { pager.scrollToPage(AppTab.RESOURCES.ordinal) }
                        },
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
                        selectedCampus = selectedCampus,
                        onSelectCampus = viewModel::setSelectedCampus,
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
                        mapPaused = pager.settledPage != AppTab.HOME.ordinal || anySubpageOpen,
                        backHandlerEnabled = pager.currentPage == AppTab.HOME.ordinal && !anySubpageOpen && !showOnboarding && !login.visible,
                        onRefresh = viewModel::refresh,
                        onLogin = viewModel::openLogin,
                        onOpenMap = {
                            mapCampusHint = selectedCampus.shortLabel
                            mapBuildingHint = null
                            showMap = true
                        },
                        onOpenClassrooms = {
                            classroomCampusHint = selectedCampus.shortLabel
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
                        onOpenElectives = { electiveInitialBucket = null; showElectives = true },
                        onOpenEvaluation = { showEvaluation = true },
                        onOpenHekehui = {
                            scope.launch { pager.animateScrollToPage(AppTab.RESOURCES.ordinal) }
                        },
                        onOpenGuide = { showGuide = true },
                        onOpenFocus = { showFocus = true },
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
                        requestedSection = requestedStudySection,
                        onRequestedSectionConsumed = { requestedStudySection = null },
                        schoolExams = data.exams,
                        schoolSignedIn = signedIn,
                        schoolBusy = busy,
                        onSchoolLogin = viewModel::openLogin,
                        onSchoolRefresh = viewModel::refresh,
                        onLocateExamRoom = { room ->
                            mapCampusHint = CampusDirectory.inferCampusForRoom(room, fallback = selectedCampus).shortLabel
                            mapBuildingHint = room
                            showMap = true
                        },
                        onOpenExamResources = {
                            requestedResourcesTab = ResourcesHubTab.RESOURCES
                            scope.launch { pager.scrollToPage(AppTab.RESOURCES.ordinal) }
                        },
                        viewModel = studyViewModel,
                    )
                    AppTab.RESOURCES -> if (winter) {
                        WinterResourcesTabHost(
                            bottomPadding = bottomPadding,
                            campusData = data,
                            selectedCampus = selectedCampus,
                            onToggleCampus = viewModel::toggleSelectedCampus,
                            requestedTab = requestedResourcesTab,
                            onRequestedTabConsumed = { requestedResourcesTab = null },
                            noticeReadRevision = noticeReadRevision,
                            onNoticeUnreadCountChange = { noticeReadRevision += 1 },
                            gradesRefreshing = activity.refreshing,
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
                    } else {
                        ResourcesScreen(
                            bottomPadding = bottomPadding,
                            noticesViewModel = null,
                            campusData = data,
                            selectedCampus = selectedCampus,
                            onToggleCampus = viewModel::toggleSelectedCampus,
                            requestedTab = requestedResourcesTab?.takeUnless {
                                it == ResourcesHubTab.NOTICES || it == ResourcesHubTab.MENTORS
                            },
                            onRequestedTabConsumed = { requestedResourcesTab = null },
                            gradesRefreshing = activity.refreshing,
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
                    }
                    AppTab.CHARGERS -> ChargersScreen(
                        onDetailVisibilityChange = { chargerDetailOpen = it },
                        detailBackEnabled = tabBack.chargerBackEnabled,
                        selectedCampus = selectedCampus,
                        onSelectCampus = viewModel::setSelectedCampus,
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
                            sideRailPosition = sideRailPosition,
                            selectedCampus = selectedCampus,
                            onSelectCampus = viewModel::setSelectedCampus,
                            floatingCatVisible = floatingCatEnabled,
                            onToggleFloatingCat = {
                                val nextVisible = !floatingCatEnabled
                                floatingCatOverride = nextVisible
                                floatingCatPrefs.edit().putBoolean("hidden", !nextVisible).apply()
                                if (!nextVisible) floatingCatOpened = false
                            },
                            onOpenFocus = { showFocus = true },
                            onThemeModeChange = viewModel::setThemeMode,
                            onVisualEffectModeChange = viewModel::setVisualEffectMode,
                            onSideRailPositionChange = viewModel::setSideRailPosition,
                            onUiStyleChange = viewModel::setUiStyle,
                            onAccentChange = viewModel::setAccentPalette,
                            onReplayOnboarding = {
                                scope.launch {
                                    pager.scrollToPage(AppTab.HOME.ordinal)
                                    forceShowOnboarding = true
                                }
                            },
                            onPreviewNewYearSplash = {
                                newYearSplashPreview = true
                                showNewYearSplash = true
                            },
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
                            detailBackEnabled = tabBack.profileBackEnabled,
                        )
                    }
                }
                        }
                    }
                }
            }
        }
        // 对标 SukiSU-Nova MainScreenBackHandler：在非首页 Tab 按返回平滑切回首页，不做缩放预览
        BackHandler(enabled = tabBack.returnHomeEnabled) {
            shellHaptics.perform(cn.edu.haust.campusassistant.core.designsystem.HapticKind.CLICK)
            programmaticTabTarget = AppTab.HOME.ordinal
            tabWaveJob?.cancel()
            tabWaveJob = scope.launch { tabWaveMotion.animateTo(AppTab.HOME.ordinal) }
            pagerScrollJob?.cancel()
            pagerScrollJob = scope.launch {
                pager.animateScrollToPage(
                    page = AppTab.HOME.ordinal,
                    animationSpec = MiuixNavSpecs.tabPagerSpring,
                )
            }
        }
        if (!profileDetailVisible) CompositionLocalProvider(LocalLiquidBackdrop provides backdrop, LocalAmbientHaze provides haze) {
            val onSelectTab: (AppTab) -> Unit = { tab ->
                val target = tab.ordinal
                val current = pager.currentPage
                if (target != current) {
                    programmaticTabTarget = target
                    tabWaveJob?.cancel()
                    tabWaveJob = scope.launch {
                        tabWaveMotion.animateTo(target)
                    }
                    pagerScrollJob?.cancel()
                    pagerScrollJob = scope.launch {
                        val dist = kotlin.math.abs(target - current)
                        if (dist == 1) {
                            pager.animateScrollToPage(
                                page = target,
                                animationSpec = SleepDownTabMotionSpec.pageTween,
                            )
                        } else {
                            // 高跨度或快切直达目标页（取消旧滚动协程避免抢锁卡顿，由弹性波浪提供方向落位感）
                            pager.scrollToPage(target)
                        }
                    }
                }
            }
            if (useSideRail) {
                val railAlign = if (sideRailPosition == SideRailPosition.RIGHT) Alignment.CenterEnd else Alignment.CenterStart
                val edgePad by animateDpAsState(
                    targetValue = if (railCollapsed) 0.dp else 10.dp,
                    animationSpec = androidx.compose.animation.core.spring(dampingRatio = 1f, stiffness = 420f),
                    label = "railEdgePad",
                )
                val safeEdgePad = edgePad.coerceAtLeast(0.dp)
                LiquidFloatingSideRail(
                    tabs = tabs,
                    selected = tabs[pager.currentPage],
                    onSelect = onSelectTab,
                    position = sideRailPosition,
                    collapsed = railCollapsed,
                    onCollapsedChange = { railCollapsed = it },
                    onTogglePosition = {
                        val next = if (sideRailPosition == SideRailPosition.LEFT) SideRailPosition.RIGHT else SideRailPosition.LEFT
                        viewModel.setSideRailPosition(next)
                    },
                    modifier = Modifier
                        .align(railAlign)
                        .navigationBarsPadding()
                        .graphicsLayer {
                            val activeTab = tabs.getOrNull(pager.currentPage)
                            val progress = if (!anySubpageOpen && !railCollapsed && activeTab != null && activeTab != AppTab.HOME) {
                                tabChromeStates[activeTab]?.progress ?: 0f
                            } else 0f
                            val direction = if (sideRailPosition == SideRailPosition.RIGHT) 1f else -1f
                            translationX = 5.dp.toPx() * progress * direction
                        }
                        .padding(
                            start = if (sideRailPosition == SideRailPosition.LEFT) safeEdgePad else 0.dp,
                            end = if (sideRailPosition == SideRailPosition.RIGHT) safeEdgePad else 0.dp,
                        ),
                )
            } else {
                // 隔离在独立子 Composable 中读取 currentPageOffsetFraction，防止切页动画每帧触发 MainShellScreen 整壳重组！
                PagerSyncedFloatingTabBar(
                    tabs = tabs,
                    pager = pager,
                    onSelect = onSelectTab,
                    modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding()
                        .graphicsLayer {
                            val activeTab = tabs.getOrNull(pager.currentPage)
                            val progress = if (!anySubpageOpen && activeTab != null && activeTab != AppTab.HOME) {
                                tabChromeStates[activeTab]?.progress ?: 0f
                            } else 0f
                            translationY = 6.dp.toPx() * progress
                        }
                        .padding(horizontal = 16.dp, vertical = 10.dp).widthIn(max = 420.dp),
                )
            }
        }
        ShellFloatingCatHost(
            visible = floatingCatEnabled && !update.promptVisible && !anySubpageOpen && !profileDetailVisible && !showOnboarding && !showNewYearSplash && !login.visible && webAuth == null,
            opened = floatingCatOpened,
            onOpenedChange = { floatingCatOpened = it },
            onHidePet = {
                floatingCatOverride = false
                floatingCatPrefs.edit().putBoolean("hidden", true).apply()
            },
            onOpenFullAssistant = {
                showAssistant = true
            },
            data = data,
            studyViewModel = studyViewModel,
            selectedCampus = selectedCampus,
            today = today,
            week = week,
            bottomPadding = bottomPadding,
            extraBottomClearance = if (winter) 0.dp else 56.dp,
        )
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPadding))
        }

        FluidSubpageOverlay(visible = showMap, onDismiss = { showMap = false }, enableEdgeSwipeBack = false, tabletFullWidth = true) {
            AmbientGlassBackground {
                CampusMapScreen(
                    onSelectCampus = viewModel::setSelectedCampus,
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
                    onCampusChanged = viewModel::setSelectedCampus,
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
                    selectedCampus = selectedCampus,
                    onBack = { showNotices = false },
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                )
            }
        }
        FluidSubpageOverlay(visible = showElectricity, onDismiss = { showElectricity = false }) {
            IrisSubpageScaffold("宿舍电费", onBack = { showElectricity = false }) {
                ElectricityScreen(Modifier.fillMaxSize().navigationBarsPadding(), selectedCampus = selectedCampus)
            }
        }
        FluidSubpageOverlay(visible = showSchedule, onDismiss = { showSchedule = false }, tabletFullWidth = true) {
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
                        mapCampusHint = CampusDirectory.inferCampusForRoom(room, fallback = selectedCampus).shortLabel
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
                        mapCampusHint = CampusDirectory.inferCampusForRoom(room, fallback = selectedCampus).shortLabel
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
                    selectedCampus = selectedCampus,
                    onSelectCampus = viewModel::setSelectedCampus,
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
                ParcelsScreen(
                    onBack = { showParcels = false },
                    selectedCampus = selectedCampus,
                    onSelectCampus = viewModel::setSelectedCampus,
                    onLocateStation = { campus, building ->
                        mapCampusHint = campus.shortLabel
                        mapBuildingHint = building
                        showParcels = false
                        showMap = true
                    },
                    modifier = Modifier.navigationBarsPadding(),
                )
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
                    selectedCampus = selectedCampus,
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
        FluidSubpageOverlay(visible = showFocus, onDismiss = { showFocus = false }) {
            AmbientGlassBackground {
                androidx.compose.runtime.key(data.username) {
                    FocusModeScreen(
                        username = data.username,
                        bottomPadding = 24.dp,
                        onBack = { showFocus = false },
                    )
                }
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

        if (showNewYearSplash && !showOnboarding) {
            NewYearSplashOverlay(
                autoTriggered = !newYearSplashPreview,
                previewMode = newYearSplashPreview,
            ) { showNewYearSplash = false }
        }
        if (showOnboarding) {
            OnboardingOverlay(
                uiStyle = LocalUiStyle.current,
                visualEffectMode = visualEffectMode,
                signedInUsername = data.username,
                homeLayer = homeLayer,
                homeLayerReady = { homeLayerReady },
                onRevealActive = { drawingReveal = true },
                onSelectUiStyle = viewModel::setUiStyle,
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

    if (showPermissionGuide && !login.visible && webAuth == null) {
        val finishGuide = {
            onboardingExitCommitted = true
            viewModel.setOnboardingCompleted(true)
            Unit
        }
        Dialog(onDismissRequest = finishGuide, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            PermissionPage(onClose = finishGuide, firstVisit = true)
        }
    }
    if (update.promptVisible && !showPermissionGuide && !showOnboarding && !showNewYearSplash && !login.visible && webAuth == null) {
        update.available?.let { availableManifest ->
            AutoUpdatePushDialog(
                manifest = availableManifest,
                update = update,
                onInstall = { viewModel.installUpdate(availableManifest) },
                onLater = { viewModel.dismissUpdatePrompt(ignoreVersion = false) },
                onIgnoreVersion = { viewModel.dismissUpdatePrompt(ignoreVersion = true) },
            )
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
                    studyViewModel.requestLogin()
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

@Composable
private fun PagerSyncedFloatingTabBar(
    tabs: List<AppTab>,
    pager: PagerState,
    onSelect: (AppTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    LiquidFloatingTabBar(
        tabs = tabs,
        selected = tabs[pager.currentPage],
        pagerPosition = pager.currentPage + pager.currentPageOffsetFraction,
        onSelect = onSelect,
        modifier = modifier,
    )
}

@Composable
private fun ShellFloatingCatHost(
    visible: Boolean,
    opened: Boolean,
    onOpenedChange: (Boolean) -> Unit,
    onHidePet: () -> Unit,
    onOpenFullAssistant: () -> Unit,
    data: CampusSnapshot,
    studyViewModel: ChaoxingViewModel,
    selectedCampus: MapCampusId,
    today: LocalDate,
    week: Int?,
    bottomPadding: Dp,
    extraBottomClearance: Dp,
) {
    if (!visible) return
    val studyState by studyViewModel.uiState.collectAsStateWithLifecycle()
    androidx.compose.runtime.key(data.username, data.authExpired, studyState.authExpired, studyState.loggingOut, selectedCampus) {
        FloatingKxmCatOverlay(
            visible = true,
            opened = opened,
            onOpenedChange = onOpenedChange,
            onHidePet = onHidePet,
            onOpenFullAssistant = onOpenFullAssistant,
            data = data,
            study = studyState,
            selectedCampus = selectedCampus,
            today = today,
            week = week,
            bottomPadding = bottomPadding,
            extraBottomClearance = extraBottomClearance,
        )
    }
}

@Composable
private fun WinterHomeTabHost(
    data: CampusSnapshot,
    settings: AppSettings,
    chaoxingSummary: ChaoxingSummary,
    chargerSnapshot: ChargerSnapshot,
    selectedCampus: MapCampusId,
    noticeReadRevision: Int,
    today: LocalDate,
    termStart: LocalDate?,
    week: Int?,
    busy: Boolean,
    refreshing: Boolean,
    bottomPadding: Dp,
    onToggleCampus: () -> Unit,
    onRefresh: () -> Unit,
    onLogin: () -> Unit,
    onOpenMap: () -> Unit,
    onOpenNoticesTab: () -> Unit,
    onOpenChaoxingTab: () -> Unit,
    onOpenGradesTab: () -> Unit,
    onOpenFocus: () -> Unit,
    onUpdatePinnedTools: (List<String>) -> Unit,
    onUpdateHomeWidgets: (String) -> Unit,
    onOpenChargersTab: () -> Unit,
    onOpenSchedule: () -> Unit,
    onOpenClassrooms: () -> Unit,
    onOpenExams: () -> Unit,
    onOpenFitness: () -> Unit,
    onOpenFood: () -> Unit,
    onOpenAssistant: () -> Unit,
    onOpenParcels: () -> Unit,
    onOpenMentors: () -> Unit,
    onOpenUjing: () -> Unit,
    onOpenPanda: () -> Unit,
    onOpenElectricity: () -> Unit,
    onOpenElectives: () -> Unit,
    onOpenEvaluation: () -> Unit,
    onOpenGuide: () -> Unit,
    onLocateCampusBuilding: (campus: MapCampusId, building: String) -> Unit,
    noticesViewModel: NoticesViewModel = hiltViewModel(),
) {
    val appContext = LocalContext.current
    val noticesState by noticesViewModel.state.collectAsStateWithLifecycle()
    val noticeUnreadCount = remember(noticesState.notices, noticeReadRevision) {
        computeNoticeUnreadCount(appContext, noticesState.notices)
    }
    var ambientWeather by remember { mutableStateOf<TrustedAmbientWeather?>(null) }
    LaunchedEffect(selectedCampus) {
        ambientWeather = CampusWeatherRepository.fetchCampusWeather(selectedCampus)
    }
    WinterHomeDashboardScreen(
        data = data,
        settings = settings,
        chaoxingSummary = chaoxingSummary,
        chargerSnapshot = chargerSnapshot,
        selectedCampus = selectedCampus,
        noticeUnreadCount = noticeUnreadCount,
        today = today,
        termStart = termStart,
        week = week,
        busy = busy,
        refreshing = refreshing,
        ambientWeather = ambientWeather,
        bottomPadding = bottomPadding,
        onToggleCampus = onToggleCampus,
        onRefresh = onRefresh,
        onLogin = onLogin,
        onOpenMap = onOpenMap,
        onOpenNoticesTab = onOpenNoticesTab,
        onOpenChaoxingTab = onOpenChaoxingTab,
        onOpenGradesTab = onOpenGradesTab,
        onOpenFocus = onOpenFocus,
        onUpdatePinnedTools = onUpdatePinnedTools,
        onUpdateHomeWidgets = onUpdateHomeWidgets,
        onOpenChargersTab = onOpenChargersTab,
        onOpenSchedule = onOpenSchedule,
        onOpenClassrooms = onOpenClassrooms,
        onOpenExams = onOpenExams,
        onOpenFitness = onOpenFitness,
        onOpenFood = onOpenFood,
        onOpenAssistant = onOpenAssistant,
        onOpenParcels = onOpenParcels,
        onOpenMentors = onOpenMentors,
        onOpenUjing = onOpenUjing,
        onOpenPanda = onOpenPanda,
        onOpenElectricity = onOpenElectricity,
        onOpenElectives = onOpenElectives,
        onOpenEvaluation = onOpenEvaluation,
        onOpenGuide = onOpenGuide,
        onLocateCampusBuilding = onLocateCampusBuilding,
    )
}

@Composable
private fun WinterResourcesTabHost(
    bottomPadding: Dp,
    campusData: CampusSnapshot,
    selectedCampus: MapCampusId,
    onToggleCampus: () -> Unit,
    requestedTab: ResourcesHubTab?,
    onRequestedTabConsumed: () -> Unit,
    noticeReadRevision: Int,
    onNoticeUnreadCountChange: (Int) -> Unit,
    gradesRefreshing: Boolean,
    schoolSignedIn: Boolean,
    onLogin: () -> Unit,
    onRefreshGrades: () -> Unit,
    onOpenGrades: () -> Unit,
    onOpenElectives: () -> Unit,
    onOpenElectivesForBucket: (PublicElectiveBucketId?) -> Unit,
    onOpenAssistant: () -> Unit,
    noticesViewModel: NoticesViewModel = hiltViewModel(),
) {
    val appContext = LocalContext.current
    val noticesState by noticesViewModel.state.collectAsStateWithLifecycle()
    val noticeUnreadCount = remember(noticesState.notices, noticeReadRevision) {
        computeNoticeUnreadCount(appContext, noticesState.notices)
    }
    ResourcesScreen(
        bottomPadding = bottomPadding,
        noticesViewModel = noticesViewModel,
        campusData = campusData,
        selectedCampus = selectedCampus,
        onToggleCampus = onToggleCampus,
        requestedTab = requestedTab,
        onRequestedTabConsumed = onRequestedTabConsumed,
        noticeUnreadCount = noticeUnreadCount,
        onNoticeUnreadCountChange = onNoticeUnreadCountChange,
        gradesRefreshing = gradesRefreshing,
        schoolSignedIn = schoolSignedIn,
        onLogin = onLogin,
        onRefreshGrades = onRefreshGrades,
        onOpenGrades = onOpenGrades,
        onOpenElectives = onOpenElectives,
        onOpenElectivesForBucket = onOpenElectivesForBucket,
        onOpenAssistant = onOpenAssistant,
    )
}

internal fun LocalDate.weekDate(termStart: LocalDate?, week: Int, day: Int): LocalDate =
    termStart?.plusDays((week - 1) * 7L + day - 1) ?: plusDays((day - dayOfWeek.value).toLong())
