package cn.edu.haust.campusassistant.feature.chaoxing

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Login
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidPill
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewDialog
import cn.edu.haust.campusassistant.data.ChaoxingSettingsState
import cn.edu.haust.scraper.chaoxing.ChaoxingCourse
import cn.edu.haust.scraper.chaoxing.ChaoxingCourseProgress
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.chaoxing.ChaoxingTodo
import cn.edu.haust.scraper.chaoxing.ChaoxingTodoKind
import cn.edu.haust.scraper.chaoxing.CountdownBadge
import cn.edu.haust.scraper.chaoxing.CountdownLevel
import com.itos.coui.shape.CouiShape
import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

enum class ChaoxingSection { TODO, MATERIALS, PROGRESS }
enum class ChaoxingTodoFilter { ALL, WORK, EXAM, ACTIVITY }

private const val MINUTE_MS = 60_000L
private const val CRITICAL_DDL_MS = 3 * 60 * MINUTE_MS
private val chaoxingCardShape = CouiShape(20.dp, 2.5f)
private val ddlActivityType = Regex("测验|作业|考试|练习|答题|测试")
private val dottedDdlDate = Regex("""(\d{4})\.(\d{1,2})\.(\d{1,2})""")
private val shortDdlDate = Regex("""(\d{1,2})[-/月](\d{1,2})日?\s+(\d{1,2}):(\d{2})""")

@Composable
fun ChaoxingScreen(
    timetableCourseNames: List<String> = emptyList(),
    bottomPadding: Dp = 96.dp,
    modifier: Modifier = Modifier,
    viewModel: ChaoxingViewModel = hiltViewModel(),
    navigation: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                val now = System.currentTimeMillis()
                nowMs = now
                delay(1000L - now % 1000L)
            }
        }
    }

    LaunchedEffect(lifecycle, viewModel) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                viewModel.refreshAutomatically()
                delay(CHAOXING_REFRESH_INTERVAL_MS)
            }
        }
    }

    var inAppBrowser by remember { mutableStateOf<Triple<String, String, String>?>(null) }

    if (state.showLogin) {
        SchoolAuthWebViewDialog(
            controller = viewModel.authController,
            startUrl = ChaoxingParser.LOGIN_URL,
            onResult = viewModel::onAuthResult,
            isCompletionUrl = { url -> url.contains("i.chaoxing.com") && !ChaoxingParser.isLoginUrl(url) },
        )
    }

    ChaoxingContent(
        state = state,
        timetableCourseNames = timetableCourseNames,
        bottomPadding = bottomPadding,
        nowMs = nowMs,
        modifier = modifier,
        navigation = navigation,
        onRefresh = { section, todoFilter ->
            when {
                section == ChaoxingSection.PROGRESS -> viewModel.loadProgress(force = true)
                section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ACTIVITY -> viewModel.loadActivities(force = true)
                else -> viewModel.refresh(force = true)
            }
        },
        onLogin = viewModel::openLogin,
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
        onClearDownloadHistory = viewModel::clearDownloadHistory,
        onRemoveDownloadHistory = viewModel::removeDownloadHistory,
        onOpenDownload = { record ->
            runCatching {
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(Uri.parse(record.uri), record.mimeType.ifBlank { "*/*" })
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(intent)
            }.onFailure {
                Toast.makeText(context, "未找到可打开该文件的应用", Toast.LENGTH_SHORT).show()
            }
        },
    )

    inAppBrowser?.let { (url, title, courseHint) ->
        ChaoxingBrowserDialog(
            url = url,
            title = title,
            courseName = courseHint,
            onDownloadSaved = viewModel::recordDownload,
            onOpenDownload = { record ->
                runCatching {
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(Uri.parse(record.uri), record.mimeType.ifBlank { "*/*" })
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    context.startActivity(intent)
                }.onFailure {
                    Toast.makeText(context, "未找到可打开该文件的应用", Toast.LENGTH_SHORT).show()
                }
            },
            onOpenExternal = { externalUrl -> context.openChaoxingLink(externalUrl) },
            onDismiss = { inAppBrowser = null },
        )
    }
}

@Composable
fun ChaoxingContent(
    state: ChaoxingUiState,
    timetableCourseNames: List<String> = emptyList(),
    bottomPadding: Dp = 96.dp,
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
    onOpenDownload: (ChaoxingDownloadRecord) -> Unit = {},
    navigation: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    var section by rememberSaveable { mutableStateOf(initialSection) }
    var todoFilter by rememberSaveable { mutableStateOf(initialTodoFilter) }
    var settingsOpen by rememberSaveable { mutableStateOf(initialSettingsOpen) }
    var materialQuery by rememberSaveable { mutableStateOf("") }
    var swipedProgressKey by remember { mutableStateOf<String?>(null) }
    var confirmIgnoreKey by remember { mutableStateOf<String?>(null) }
    val foldOpen = remember { mutableStateMapOf<String, Boolean>() }

    val dash = state.dashboard
    val loggedIn = dash != null
    val settings = state.settings
    val ignored = settings.ignoredCourses
    val manualDoneKeys = state.manualDone.keys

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
    val deadlines = remember(works, exams, activities, fetchedAt) {
        buildMap {
            works.filter { it.uncommitted && !ChaoxingParser.isWorkExpired(it) }.forEach { work ->
                resolveDdlDeadline(work.leftTime, fetchedAt)?.let { put(ChaoxingParser.getWorkKey(work), it) }
            }
            exams.filterNot { it.finished || it.expired }.forEach { exam ->
                resolveDdlDeadline(exam.timeLeft, fetchedAt)?.let { put(ChaoxingParser.getExamKey(exam), it) }
            }
            activities.filter { it.ongoing && !it.finished && ddlActivityType.containsMatchIn("${it.type} ${it.title}") }
                .forEach { activity ->
                    val end = activity.endTime.trim()
                    val timestamp = end.toLongOrNull()?.takeIf { end.length in 10..13 }
                        ?.let { if (end.length == 10) it * 1000L else it }
                    val deadline = timestamp ?: resolveDdlDeadline(end, fetchedAt)
                    if (deadline != null) put(ChaoxingParser.getActivityKey(activity), deadline)
                }
        }
    }
    val expiredWorks = remember(works, deadlines, nowMs) {
        works.filter { work ->
            work.uncommitted && (ChaoxingParser.isWorkExpired(work) ||
                deadlines[ChaoxingParser.getWorkKey(work)]?.let { it <= nowMs } == true)
        }
    }
    val expiredWorkKeys = remember(expiredWorks) { expiredWorks.mapTo(hashSetOf(), ChaoxingParser::getWorkKey) }
    val minute = nowMs / MINUTE_MS
    val allTodos = remember(works, exams, activities, settings.hideNonTaskActivities, nowMs) {
        ChaoxingParser.buildTodos(
            works = works,
            exams = exams,
            activities = activities,
            hideNonTaskActivities = settings.hideNonTaskActivities,
            now = nowMs,
        )
    }
    val hiddenNonTaskCount = remember(activities, settings.hideNonTaskActivities, manualDoneKeys) {
        if (!settings.hideNonTaskActivities) 0
        else activities.count { it.ongoing && ChaoxingParser.isNonTaskActivity(it) && ChaoxingParser.getActivityKey(it) !in manualDoneKeys }
    }
    val activeTodos = remember(allTodos, deadlines, expiredWorkKeys, minute) {
        allTodos.filterNot { it.key in expiredWorkKeys }.map { todo ->
            val deadline = deadlines[todo.key]
            if (deadline == null || (todo.kind == ChaoxingTodoKind.EXAM &&
                    ChaoxingParser.parseExamWindowMs(todo.rawTimeText) != null)
            ) {
                todo
            } else {
                val minutes = ((deadline - nowMs + MINUTE_MS - 1) / MINUTE_MS).coerceAtLeast(1L).toInt()
                todo.copy(minutes = minutes, urgent = minutes <= 24 * 60)
            }
        }.sortedBy { it.minutes ?: Int.MAX_VALUE }
    }
    val todos = remember(activeTodos, manualDoneKeys) { activeTodos.filterNot { it.key in manualDoneKeys } }
    val manualDoneTodos = remember(activeTodos, manualDoneKeys) { activeTodos.filter { it.key in manualDoneKeys } }

    val todoWorkCount = remember(todos) { todos.count { it.kind == ChaoxingTodoKind.WORK } }
    val todoExamCount = remember(todos) { todos.count { it.kind == ChaoxingTodoKind.EXAM } }
    val ongoingActivities = remember(activities, manualDoneKeys) {
        activities.filter { it.ongoing && ChaoxingParser.getActivityKey(it) !in manualDoneKeys }
    }
    val manualDoneActivities = remember(activities, manualDoneKeys) {
        activities.filter { it.ongoing && ChaoxingParser.getActivityKey(it) in manualDoneKeys }
    }
    val endedActivities = remember(activities) { activities.filter { !it.ongoing } }

    val manualDoneWorks = remember(works, expiredWorkKeys, manualDoneKeys) {
        works.filter { work ->
            val key = ChaoxingParser.getWorkKey(work)
            work.uncommitted && key !in expiredWorkKeys && key in manualDoneKeys
        }
    }
    val doneWorks = remember(works) { works.filter { !it.uncommitted } }
    val manualDoneExams = remember(exams, manualDoneKeys, nowMs) {
        exams.filter { !it.finished && !ChaoxingParser.isExamExpired(it, nowMs) && ChaoxingParser.getExamKey(it) in manualDoneKeys }
    }
    val doneExams = remember(exams, nowMs) {
        exams.filter { it.finished || ChaoxingParser.isExamExpired(it, nowMs) }
    }

    val visibleTodos = remember(todos, todoFilter) {
        when (todoFilter) {
            ChaoxingTodoFilter.ALL -> todos
            ChaoxingTodoFilter.WORK -> todos.filter { it.kind == ChaoxingTodoKind.WORK }
            ChaoxingTodoFilter.EXAM -> todos.filter { it.kind == ChaoxingTodoKind.EXAM }
            ChaoxingTodoFilter.ACTIVITY -> todos.filter { it.kind == ChaoxingTodoKind.ACTIVITY }
        }
    }
    val urgentTodos = remember(visibleTodos) { visibleTodos.filter { it.urgent } }
    val normalTodos = remember(visibleTodos) { visibleTodos.filter { !it.urgent } }
    val criticalTodos = remember(visibleTodos, deadlines, nowMs) {
        visibleTodos.mapNotNull { todo ->
            val remainingMs = deadlines[todo.key]?.minus(nowMs) ?: return@mapNotNull null
            if (remainingMs in 1..CRITICAL_DDL_MS) CriticalDdl(todo, remainingMs) else null
        }.distinctBy { it.todo.key }.sortedBy { it.remainingMs }
    }
    val winter = LocalUiStyle.current == UiStyle.WINTER
    val hero = todos.firstOrNull()

    val inProgressCourses = remember(progress) {
        progress.filter { it.totalTasks > 0 && it.completedTasks < it.totalTasks }
            .sortedWith(compareBy<ChaoxingCourseProgress> { it.percent ?: 0 }.thenByDescending { it.totalTasks - it.completedTasks })
    }
    val noTaskCourses = remember(progress) { progress.filter { it.totalTasks == 0 } }
    val completedCourses = remember(progress) { progress.filter { it.totalTasks > 0 && it.completedTasks >= it.totalTasks } }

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

    LaunchedEffect(section, todoFilter, loggedIn, settings.examSafeMode) {
        if (!loggedIn || settings.examSafeMode) return@LaunchedEffect
        if (section == ChaoxingSection.PROGRESS) onLoadProgress()
        if (section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ACTIVITY) onLoadActivities()
    }

    val subtitle = if (loggedIn) "${todos.size} 项待办" else "连接学习通后自动汇总待办作业与考试"
    val isRefreshing = state.loading || state.activitiesLoading || state.progressLoading

    val listState = key(section, todoFilter.takeIf { section == ChaoxingSection.TODO }) {
        rememberLazyListState()
    }
    val labels = listOf(
        if (todos.isNotEmpty()) "待办 ${todos.size}" else "待办",
        if (state.downloadHistory.isNotEmpty()) "资料 · ${state.downloadHistory.size}" else "资料",
        "进度",
    )

    LiquidDetailScaffold(
        title = "学习通",
        subtitle = subtitle,
        modifier = modifier.background(iris.ground),
        actions = {
            LiquidCircleButton(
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
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = settings.examSafeMode || ignored.isNotEmpty(),
                items = listOf(
                    LiquidMorphMenuItem(
                        label = "课程过滤与设置",
                        icon = Icons.Outlined.Tune,
                        badge = ignored.size.takeIf { it > 0 }?.let { "已蔽 $it" },
                        onClick = { settingsOpen = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "打开学习通 App",
                        icon = Icons.Outlined.OpenInNew,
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
                    LiquidMorphMenuItem(
                        label = if (loggedIn) "重新登录学习通" else "登录学习通",
                        icon = Icons.Outlined.Login,
                        onClick = onLogin,
                    ),
                ),
            )
        },
        headerExtra = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                navigation?.invoke(this)
                if (loggedIn) {
                    if (winter) WinterUnderlineTabs(
                        tabs = labels.map { WinterTabItem(it) },
                        selectedIndex = section.ordinal,
                        onSelect = { section = ChaoxingSection.entries[it] },
                        evenlySpaced = true,
                    ) else LiquidSegmentedControl(
                        items = labels,
                        selectedIndex = section.ordinal,
                        onSelect = { section = ChaoxingSection.entries[it] },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
    ) { insets ->
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = listState,
            contentPadding = PaddingValues(
                start = IrisDimens.SidePadding,
                end = IrisDimens.SidePadding,
                top = insets.calculateTopPadding() + 10.dp,
                bottom = bottomPadding + 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (settings.examSafeMode) {
                item(key = "banner_exam_safe") {
                    StatusBanner(
                        text = "考试安全模式已开启：已暂停学习通同步、无感续登与内嵌打开（教务与电费正常）",
                        actionLabel = "关闭",
                        tone = BannerTone.SAFE,
                        onAction = { onToggleExamSafeMode(false) },
                    )
                }
            } else if (state.inProgressExamCount > 0 && loggedIn) {
                item(key = "banner_exam_warn") {
                    StatusBanner(
                        text = "检测到 ${state.inProgressExamCount} 场正在进行/即将开考的考试，已自动暂停学习通无感续登；建议开启考试安全模式防多端异常",
                        actionLabel = "开启保护",
                        tone = BannerTone.WARN,
                        onAction = { onToggleExamSafeMode(true) },
                    )
                }
            } else if (state.authExpired && loggedIn) {
                item(key = "banner_auth") {
                    StatusBanner(
                        text = "学习通登录已过期，当前显示上次缓存",
                        actionLabel = "重新登录",
                        tone = BannerTone.INFO,
                        onAction = onLogin,
                    )
                }
            } else if (state.error != null && loggedIn) {
                item(key = "banner_error") {
                    StatusBanner(
                        text = "${state.error}，当前显示上次缓存",
                        actionLabel = "重试",
                        tone = BannerTone.INFO,
                        onAction = { onRefresh(section, todoFilter) },
                    )
                }
            }

            if (isRefreshing) {
                item(key = "loading_bar") {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape),
                        color = iris.iris,
                        trackColor = iris.chip,
                    )
                }
            }

            val criticalDdl = criticalTodos.firstOrNull()
            if (section == ChaoxingSection.TODO && !settings.examSafeMode && criticalDdl != null) {
                item(key = "critical_ddl") {
                    CriticalDdlBanner(
                        item = criticalDdl,
                        count = criticalTodos.size,
                        onOpen = { onOpenUrl(criticalDdl.todo.url, criticalDdl.todo.title) },
                    )
                }
            }

            if (!loggedIn) {
                if (winter) item(key = "winter_study_connect_banner") {
                    WinterCatHeroBanner(
                        scene = WinterCatScene.STUDY,
                        eyebrow = "超星学习通",
                        headline = "连接超星学习通",
                        subtitle = if (state.authExpired) "会话已过期 · 点击重新验证同步" else "自动汇总作业、考试、课件与进度",
                        onClick = if (!settings.examSafeMode && !state.loggingOut) onLogin else null,
                    )
                }
                item(key = "connect_card") {
                    ChaoxingConnectCard(
                        loading = state.loading,
                        enabled = !settings.examSafeMode && !state.loggingOut,
                        detail = if (state.authExpired) "会话已过期，登录后可同步最新作业与考试。" else state.error,
                        onLogin = onLogin,
                        onLaunchApp = onLaunchApp,
                    )
                }
            } else if (section == ChaoxingSection.TODO && todoFilter == ChaoxingTodoFilter.ALL && criticalDdl == null) {
                item(key = "hero_card") {
                    if (winter && hero != null) WinterCatHeroBanner(
                        scene = WinterCatScene.STUDY,
                        eyebrow = "学习通 · 最近待办",
                        headline = hero.title,
                        subtitle = hero.course,
                        onClick = { onOpenUrl(hero.url, hero.title) },
                    ) else ChaoxingHeroCard(
                        hero = hero,
                        totalTodos = todos.size,
                        updating = state.loading || state.activitiesLoading,
                        nowMs = nowMs,
                        onClick = { hero?.let { onOpenUrl(it.url, it.title) } },
                    )
                }
            }

            if (loggedIn) {
                when (section) {
                    ChaoxingSection.TODO -> {
                        item(key = "todo_subpills") {
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                val filters = listOf(
                                    Triple(ChaoxingTodoFilter.ALL, "全部", todos.size),
                                    Triple(ChaoxingTodoFilter.WORK, "作业", todoWorkCount),
                                    Triple(ChaoxingTodoFilter.EXAM, "考试", todoExamCount),
                                    Triple(ChaoxingTodoFilter.ACTIVITY, "活动", ongoingActivities.size),
                                )
                                filters.forEach { (filter, label, count) ->
                                    LiquidChip(
                                        text = label,
                                        badge = count.toString(),
                                        selected = todoFilter == filter,
                                        onClick = { todoFilter = filter },
                                    )
                                }
                            }
                        }

                        if (todoFilter == ChaoxingTodoFilter.ACTIVITY) {
                            if (state.activitiesError != null && !state.activitiesLoading) {
                                item(key = "act_err") {
                                    StatusBanner(
                                        text = state.activitiesError,
                                        actionLabel = "重试",
                                        tone = BannerTone.INFO,
                                        onAction = onLoadActivities,
                                    )
                                }
                            }
                            if (ongoingActivities.isNotEmpty()) {
                                item(key = "act_ongoing") {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        GroupHeader(title = "进行中活动", count = ongoingActivities.size, urgent = true)
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                ongoingActivities.forEachIndexed { idx, act ->
                                                    if (idx > 0) {
                                                        HorizontalDivider(
                                                            modifier = Modifier.padding(start = 56.dp),
                                                            color = iris.hairline,
                                                            thickness = 0.6.dp,
                                                        )
                                                    }
                                                    val key = ChaoxingParser.getActivityKey(act)
                                                    TodoItemRow(
                                                        title = act.title,
                                                        kindLabel = act.type,
                                                        kindColor = iris.coursePolit,
                                                        courseName = act.courseName,
                                                        badgeText = act.status,
                                                        badgeLevel = CountdownLevel.URGENT,
                                                        done = false,
                                                        urgent = true,
                                                        checkable = true,
                                                        onToggleDone = { onToggleManualDone(key, act.title) },
                                                        onClick = { onOpenUrl(ChaoxingParser.sanitizeActivityUrl(act.url, act.courseId, act.clazzId), act.title) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            } else if (!state.activitiesLoading) {
                                item(key = "act_empty") {
                                    EmptyStateCard("暂无进行中课堂活动", "已结束活动已折叠在下方。")
                                }
                            }

                            if (manualDoneActivities.isNotEmpty() || endedActivities.isNotEmpty()) {
                                item(key = "act_fold") {
                                    FoldSection(
                                        title = "已结束 / 已完成活动 (${manualDoneActivities.size + endedActivities.size})",
                                        expanded = foldOpen["activities"] == true,
                                        onToggle = { foldOpen["activities"] = !(foldOpen["activities"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                manualDoneActivities.forEachIndexed { idx, act ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    val key = ChaoxingParser.getActivityKey(act)
                                                    TodoItemRow(
                                                        title = act.title,
                                                        kindLabel = act.type,
                                                        kindColor = iris.grey,
                                                        courseName = act.courseName,
                                                        badgeText = "手动完成",
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = true,
                                                        onToggleDone = { onToggleManualDone(key, act.title) },
                                                        onClick = { onOpenUrl(ChaoxingParser.sanitizeActivityUrl(act.url, act.courseId, act.clazzId), act.title) },
                                                    )
                                                }
                                                endedActivities.forEachIndexed { idx, act ->
                                                    if (idx > 0 || manualDoneActivities.isNotEmpty()) {
                                                        HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    }
                                                    TodoItemRow(
                                                        title = act.title,
                                                        kindLabel = act.type,
                                                        kindColor = iris.grey,
                                                        courseName = act.courseName,
                                                        badgeText = act.status,
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = false,
                                                        onToggleDone = {},
                                                        onClick = { onOpenUrl(ChaoxingParser.sanitizeActivityUrl(act.url, act.courseId, act.clazzId), act.title) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            if (urgentTodos.isNotEmpty()) {
                                item(key = "urgent_group") {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        GroupHeader(title = "24 小时内截止", count = urgentTodos.size, urgent = true)
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                urgentTodos.forEachIndexed { idx, item ->
                                                    if (idx > 0) {
                                                        HorizontalDivider(
                                                            modifier = Modifier.padding(start = 56.dp),
                                                            color = iris.hairline,
                                                            thickness = 0.6.dp,
                                                        )
                                                    }
                                                    TodoCardRow(
                                                        item = item,
                                                        done = false,
                                                        nowMs = nowMs,
                                                        onToggleManualDone = onToggleManualDone,
                                                        onOpenUrl = onOpenUrl,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            if (normalTodos.isNotEmpty()) {
                                item(key = "normal_group") {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        GroupHeader(title = "近期进行中", count = normalTodos.size, urgent = false)
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                normalTodos.forEachIndexed { idx, item ->
                                                    if (idx > 0) {
                                                        HorizontalDivider(
                                                            modifier = Modifier.padding(start = 56.dp),
                                                            color = iris.hairline,
                                                            thickness = 0.6.dp,
                                                        )
                                                    }
                                                    TodoCardRow(
                                                        item = item,
                                                        done = false,
                                                        nowMs = nowMs,
                                                        onToggleManualDone = onToggleManualDone,
                                                        onOpenUrl = onOpenUrl,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            if (visibleTodos.isEmpty() && !state.loading) {
                                item(key = "todos_empty") {
                                    EmptyStateCard(
                                        title = when (todoFilter) {
                                            ChaoxingTodoFilter.ALL -> "当前没有未完成待办"
                                            ChaoxingTodoFilter.WORK -> "暂无待提交作业"
                                            else -> "暂无待考 / 进行中考试"
                                        },
                                        subtitle = if (todoFilter == ChaoxingTodoFilter.ALL) {
                                            "可以去「资料」下载课件，或点上方分类查看历史记录。"
                                        } else {
                                            "历史记录已折叠在下方。"
                                        },
                                    )
                                }
                            }

                            if (todoFilter == ChaoxingTodoFilter.ALL && manualDoneTodos.isNotEmpty()) {
                                item(key = "fold_manual_done") {
                                    FoldSection(
                                        title = "已手动完成 (${manualDoneTodos.size})",
                                        expanded = foldOpen["manualDoneTodos"] == true,
                                        onToggle = { foldOpen["manualDoneTodos"] = !(foldOpen["manualDoneTodos"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                manualDoneTodos.forEachIndexed { idx, item ->
                                                    if (idx > 0) {
                                                        HorizontalDivider(
                                                            modifier = Modifier.padding(start = 56.dp),
                                                            color = iris.hairline,
                                                            thickness = 0.6.dp,
                                                        )
                                                    }
                                                    TodoCardRow(item, done = true, nowMs = nowMs, onToggleManualDone = onToggleManualDone, onOpenUrl = onOpenUrl)
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            if (todoFilter == ChaoxingTodoFilter.ALL && settings.hideNonTaskActivities && hiddenNonTaskCount > 0) {
                                item(key = "hidden_nontask_hint") {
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

                            if (todoFilter == ChaoxingTodoFilter.WORK && expiredWorks.isNotEmpty()) {
                                item(key = "fold_expired_works") {
                                    FoldSection(
                                        title = "已过期 / 无法提交作业 (${expiredWorks.size})",
                                        expanded = foldOpen["expiredWorks"] == true,
                                        onToggle = { foldOpen["expiredWorks"] = !(foldOpen["expiredWorks"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                expiredWorks.forEachIndexed { idx, w ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    TodoItemRow(
                                                        title = w.title,
                                                        kindLabel = "作业",
                                                        kindColor = iris.grey,
                                                        courseName = w.course.ifBlank { "学习通课程" },
                                                        badgeText = "已截止",
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = false,
                                                        onToggleDone = {},
                                                        onClick = { onOpenUrl(w.url, w.title) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            if (todoFilter == ChaoxingTodoFilter.WORK && (manualDoneWorks.isNotEmpty() || doneWorks.isNotEmpty())) {
                                item(key = "fold_done_works") {
                                    FoldSection(
                                        title = "已提交 / 已完成作业 (${manualDoneWorks.size + doneWorks.size})",
                                        expanded = foldOpen["doneWorks"] == true,
                                        onToggle = { foldOpen["doneWorks"] = !(foldOpen["doneWorks"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                manualDoneWorks.forEachIndexed { idx, w ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    val key = ChaoxingParser.getWorkKey(w)
                                                    TodoItemRow(
                                                        title = w.title,
                                                        kindLabel = "作业",
                                                        kindColor = iris.grey,
                                                        courseName = w.course.ifBlank { "学习通课程" },
                                                        badgeText = "手动完成",
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = true,
                                                        onToggleDone = { onToggleManualDone(key, w.title) },
                                                        onClick = { onOpenUrl(w.url, w.title) },
                                                    )
                                                }
                                                doneWorks.forEachIndexed { idx, w ->
                                                    if (idx > 0 || manualDoneWorks.isNotEmpty()) {
                                                        HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    }
                                                    TodoItemRow(
                                                        title = w.title,
                                                        kindLabel = "作业",
                                                        kindColor = iris.grey,
                                                        courseName = w.course.ifBlank { "学习通课程" },
                                                        badgeText = "已交",
                                                        badgeLevel = null,
                                                        badgeColor = iris.hueTeal,
                                                        done = true,
                                                        checkable = false,
                                                        onToggleDone = {},
                                                        onClick = { onOpenUrl(w.url, w.title) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            if (todoFilter == ChaoxingTodoFilter.EXAM && (manualDoneExams.isNotEmpty() || doneExams.isNotEmpty())) {
                                item(key = "fold_done_exams") {
                                    FoldSection(
                                        title = "已完成 / 已过期考试 (${manualDoneExams.size + doneExams.size})",
                                        expanded = foldOpen["doneExams"] == true,
                                        onToggle = { foldOpen["doneExams"] = !(foldOpen["doneExams"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                manualDoneExams.forEachIndexed { idx, ex ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    val key = ChaoxingParser.getExamKey(ex)
                                                    TodoItemRow(
                                                        title = ex.title,
                                                        kindLabel = "考试",
                                                        kindColor = iris.grey,
                                                        courseName = ex.course.ifBlank { "考试课程" },
                                                        badgeText = "手动完成",
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = true,
                                                        onToggleDone = { onToggleManualDone(key, ex.title) },
                                                        onClick = { onOpenUrl(ex.url, ex.title) },
                                                    )
                                                }
                                                doneExams.forEachIndexed { idx, ex ->
                                                    if (idx > 0 || manualDoneExams.isNotEmpty()) {
                                                        HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    }
                                                    TodoItemRow(
                                                        title = ex.title,
                                                        kindLabel = "考试",
                                                        kindColor = iris.grey,
                                                        courseName = ex.course.ifBlank { "考试课程" },
                                                        badgeText = ex.status.ifBlank { if (ex.finished) "已完成" else "已过期" },
                                                        badgeLevel = null,
                                                        done = true,
                                                        checkable = false,
                                                        onToggleDone = {},
                                                        onClick = { onOpenUrl(ex.url, ex.title) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ChaoxingSection.MATERIALS -> {
                        if (state.downloadHistory.isNotEmpty()) {
                            item(key = "download_history") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text("最近下载", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = iris.grey)
                                        LiquidButton(
                                            text = "清空记录",
                                            onClick = onClearDownloadHistory,
                                            primary = false,
                                            height = 36.dp,
                                        )
                                    }
                                    IrisCard(Modifier.fillMaxWidth()) {
                                        val limit = if (foldOpen["allDownloads"] == true) 50 else 4
                                        Column(Modifier.fillMaxWidth()) {
                                            state.downloadHistory.take(limit).forEachIndexed { idx, rec ->
                                                if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                DownloadHistoryRow(
                                                    record = rec,
                                                    nowMs = nowMs,
                                                    onOpen = { onOpenDownload(rec) },
                                                    onRemove = { onRemoveDownloadHistory(rec.id) },
                                                )
                                            }
                                        }
                                    }
                                    if (state.downloadHistory.size > 4) {
                                        val expanded = foldOpen["allDownloads"] == true
                                        LiquidButton(
                                            text = if (expanded) "收起历史记录" else "查看全部 ${state.downloadHistory.size} 条下载历史",
                                            onClick = { foldOpen["allDownloads"] = !expanded },
                                            modifier = Modifier.fillMaxWidth(),
                                            primary = false,
                                        )
                                    }
                                }
                            }
                        }

                        item(key = "material_search") {
                            OutlinedTextField(
                                value = materialQuery,
                                onValueChange = { materialQuery = it },
                                placeholder = { Text("搜索课程名或任课老师…", style = MaterialTheme.typography.bodyMedium, color = iris.grey) },
                                leadingIcon = { Icon(Icons.Outlined.Search, null, tint = iris.grey, modifier = Modifier.size(18.dp)) },
                                trailingIcon = if (materialQuery.isNotEmpty()) {
                                    {
                                        LiquidCircleButton(
                                            onClick = { materialQuery = "" },
                                            size = 32.dp,
                                            contentDescription = "清空搜索",
                                        ) {
                                            Icon(Icons.Outlined.Close, null, tint = iris.ink, modifier = Modifier.align(Alignment.Center).size(16.dp))
                                        }
                                    }
                                } else null,
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedContainerColor = iris.card,
                                    unfocusedContainerColor = iris.card,
                                    focusedBorderColor = iris.iris.copy(alpha = 0.5f),
                                    unfocusedBorderColor = iris.hairline,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }

                        val q = materialQuery.trim().lowercase()
                        val filteredCourses = if (q.isEmpty()) courses else courses.filter {
                            it.courseName.lowercase().contains(q) || it.teacher.lowercase().contains(q)
                        }
                        val currentTerm = if (timetableCourseNames.isNotEmpty()) {
                            filteredCourses.filter { ChaoxingParser.matchCourseToTimetable(it.courseName, timetableCourseNames) }
                        } else emptyList()
                        val otherCourses = if (currentTerm.isNotEmpty()) {
                            filteredCourses.filterNot { ChaoxingParser.matchCourseToTimetable(it.courseName, timetableCourseNames) }
                        } else filteredCourses

                        if (currentTerm.isNotEmpty()) {
                            item(key = "mat_current_term") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    GroupHeader(title = "本学期课程", count = currentTerm.size, urgent = false)
                                    IrisCard(Modifier.fillMaxWidth()) {
                                        Column(Modifier.fillMaxWidth()) {
                                            currentTerm.forEachIndexed { idx, course ->
                                                if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                MaterialCourseRow(course, isCurrentTerm = true) {
                                                    val url = ChaoxingParser.courseMaterialsUrl(course.courseId, course.clazzId, course.cpi, folderEnc = course.enc)
                                                    onOpenUrl(url, "${course.courseName} · 资料")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (otherCourses.isNotEmpty()) {
                            if (currentTerm.isNotEmpty() && q.isEmpty()) {
                                item(key = "mat_other_fold") {
                                    FoldSection(
                                        title = "往期 / 其他课程 (${otherCourses.size})",
                                        expanded = foldOpen["otherMaterialCourses"] == true,
                                        onToggle = { foldOpen["otherMaterialCourses"] = !(foldOpen["otherMaterialCourses"] ?: false) },
                                    ) {
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                otherCourses.forEachIndexed { idx, course ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    MaterialCourseRow(course, isCurrentTerm = false) {
                                                        val url = ChaoxingParser.courseMaterialsUrl(course.courseId, course.clazzId, course.cpi, folderEnc = course.enc)
                                                        onOpenUrl(url, "${course.courseName} · 资料")
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            } else {
                                item(key = "mat_all") {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        GroupHeader(title = if (q.isNotEmpty()) "搜索结果" else "全部课程", count = otherCourses.size, urgent = false)
                                        IrisCard(Modifier.fillMaxWidth()) {
                                            Column(Modifier.fillMaxWidth()) {
                                                otherCourses.forEachIndexed { idx, course ->
                                                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                                                    MaterialCourseRow(course, isCurrentTerm = false) {
                                                        val url = ChaoxingParser.courseMaterialsUrl(course.courseId, course.clazzId, course.cpi, folderEnc = course.enc)
                                                        onOpenUrl(url, "${course.courseName} · 资料")
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (filteredCourses.isEmpty() && !state.loading && state.error == null && !state.authExpired) {
                            item(key = "mat_empty") {
                                EmptyStateCard(
                                    title = if (q.isNotEmpty()) "未找到匹配课程" else "暂无课程列表",
                                    subtitle = if (q.isNotEmpty()) "换个关键词试试。" else "点击右上角刷新重新拉取学习通课程列表。",
                                )
                            }
                        }

                        item(key = "mat_tip") {
                            Text(
                                "打开课件后，可在学习通资料页预览或下载。",
                                style = MaterialTheme.typography.labelSmall,
                                color = iris.grey,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                        }
                    }

                    ChaoxingSection.PROGRESS -> {
                        if (state.progressError != null && !state.progressLoading) {
                            item(key = "prog_err") {
                                StatusBanner(
                                    text = state.progressError,
                                    actionLabel = "重试",
                                    tone = BannerTone.INFO,
                                    onAction = onLoadProgress,
                                )
                            }
                        }
                        item(key = "prog_hint") {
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

                        val activeProgress = inProgressCourses + noTaskCourses
                        items(activeProgress, key = { "prog:${it.courseId}:${it.clazzId}" }) { item ->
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

                        if (completedCourses.isNotEmpty()) {
                            item(key = "prog_done_fold") {
                                FoldSection(
                                    title = "已完成 ${completedCourses.size} 门",
                                    expanded = foldOpen["progressDone"] == true,
                                    onToggle = { foldOpen["progressDone"] = !(foldOpen["progressDone"] ?: false) },
                                ) {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        completedCourses.forEach { item ->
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
                                }
                            }
                        }

                        if (progress.isEmpty() && !state.progressLoading) {
                            item(key = "prog_empty") {
                                EmptyStateCard("暂无课程进度", "点右上角刷新重试，或在设置里检查是否忽略了课程。")
                            }
                        }
                    }
                }

                if (section == ChaoxingSection.TODO && visibleTodos.isNotEmpty()) {
                    item(key = "footer_note") {
                        Text(
                            "点击左侧圆圈可手动标记完成 · 点击条目直达学习通提交页",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.body,
                            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        )
                    }
                }
            }
        }

        // ── Undo Toast ──
        AnimatedVisibility(
            visible = state.undoToast != null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = 16.dp)
                .padding(bottom = bottomPadding + 8.dp),
        ) {
            state.undoToast?.let { toast ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = if (dark) Color(0xFFF4F3F7) else Color(0xFF18181D),
                    contentColor = if (dark) Color(0xFF111114) else Color.White,
                    shadowElevation = 10.dp,
                    modifier = Modifier.fillMaxWidth().widthIn(max = 420.dp),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "已标记完成「${toast.title}」",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Spacer(Modifier.width(12.dp))
                        LiquidButton(
                            text = "撤销",
                            onClick = onUndoManualDone,
                            primary = false,
                            height = 36.dp,
                        )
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
private fun HeaderActionPill(label: String, onClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    LiquidPill(onClick = onClick) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = iris.body,
            maxLines = 1,
        )
    }
}

@Composable
private fun ChaoxingConnectCard(
    loading: Boolean,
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
                text = if (loading) "正在连接…" else "登录超星学习通",
                onClick = onLogin,
                enabled = enabled,
                loading = loading,
                modifier = Modifier.fillMaxWidth(),
            )
            ChaoxingAppButton(onLaunchApp)
        }
    }
}

private data class CriticalDdl(val todo: ChaoxingTodo, val remainingMs: Long)

@Composable
private fun CriticalDdlBanner(item: CriticalDdl, count: Int, onOpen: () -> Unit) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val roseAccent = iris.hueRose
    val roseFg = if (dark) Color(0xFFFF8A94) else Color(0xFFD12C38)
    val roseTint = iris.hueRose.copy(alpha = if (dark) 0.20f else 0.10f)
    val seconds = (item.remainingMs + 999L) / 1000L
    val hours = seconds / 3600L
    val minutes = seconds / 60L % 60L
    val clock = listOf(hours, minutes, seconds % 60L)
        .drop(if (hours == 0L) 1 else 0)
        .joinToString(":") { it.toString().padStart(2, '0') }

    IrisCard(
        modifier = Modifier.fillMaxWidth(),
        onClick = onOpen,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(3.5.dp)
                    .height(54.dp)
                    .clip(CircleShape)
                    .background(roseAccent),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(roseTint)
                            .padding(horizontal = 9.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Outlined.Timer, null, tint = roseFg, modifier = Modifier.size(13.dp))
                        Text(
                            text = "3 小时内截止 · $count 项",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = roseFg,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = item.todo.course.ifBlank { "学习通课程" },
                        style = MaterialTheme.typography.bodySmall,
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = item.todo.title,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = "点击直达学习通提交页",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .background(roseTint)
                            .padding(horizontal = 11.dp, vertical = 7.dp),
                        horizontalAlignment = Alignment.End,
                    ) {
                        Text(
                            text = "距截止",
                            style = MaterialTheme.typography.labelSmall,
                            fontSize = 10.sp,
                            color = roseFg.copy(alpha = 0.85f),
                        )
                        Text(
                            text = clock,
                            style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                            fontWeight = FontWeight.Bold,
                            color = roseFg,
                            maxLines = 1,
                        )
                    }
                    Spacer(Modifier.width(2.dp))
                    Icon(Icons.Rounded.ChevronRight, null, tint = iris.faint, modifier = Modifier.size(18.dp))
                }
            }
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
        border = BorderStroke(0.8.dp, fg.copy(alpha = 0.22f)),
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
                lineHeight = 17.sp,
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
private fun ChaoxingHeroCard(
    hero: ChaoxingTodo?,
    totalTodos: Int,
    updating: Boolean,
    nowMs: Long,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val badge: CountdownBadge? = hero?.let { todo ->
        ChaoxingParser.formatCountdown(todo.minutes, todo.rawTimeText.takeUnless { todo.kind == ChaoxingTodoKind.WORK }.orEmpty(), nowMs)
    }
    val urgent = hero?.urgent == true
    val accentColor = when {
        hero == null -> if (updating) iris.iris else iris.hueTeal
        urgent -> iris.hueRose
        else -> iris.hueApricot
    }
    val badgeBg = when {
        hero == null -> accentColor.copy(alpha = if (dark) 0.20f else 0.12f)
        urgent -> iris.hueRose.copy(alpha = if (dark) 0.20f else 0.10f)
        else -> iris.hueApricot.copy(alpha = if (dark) 0.20f else 0.12f)
    }
    val badgeFg = when {
        hero == null -> accentColor
        urgent -> if (dark) Color(0xFFFF8A94) else Color(0xFFD12C38)
        else -> if (dark) Color(0xFFFFCA7A) else Color(0xFFB26200)
    }

    IrisCard(
        modifier = Modifier.fillMaxWidth(),
        onClick = if (hero != null) onClick else null,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(3.5.dp)
                    .height(if (hero != null) 54.dp else 44.dp)
                    .clip(CircleShape)
                    .background(accentColor),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (hero != null) {
                    val kindLabel = when (hero.kind) {
                        ChaoxingTodoKind.EXAM -> "考试"
                        ChaoxingTodoKind.WORK -> "作业"
                        ChaoxingTodoKind.ACTIVITY -> "活动"
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(badgeBg)
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                        ) {
                            Text(
                                text = "${if (urgent) "即将截止" else "最近待办"} · $kindLabel",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = badgeFg,
                            )
                        }
                        Spacer(Modifier.width(10.dp))
                        Text(
                            text = hero.course.ifBlank { if (hero.kind == ChaoxingTodoKind.EXAM) "考试课程" else "学习通" },
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = hero.title,
                                style = MaterialTheme.typography.titleMedium,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = if (totalTodos > 1) "共 $totalTodos 项未完成待办 · 点击直达任务页" else "点击直达学习通提交页",
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.grey,
                            )
                        }
                        if (badge != null) {
                            Spacer(Modifier.width(10.dp))
                            Column(
                                modifier = Modifier
                                    .widthIn(min = 58.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(badgeBg)
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(
                                    text = badge.main,
                                    style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = badgeFg,
                                    lineHeight = 22.sp,
                                )
                                if (badge.unit.isNotEmpty()) {
                                    Text(
                                        text = badge.unit,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = badgeFg.copy(alpha = 0.85f),
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.width(2.dp))
                        Icon(Icons.Rounded.ChevronRight, null, tint = iris.faint, modifier = Modifier.size(18.dp))
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(badgeBg)
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                        ) {
                            Text(
                                text = if (updating) "同步中" else "全部清空",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = badgeFg,
                            )
                        }
                        Text("学习通", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = if (updating) "正在更新待办…" else "当前没有未完成待办",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                        )
                        Text(
                            text = if (updating) "作业、考试和活动会分批显示。" else "所有已识别的作业与进行中考试都已处理完毕。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                        )
                    }
                }
            }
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
private fun TodoCardRow(
    item: ChaoxingTodo,
    done: Boolean,
    nowMs: Long,
    onToggleManualDone: (String, String) -> Unit,
    onOpenUrl: (String, String) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val cd = ChaoxingParser.formatCountdown(
        minutes = item.minutes,
        fallbackText = if (item.kind == ChaoxingTodoKind.WORK) "" else item.rawTimeText,
        now = nowMs,
    )
    val kindLabel = when (item.kind) {
        ChaoxingTodoKind.EXAM -> "考试"
        ChaoxingTodoKind.WORK -> "作业"
        ChaoxingTodoKind.ACTIVITY -> item.activityType.ifBlank { "活动" }
    }
    val kindColor = when (item.kind) {
        ChaoxingTodoKind.EXAM -> iris.hueRose
        ChaoxingTodoKind.WORK -> iris.iris
        ChaoxingTodoKind.ACTIVITY -> iris.coursePolit
    }
    TodoItemRow(
        title = item.title,
        kindLabel = kindLabel,
        kindColor = if (done) iris.grey else kindColor,
        courseName = item.course.ifBlank { if (item.kind == ChaoxingTodoKind.EXAM) "考试课程" else "学习通课程" },
        badgeText = when {
            done -> "手动完成"
            item.kind == ChaoxingTodoKind.WORK -> if (item.urgent) "紧急" else "待交"
            else -> cd?.short ?: "进行中"
        },
        badgeLevel = when {
            done -> null
            item.urgent -> CountdownLevel.URGENT
            item.kind == ChaoxingTodoKind.WORK -> CountdownLevel.SOON
            else -> cd?.level ?: CountdownLevel.NORMAL
        },
        countdownText = cd?.short?.takeIf { !done && item.kind == ChaoxingTodoKind.WORK },
        done = done,
        urgent = item.urgent,
        checkable = true,
        onToggleDone = { onToggleManualDone(item.key, item.title) },
        onClick = { onOpenUrl(item.url, item.title) },
    )
}

@Composable
private fun RemindersCheckCircle(
    checked: Boolean,
    urgent: Boolean,
    contentDescription: String,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val haptics = LocalHapticFeedback.current
    val interactionSource = remember { MutableInteractionSource() }

    val scale by animateFloatAsState(
        targetValue = if (checked) 1f else 0.94f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = 520f,
        ),
        label = "remindersCheckScale",
    )
    val checkAlpha by animateFloatAsState(
        targetValue = if (checked) 1f else 0f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 600f,
        ),
        label = "remindersCheckAlpha",
    )
    val fillColor by animateColorAsState(
        targetValue = if (checked) iris.iris else Color.Transparent,
        animationSpec = spring(stiffness = 520f),
        label = "remindersCheckFill",
    )
    val ringColor by animateColorAsState(
        targetValue = when {
            checked -> iris.iris
            urgent -> iris.hueRose.copy(alpha = 0.65f)
            else -> iris.faint
        },
        animationSpec = spring(stiffness = 520f),
        label = "remindersCheckRing",
    )

    Box(
        modifier = modifier
            .size(40.dp)
            .semantics {
                this.contentDescription = contentDescription
                this.role = Role.Checkbox
            }
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onToggle()
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(24.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .clip(CircleShape)
                .background(fillColor)
                .border(1.8.dp, ringColor, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (checkAlpha > 0.01f) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier
                        .size(15.dp)
                        .graphicsLayer {
                            alpha = checkAlpha
                            scaleX = 0.72f + 0.28f * checkAlpha
                            scaleY = 0.72f + 0.28f * checkAlpha
                        },
                )
            }
        }
    }
}

@Composable
private fun TodoItemRow(
    title: String,
    kindLabel: String,
    kindColor: Color,
    courseName: String,
    badgeText: String,
    badgeLevel: CountdownLevel?,
    done: Boolean,
    checkable: Boolean,
    onToggleDone: () -> Unit,
    onClick: () -> Unit,
    urgent: Boolean = false,
    countdownText: String? = null,
    badgeColor: Color? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val titleAlpha by animateFloatAsState(
        targetValue = if (done) 0.55f else 1f,
        animationSpec = spring(stiffness = 520f),
        label = "todoTitleAlpha",
    )
    val badgeBg = badgeColor?.copy(alpha = if (dark) 0.20f else 0.13f) ?: when (badgeLevel) {
        CountdownLevel.URGENT -> iris.hueRose.copy(alpha = if (dark) 0.20f else 0.11f)
        CountdownLevel.SOON -> iris.hueApricot.copy(alpha = if (dark) 0.20f else 0.13f)
        CountdownLevel.NORMAL -> iris.irisTint
        null -> iris.chip
    }
    val badgeFg = badgeColor ?: when (badgeLevel) {
        CountdownLevel.URGENT -> if (dark) Color(0xFFFF8A94) else Color(0xFFD12C38)
        CountdownLevel.SOON -> if (dark) Color(0xFFFFCA7A) else Color(0xFFB26200)
        CountdownLevel.NORMAL -> iris.iris
        null -> iris.grey
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .padding(start = if (checkable) 8.dp else 16.dp, end = 14.dp, top = 14.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (checkable) {
            RemindersCheckCircle(
                checked = done,
                urgent = urgent,
                contentDescription = if (done) "撤销完成：$title" else "标记完成：$title",
                onToggle = onToggleDone,
            )
        }
        Column(
            modifier = Modifier.weight(1f).graphicsLayer { alpha = titleAlpha },
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
                textDecoration = if (done) TextDecoration.LineThrough else TextDecoration.None,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(kindColor.copy(alpha = if (dark) 0.20f else 0.12f))
                        .padding(horizontal = 6.dp, vertical = 1.dp),
                ) {
                    Text(kindLabel, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = kindColor)
                }
                Text(
                    text = courseName,
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Column(
            modifier = Modifier.widthIn(max = 92.dp),
            horizontalAlignment = Alignment.End,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Box(Modifier.background(badgeBg, CircleShape).padding(horizontal = 9.dp, vertical = 4.dp)) {
                Text(
                    text = badgeText,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = badgeFg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (countdownText != null) {
                Text(
                    text = countdownText,
                    style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Icon(Icons.Rounded.ChevronRight, null, tint = iris.faint, modifier = Modifier.size(16.dp))
    }
}

@Composable
private fun FoldSection(
    title: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    content: @Composable () -> Unit,
) {
    val iris = IrisKeepsake.palette
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        LiquidButton(
            onClick = onToggle,
            modifier = Modifier.fillMaxWidth(),
            primary = false,
            height = 42.dp,
        ) {
            Text(title, modifier = Modifier.weight(1f), style = MaterialTheme.typography.labelLarge, color = iris.ink)
            Text(
                if (expanded) "收起" else "展开 ›",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = iris.iris,
            )
        }
        if (expanded) content()
    }
}

@Composable
private fun MaterialCourseRow(course: ChaoxingCourse, isCurrentTerm: Boolean, onClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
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
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (isCurrentTerm) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(iris.irisTint)
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text("本学期", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = iris.iris)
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
        LiquidButton(
            text = "查看课件",
            onClick = onClick,
            primary = false,
            height = 38.dp,
            contentPadding = PaddingValues(horizontal = 10.dp),
            trailingIcon = Icons.Rounded.ChevronRight,
        )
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
    val ext = record.fileName.substringAfterLast('.', "FILE").uppercase().take(4)
    val meta = listOfNotNull(
        record.courseName.takeIf { it.isNotBlank() },
        formatFileSize(record.size).takeIf { it.isNotBlank() },
        formatSavedTime(record.savedAt, nowMs).takeIf { record.savedAt > 0L },
    ).joinToString(" · ")
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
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
            Text(ext, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = iris.iris)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(record.fileName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = iris.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (meta.isNotEmpty()) {
                Text(meta, style = MaterialTheme.typography.labelSmall, color = iris.grey, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        LiquidButton(
            text = "打开",
            onClick = onOpen,
            primary = false,
            height = 36.dp,
            contentPadding = PaddingValues(horizontal = 12.dp),
        )
        LiquidCircleButton(onClick = onRemove, size = 36.dp, contentDescription = "移除记录：${record.fileName}") {
            Icon(Icons.Outlined.Close, null, tint = iris.body, modifier = Modifier.align(Alignment.Center).size(15.dp))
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
    val revealWidth = 92.dp
    var dragDelta by remember { mutableFloatStateOf(0f) }
    val targetOffset by animateDpAsState(if (isOpen) -revealWidth else 0.dp, label = "swipeOffset")

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(chaoxingCardShape)
            .background(if (confirming) iris.hueRose.copy(alpha = 0.22f) else iris.hueApricot.copy(alpha = 0.18f)),
    ) {
        if (isOpen) {
            Box(Modifier.matchParentSize()) {
                LiquidButton(
                    text = if (confirming) "确认忽略" else "忽略",
                    onClick = onIgnore,
                    modifier = Modifier.align(Alignment.CenterEnd).width(revealWidth).padding(horizontal = 6.dp),
                    primary = false,
                    accentColor = iris.hueRose,
                    height = 42.dp,
                    contentPadding = PaddingValues(horizontal = 6.dp),
                )
            }
        }

        IrisCard(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset((targetOffset.toPx() + dragDelta).roundToInt().coerceIn(-revealWidth.toPx().roundToInt() - 16, 0), 0) }
                .pointerInput(isOpen) {
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            if (dragDelta < -40f) onOpen() else if (dragDelta > 30f) onClose()
                            dragDelta = 0f
                        },
                        onDragCancel = { dragDelta = 0f },
                        onHorizontalDrag = { _, dragAmount ->
                            dragDelta = (dragDelta + dragAmount).coerceIn(-120f, 120f)
                        },
                    )
                },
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
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val taskCopy = if (item.totalTasks > 0) "已完成 ${item.completedTasks} / ${item.totalTasks} 任务点" else "暂无章节任务点"
                        Text(
                            text = if (item.teacherName.isNotBlank()) "${item.teacherName} · $taskCopy" else taskCopy,
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                            maxLines = 1,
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
                        LiquidCircleButton(
                            onClick = { if (isOpen) onClose() else onOpen() },
                            size = 34.dp,
                            contentDescription = if (isOpen) "收起课程操作" else "忽略课程",
                        ) {
                            Icon(Icons.Outlined.MoreHoriz, null, tint = iris.body, modifier = Modifier.align(Alignment.Center).size(16.dp))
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
private fun EmptyStateCard(title: String, subtitle: String) {
    val iris = IrisKeepsake.palette
    IrisCard(Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 26.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = iris.ink, textAlign = TextAlign.Center)
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = iris.body, textAlign = TextAlign.Center)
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
            modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).widthIn(max = 440.dp),
            shape = CouiShape(24.dp, 2.5f),
            color = iris.card,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("学习设置", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = iris.ink)
                    LiquidCircleButton(onClick = onDismiss, size = 38.dp, contentDescription = "关闭") {
                        Icon(Icons.Outlined.Close, null, tint = iris.body, modifier = Modifier.align(Alignment.Center).size(18.dp))
                    }
                }

                // Exam Safe Mode box
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = iris.hueApricot.copy(alpha = 0.12f),
                    border = BorderStroke(0.8.dp, iris.hueApricot.copy(alpha = 0.35f)),
                ) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "考试安全模式（暂停同步与续登）",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                                modifier = Modifier.weight(1f),
                            )
                            Switch(
                                checked = settings.examSafeMode,
                                onCheckedChange = onToggleExamSafeMode,
                                colors = SwitchDefaults.colors(checkedTrackColor = iris.iris),
                            )
                        }
                        Text(
                            "开启后彻底停止学习通请求并拦截内嵌打开，防考试多端检测；教务考场与电费不受影响，考完关闭即恢复。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.grey,
                            lineHeight = 17.sp,
                        )
                    }
                }

                SettingsSwitchRow(
                    label = "进入仪表盘自动加载课程任务",
                    checked = settings.autoLoadActivities,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(autoLoadActivities = v) } },
                )
                SettingsSwitchRow(
                    label = "进入仪表盘自动加载课程进度",
                    checked = settings.autoLoadProgress,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(autoLoadProgress = v) } },
                )
                SettingsSwitchRow(
                    label = "待办隐藏签到、通知等非任务活动",
                    checked = settings.hideNonTaskActivities,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(hideNonTaskActivities = v) } },
                )

                HorizontalDivider(color = iris.hairline)
                Text("按课程忽略（忽略后各标签均隐藏）", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                if (discoveredCourses.isEmpty()) {
                    Text("暂无已发现的课程", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                } else {
                    discoveredCourses.forEach { name ->
                        val norm = ChaoxingParser.normalizeCourseForFilter(name)
                        val isIgnored = settings.ignoredCourses.any { ChaoxingParser.normalizeCourseForFilter(it) == norm }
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
                    LiquidButton(
                        text = "退出学习通账号（不影响教务与电费）",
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

@Composable
private fun SettingsSwitchRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = iris.body, modifier = Modifier.weight(1f))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(checkedTrackColor = iris.iris),
        )
    }
}

private fun resolveDdlDeadline(rawText: String, fetchedAt: Long): Long? {
    val text = rawText.trim()
    if (text.isEmpty()) return null
    val normalized = dottedDdlDate.replace(text) { match -> match.groupValues.drop(1).joinToString("-") }
    ChaoxingParser.parseExamWindowMs(normalized)?.let { return it.endMs ?: it.startMs }
    shortDdlDate.find(text)?.destructured?.let { (month, day, hour, minute) ->
        val zone = ZoneId.systemDefault()
        val reference = Instant.ofEpochMilli(fetchedAt).atZone(zone)
        val date = try {
            LocalDateTime.of(reference.year, month.toInt(), day.toInt(), hour.toInt(), minute.toInt()).atZone(zone)
        } catch (_: DateTimeException) {
            return null
        }
        val deadline = if (date.isBefore(reference.minusDays(180))) date.plusYears(1) else date
        return deadline.toInstant().toEpochMilli()
    }
    return ChaoxingParser.parseLeftTimeMinutes(text)?.takeIf { it > 0 }?.let { fetchedAt + it * MINUTE_MS }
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
