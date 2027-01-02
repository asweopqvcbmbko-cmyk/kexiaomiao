package cn.edu.haust.campusassistant.feature.chaoxing

import androidx.compose.material.icons.outlined.Timer
import cn.edu.haust.campusassistant.core.designsystem.WinterCircleIconButton
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Login
import androidx.compose.material.icons.outlined.OpenInNew
import cn.edu.haust.campusassistant.core.designsystem.WinterFilterPill
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.feature.academics.ExamDismissStore
import cn.edu.haust.campusassistant.feature.academics.ExamOccurrence
import cn.edu.haust.campusassistant.feature.academics.examOccurrences
import cn.edu.haust.campusassistant.feature.main.DataStatus
import cn.edu.haust.scraper.eams.ExamItem
import cn.edu.haust.scraper.model.DataTrustLevel
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imeNestedScroll
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TextButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.foundation.pager.HorizontalPager
import cn.edu.haust.campusassistant.core.designsystem.rememberSectionPager
import cn.edu.haust.campusassistant.core.designsystem.LocalMotionPageVisible
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import androidx.compose.ui.geometry.Rect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.WinterCatHeroBanner
import cn.edu.haust.campusassistant.core.designsystem.WinterCatScene
import cn.edu.haust.campusassistant.core.designsystem.WinterUnderlineTabs
import cn.edu.haust.campusassistant.core.designsystem.WinterTabItem
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisEmptyState
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import cn.edu.haust.campusassistant.core.designsystem.IrisPanelTransition
import cn.edu.haust.campusassistant.core.designsystem.IrisRetryCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatus
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatusBar
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackBus
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackEvent
import cn.edu.haust.campusassistant.feature.assistant.KxmCatReaction
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidPill
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LiquidSwitch
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewDialog
import cn.edu.haust.campusassistant.data.ChaoxingSettingsState
import cn.edu.haust.scraper.chaoxing.ChaoxingCourse
import cn.edu.haust.scraper.chaoxing.ChaoxingCourseProgress
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.chaoxing.ChaoxingTodoKind
import com.itos.coui.shape.CouiShape
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

enum class ChaoxingSection { TODO, EXAMS, MATERIALS, PROGRESS }
enum class ChaoxingTodoFilter { ALL, WORK, EXAM, ACTIVITY }

private val chaoxingCardShape = CouiShape(20.dp, 2.5f)

@Composable
fun ChaoxingScreen(
    timetableCourseNames: List<String> = emptyList(),
    bottomPadding: Dp = 96.dp,
    modifier: Modifier = Modifier,
    requestedSection: ChaoxingSection? = null,
    onRequestedSectionConsumed: () -> Unit = {},
    schoolExams: CampusData<ExamItem> = CampusData(),
    schoolSignedIn: Boolean = false,
    schoolBusy: Boolean = false,
    onSchoolLogin: () -> Unit = {},
    onSchoolRefresh: () -> Unit = {},
    onLocateExamRoom: ((String) -> Unit)? = null,
    onOpenExamResources: (() -> Unit)? = null,
    viewModel: ChaoxingViewModel = hiltViewModel(),
    navigation: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(lifecycle, viewModel) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                nowMs = System.currentTimeMillis()
                viewModel.refreshAutomatically()
                delay(CHAOXING_REFRESH_INTERVAL_MS)
            }
        }
    }

    val sessionId = state.sessionId
    var browserSource by remember(sessionId) { mutableStateOf<Rect?>(null) }
    var inAppBrowser by remember(sessionId, state.loggingOut, state.showLogin, state.settings.examSafeMode, state.dashboard != null) {
        mutableStateOf<Triple<String, String, String>?>(null)
    }
    val openDownload = remember(context) {
        { record: ChaoxingDownloadRecord ->
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(record.uri), record.mimeType.ifBlank { "*/*" })
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            if (!context.tryOpen(intent)) {
                Toast.makeText(context, "未找到可打开该文件的应用", Toast.LENGTH_SHORT).show()
            }
        }
    }

    if (state.confirmRelogin) {
        AlertDialog(
            onDismissRequest = viewModel::dismissRelogin,
            title = { Text("重新登录学习通？") },
            text = { Text("继续会退出当前学习通账号，清除本机的完成标记、忽略课程和下载记录。已下载的文件会保留。") },
            confirmButton = { TextButton(onClick = viewModel::openLogin) { Text("继续登录") } },
            dismissButton = { TextButton(onClick = viewModel::dismissRelogin) { Text("取消") } },
        )
    }
    if (state.showLogin) key(sessionId) {
        SchoolAuthWebViewDialog(
            controller = viewModel.authController,
            startUrl = ChaoxingParser.LOGIN_URL,
            onResult = { viewModel.onAuthResult(sessionId, it) },
            isCompletionUrl = { url -> url.contains("i.chaoxing.com") && !ChaoxingParser.isLoginUrl(url) },
        )
    }

    CompositionLocalProvider(LocalTaskBrowserSource provides { browserSource = it }) {
    ChaoxingContent(
        state = state,
        timetableCourseNames = timetableCourseNames,
        bottomPadding = bottomPadding,
        nowMs = nowMs,
        modifier = modifier,
        requestedSection = requestedSection,
        onRequestedSectionConsumed = onRequestedSectionConsumed,
        schoolExams = schoolExams,
        schoolSignedIn = schoolSignedIn,
        schoolBusy = schoolBusy,
        onSchoolLogin = onSchoolLogin,
        onSchoolRefresh = onSchoolRefresh,
        onLocateExamRoom = onLocateExamRoom,
        onOpenExamResources = onOpenExamResources,
        navigation = navigation,
        onRefresh = { section, todoFilter ->
            when {
                section == ChaoxingSection.EXAMS -> {
                    if (schoolSignedIn && !schoolBusy) onSchoolRefresh()
                    if (state.dashboard != null && !state.settings.examSafeMode) viewModel.refresh(force = true)
                }
                state.dashboard == null || state.authExpired || state.error != null -> viewModel.refresh(force = true)
                section == ChaoxingSection.PROGRESS -> viewModel.loadProgress(force = true)
                section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ACTIVITY -> viewModel.loadActivities(force = true)
                else -> viewModel.refresh(force = true)
            }
        },
        onLogin = viewModel::requestLogin,
        onLogout = viewModel::logout,
        onLaunchApp = { context.launchChaoxingApp() },
        onOpenUrl = { url, title ->
            if (state.settings.examSafeMode) {
                Toast.makeText(context, "考试安全模式已开启，已拦截打开学习通", Toast.LENGTH_SHORT).show()
            } else {
                val courseHint = title.substringBefore(" · ").trim()
                inAppBrowser = Triple(url, title, courseHint)
            }
        },
        onToggleExamSafeMode = viewModel::toggleExamSafeMode,
        onUpdateSettings = viewModel::updateSettings,
        onToggleIgnoreCourse = viewModel::toggleIgnoreCourse,
        onToggleManualDone = viewModel::toggleManualDone,
        onUndoManualDone = viewModel::undoManualDone,
        onLoadActivities = { viewModel.loadActivities(force = false) },
        onLoadProgress = { viewModel.loadProgress(force = false) },
        onClearDownloadHistory = { viewModel.clearDownloadHistory(sessionId) },
        onRemoveDownloadHistory = { viewModel.removeDownloadHistory(sessionId, it) },
        onRestoreDownloadHistory = { viewModel.restoreDownloadHistory(sessionId, it) },
        onOpenDownload = openDownload,
    )
    }

    inAppBrowser?.let { (url, title, courseHint) ->
        ChaoxingBrowserDialog(
            url = url,
            title = title,
            courseName = courseHint,
            source = browserSource,
            onDownloadSaved = { viewModel.recordDownload(sessionId, it) },
            onOpenDownload = openDownload,
            onOpenExternal = { externalUrl -> context.openChaoxingLink(externalUrl) },
            onDismiss = { inAppBrowser = null; browserSource = null },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChaoxingContent(
    state: ChaoxingUiState,
    timetableCourseNames: List<String> = emptyList(),
    bottomPadding: Dp = 96.dp,
    requestedSection: ChaoxingSection? = null,
    onRequestedSectionConsumed: () -> Unit = {},
    schoolExams: CampusData<ExamItem> = CampusData(),
    schoolSignedIn: Boolean = false,
    schoolBusy: Boolean = false,
    onSchoolLogin: () -> Unit = {},
    onSchoolRefresh: () -> Unit = {},
    onLocateExamRoom: ((String) -> Unit)? = null,
    onOpenExamResources: (() -> Unit)? = null,
    initialSection: ChaoxingSection = ChaoxingSection.TODO,
    initialTodoFilter: ChaoxingTodoFilter = ChaoxingTodoFilter.ALL,
    initialSettingsOpen: Boolean = false,
    nowMs: Long = System.currentTimeMillis(),
    modifier: Modifier = Modifier,
    onRefresh: (ChaoxingSection, ChaoxingTodoFilter) -> Unit = { _, _ -> },
    onLogin: () -> Unit = {},
    onLogout: () -> Unit = {},
    onLaunchApp: () -> Unit = {},
    onOpenUrl: (url: String, title: String) -> Unit = { _, _ -> },
    onToggleExamSafeMode: (Boolean) -> Unit = {},
    onUpdateSettings: ((ChaoxingSettingsState) -> ChaoxingSettingsState) -> Unit = {},
    onToggleIgnoreCourse: (String) -> Unit = {},
    onToggleManualDone: (key: String, title: String) -> Unit = { _, _ -> },
    onUndoManualDone: () -> Unit = {},
    onLoadActivities: () -> Unit = {},
    onLoadProgress: () -> Unit = {},
    onClearDownloadHistory: () -> Unit = {},
    onRemoveDownloadHistory: (String) -> Unit = {},
    onRestoreDownloadHistory: (List<ChaoxingDownloadRecord>) -> Unit = {},
    onOpenDownload: (ChaoxingDownloadRecord) -> Unit = {},
    navigation: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    var section by rememberSaveable { mutableStateOf(initialSection) }
    LaunchedEffect(requestedSection) {
        if (requestedSection != null) {
            section = requestedSection
            onRequestedSectionConsumed()
        }
    }
    val context = LocalContext.current
    var dismissedExamKeys by remember(schoolExams.items) { mutableStateOf(ExamDismissStore.readKeys(context)) }
    var showDismissedExams by rememberSaveable { mutableStateOf(false) }

    val schoolOccurrences = remember(schoolExams.items) { examOccurrences(schoolExams.items) }
    val visibleSchoolExams = remember(schoolOccurrences, dismissedExamKeys, nowMs) {
        schoolOccurrences.filterNot {
            ExamDismissStore.isExamFinished(it, nowMs) && ExamDismissStore.dismissKey(it.exam) in dismissedExamKeys
        }
    }
    val upcomingSchoolExams = remember(visibleSchoolExams, nowMs) {
        visibleSchoolExams.filter { it.isUpcoming(nowMs) }
    }
    val finishedVisibleSchoolExams = remember(visibleSchoolExams, nowMs) {
        visibleSchoolExams.filter { ExamDismissStore.isExamFinished(it, nowMs) }
    }
    val dismissedFinishedSchoolExams = remember(schoolOccurrences, dismissedExamKeys, nowMs) {
        schoolOccurrences.filter {
            ExamDismissStore.isExamFinished(it, nowMs) && ExamDismissStore.dismissKey(it.exam) in dismissedExamKeys
        }
    }

    var todoFilter by rememberSaveable { mutableStateOf(initialTodoFilter) }
    var settingsOpen by rememberSaveable { mutableStateOf(initialSettingsOpen) }
    var materialQuery by remember(state.sessionId) { mutableStateOf("") }
    var swipedProgressKey by remember(state.sessionId) { mutableStateOf<String?>(null) }
    var confirmIgnoreKey by remember(state.sessionId) { mutableStateOf<String?>(null) }
    val foldOpen = remember(state.sessionId) { mutableStateMapOf<String, Boolean>() }

    val dash = state.dashboard
    val loggedIn = dash != null
    val settings = state.settings
    val ignored = settings.ignoredCourses
    // Persist on tap. Only removal from this list is deferred until the ring and strike have settled.
    val scope = rememberCoroutineScope()
    val historySnackbar = remember(state.sessionId) { SnackbarHostState() }
    var removedHistory by remember(state.sessionId) { mutableStateOf(emptyList<ChaoxingDownloadRecord>()) }
    LaunchedEffect(state.sessionId, removedHistory) {
        if (removedHistory.isEmpty()) return@LaunchedEffect
        val records = removedHistory
        val result = historySnackbar.showSnackbar(
            if (records.size == 1) "已移除下载记录" else "已清空下载记录",
            "撤销", duration = SnackbarDuration.Short,
        )
        removedHistory = emptyList()
        if (result == SnackbarResult.ActionPerformed) onRestoreDownloadHistory(records)
    }
    val finishing = remember(state.sessionId, loggedIn) { mutableStateMapOf<String, Job>() }
    val manualDoneKeys = remember(state.manualDone, finishing.toMap()) { state.manualDone.keys - finishing.keys }
    val toggle: (String, String) -> Unit = { key, title ->
        val existing = finishing.remove(key)
        existing?.cancel()
        if (existing == null && key !in state.manualDone) {
            finishing[key] = scope.launch {
                delay(480L)
                finishing.remove(key)
            }
        }
        onToggleManualDone(key, title)
    }

    val works = remember(dash, ignored) {
        ChaoxingParser.filterByIgnoredCourses(dash?.works.orEmpty(), ignored) { listOf(it.course) }
    }
    val exams = remember(dash, ignored) {
        ChaoxingParser.filterByIgnoredCourses(dash?.exams.orEmpty(), ignored) { listOf(it.course) }
    }
    val activities = remember(state.activities, ignored) {
        ChaoxingParser.filterByIgnoredCourses(state.activities, ignored) { listOf(it.courseName) }
    }
    val progress = remember(state.progress, ignored) {
        ChaoxingParser.filterByIgnoredCourses(state.progress, ignored) { listOf(it.courseName) }
    }
    val courses = remember(dash, ignored) {
        ChaoxingParser.filterByIgnoredCourses(dash?.courses.orEmpty(), ignored) {
            listOf(it.courseName, it.fullCourseName)
        }
    }

    val fetchedAt = remember(dash) { dash?.fetchedAtEpochMs?.takeIf { it > 0 } ?: nowMs }
    val timeline = remember(works, exams, activities, fetchedAt) { TaskTimeline(works, exams, activities, fetchedAt) }
    val clock = rememberTaskTime(nowMs, timeline)
    val activeExams = remember(exams, manualDoneKeys, clock) {
        exams.count { ChaoxingParser.getExamKey(it) !in manualDoneKeys && ChaoxingParser.isExamInProgress(it, clock) }
    }
    val allTodos = remember(works, exams, activities, fetchedAt) {
        ChaoxingParser.buildTodos(works, exams, activities, hideNonTaskActivities = false, now = fetchedAt)
            .distinctBy { it.key }
    }
    val nonTaskKeys = remember(activities, settings.hideNonTaskActivities) {
        if (!settings.hideNonTaskActivities) emptySet()
        else activities.filter(ChaoxingParser::isNonTaskActivity).mapTo(hashSetOf(), ChaoxingParser::getActivityKey)
    }
    val activeTodos = remember(timeline, allTodos, clock) { timeline.active(allTodos, clock) }
    val (manualTodos, pending) = remember(activeTodos, manualDoneKeys) { activeTodos.partition { it.key in manualDoneKeys } }
    val todos = remember(pending, nonTaskKeys) { pending.filterNot { it.key in nonTaskKeys } }
    val hiddenNonTaskCount = pending.size - todos.size
    val filters = remember(todos, pending) {
        listOf(
            Triple(ChaoxingTodoFilter.ALL, "全部", todos.size),
            Triple(ChaoxingTodoFilter.WORK, "作业", todos.count { it.kind == ChaoxingTodoKind.WORK }),
            Triple(ChaoxingTodoFilter.EXAM, "考试", todos.count { it.kind == ChaoxingTodoKind.EXAM }),
            Triple(ChaoxingTodoFilter.ACTIVITY, "活动", pending.count { it.kind == ChaoxingTodoKind.ACTIVITY }),
        )
    }
    val visibleTodos = remember(todos, pending, todoFilter) {
        when (todoFilter) {
            ChaoxingTodoFilter.ALL -> todos
            ChaoxingTodoFilter.WORK -> todos.filter { it.kind == ChaoxingTodoKind.WORK }
            ChaoxingTodoFilter.EXAM -> todos.filter { it.kind == ChaoxingTodoKind.EXAM }
            ChaoxingTodoFilter.ACTIVITY -> pending.filter { it.kind == ChaoxingTodoKind.ACTIVITY }
        }
    }
    val (urgentTodos, normalTodos) = remember(visibleTodos) { visibleTodos.partition { it.urgent } }
    val urgentTitle = remember(urgentTodos, timeline, clock) {
        if (urgentTodos.any { timeline.opening(it.key, clock) }) "未来 24 小时" else "24 小时内截止"
    }
    val urgentGroups = remember(urgentTodos) { courseGroups(urgentTodos) }
    val normalGroups = remember(normalTodos) { courseGroups(normalTodos) }
    val criticalTodos = remember(visibleTodos, timeline, clock) {
        visibleTodos.mapNotNull { timeline.critical(it, clock) }.sortedBy { it.at }
    }
    val archives = remember(todoFilter, manualTodos, timeline, clock) {
        taskArchives(todoFilter, manualTodos, timeline, clock, works, exams, activities)
    }
    val isCurrent = !state.authExpired && state.error == null && !settings.examSafeMode
    val activitySection = todoFilter == ChaoxingTodoFilter.ACTIVITY || todoFilter == ChaoxingTodoFilter.ALL
    val hasActivityError = activitySection && state.activitiesError != null
    val currentTermKeys = remember(courses, timetableCourseNames) {
        if (timetableCourseNames.isEmpty()) emptySet() else courses
            .filter { ChaoxingParser.matchCourseToTimetable(it.courseName, timetableCourseNames) }
            .mapTo(hashSetOf()) { it.courseId }
    }
    val (currentTerm, otherCourses) = remember(courses, materialQuery, currentTermKeys) {
        val q = materialQuery.trim()
        val results = if (q.isEmpty()) courses else courses.filter {
            it.courseName.contains(q, ignoreCase = true) || it.teacher.contains(q, ignoreCase = true)
        }
        results.partition { it.courseId in currentTermKeys }
    }
    val downloads = remember(state.downloadHistory, foldOpen["allDownloads"]) {
        if (foldOpen["allDownloads"] == true) state.downloadHistory else state.downloadHistory.take(3)
    }
    val winter = LocalUiStyle.current == UiStyle.WINTER
    val hero = todos.firstOrNull()

    val inProgressCourses = remember(progress) {
        progress.filter { it.totalTasks > 0 && it.completedTasks < it.totalTasks }
            .sortedWith(compareBy<ChaoxingCourseProgress> { it.percent ?: 0 }.thenByDescending { it.totalTasks - it.completedTasks })
    }
    val noTaskCourses = remember(progress) { progress.filter { it.totalTasks == 0 } }
    val completedCourses = remember(progress) { progress.filter { it.totalTasks > 0 && it.completedTasks >= it.totalTasks } }
    val activeProgress = remember(inProgressCourses, noTaskCourses) { inProgressCourses + noTaskCourses }

    val discoveredCourses = remember(ignored, dash) {
        val map = linkedMapOf<String, String>()
        val raw = buildList {
            addAll(ignored)
            dash?.works?.forEach { add(it.course) }
            dash?.exams?.forEach { add(it.course) }
            dash?.courses?.forEach { add(it.courseName) }
        }
        for (name in raw) {
            val trimmed = name.trim()
            if (trimmed.isNotEmpty()) {
                map.putIfAbsent(ChaoxingParser.normalizeCourseForFilter(trimmed), trimmed)
            }
        }
        map.values.toList()
    }

    LaunchedEffect(section, todoFilter, loggedIn, state.authExpired, settings.examSafeMode) {
        swipedProgressKey = null
        confirmIgnoreKey = null
        if (!loggedIn || !isCurrent) return@LaunchedEffect
        if (section == ChaoxingSection.PROGRESS) onLoadProgress()
        if (section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ACTIVITY) onLoadActivities()
    }

    val isRefreshing = state.loading || state.activitiesLoading || state.progressLoading
    val lastSync = remember(fetchedAt, clock / MINUTE_MS) { formatSavedTime(fetchedAt, clock) }

    val subtitle = when {
        settings.examSafeMode -> "同步已暂停"
        state.loggingOut -> "正在退出"
        isRefreshing && loggedIn -> "正在同步…"
        !loggedIn && state.error != null -> "暂时无法同步"
        !loggedIn -> "作业、考试与课件"
        state.authExpired || state.error != null -> "上次同步的内容"
        section == ChaoxingSection.MATERIALS -> "${courses.size} 门课程"
        section == ChaoxingSection.PROGRESS && state.progressError != null -> "进度未更新"
        section == ChaoxingSection.PROGRESS && progress.isNotEmpty() -> "已完成 ${completedCourses.size} / ${progress.size} 门"
        hasActivityError -> "部分内容未同步"
        else -> "${lastSync}同步"
    }

    val sectionLists = ChaoxingSection.entries.associateWith { page ->
        key(page) { rememberLazyListState() }
    }
    val todoLists = ChaoxingTodoFilter.entries.associateWith { filter ->
        key(filter) { rememberLazyListState() }
    }
    val listState = if (section == ChaoxingSection.TODO) todoLists.getValue(todoFilter)
        else sectionLists.getValue(section)
    val pager = rememberSectionPager(ChaoxingSection.entries.size, section.ordinal) { page ->
        section = ChaoxingSection.entries[page]
    }
    val headerCollapse = rememberLazyListCollapseProgress(listState)
    var prevRefreshing by remember { mutableStateOf(isRefreshing) }
    var catOutcome by remember { mutableStateOf(CatRefreshOutcome.IDLE) }
    LaunchedEffect(isRefreshing, state.error, state.authExpired, fetchedAt) {
        if (isRefreshing && !prevRefreshing) {
            catOutcome = CatRefreshOutcome.REFRESHING
        } else if (!isRefreshing && prevRefreshing) {
            catOutcome = when {
                state.authExpired || state.error != null -> CatRefreshOutcome.FAILURE
                loggedIn && fetchedAt > 0L -> CatRefreshOutcome.SUCCESS
                else -> CatRefreshOutcome.NEUTRAL_DONE
            }
            if (catOutcome == CatRefreshOutcome.FAILURE) {
                KxmCatFeedbackBus.emit(KxmCatFeedbackEvent("chaoxing_err:${System.currentTimeMillis()}", KxmCatReaction.FAILURE_DROOP))
            }
        }
        prevRefreshing = isRefreshing
    }
    val todoExamTodos = remember(todos) { todos.filter { it.kind == ChaoxingTodoKind.EXAM } }
    val onlineExamGroups = remember(todoExamTodos) { courseGroups(todoExamTodos) }
    val labels = listOf(
        if (todos.isNotEmpty()) "待办 ${todos.size}" else "待办",
        "考试",
        if (state.downloadHistory.isNotEmpty()) "资料 · ${state.downloadHistory.size}" else "资料",
        "进度",
    )

    LiquidDetailScaffold(
        title = "学习通",
        winterHeader = winter,
        subtitle = subtitle,
        scrollCollapseProgress = { headerCollapse.value },
        modifier = modifier.background(iris.ground),
        actions = {
            if (winter) {
                WinterCircleIconButton(
                    icon = Icons.Outlined.Tune,
                    contentDescription = "学习通设置",
                    active = settings.examSafeMode || ignored.isNotEmpty(),
                    onClick = { settingsOpen = true },
                )
                if (!settings.examSafeMode && !state.loggingOut) WinterCircleIconButton(
                    icon = Icons.Outlined.Refresh,
                    contentDescription = if (section == ChaoxingSection.EXAMS) "刷新考试安排" else "刷新学习通",
                    active = isRefreshing,
                    onClick = { if (!state.loggingOut && !settings.examSafeMode && !isRefreshing) onRefresh(section, todoFilter) },
                )
            } else {
                if (!settings.examSafeMode && !state.loggingOut) LiquidCircleButton(
                    onClick = { if (!isRefreshing) onRefresh(section, todoFilter) },
                    contentDescription = "刷新",
                    size = 42.dp,
                ) {
                    Icon(
                        Icons.Outlined.Refresh,
                        contentDescription = null,
                        tint = if (isRefreshing) iris.iris else iris.ink,
                        modifier = Modifier.size(19.dp).align(Alignment.Center),
                    )
                }
            }
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = settings.examSafeMode || ignored.isNotEmpty(),
                items = listOf(
                    if (!winter) LiquidMorphMenuItem(
                        label = "课程过滤与设置",
                        icon = Icons.Outlined.Tune,
                        badge = ignored.size.takeIf { it > 0 }?.let { "忽略 $it" },
                        onClick = { settingsOpen = true },
                    ) else null,
                    LiquidMorphMenuItem(
                        label = "打开学习通 App",
                        icon = Icons.AutoMirrored.Outlined.OpenInNew,
                        onClick = onLaunchApp,
                    ),
                    LiquidMorphMenuItem(
                        label = "考试安全模式",
                        icon = Icons.Outlined.Shield,
                        badge = if (settings.examSafeMode) "已开" else "关闭",
                        selected = settings.examSafeMode,
                        dividerBefore = true,
                        onClick = { onToggleExamSafeMode(!settings.examSafeMode) },
                    ),
                    if (!settings.examSafeMode) LiquidMorphMenuItem(
                        label = if (loggedIn) "重新登录学习通" else "登录学习通",
                        icon = Icons.AutoMirrored.Outlined.Login,
                        onClick = onLogin,
                    ) else null,
                ).filterNotNull(),
            )
        },
        headerExtra = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                navigation?.invoke(this)
                if (winter) WinterUnderlineTabs(
                        tabs = listOf(
                            WinterTabItem("待办", badge = todos.size.takeIf { it > 0 }),
                            WinterTabItem("考试", badge = (upcomingSchoolExams.size + todoExamTodos.size).takeIf { it > 0 }),
                            WinterTabItem("课程资料", badge = state.downloadHistory.size.takeIf { it > 0 }),
                            WinterTabItem("学习进度"),
                        ),
                        selectedIndex = section.ordinal,
                        onSelect = { section = ChaoxingSection.entries[it] },
                        evenlySpaced = false,
                        pagerPosition = { pager.currentPage + pager.currentPageOffsetFraction },
                    ) else LiquidSegmentedControl(
                        items = labels,
                        selectedIndex = section.ordinal,
                        onSelect = { section = ChaoxingSection.entries[it] },
                        pagerPosition = pager.currentPage + pager.currentPageOffsetFraction,
                        modifier = Modifier.fillMaxWidth(),
                    )
            }
        },
    ) { insets ->
        Box(Modifier.fillMaxSize()) {
        HorizontalPager(pager, Modifier.fillMaxSize(), key = { ChaoxingSection.entries[it].name }) { page ->
        val section = ChaoxingSection.entries[page]
        val listState = if (section == ChaoxingSection.TODO) todoLists.getValue(todoFilter) else sectionLists.getValue(section)
        val active = page == pager.settledPage && LocalMotionPageVisible.current
        CompositionLocalProvider(LocalMotionPageVisible provides active) {
        CatPullToRefreshContainer(
            refreshing = isRefreshing,
            enabled = active && !settings.examSafeMode && !state.loggingOut && !isRefreshing,
            outcome = catOutcome,
            indicatorTopPadding = insets.calculateTopPadding() + 4.dp,
            onRefresh = { onRefresh(section, todoFilter) },
            modifier = Modifier.fillMaxSize(),
        ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().imePadding().imeNestedScroll(),
            state = listState,
            contentPadding = PaddingValues(
                start = IrisDimens.SidePadding,
                end = IrisDimens.SidePadding,
                top = insets.calculateTopPadding() + 10.dp,
                bottom = bottomPadding + if (state.undoToast != null) 94.dp else 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "cx_refresh_status", contentType = "cx_refresh_status") {
                val status = when {
                    isRefreshing && loggedIn -> IrisRefreshStatus.Syncing
                    state.authExpired && loggedIn && !settings.examSafeMode -> IrisRefreshStatus.Notice("登录已过期，当前显示缓存")
                    hasActivityError && loggedIn && !settings.examSafeMode -> IrisRefreshStatus.Notice("部分学习通内容未同步")
                    else -> IrisRefreshStatus.Hidden
                }
                IrisRefreshStatusBar(status, noticeColor = iris.hueRose, topPadding = 0.dp)
            }
            if (settings.examSafeMode) {
                item(key = "banner_exam_safe", contentType = "banner_exam_safe") {
                    StatusBanner(
                        text = "考试安全模式已开启，暂停同步、续登和应用内打开。",
                        actionLabel = "关闭",
                        tone = BannerTone.SAFE,
                        onAction = { onToggleExamSafeMode(false) },
                    )
                }
            } else if (activeExams > 0 && loggedIn) {
                item(key = "banner_exam_warn", contentType = "banner_exam_warn") {
                    StatusBanner(
                        text = "有 $activeExams 场考试临近或正在进行，已暂停自动同步。",
                        actionLabel = "开启保护",
                        tone = BannerTone.WARN,
                        onAction = { onToggleExamSafeMode(true) },
                    )
                }
            }
            if (state.authExpired && loggedIn && !settings.examSafeMode) {
                item(key = "banner_auth", contentType = "banner_auth") {
                    StatusBanner(
                        text = "学习通登录已过期，当前显示上次缓存",
                        actionLabel = "重新登录",
                        tone = BannerTone.INFO,
                        onAction = onLogin,
                    )
                }
            } else if (state.error != null && loggedIn && !settings.examSafeMode) {
                item(key = "banner_error", contentType = "banner_error") {
                    StatusBanner(
                        text = "同步未完成，仍显示上次的内容。",
                        actionLabel = "重试",
                        tone = BannerTone.INFO,
                        onAction = { onRefresh(section, todoFilter) },
                    )
                }
            }

            if (isRefreshing && loggedIn) {
                item(key = "loading_bar", contentType = "loading_bar") {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape),
                        color = iris.iris,
                        trackColor = iris.chip,
                    )
                }
            }

            val criticalDdl = criticalTodos.firstOrNull()
            if (section == ChaoxingSection.TODO && isCurrent && criticalDdl != null) {
                item(key = "critical_ddl", contentType = "critical_ddl") {
                    CriticalDdlBanner(
                        item = criticalDdl,
                        nowMs = clock,
                        count = criticalTodos.size,
                        onOpen = { onOpenUrl(criticalDdl.todo.url, criticalDdl.todo.title) },
                    )
                }
            }

            if (section == ChaoxingSection.EXAMS) {
                val nextSchoolExam = upcomingSchoolExams.firstOrNull()
                val nextOnlineExam = todoExamTodos.firstOrNull()
                if (winter) item(key = "exams_hero") {
                    when {
                        nextSchoolExam != null -> WinterCatHeroBanner(
                            scene = WinterCatScene.STUDY,
                            eyebrow = "教务下一场考试 · ${nextSchoolExam.countdown(nowMs)}",
                            eyebrowIcon = Icons.Outlined.Timer,
                            headline = nextSchoolExam.exam.courseName,
                            subtitle = nextSchoolExam.context.ifBlank { "查看考场、座位号与考试时间" },
                            onClick = if (onLocateExamRoom != null && nextSchoolExam.exam.room.isNotBlank()) {
                                { onLocateExamRoom(nextSchoolExam.exam.room) }
                            } else null,
                        )
                        nextOnlineExam != null -> WinterCatHeroBanner(
                            scene = WinterCatScene.STUDY,
                            eyebrow = "学习通在线考试",
                            eyebrowIcon = Icons.Outlined.Timer,
                            headline = nextOnlineExam.title,
                            subtitle = listOf(nextOnlineExam.course, nextOnlineExam.rawTimeText).filter(String::isNotBlank).joinToString(" · "),
                            onClick = { onOpenUrl(nextOnlineExam.url, nextOnlineExam.title) },
                        )
                        !schoolSignedIn -> WinterCatHeroBanner(
                            scene = WinterCatScene.STUDY,
                            eyebrow = "统一考试中心",
                            eyebrowIcon = Icons.Outlined.Timer,
                            headline = "登录教务查看完整考表",
                            subtitle = "集中查看教务考场/座位倒计时与学习通在线考试",
                            onClick = onSchoolLogin,
                        )
                        else -> WinterCatHeroBanner(
                            scene = WinterCatScene.STUDY,
                            eyebrow = "统一考试中心",
                            eyebrowIcon = Icons.Outlined.Timer,
                            headline = if (schoolExams.trust == DataTrustLevel.TRUSTED_EMPTY) "当前暂无待考安排" else "查看考试安排",
                            subtitle = "教务考表与学习通在线考试统一在此汇总 · 点击刷新核对",
                            onClick = { if (!schoolBusy) onSchoolRefresh() },
                        )
                    }
                }
                item(key = "exams_quick_actions") {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        WinterFilterPill(
                            label = if (settings.examSafeMode) "考试安全模式 · 已开启" else "考试安全模式",
                            selected = settings.examSafeMode,
                            onClick = { onToggleExamSafeMode(!settings.examSafeMode) },
                        )
                        if (onOpenExamResources != null) {
                            WinterFilterPill(
                                label = "考前复习资料",
                                selected = false,
                                onClick = onOpenExamResources,
                            )
                        }
                    }
                }

                item(key = "school_exams_header") {
                    GroupHeader(
                        title = "教务官方考试安排",
                        count = upcomingSchoolExams.size,
                        urgent = upcomingSchoolExams.isNotEmpty(),
                    )
                }

                item(key = "school_exams_status") {
                    DataStatus(
                        data = schoolExams,
                        signedIn = schoolSignedIn,
                        busy = schoolBusy,
                        onLogin = onSchoolLogin,
                        onRefresh = onSchoolRefresh,
                    )
                }

                if (finishedVisibleSchoolExams.isNotEmpty()) {
                    item(key = "school_exams_dismiss_all") {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "有 ${finishedVisibleSchoolExams.size} 场考试已结束",
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.grey,
                            )
                            LiquidChip(
                                text = "一键移除已考完",
                                selected = false,
                                onClick = {
                                    dismissedExamKeys = ExamDismissStore.dismissAllFinished(context, schoolOccurrences, nowMs)
                                },
                            )
                        }
                    }
                }

                if (visibleSchoolExams.isEmpty() && schoolExams.hasSnapshot) {
                    item(key = "school_exams_empty") {
                        IrisCard(Modifier.fillMaxWidth()) {
                            Text(
                                text = if (dismissedFinishedSchoolExams.isNotEmpty()) "未考考试已清空，下方可恢复已移除考试"
                                else if (schoolExams.trust == DataTrustLevel.TRUSTED_EMPTY) "教务系统暂无考试安排"
                                else "缓存中暂无教务考试记录",
                                style = MaterialTheme.typography.bodyMedium,
                                color = iris.grey,
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                            )
                        }
                    }
                }

                items(
                    visibleSchoolExams,
                    key = { "cx_school_ex:${ExamDismissStore.dismissKey(it.exam)}:${it.exam.id}" },
                ) { occurrence ->
                    val finished = ExamDismissStore.isExamFinished(occurrence, nowMs)
                    UnifiedSchoolExamCard(
                        occurrence = occurrence,
                        countdown = occurrence.countdown(nowMs),
                        canDismiss = finished,
                        onDismiss = {
                            dismissedExamKeys = ExamDismissStore.dismissOne(context, occurrence, nowMs)
                        },
                        onLocate = onLocateExamRoom?.takeIf { occurrence.exam.room.isNotBlank() }?.let { locate ->
                            { locate(occurrence.exam.room) }
                        },
                    )
                }

                if (dismissedFinishedSchoolExams.isNotEmpty()) {
                    item(key = "school_exams_dismissed_drawer") {
                        IrisCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        "已移除的已考完考试（${dismissedFinishedSchoolExams.size}）",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        LiquidChip(
                                            text = if (showDismissedExams) "收起" else "展开",
                                            selected = false,
                                            onClick = { showDismissedExams = !showDismissedExams },
                                        )
                                        LiquidChip(
                                            text = "全部恢复",
                                            selected = false,
                                            onClick = {
                                                dismissedExamKeys = ExamDismissStore.restoreAll(context)
                                                showDismissedExams = false
                                            },
                                        )
                                    }
                                }
                                if (showDismissedExams) {
                                    dismissedFinishedSchoolExams.forEach { occ ->
                                        val key = ExamDismissStore.dismissKey(occ.exam)
                                        Row(
                                            Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(Modifier.weight(1f)) {
                                                Text(occ.exam.courseName, style = MaterialTheme.typography.bodyMedium, color = iris.grey)
                                                Text(occ.context, style = MaterialTheme.typography.labelSmall, color = iris.grey)
                                            }
                                            LiquidChip(
                                                text = "恢复",
                                                selected = false,
                                                onClick = { dismissedExamKeys = ExamDismissStore.restoreOne(context, key) },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "chaoxing_exams_header") {
                    GroupHeader(
                        title = "学习通在线考试",
                        count = todoExamTodos.size,
                        urgent = todoExamTodos.any { it.urgent },
                    )
                }

                if (!loggedIn) {
                    item(key = "chaoxing_exams_connect_hint") {
                        IrisCard(Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(14.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f).padding(end = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text("同步学习通在线考试", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                                    Text("连接学习通账号后自动汇总在线考试与截止倒计时", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                                }
                                LiquidChip(
                                    text = "去连接",
                                    selected = true,
                                    onClick = onLogin,
                                )
                            }
                        }
                    }
                } else {
                    if (todoExamTodos.isEmpty()) {
                        item(key = "chaoxing_exams_empty") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Text(
                                    text = if (isCurrent) "暂无待考的学习通在线考试" else "请同步学习通后确认考试安排",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = iris.grey,
                                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                                )
                            }
                        }
                    } else {
                        items(onlineExamGroups, key = { "onlineExam:${it.id}" }) { group ->
                            CourseGroupCard(group, finishing, clock, toggle, onOpenUrl, Modifier.animateItem())
                        }
                    }
                }
            } else if (!loggedIn) {
                if (winter) {
                    item(key = "winter_study_connect_banner", contentType = "winter_study_connect_banner") {
                        WinterCatHeroBanner(
                            scene = WinterCatScene.STUDY,
                            eyebrow = "超星学习通",
                            headline = "连接超星学习通",
                            subtitle = if (state.authExpired) "会话已过期 · 点击重新验证同步" else "自动汇总作业、考试、课件与进度",
                            onClick = if (!settings.examSafeMode && !state.loggingOut) onLogin else null,
                        )
                    }
                }
                item(key = "connect_card", contentType = "connect_card") {
                    when {
                        state.loggingOut -> IrisLoadingState("正在退出学习通…")
                        state.loading -> IrisLoadingState("正在同步学习通…")
                        state.error != null && !state.authExpired && !settings.examSafeMode -> IrisRetryCard(
                            "暂时无法连接学习通", { onRefresh(section, todoFilter) },
                            detail = "请检查网络，也可以从右上角菜单登录。",
                        )
                        else -> ChaoxingConnectCard(
                            enabled = !settings.examSafeMode,
                            detail = when {
                                settings.examSafeMode -> "关闭考试安全模式后即可登录。"
                                state.error != null -> state.error
                                state.authExpired -> "请登录后同步最新的作业与考试。"
                                else -> null
                            },
                            onLogin = onLogin,
                            onLaunchApp = onLaunchApp,
                        )
                    }
                }
            } else if (winter && section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ALL && criticalDdl == null && hero != null) {
                item(key = "winter_study_hero", contentType = "winter_study_hero") {
                    WinterCatHeroBanner(
                        scene = WinterCatScene.STUDY,
                        eyebrow = "学习通 · 最近待办",
                        headline = hero.title,
                        subtitle = hero.course,
                        onClick = { onOpenUrl(hero.url, hero.title) },
                    )
                }
            }

            if (loggedIn) {
                when (section) {
                    ChaoxingSection.EXAMS -> Unit // Also available without a Chaoxing login.
                    ChaoxingSection.TODO -> {
                        item(key = "todo_subpills", contentType = "todo_subpills") {
                            BoxWithConstraints(Modifier.fillMaxWidth()) {
                                val compact = maxWidth < 346.dp || LocalDensity.current.fontScale > 1.1f
                                Row(
                                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    filters.forEach { (filter, label, count) ->
                                        val selected = todoFilter == filter
                                        val show = count > 0 && (selected || !compact)
                                        LiquidChip(
                                            text = label,
                                            badge = if (show) count.toString() else null,
                                            selected = selected,
                                            onClick = { todoFilter = filter },
                                            modifier = Modifier.semantics { if (!show) stateDescription = "$count 项" },
                                        )
                                    }
                                }
                            }
                        }

                        if (hasActivityError && !state.activitiesLoading && isCurrent) {
                            item(key = "act_err", contentType = "status") {
                                StatusBanner(
                                    if (state.activities.isEmpty()) "课堂活动未同步" else "活动未更新，仍显示上次的内容",
                                    "重试", BannerTone.INFO, { onRefresh(section, ChaoxingTodoFilter.ACTIVITY) },
                                )
                            }
                        }
                        fun LazyListScope.taskGroups(
                            id: String, name: String, groups: List<CourseGroup>, count: Int, urgent: Boolean,
                        ) {
                            if (groups.isEmpty()) return
                            item(key = "heading:$id", contentType = "groupTitle") { GroupHeader(name, count, urgent) }
                            items(groups, key = { "$id:${it.id}" }, contentType = { "tasks" }) { group ->
                                CourseGroupCard(group, finishing, clock, toggle, onOpenUrl, Modifier.animateItem())
                            }
                        }
                        taskGroups("now", urgentTitle, urgentGroups, urgentTodos.size, true)
                        taskGroups("later", "接下来", normalGroups, normalTodos.size, false)

                        if (visibleTodos.isEmpty() && isCurrent && !hasActivityError) {
                            item(key = "todo_state", contentType = "empty") {
                                if (state.loading || (activitySection && state.activitiesLoading)) {
                                    IrisLoadingState("正在整理待办…")
                                } else {
                                    val heading = when (todoFilter) {
                                        ChaoxingTodoFilter.ALL -> "当前没有未完成待办"
                                        ChaoxingTodoFilter.WORK -> "暂无待提交作业"
                                        ChaoxingTodoFilter.EXAM -> "暂无待考或进行中的考试"
                                        ChaoxingTodoFilter.ACTIVITY -> "暂无进行中课堂活动"
                                    }
                                    IrisEmptyState(
                                        heading,
                                        when {
                                            ignored.isNotEmpty() -> "已忽略 ${ignored.size} 门课程，可在学习设置中恢复。"
                                            archives.isNotEmpty() -> "可在下方查看历史记录。"
                                            todoFilter == ChaoxingTodoFilter.ALL -> "休息一下吧。"
                                            else -> null
                                        },
                                        icon = Icons.Outlined.CheckCircle,
                                    )
                                }
                            }
                        }
                        archives.forEach { archive ->
                            val id = "archive:${archive.id}"
                            val show = foldOpen[id] == true
                            item(key = id, contentType = "fold") {
                                FoldSection("${archive.title} · ${archive.rows.size}", show, { foldOpen[id] = !show })
                            }
                            if (show) {
                                items(archive.rows, key = { "$id:${it.key}" }, contentType = { "pastTask" }) { row ->
                                    IrisCard(Modifier.fillMaxWidth().animateItem()) {
                                        TaskRow(
                                            title = row.title, category = row.course, note = row.status, done = true,
                                            onCheck = if (!row.reversible) null else ({ toggle(row.key, row.title) }),
                                            onClick = { onOpenUrl(row.url, row.title) },
                                        )
                                    }
                                }
                            }
                        }
                        if (todoFilter == ChaoxingTodoFilter.ALL && settings.hideNonTaskActivities && hiddenNonTaskCount > 0) {
                            item(key = "hidden_nontask_hint", contentType = "hidden_nontask_hint") {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        "已隐藏 $hiddenNonTaskCount 项签到、通知等非任务活动",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = iris.grey,
                                        modifier = Modifier.weight(1f),
                                    )
                                    LiquidButton(
                                        text = "查看活动",
                                        onClick = { todoFilter = ChaoxingTodoFilter.ACTIVITY },
                                        primary = false,
                                        height = 36.dp,
                                    )
                                }
                            }
                        }
                    }

                    ChaoxingSection.MATERIALS -> {
                        item(key = "material_search", contentType = "search") {
                            WinterSearchBar(
                                query = materialQuery,
                                onQueryChange = { materialQuery = it },
                                placeholder = "搜索课程或老师",
                            )
                        }

                        fun LazyListScope.courseRows(rows: List<ChaoxingCourse>, current: Boolean) {
                            items(rows, key = { "course:${it.courseId}:${it.clazzId}" }, contentType = { "course" }) { course ->
                                IrisCard(Modifier.fillMaxWidth().animateItem()) {
                                    MaterialCourseRow(course, isCurrentTerm = current) {
                                        val url = ChaoxingParser.courseMaterialsUrl(course.courseId, course.clazzId, course.cpi, folderEnc = course.enc)
                                        onOpenUrl(url, "${course.courseName} · 资料")
                                    }
                                }
                            }
                        }
                        if (currentTerm.isNotEmpty()) {
                            item(key = "mat_current", contentType = "groupTitle") {
                                GroupHeader("本学期课程", currentTerm.size, false)
                            }
                            courseRows(currentTerm, true)
                        }
                        if (otherCourses.isNotEmpty()) {
                            val collapse = currentTerm.isNotEmpty() && materialQuery.isBlank()
                            val expanded = !collapse || foldOpen["other"] == true
                            item(key = "mat_other", contentType = "groupTitle") {
                                if (collapse) {
                                    FoldSection("往期及其他课程 · ${otherCourses.size}", expanded, { foldOpen["other"] = !expanded })
                                } else {
                                    GroupHeader(if (materialQuery.isBlank()) "全部课程" else "其他课程", otherCourses.size, false)
                                }
                            }
                            if (expanded) courseRows(otherCourses, false)
                        }
                        if (currentTerm.isEmpty() && otherCourses.isEmpty() && isCurrent && !state.loading) {
                            item(key = "mat_empty", contentType = "empty") {
                                if (materialQuery.isNotBlank()) IrisEmptyState("没有匹配的课程", "试试课程名或任课教师的名字。")
                                else IrisEmptyState("暂时没有课程", "可刷新课程，或检查学习设置中忽略的课程。")
                            }
                        }
                        if (downloads.isNotEmpty() && materialQuery.isBlank()) {
                            item(key = "download_header", contentType = "groupTitle") {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("最近下载", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = iris.grey)
                                    LiquidButton(
                                        text = "清空记录",
                                        onClick = {
                                            removedHistory = state.downloadHistory
                                            onClearDownloadHistory()
                                        },
                                        primary = false,
                                        height = 36.dp,
                                    )
                                }
                            }
                            items(downloads, key = { "saved:${it.id}" }, contentType = { "history" }) { record ->
                                IrisCard(Modifier.fillMaxWidth().animateItem()) {
                                    DownloadHistoryRow(record, clock, { onOpenDownload(record) }) {
                                        removedHistory = (removedHistory + record).distinctBy { it.id }
                                        onRemoveDownloadHistory(record.id)
                                    }
                                }
                            }
                            if (state.downloadHistory.size > 3) {
                                item(key = "download_history_fold", contentType = "fold") {
                                    val expanded = foldOpen["allDownloads"] == true
                                    FoldSection("全部下载 · ${state.downloadHistory.size}", expanded, { foldOpen["allDownloads"] = !expanded })
                                }
                            }
                        }

                        item(key = "mat_tip", contentType = "mat_tip") {
                            Text(
                                "打开课件后，可在学习通资料页预览或下载。",
                                style = MaterialTheme.typography.labelSmall,
                                color = iris.grey,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                        }
                    }

                    ChaoxingSection.PROGRESS -> {
                        if (state.progressError != null && !state.progressLoading && isCurrent) {
                            item(key = "prog_err", contentType = "prog_err") {
                                StatusBanner(
                                    text = if (progress.isEmpty()) "进度读取失败" else "进度未更新，仍显示上次的内容",
                                    actionLabel = "重试",
                                    tone = BannerTone.INFO,
                                    onAction = { onRefresh(section, todoFilter) },
                                )
                            }
                        }
                        item(key = "prog_hint", contentType = "prog_hint") {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("左滑课程卡片可快速忽略", style = MaterialTheme.typography.labelSmall, color = iris.grey, modifier = Modifier.weight(1f))
                                if (ignored.isNotEmpty()) {
                                    LiquidButton(
                                        text = "管理已忽略 (${ignored.size})",
                                        onClick = { settingsOpen = true },
                                        primary = false,
                                        height = 36.dp,
                                    )
                                }
                            }
                        }

                        fun LazyListScope.progressRows(rows: List<ChaoxingCourseProgress>) {
                            items(rows, key = { "prog:${it.courseId}:${it.clazzId}" }, contentType = { "progress" }) { item ->
                                val key = "${item.courseId}:${item.clazzId}"
                                SwipeProgressCard(
                                    item = item,
                                    isOpen = swipedProgressKey == key,
                                    confirming = confirmIgnoreKey == key,
                                    onOpen = {
                                        swipedProgressKey = key
                                        confirmIgnoreKey = null
                                    },
                                    onClose = {
                                        if (swipedProgressKey == key) swipedProgressKey = null
                                        if (confirmIgnoreKey == key) confirmIgnoreKey = null
                                    },
                                    onIgnore = {
                                        if (confirmIgnoreKey != key) {
                                            confirmIgnoreKey = key
                                        } else {
                                            onToggleIgnoreCourse(item.courseName)
                                            swipedProgressKey = null
                                            confirmIgnoreKey = null
                                        }
                                    },
                                    onVisit = { onOpenUrl(item.url, item.courseName) },
                                )
                            }
                        }
                        progressRows(activeProgress)

                        if (completedCourses.isNotEmpty()) {
                            val expanded = foldOpen["progressDone"] == true
                            item(key = "prog_done_fold", contentType = "fold") {
                                FoldSection("已完成 ${completedCourses.size} 门", expanded, { foldOpen["progressDone"] = !expanded })
                            }
                            if (expanded) progressRows(completedCourses)
                        }
                        if (progress.isEmpty() && state.progressError == null && isCurrent) {
                            item(key = "prog_empty", contentType = "empty") {
                                if (state.progressLoading) IrisLoadingState("正在同步课程进度…")
                                else IrisEmptyState("暂无课程进度", "可以刷新进度，或在学习设置里检查忽略的课程。")
                            }
                        }
                    }
                }

                if (section == ChaoxingSection.TODO && visibleTodos.isNotEmpty()) {
                    item(key = "footer_note", contentType = "footer_note") {
                        Text(
                            "圆圈只标记本机进度，提交作业请点任务标题。",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.body,
                            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                        )
                    }
                }
            }
        }

        }
        }
        }
        SnackbarHost(historySnackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPadding))
        val lastToast = remember(state.sessionId) { mutableStateOf<ChaoxingUndoToast?>(null) }
        SideEffect { if (state.undoToast != null) lastToast.value = state.undoToast }
        IrisPanelTransition(
            visible = state.undoToast != null && !state.loggingOut && removedHistory.isEmpty(),
            modifier = Modifier.align(Alignment.BottomCenter)
                .padding(horizontal = 16.dp).padding(bottom = bottomPadding + 8.dp),
        ) {
            (state.undoToast ?: lastToast.value)?.let { toast ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = if (dark) Color(0xFFF4F3F7) else Color(0xFF18181D),
                    contentColor = if (dark) Color(0xFF111114) else Color.White,
                    modifier = Modifier.widthIn(max = 420.dp).fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "本机已完成 · ${toast.title}",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Spacer(Modifier.width(12.dp))
                        LiquidButton(
                            text = "撤销",
                            onClick = {
                                finishing.remove(toast.key)?.cancel()
                                onUndoManualDone()
                            },
                            primary = false,
                            height = 36.dp,
                        )
                    }
                }
            }
        }
        }
    }

    if (settingsOpen) {
        ChaoxingSettingsDialog(
            settings = settings,
            discoveredCourses = discoveredCourses,
            loggedIn = loggedIn,
            onDismiss = { settingsOpen = false },
            onToggleExamSafeMode = onToggleExamSafeMode,
            onUpdateSettings = onUpdateSettings,
            onToggleIgnoreCourse = onToggleIgnoreCourse,
            onLogout = {
                settingsOpen = false
                onLogout()
            },
        )
    }
}

@Composable
private fun ChaoxingConnectCard(
    enabled: Boolean,
    detail: String?,
    onLogin: () -> Unit,
    onLaunchApp: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    IrisCard(Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            LiquidPill(shadowElevation = 0.dp) {
                Icon(Icons.Outlined.GridView, null, tint = iris.iris, modifier = Modifier.padding(14.dp).size(24.dp))
            }
            Text("连接超星学习通", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = iris.ink)
            Text(
                detail ?: "登录后可查看作业、考试和课件。学习通会话仅保存在本机。",
                style = MaterialTheme.typography.bodyMedium,
                color = iris.body,
                textAlign = TextAlign.Center,
            )
            LiquidButton(
                text = "登录超星学习通",
                onClick = onLogin,
                enabled = enabled,
                modifier = Modifier.fillMaxWidth(),
            )
            ChaoxingAppButton(onLaunchApp)
        }
    }
}

private enum class BannerTone { SAFE, WARN, INFO }

@Composable
private fun StatusBanner(
    text: String,
    actionLabel: String,
    tone: BannerTone,
    onAction: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val bg = when (tone) {
        BannerTone.SAFE -> if (dark) Color(0xFF2E2412) else Color(0xFFFFF4DC)
        BannerTone.WARN -> if (dark) Color(0xFF331D22) else Color(0xFFFFECEE)
        BannerTone.INFO -> iris.card
    }
    val fg = when (tone) {
        BannerTone.SAFE -> if (dark) Color(0xFFFFD88A) else Color(0xFF7A4B00)
        BannerTone.WARN -> if (dark) Color(0xFFFFA8B0) else Color(0xFF9F1D2B)
        BannerTone.INFO -> iris.body
    }
    Surface(
        shape = chaoxingCardShape,
        color = bg,
        border = BorderStroke(0.5.dp, fg.copy(alpha = 0.22f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = text,
                style = MaterialTheme.typography.bodySmall,
                color = fg,
                modifier = Modifier.weight(1f),
            )
            LiquidButton(
                text = actionLabel,
                onClick = onAction,
                primary = false,
                accentColor = fg,
                height = 36.dp,
                contentPadding = PaddingValues(horizontal = 12.dp),
            )
        }
    }
}

@Composable
private fun ChaoxingAppButton(onLaunchApp: () -> Unit, modifier: Modifier = Modifier) {
    LiquidButton(
        text = "打开学习通 App",
        onClick = onLaunchApp,
        modifier = modifier,
        primary = false,
        height = 36.dp,
        contentPadding = PaddingValues(horizontal = 12.dp),
    )
}

@Composable
private fun GroupHeader(title: String, count: Int, urgent: Boolean) {
    val iris = IrisKeepsake.palette
    val color = if (urgent) iris.hueRose else iris.grey
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = color)
        Box(
            modifier = Modifier
                .clip(CircleShape)
                .background(if (urgent) iris.hueRose.copy(alpha = 0.14f) else iris.chip)
                .padding(horizontal = 8.dp, vertical = 1.dp),
        ) {
            Text(count.toString(), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = color)
        }
    }
}

@Composable
private fun FoldSection(
    title: String,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    Row(
        Modifier.fillMaxWidth().clip(chaoxingCardShape).background(iris.chip)
            .irisPress(onToggle).padding(horizontal = 16.dp, vertical = 13.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.labelLarge, color = iris.ink)
        Text(if (expanded) "收起" else "展开", style = MaterialTheme.typography.labelMedium, color = iris.iris)
    }
}

@Composable
private fun MaterialCourseRow(course: ChaoxingCourse, isCurrentTerm: Boolean, onClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .irisPress(onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = course.courseName,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (isCurrentTerm) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(iris.irisTint)
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text("本学期", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = iris.iris)
                    }
                }
                Text(
                    text = course.teacher.ifBlank { "学习通课程" },
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.body,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Icon(Icons.Rounded.ChevronRight, "查看课件", tint = iris.grey, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun DownloadHistoryRow(
    record: ChaoxingDownloadRecord,
    nowMs: Long,
    onOpen: () -> Unit,
    onRemove: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val ext = remember(record.fileName) { record.fileName.substringAfterLast('.', "FILE").uppercase().take(4) }
    val meta = remember(record, nowMs / MINUTE_MS) {
        listOfNotNull(
            record.courseName.takeIf { it.isNotBlank() },
            formatFileSize(record.size).takeIf { it.isNotBlank() },
            formatSavedTime(record.savedAt, nowMs).takeIf { record.savedAt > 0L },
        ).joinToString(" · ")
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .irisPress(onOpen)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .background(iris.irisTint)
                .padding(horizontal = 7.dp, vertical = 5.dp),
        ) {
            Text(ext, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = iris.iris)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(record.fileName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = iris.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (meta.isNotEmpty()) {
                Text(meta, style = MaterialTheme.typography.labelSmall, color = iris.grey, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        IrisIconAction(onRemove) {
            Icon(Icons.Outlined.Close, "移除记录：${record.fileName}", tint = iris.grey, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun SwipeProgressCard(
    item: ChaoxingCourseProgress,
    isOpen: Boolean,
    confirming: Boolean,
    onOpen: () -> Unit,
    onClose: () -> Unit,
    onIgnore: () -> Unit,
    onVisit: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val full = item.totalTasks > 0 && item.completedTasks >= item.totalTasks
    val pct = (item.percent ?: 0).coerceIn(0, 100)
    if (confirming) {
        IrisCard(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(item.courseName, style = MaterialTheme.typography.titleSmall, color = iris.ink)
                Text("此课程将从待办、资料和进度中隐藏，可在学习设置中恢复。", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LiquidButton("取消", onClose, Modifier.weight(1f), primary = false, height = 42.dp)
                    LiquidButton("确认忽略", onIgnore, Modifier.weight(1f), primary = false,
                        accentColor = iris.hueRose, height = 42.dp, contentPadding = PaddingValues(horizontal = 6.dp))
                }
            }
        }
        return
    }
    val revealWidth = 82.dp
    val revealPx = with(LocalDensity.current) { revealWidth.toPx() }
    val settled = remember { Animatable(0f) }
    var dragging by remember { mutableFloatStateOf(Float.NaN) }
    val dragState = rememberDraggableState { delta ->
        dragging = ((if (dragging.isNaN()) settled.value else dragging) - delta / revealPx).coerceIn(0f, 1f)
    }
    LaunchedEffect(isOpen) {
        settled.animateTo(if (isOpen) 1f else 0f, SleepDownMotionSpecs.spatialSpring)
    }
    Box(Modifier.fillMaxWidth().clip(chaoxingCardShape)) {
        if (isOpen) {
            LiquidButton(
                text = "忽略",
                onClick = onIgnore,
                modifier = Modifier.align(Alignment.CenterEnd).width(revealWidth).padding(horizontal = 4.dp),
                primary = false,
                accentColor = iris.hueRose,
                height = 44.dp,
                contentPadding = PaddingValues(horizontal = 6.dp),
            )
        }
        IrisCard(
            modifier = Modifier
                .fillMaxWidth()
                .offset {
                    val fraction = if (dragging.isNaN()) settled.value else dragging
                    IntOffset((-revealPx * fraction.coerceIn(0f, 1f)).roundToInt(), 0)
                }
                .draggable(
                    state = dragState, orientation = Orientation.Horizontal,
                    onDragStarted = {
                        settled.stop()
                        dragging = settled.value
                    },
                    onDragStopped = { velocity ->
                        val fraction = if (dragging.isNaN()) settled.value else dragging
                        val speed = velocity / revealPx
                        val open = if (kotlin.math.abs(speed) > 3f) speed < 0f else fraction >= 0.45f
                        settled.snapTo(fraction)
                        dragging = Float.NaN
                        if (open != isOpen) {
                            if (open) onOpen() else onClose()
                        } else {
                            settled.animateTo(if (open) 1f else 0f, SleepDownMotionSpecs.spatialSpring)
                        }
                    },
                ),
            onClick = { if (isOpen) onClose() else onVisit() },
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = item.courseName,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val taskCopy = if (item.totalTasks > 0) "${item.completedTasks} / ${item.totalTasks} 任务点" else "暂无章节任务点"
                        Text(
                            text = if (item.teacherName.isNotBlank()) "${item.teacherName} · $taskCopy" else taskCopy,
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = item.percent?.let { "$it%" } ?: "—",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = if (full) iris.hueTeal else iris.iris,
                        )
                        IrisIconAction({ if (isOpen) onClose() else onOpen() }) {
                            Icon(
                                Icons.Outlined.MoreHoriz, if (isOpen) "收起课程操作" else "忽略课程：${item.courseName}",
                                tint = iris.body, modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(CircleShape)
                        .background(iris.chip),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(pct / 100f)
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .background(if (full) iris.hueTeal else iris.iris),
                    )
                }
            }
        }
    }
}

@Composable
private fun ChaoxingSettingsDialog(
    settings: ChaoxingSettingsState,
    discoveredCourses: List<String>,
    loggedIn: Boolean,
    onDismiss: () -> Unit,
    onToggleExamSafeMode: (Boolean) -> Unit,
    onUpdateSettings: ((ChaoxingSettingsState) -> ChaoxingSettingsState) -> Unit,
    onToggleIgnoreCourse: (String) -> Unit,
    onLogout: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier.padding(16.dp).widthIn(max = 440.dp).fillMaxWidth(),
            shape = CouiShape(24.dp, 2.5f),
            color = iris.card,
        ) {
            val ignored = remember(settings.ignoredCourses) { settings.ignoredCourses.mapTo(hashSetOf(), ChaoxingParser::normalizeCourseForFilter) }
            Column(Modifier.padding(horizontal = 18.dp, vertical = 12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("学习设置", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = iris.ink)
                    IrisIconAction(onDismiss) {
                        Icon(Icons.Outlined.Close, "关闭", tint = iris.body, modifier = Modifier.size(20.dp))
                    }
                }

                Column(
                    Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = iris.hueApricot.copy(alpha = 0.12f),
                        border = BorderStroke(0.5.dp, iris.hueApricot.copy(alpha = 0.35f)),
                    ) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "考试安全模式",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                LiquidSwitch(
                                    checked = settings.examSafeMode,
                                modifier = Modifier.semantics { contentDescription = "考试安全模式" },
                                    onCheckedChange = onToggleExamSafeMode,
                                )
                            }
                            Text(
                                "暂停同步、续登和应用内打开。教务与电费不受影响。",
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.body,
                            )
                        }
                    }

                    SettingsSwitchRow(
                        label = "自动加载课堂活动",
                        checked = settings.autoLoadActivities,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(autoLoadActivities = v) } },
                    )
                    SettingsSwitchRow(
                        label = "自动加载课程进度",
                        checked = settings.autoLoadProgress,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(autoLoadProgress = v) } },
                    )
                    SettingsSwitchRow(
                        label = "待办中隐藏签到和通知",
                        checked = settings.hideNonTaskActivities,
                        onCheckedChange = { v -> onUpdateSettings { it.copy(hideNonTaskActivities = v) } },
                    )

                    HorizontalDivider(color = iris.hairline)
                    Text("按课程忽略（忽略后各标签均隐藏）", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                    if (discoveredCourses.isEmpty()) {
                        Text("暂无已发现的课程", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                    } else {
                        discoveredCourses.forEach { name ->
                            val norm = remember(name) { ChaoxingParser.normalizeCourseForFilter(name) }
                            val isIgnored = norm in ignored
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(name, style = MaterialTheme.typography.bodyMedium, color = iris.body, modifier = Modifier.weight(1f))
                                Spacer(Modifier.width(8.dp))
                                LiquidChip(
                                    text = if (isIgnored) "已忽略" else "忽略",
                                    selected = isIgnored,
                                    onClick = { onToggleIgnoreCourse(name) },
                                )
                            }
                        }
                    }

                    if (loggedIn) {
                        HorizontalDivider(color = iris.hairline)
                        Text("退出会清除本机标记、课程过滤和下载记录，已保存的文件仍保留。", color = iris.grey, style = MaterialTheme.typography.bodySmall)
                        LiquidButton(
                            text = "退出学习通账号",
                            onClick = onLogout,
                            modifier = Modifier.fillMaxWidth(),
                            primary = false,
                            accentColor = iris.hueRose,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsSwitchRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = iris.body, modifier = Modifier.weight(1f))
        LiquidSwitch(
            checked = checked,
            modifier = Modifier.semantics { contentDescription = label },
            onCheckedChange = onCheckedChange,
        )
    }
}

private fun formatFileSize(bytes: Long): String {
    if (bytes <= 0L) return ""
    if (bytes < 1024L) return "$bytes B"
    if (bytes < 1024L * 1024L) return String.format("%.1f KB", bytes / 1024.0)
    return String.format("%.2f MB", bytes / (1024.0 * 1024.0))
}

private fun formatSavedTime(ts: Long, nowMs: Long): String {
    val diffMin = ((nowMs - ts) / 60_000L).coerceAtLeast(0L)
    if (diffMin < 1L) return "刚刚"
    if (diffMin < 60L) return "$diffMin 分钟前"
    val diffH = diffMin / 60L
    if (diffH < 24L) return "$diffH 小时前"
    val d = Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).toLocalDate()
    return "${d.monthValue}/${d.dayOfMonth}"
}

private fun Context.launchChaoxingApp() {
    val launch = packageManager.getLaunchIntentForPackage("com.chaoxing.mobile")
    if (launch != null && tryOpen(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))) return
    Toast.makeText(this, "未检测到学习通 App", Toast.LENGTH_SHORT).show()
}

private fun Context.openChaoxingLink(rawUrl: String) {
    val url = rawUrl.toHttpUrlOrNull()?.takeIf {
        (it.host == "chaoxing.com" || it.host.endsWith(".chaoxing.com")) &&
            it.username.isEmpty() && it.password.isEmpty()
    }
    if (url == null) {
        Toast.makeText(this, "此条目没有可用的学习通链接", Toast.LENGTH_SHORT).show()
        return
    }
    val uri = Uri.parse(url.newBuilder().scheme("https").build().toString())
    val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (!tryOpen(Intent(intent).setPackage("com.chaoxing.mobile")) && !tryOpen(intent)) {
        Toast.makeText(this, "未找到可打开链接的应用", Toast.LENGTH_SHORT).show()
    }
}

private fun Context.tryOpen(intent: Intent): Boolean = try {
    startActivity(intent)
    true
} catch (_: ActivityNotFoundException) {
    false
} catch (_: SecurityException) {
    false
}

@Composable
private fun UnifiedSchoolExamCard(
    occurrence: ExamOccurrence,
    countdown: String,
    canDismiss: Boolean,
    onDismiss: () -> Unit,
    onLocate: (() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    IrisCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    occurrence.exam.courseName,
                    Modifier.weight(1f),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = if (canDismiss) iris.grey else iris.ink,
                )
                Box(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(if (canDismiss) iris.chip else iris.irisTint)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        countdown,
                        style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
                        fontWeight = FontWeight.Bold,
                        color = if (canDismiss) iris.grey else iris.iris,
                    )
                }
            }
            if (occurrence.context.isNotBlank()) {
                Text(occurrence.context, style = MaterialTheme.typography.bodySmall, color = iris.grey)
            }
            if (occurrence.exam.status.isNotBlank() || canDismiss || onLocate != null) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(occurrence.exam.status, style = MaterialTheme.typography.labelSmall, color = iris.grey)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (onLocate != null) {
                            LiquidChip(
                                text = "定位考场",
                                selected = false,
                                leadingIcon = Icons.Outlined.LocationOn,
                                onClick = onLocate,
                            )
                        }
                        if (canDismiss) {
                            LiquidChip(text = "移除已考完", selected = false, onClick = onDismiss)
                        }
                    }
                }
            }
        }
    }
}
