package cn.edu.haust.campusassistant.feature.home

import android.content.Context
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.outlined.AccessAlarm
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.RateReview
import androidx.compose.material.icons.outlined.EvStation
import androidx.compose.material.icons.outlined.FitnessCenter
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.LocalLaundryService
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material.icons.outlined.QrCode2
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material.icons.outlined.WorkspacePremium
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.NorthEast
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.CampusRefreshFingerprint
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.DynamicAmbientAtmosphereOverlay
import cn.edu.haust.campusassistant.core.designsystem.DynamicAmbientSkyBackdrop
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IosDivider
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LocalAdaptiveLayout
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.TrustedAmbientWeather
import cn.edu.haust.campusassistant.core.designsystem.rememberGravityParallax
import cn.edu.haust.campusassistant.core.designsystem.WinterCampusChip
import cn.edu.haust.campusassistant.core.designsystem.WinterCircleIconButton
import cn.edu.haust.campusassistant.core.designsystem.WinterIconTile
import cn.edu.haust.campusassistant.core.designsystem.WinterPanel
import cn.edu.haust.campusassistant.core.designsystem.WinterPanelShape
import cn.edu.haust.campusassistant.core.designsystem.WinterSectionHeader
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterCampusBitmap
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterColors
import cn.edu.haust.campusassistant.core.designsystem.resolveAmbientSkyPalette
import cn.edu.haust.campusassistant.core.designsystem.resolveCampusSeason
import cn.edu.haust.campusassistant.core.designsystem.resolveCampusRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.resolveCircadianPhase
import cn.edu.haust.campusassistant.core.designsystem.winterPressScale
import cn.edu.haust.campusassistant.data.CampusDirectory
import cn.edu.haust.campusassistant.data.CampusLifeShortcutAction
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.academics.examOccurrences
import cn.edu.haust.campusassistant.feature.focus.FocusSessionStore
import cn.edu.haust.campusassistant.feature.profile.ChaoxingDdlSheet
import cn.edu.haust.campusassistant.feature.profile.CourseAlarmDrawer
import cn.edu.haust.campusassistant.feature.profile.TermReportDrawer
import cn.edu.haust.campusassistant.feature.schedule.cleanCourseName
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.eams.LiveSessionBuilder
import cn.edu.haust.scraper.eams.ScheduledLiveSlot
import cn.edu.haust.scraper.model.DataTrustLevel
import com.itos.coui.shape.CouiShape
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.coroutines.delay

private val homeDateFormatter = DateTimeFormatter.ofPattern("M月d日", Locale.CHINA)

internal const val MIN_HOME_PINNED_TOOLS = 4
internal const val MAX_HOME_PINNED_TOOLS = 12

internal val DEFAULT_HOME_TOOL_IDS = listOf(
    "schedule",
    "classrooms",
    "grades",
    "fitness",
    "food",
    "assistant",
    "parcels",
    "mentors",
)

private val ALL_HOME_TOOL_IDS = DEFAULT_HOME_TOOL_IDS + listOf(
    "focus_mode",
    "map_3d",
    "exams",
    "course_alarm",
    "ddl_alert",
    "guide",
    "eams_sync",
    "chargers",
    "notices",
    "electricity",
)

internal const val EXAM_SPRINT_KEY = "haust.ui.examSprint.v1"

internal fun resolveHomePinnedToolIds(savedIds: List<String>): List<String> {
    if (savedIds.isEmpty()) return DEFAULT_HOME_TOOL_IDS
    val valid = savedIds.filter { it in ALL_HOME_TOOL_IDS }.distinct().take(MAX_HOME_PINNED_TOOLS)
    if (valid.size >= MIN_HOME_PINNED_TOOLS) return valid
    val filled = valid.toMutableList()
    for (fallback in DEFAULT_HOME_TOOL_IDS) {
        if (filled.size >= MIN_HOME_PINNED_TOOLS) break
        if (fallback !in filled) filled += fallback
    }
    return filled
}

private data class HomeToolItem(
    val id: String,
    val label: String,
    val subtitle: String,
    val icon: ImageVector,
    val tint: Color,
    val onClick: () -> Unit,
)

internal data class HomeNextAgenda(
    val badgeText: String,
    val badgeColor: Color,
    val title: String,
    val subtitle: String,
    val onClick: () -> Unit,
)

private fun formatFutureSlotLabel(slotStartMs: Long, today: LocalDate, timeText: String): String {
    val slotDate = Instant.ofEpochMilli(slotStartMs).atZone(CampusZone).toLocalDate()
    val days = ChronoUnit.DAYS.between(today, slotDate).toInt()
    val startClock = timeText.substringBefore("–").trim()
    val dayPrefix = when (days) {
        0 -> "今日"
        1 -> "明日"
        2 -> "后日"
        else -> when (slotDate.dayOfWeek.value) {
            1 -> "周一"; 2 -> "周二"; 3 -> "周三"; 4 -> "周四"
            5 -> "周五"; 6 -> "周六"; else -> "周日"
        }
    }
    return if (startClock.isNotBlank()) "下节课 · $dayPrefix $startClock" else "下节课 · $dayPrefix"
}

internal fun resolveHomeNextAgenda(
    data: CampusSnapshot,
    chaoxingSummary: ChaoxingSummary,
    today: LocalDate,
    termStart: LocalDate?,
    now: Long,
    examSprint: Boolean,
    busy: Boolean,
    refreshing: Boolean,
    todayClassesCount: Int,
    todayNextSlot: ScheduledLiveSlot?,
    upcomingFutureSlot: ScheduledLiveSlot?,
    nextExam: cn.edu.haust.campusassistant.feature.academics.ExamOccurrence?,
    colors: cn.edu.haust.campusassistant.core.designsystem.WinterSemanticColors,
    onLogin: () -> Unit,
    onRefresh: () -> Unit,
    onOpenSchedule: () -> Unit,
    onOpenExams: () -> Unit,
    onOpenChaoxingTab: () -> Unit,
): HomeNextAgenda {
    val signedIn = data.username.isNotBlank() && !data.authExpired
    val courseTrust = data.courses.trust
    val coursesTrusted = courseTrust == DataTrustLevel.TRUSTED_LIVE || courseTrust == DataTrustLevel.TRUSTED_EMPTY
    val coursesSyncFailed = courseTrust == DataTrustLevel.NETWORK_OR_PARSE_ERROR
    val coursesPending = courseTrust == null && (busy || refreshing)

    return when {
        examSprint && nextExam != null -> HomeNextAgenda(
            badgeText = "期末突击 · ${nextExam.countdown(now)}",
            badgeColor = colors.coral,
            title = nextExam.exam.courseName,
            subtitle = nextExam.context.ifBlank { "查看完整考试时间与考场座位" },
            onClick = onOpenExams,
        )
        todayNextSlot != null -> {
            val ongoing = todayNextSlot.startAtMs <= now
            HomeNextAgenda(
                badgeText = if (ongoing) "正在上课" else "今日下节 · ${todayNextSlot.timeText.substringBefore("–")}",
                badgeColor = if (ongoing) colors.mint else colors.blue,
                title = cleanCourseName(todayNextSlot.name),
                subtitle = listOfNotNull(
                    todayNextSlot.room.takeIf(String::isNotBlank),
                    todayNextSlot.timeText.takeIf(String::isNotBlank),
                ).joinToString(" · ").ifBlank { "点击查看完整周课表" },
                onClick = onOpenSchedule,
            )
        }
        chaoxingSummary.loggedIn && chaoxingSummary.urgentCount > 0 -> HomeNextAgenda(
            badgeText = "紧急待办 · ${chaoxingSummary.urgentCount} 项",
            badgeColor = colors.coral,
            title = chaoxingSummary.nextTitle?.takeIf(String::isNotBlank) ?: "你有 ${chaoxingSummary.urgentCount} 项 24h 内截止待办",
            subtitle = listOfNotNull(
                chaoxingSummary.nextCourse?.takeIf(String::isNotBlank),
                "共 ${chaoxingSummary.todoCount} 项未完成待办",
            ).joinToString(" · "),
            onClick = onOpenChaoxingTab,
        )
        upcomingFutureSlot != null -> HomeNextAgenda(
            badgeText = formatFutureSlotLabel(upcomingFutureSlot.startAtMs, today, upcomingFutureSlot.timeText),
            badgeColor = colors.blue,
            title = cleanCourseName(upcomingFutureSlot.name),
            subtitle = listOfNotNull(
                upcomingFutureSlot.room.takeIf(String::isNotBlank),
                upcomingFutureSlot.timeText.takeIf(String::isNotBlank),
            ).joinToString(" · ").ifBlank { "点击查看完整周课表" },
            onClick = onOpenSchedule,
        )
        chaoxingSummary.loggedIn && chaoxingSummary.todoCount > 0 -> HomeNextAgenda(
            badgeText = "学习通待办 · ${chaoxingSummary.todoCount} 项",
            badgeColor = colors.blue,
            title = chaoxingSummary.nextTitle?.takeIf(String::isNotBlank) ?: "你有 ${chaoxingSummary.todoCount} 项未完成任务",
            subtitle = listOfNotNull(
                chaoxingSummary.nextCourse?.takeIf(String::isNotBlank),
                "点击查看学习通待办清单",
            ).joinToString(" · "),
            onClick = onOpenChaoxingTab,
        )
        nextExam != null -> HomeNextAgenda(
            badgeText = "距离开考 · ${nextExam.countdown(now)}",
            badgeColor = colors.lilac,
            title = nextExam.exam.courseName,
            subtitle = nextExam.context.ifBlank { "查看考试安排与复习资料" },
            onClick = onOpenExams,
        )
        !signedIn -> HomeNextAgenda(
            badgeText = if (data.authExpired) "教务登录已过期" else "未登录教务",
            badgeColor = colors.blue,
            title = if (data.authExpired) "点击重新验证教务会话" else "登录河科大教务账号",
            subtitle = "同步个人课表、空教室、考试安排与真实加权绩点",
            onClick = onLogin,
        )
        coursesSyncFailed -> HomeNextAgenda(
            badgeText = "课表同步失败",
            badgeColor = colors.amber,
            title = "未能获取最新教务课表",
            subtitle = data.courses.message?.takeIf(String::isNotBlank) ?: "网络或教务波动，点击重试同步",
            onClick = onRefresh,
        )
        coursesPending -> HomeNextAgenda(
            badgeText = "正在同步课表",
            badgeColor = colors.blue,
            title = "正在读取教务课表与考试",
            subtitle = "同步完成后自动展示今日课程与倒计时",
            onClick = onRefresh,
        )
        termStart == null -> HomeNextAgenda(
            badgeText = "缺少开学日期",
            badgeColor = colors.amber,
            title = "暂无法推算今日教学周",
            subtitle = "打开课表查看全部课程，或刷新教务同步当前学期",
            onClick = onOpenSchedule,
        )
        !coursesTrusted -> HomeNextAgenda(
            badgeText = if (courseTrust == DataTrustLevel.STALE_CACHE) "离线缓存" else "等待教务同步",
            badgeColor = colors.amber,
            title = if (courseTrust == DataTrustLevel.STALE_CACHE) "当前显示上次同步的课表缓存" else "尚未完成课表同步",
            subtitle = "点击刷新拉取最新课表与考试安排",
            onClick = onRefresh,
        )
        else -> HomeNextAgenda(
            badgeText = "今日日程已清零",
            badgeColor = colors.mint,
            title = if (todayClassesCount == 0) "今天没有课程安排" else "今日 $todayClassesCount 节课程已结束",
            subtitle = "点击查看本周完整课表或规划复习进度",
            onClick = onOpenSchedule,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun WinterHomeDashboardScreen(
    data: CampusSnapshot,
    settings: AppSettings,
    chaoxingSummary: ChaoxingSummary,
    selectedCampus: MapCampusId,
    noticeUnreadCount: Int,
    today: LocalDate,
    termStart: LocalDate?,
    week: Int?,
    busy: Boolean,
    refreshing: Boolean,
    bottomPadding: Dp,
    chargerSnapshot: ChargerSnapshot = ChargerSnapshot(),
    onToggleCampus: () -> Unit,
    onRefresh: () -> Unit,
    onLogin: () -> Unit,
    onOpenMap: () -> Unit,
    onOpenNoticesTab: () -> Unit,
    onOpenChaoxingTab: () -> Unit,
    onOpenGradesTab: () -> Unit,
    onOpenChargersTab: () -> Unit,
    onOpenSchedule: () -> Unit,
    onOpenClassrooms: () -> Unit,
    onOpenExams: () -> Unit,
    onOpenFitness: () -> Unit,
    onOpenFood: () -> Unit,
    onOpenAssistant: () -> Unit,
    onOpenTermReport: (() -> Unit)? = null,
    onOpenParcels: () -> Unit,
    onOpenMentors: () -> Unit,
    onOpenUjing: () -> Unit,
    onOpenPanda: () -> Unit,
    onOpenElectricity: () -> Unit,
    onOpenElectives: () -> Unit,
    onOpenEvaluation: () -> Unit = {},
    onOpenFocus: () -> Unit = {},
    onOpenGuide: () -> Unit,
    onUpdatePinnedTools: ((List<String>) -> Unit)? = null,
    onUpdateHomeWidgets: ((String) -> Unit)? = null,
    onLocateCampusBuilding: (campus: MapCampusId, building: String) -> Unit = { _, _ -> onOpenMap() },
    refreshOutcome: CatRefreshOutcome? = null,
    currentTime: LocalTime? = null,
    ambientWeather: TrustedAmbientWeather? = null,
) {
    val context = LocalContext.current
    val haptics = rememberNativeHaptics()
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val dark = LocalIsDarkTheme.current
    val adaptive = LocalAdaptiveLayout.current
    val railStartInset by animateDpAsState(
        targetValue = if (adaptive.isTablet) adaptive.contentStartInset else 0.dp,
        animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
        label = "winterHomeRailStartInset",
    )
    val railEndInset by animateDpAsState(
        targetValue = if (adaptive.isTablet) adaptive.contentEndInset else 0.dp,
        animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
        label = "winterHomeRailEndInset",
    )
    val safeStartInset = railStartInset.coerceAtLeast(0.dp)
    val safeEndInset = railEndInset.coerceAtLeast(0.dp)
    val maxBodyWidth = if (adaptive.isTablet) adaptive.contentMaxWidth else Dp.Unspecified
    val listState = rememberLazyListState()

    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(15_000L)
            value = System.currentTimeMillis()
        }
    }

    val drawerPrefs = remember(context) { context.getSharedPreferences("home_drawer", Context.MODE_PRIVATE) }
    var examSprint by remember(drawerPrefs) { mutableStateOf(drawerPrefs.getBoolean(EXAM_SPRINT_KEY, false)) }
    fun toggleExamSprint(enabled: Boolean) {
        drawerPrefs.edit().putBoolean(EXAM_SPRINT_KEY, enabled).apply()
        examSprint = enabled
    }

    var showAllToolsSheet by rememberSaveable { mutableStateOf(false) }
    var showWidgetGallery by rememberSaveable { mutableStateOf(false) }
    var editingWidgets by rememberSaveable { mutableStateOf(false) }
    var showTermReport by rememberSaveable { mutableStateOf(false) }
    var showCourseAlarm by rememberSaveable { mutableStateOf(false) }
    var showDdlSheet by rememberSaveable { mutableStateOf(false) }
    var toolEditToast by remember { mutableStateOf<String?>(null) }
    var widgetEditFeedback by remember { mutableStateOf<String?>(null) }

    var localHomeWidgets by remember { mutableStateOf(parseHomeWidgets(settings.homeWidgetsRaw)) }
    LaunchedEffect(settings.homeWidgetsRaw) {
        localHomeWidgets = parseHomeWidgets(settings.homeWidgetsRaw)
    }

    fun commitHomeWidgets(next: List<HomeWidgetPlacement>, feedback: String? = null) {
        val clean = next.distinctBy { it.type }
        localHomeWidgets = clean
        onUpdateHomeWidgets?.invoke(encodeHomeWidgets(clean))
        if (feedback != null) widgetEditFeedback = feedback
    }

    var localPinnedToolIds by remember { mutableStateOf(resolveHomePinnedToolIds(settings.homePinnedToolIds)) }
    LaunchedEffect(settings.homePinnedToolIds) {
        localPinnedToolIds = resolveHomePinnedToolIds(settings.homePinnedToolIds)
    }

    fun commitPinnedTools(nextIds: List<String>, feedback: String? = null) {
        val normalized = resolveHomePinnedToolIds(nextIds)
        localPinnedToolIds = normalized
        onUpdatePinnedTools?.invoke(if (normalized == DEFAULT_HOME_TOOL_IDS) emptyList() else normalized)
        if (feedback != null) toolEditToast = feedback
    }

    val signedIn = data.username.isNotBlank() && !data.authExpired
    val todayClasses = remember(data.courses.items, today, week) {
        data.courses.items
            .filter { it.dayOfWeek == today.dayOfWeek.value && (week == null || week in it.weeks) }
            .sortedBy { it.startPeriod }
    }
    val slots = remember(data.courses.items, termStart, today) {
        termStart?.let {
            LiveSessionBuilder.build(
                data.courses.items,
                it,
                today.atStartOfDay(CampusZone).toInstant().toEpochMilli(),
                remindLeadMinutes = 0,
                daysAhead = 14,
            )
        }.orEmpty()
    }
    val nextSlot = remember(slots, now) {
        slots.firstOrNull { it.startAtMs <= now && now < it.endAtMs }
            ?: slots.firstOrNull { it.startAtMs > now }
    }
    val todayNextSlot = remember(slots, now, today) {
        slots.firstOrNull { slot ->
            val slotDate = Instant.ofEpochMilli(slot.startAtMs).atZone(CampusZone).toLocalDate()
            slotDate == today && slot.endAtMs > now
        }
    }
    val upcomingFutureSlot = remember(nextSlot, todayNextSlot) {
        if (todayNextSlot != null) null else nextSlot
    }
    val exams = remember(data.exams.items) { examOccurrences(data.exams.items) }
    val nextExam = remember(exams, now) { exams.firstOrNull { it.isUpcoming(now) } }
    val parcelsSummary = homeParcels()
    val focusSummary = remember(context, data.username, today, now / 60_000L) {
        FocusSessionStore.readSummary(context, data.username, today)
    }
    val widgetRenderData = remember(
        data,
        settings,
        chaoxingSummary,
        chargerSnapshot,
        selectedCampus,
        today,
        week,
        now,
        signedIn,
        todayClasses,
        nextExam,
        parcelsSummary,
        focusSummary,
        ambientWeather,
    ) {
        HomeWidgetRenderData(
            data = data,
            settings = settings,
            chaoxingSummary = chaoxingSummary,
            chargerSnapshot = chargerSnapshot,
            selectedCampus = selectedCampus,
            today = today,
            week = week,
            now = now,
            signedIn = signedIn,
            todayClasses = todayClasses,
            nextExam = nextExam,
            parcelsSummary = parcelsSummary,
            focusSummary = focusSummary,
            ambientWeather = ambientWeather,
            onLogin = onLogin,
            onOpenSchedule = onOpenSchedule,
            onOpenChaoxingTab = onOpenChaoxingTab,
            onOpenElectricity = onOpenElectricity,
            onOpenChargersTab = onOpenChargersTab,
            onOpenExams = onOpenExams,
            onOpenParcels = onOpenParcels,
            onOpenFocus = onOpenFocus,
            onOpenMap = onOpenMap,
        )
    }

    val nextAgenda = remember(
        data,
        chaoxingSummary,
        today,
        termStart,
        now,
        examSprint,
        busy,
        refreshing,
        todayClasses.size,
        todayNextSlot,
        upcomingFutureSlot,
        nextExam,
        colors,
    ) {
        resolveHomeNextAgenda(
            data = data,
            chaoxingSummary = chaoxingSummary,
            today = today,
            termStart = termStart,
            now = now,
            examSprint = examSprint,
            busy = busy,
            refreshing = refreshing,
            todayClassesCount = todayClasses.size,
            todayNextSlot = todayNextSlot,
            upcomingFutureSlot = upcomingFutureSlot,
            nextExam = nextExam,
            colors = colors,
            onLogin = onLogin,
            onRefresh = onRefresh,
            onOpenSchedule = onOpenSchedule,
            onOpenExams = onOpenExams,
            onOpenChaoxingTab = onOpenChaoxingTab,
        )
    }

    val allHomeTools = remember(colors, signedIn) {
        listOf(
            HomeToolItem("schedule", "课表", "周课表与教室一键定位", Icons.Outlined.CalendarToday, colors.blue, onOpenSchedule),
            HomeToolItem("classrooms", "空教室", "实时筛选空闲教学楼教室", Icons.Outlined.MeetingRoom, colors.mint, onOpenClassrooms),
            HomeToolItem("grades", "成绩绩点", "加权绩点试算与公选进度", Icons.Outlined.WorkspacePremium, colors.lilac, onOpenGradesTab),
            HomeToolItem("fitness", "体测", "体测评分标准与成绩记录", Icons.Outlined.FitnessCenter, colors.coral, onOpenFitness),
            HomeToolItem("food", "今天吃啥", "两校区食堂与美食转盘", Icons.Outlined.Restaurant, colors.amber, onOpenFood),
            HomeToolItem("assistant", "AI 对话", "科小喵离线与流式问答", Icons.Outlined.AutoAwesome, colors.violet, onOpenAssistant),
            HomeToolItem("parcels", "取件码", "本地加密粘贴识别取件码", Icons.Outlined.QrCode2, colors.sky, onOpenParcels),
            HomeToolItem("mentors", "导师查询", "21 学院 1,181 位导师信息", Icons.Outlined.PersonSearch, colors.pink, onOpenMentors),
            HomeToolItem("focus_mode", "自习专注", "番茄钟、勿扰联动与合成白噪音", Icons.Outlined.Timer, colors.lilac, onOpenFocus),
            HomeToolItem("map_3d", "3D 校园导览", "西苑 / 开元双校区实景地图", Icons.Outlined.Map, colors.blue, onOpenMap),
            HomeToolItem("exams", "考试安排", "学习通与教务统一考试中心", Icons.AutoMirrored.Outlined.EventNote, colors.coral, onOpenExams),
            HomeToolItem("course_alarm", "课表闹钟", "早八防迟到真响铃闹钟", Icons.Outlined.AccessAlarm, colors.blue) { showCourseAlarm = true },
            HomeToolItem("ddl_alert", "3h DDL 强提醒", "学习通截止前 3 小时强提醒", Icons.Outlined.WarningAmber, colors.coral) { showDdlSheet = true },
            HomeToolItem("guide", "生存指北", "河科大生活攻略与常见问题", Icons.Outlined.MenuBook, colors.mint, onOpenGuide),
            HomeToolItem(
                "eams_sync",
                if (signedIn) "同步教务" else "登录教务",
                if (signedIn) "一键刷新课表、成绩与考试" else "登录河科大统一身份认证",
                Icons.Outlined.Refresh,
                colors.sky,
            ) {
                if (signedIn) onRefresh() else onLogin()
            },
            HomeToolItem("chargers", "校园充电", "电瓶车充电桩实时空闲端口", Icons.Outlined.EvStation, colors.mint, onOpenChargersTab),
            HomeToolItem("notices", "校园消息", "教务处与各学院公告筛选", Icons.Outlined.Notifications, colors.amber, onOpenNoticesTab),
            HomeToolItem("electricity", "宿舍电费", "宿舍照明与空调余额查询", Icons.Outlined.Bolt, colors.amber, onOpenElectricity),
        )
    }
    val toolById = remember(allHomeTools) { allHomeTools.associateBy(HomeToolItem::id) }
    val pinnedTools = remember(localPinnedToolIds, toolById) {
        localPinnedToolIds.mapNotNull(toolById::get)
    }
    val availableMoreTools = remember(allHomeTools, localPinnedToolIds) {
        val pinnedSet = localPinnedToolIds.toSet()
        allHomeTools.filter { it.id !in pinnedSet }
    }
    val isToolsCustomized = localPinnedToolIds != DEFAULT_HOME_TOOL_IDS

    val campusProfile = remember(selectedCampus) { CampusDirectory.profile(selectedCampus) }
    val powerSummary = remember(settings.dormBalance, settings.airconBalance, campusProfile) {
        val parts = buildList {
            settings.dormBalance?.yuan?.let { add("照明 ¥${String.format(Locale.CHINA, "%.2f", it)}") }
            settings.airconBalance?.yuan?.let { add("空调 ¥${String.format(Locale.CHINA, "%.2f", it)}") }
        }
        if (parts.isEmpty()) "${campusProfile.displayName} · 查询宿舍照明与空调余额" else parts.joinToString(" · ")
    }

    val heroScrollOffset by remember {
        derivedStateOf {
            if (listState.firstVisibleItemIndex == 0) listState.firstVisibleItemScrollOffset.toFloat() else 300f
        }
    }
    val heroVisible by remember {
        derivedStateOf { listState.firstVisibleItemIndex == 0 }
    }
    val ambientTime = currentTime ?: remember(now) {
        Instant.ofEpochMilli(now).atZone(CampusZone).toLocalTime()
    }

    var refreshBeforeSnapshot by remember { mutableStateOf<CampusRefreshFingerprint?>(null) }
    var inferredRefreshOutcome by remember { mutableStateOf(CatRefreshOutcome.IDLE) }
    var prevRefreshing by remember { mutableStateOf(refreshing) }
    LaunchedEffect(refreshing, data) {
        if (refreshing && !prevRefreshing) {
            refreshBeforeSnapshot = CampusRefreshFingerprint.of(data)
            inferredRefreshOutcome = CatRefreshOutcome.REFRESHING
        } else if (!refreshing && prevRefreshing) {
            val before = refreshBeforeSnapshot
            inferredRefreshOutcome = if (before != null) {
                resolveCampusRefreshOutcome(before, data)
            } else {
                CatRefreshOutcome.NEUTRAL_DONE
            }
            refreshBeforeSnapshot = null
        }
        prevRefreshing = refreshing
    }
    val effectiveRefreshOutcome = refreshOutcome ?: inferredRefreshOutcome

    CatPullToRefreshContainer(
        refreshing = refreshing,
        enabled = signedIn && !busy,
        outcome = effectiveRefreshOutcome,
        onRefresh = {
            if (!refreshing && signedIn && !busy) {
                refreshBeforeSnapshot = CampusRefreshFingerprint.of(data)
                onRefresh()
            }
        },
        modifier = Modifier.fillMaxSize().background(iris.ground),
    ) {
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().background(iris.ground),
        contentPadding = PaddingValues(bottom = bottomPadding + 20.dp),
    ) {
        // 1. Full-bleed Winter Snow Campus Hero with dynamic circadian/season sky (weather only if trusted)
        item(key = "winter_hero") {
            WinterCampusHeroHeader(
                selectedCampus = selectedCampus,
                today = today,
                nowTime = ambientTime,
                week = week,
                signedIn = signedIn,
                refreshing = refreshing,
                noticeUnreadCount = noticeUnreadCount,
                scrollOffsetPx = heroScrollOffset,
                ambientVisible = heroVisible,
                ambientWeather = ambientWeather,
                startInset = safeStartInset,
                endInset = safeEndInset,
                maxContentWidth = maxBodyWidth,
                onToggleCampus = onToggleCampus,
                onOpenMap = onOpenMap,
                onOpenNoticesTab = onOpenNoticesTab,
                onDateAction = {
                    if (signedIn && !busy && !refreshing) onRefresh()
                    else if (!signedIn) onLogin()
                },
            )
        }

        // 2. Overlapping Floating Next/Agenda Card
        item(key = "next_card") {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = safeStartInset, end = safeEndInset),
                contentAlignment = Alignment.TopCenter,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier)
                        .offset(y = (-18).dp)
                        .padding(horizontal = 18.dp),
                ) {
                    WinterNextAgendaCard(
                        agenda = nextAgenda,
                        todoCount = chaoxingSummary.todoCount,
                        onOpenAllTodos = onOpenChaoxingTab,
                    )
                }
            }
        }

        // 3. 常用工具 (可自定义增删排序的 4 列快捷网格)
        item(key = "tools_section") {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = safeStartInset, end = safeEndInset),
                contentAlignment = Alignment.TopCenter,
            ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier)
                    .padding(horizontal = 18.dp)
                    .padding(top = 0.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 1.dp)
                        .heightIn(min = 32.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "常用工具",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 17.5.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.3).sp,
                        ),
                        color = iris.ink,
                        modifier = Modifier.semantics { heading() },
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = colors.blue.copy(alpha = 0.12f),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable(role = Role.Button) {
                                    toolEditToast = null
                                    showAllToolsSheet = true
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = null,
                                    tint = colors.blue,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = "自定义",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.blue,
                                )
                            }
                        }
                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable(role = Role.Button) {
                                    toolEditToast = null
                                    showAllToolsSheet = true
                                }
                                .padding(horizontal = 4.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = "全部",
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = colors.blue,
                            )
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = colors.blue,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
                val showTrailingAddTile = pinnedTools.size < MAX_HOME_PINNED_TOOLS && pinnedTools.size % 4 != 0
                val gridCells: List<HomeToolItem?> = if (showTrailingAddTile) pinnedTools + listOf(null) else pinnedTools
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    gridCells.chunked(4).forEach { rowTools ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            rowTools.forEach { tool ->
                                if (tool != null) {
                                    val interaction = remember { MutableInteractionSource() }
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .winterPressScale(interaction)
                                            .clip(RoundedCornerShape(14.dp))
                                            .combinedClickable(
                                                interactionSource = interaction,
                                                indication = null,
                                                role = Role.Button,
                                                onClick = tool.onClick,
                                                onLongClick = {
                                                    haptics.perform(HapticKind.TICK)
                                                    toolEditToast = "长按可自定义首页工具顺序或增删功能"
                                                    showAllToolsSheet = true
                                                },
                                            )
                                            .padding(vertical = 2.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(7.dp),
                                    ) {
                                        WinterIconTile(
                                            tint = tool.tint,
                                            size = 48.dp,
                                            cornerRadius = 16.dp,
                                        ) {
                                            Icon(
                                                imageVector = tool.icon,
                                                contentDescription = null,
                                                tint = tool.tint,
                                                modifier = Modifier.size(23.dp),
                                            )
                                        }
                                        Text(
                                            text = tool.label,
                                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                            fontWeight = FontWeight.Medium,
                                            color = iris.ink,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                } else {
                                    val interaction = remember { MutableInteractionSource() }
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .winterPressScale(interaction)
                                            .clip(RoundedCornerShape(14.dp))
                                            .clickable(
                                                interactionSource = interaction,
                                                indication = null,
                                                role = Role.Button,
                                                onClick = {
                                                    toolEditToast = null
                                                    showAllToolsSheet = true
                                                },
                                            )
                                            .padding(vertical = 2.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(7.dp),
                                    ) {
                                        Surface(
                                            modifier = Modifier.size(48.dp),
                                            shape = RoundedCornerShape(16.dp),
                                            color = if (dark) Color(0xFF1A253E) else iris.card,
                                            border = BorderStroke(
                                                1.dp,
                                                colors.blue.copy(alpha = 0.28f),
                                            ),
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Add,
                                                    contentDescription = "添加首页工具",
                                                    tint = colors.blue,
                                                    modifier = Modifier.size(22.dp),
                                                )
                                            }
                                        }
                                        Text(
                                            text = "添加工具",
                                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                            fontWeight = FontWeight.Medium,
                                            color = colors.blue,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                            repeat(4 - rowTools.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                }

                // 教务专题双卡快捷入口：选课中心 & 终结性评教
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    WinterPanel(
                        onClick = onOpenElectives,
                        modifier = Modifier.weight(1f),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 68.dp)
                                .padding(horizontal = 12.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            WinterIconTile(
                                tint = colors.violet,
                                size = 36.dp,
                                cornerRadius = 12.dp,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Checklist,
                                    contentDescription = null,
                                    tint = colors.violet,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = "选课中心",
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                )
                                Text(
                                    text = "公选查漏 · 课表选课",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = colors.dim,
                                modifier = Modifier.size(17.dp),
                            )
                        }
                    }

                    WinterPanel(
                        onClick = onOpenEvaluation,
                        modifier = Modifier.weight(1f),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 68.dp)
                                .padding(horizontal = 12.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            WinterIconTile(
                                tint = colors.sky,
                                size = 36.dp,
                                cornerRadius = 12.dp,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.RateReview,
                                    contentDescription = null,
                                    tint = colors.sky,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = "终结性评教",
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                )
                                Text(
                                    text = "梯度打分 · 规则校验",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = colors.dim,
                                modifier = Modifier.size(17.dp),
                            )
                        }
                    }
                }
            }
            }
        }

        // 3.5 可编辑首页小组件（紧跟常用工具，支持长按/按钮原地编辑、增删、排序与宽卡/小卡切换）
        item(key = "home_widgets") {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = safeStartInset, end = safeEndInset),
                contentAlignment = Alignment.TopCenter,
            ) {
                HomeWidgetsSection(
                    widgets = localHomeWidgets,
                    editing = editingWidgets,
                    renderData = widgetRenderData,
                    onEditingChange = { editingWidgets = it },
                    onOpenGallery = {
                        widgetEditFeedback = null
                        showWidgetGallery = true
                    },
                    onRemoveWidget = { type ->
                        commitHomeWidgets(
                            removeHomeWidget(localHomeWidgets, type),
                            "已将「${type.title}」小组件移出首页",
                        )
                    },
                    onMoveWidget = { type, delta ->
                        commitHomeWidgets(moveHomeWidget(localHomeWidgets, type, delta))
                    },
                    onToggleWidgetSpan = { type ->
                        val next = toggleHomeWidgetSpan(localHomeWidgets, type)
                        val spanLabel = next.firstOrNull { it.type == type }?.span?.label ?: ""
                        commitHomeWidgets(next, "已将「${type.title}」切换为$spanLabel")
                    },
                    onResetDefault = {
                        commitHomeWidgets(DEFAULT_HOME_WIDGETS, "已恢复默认首页小组件")
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier)
                        .padding(horizontal = 18.dp)
                        .padding(top = 18.dp),
                )
            }
        }

        // 4. 校园生活 (校区专属导览 + U净 + 胖达生活 + 期末突击模式 + 宿舍电费 + 学期小报告)
        item(key = "campus_life") {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = safeStartInset, end = safeEndInset),
                contentAlignment = Alignment.TopCenter,
            ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier)
                    .padding(horizontal = 18.dp)
                    .padding(top = 20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                WinterSectionHeader(
                    title = "校园生活 · ${campusProfile.displayName}",
                    actionLabel = "切换校区",
                    onAction = onToggleCampus,
                )

                // Campus-Specific Guide & Quick Shortcuts Card
                WinterPanel(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = "${campusProfile.displayName} · ${campusProfile.address}",
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                                    fontWeight = FontWeight.Bold,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = campusProfile.zoneSummary,
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Surface(
                                shape = CircleShape,
                                color = colors.blue.copy(alpha = 0.14f),
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable(role = Role.Button, onClick = onOpenMap),
                            ) {
                                Text(
                                    text = "3D 导览",
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.blue,
                                )
                            }
                        }

                        campusProfile.lifeShortcuts.chunked(2).forEach { pair ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                pair.forEach { shortcut ->
                                    Surface(
                                        shape = RoundedCornerShape(13.dp),
                                        color = if (dark) Color(0xFF1F2D49) else iris.ground,
                                        border = BorderStroke(
                                            0.6.dp,
                                            if (dark) Color(0x22B9D3FF) else Color(0x14293C69),
                                        ),
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(13.dp))
                                            .clickable(role = Role.Button) {
                                                when (shortcut.action) {
                                                    CampusLifeShortcutAction.MAP_BUILDING -> {
                                                        val building = shortcut.mapBuilding
                                                        if (building != null) {
                                                            onLocateCampusBuilding(selectedCampus, building)
                                                        } else {
                                                            onOpenMap()
                                                        }
                                                    }
                                                    CampusLifeShortcutAction.FOOD -> onOpenFood()
                                                    CampusLifeShortcutAction.PARCELS -> onOpenParcels()
                                                    CampusLifeShortcutAction.ELECTRICITY -> onOpenElectricity()
                                                }
                                            },
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 9.dp),
                                            verticalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = shortcut.title,
                                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                                fontWeight = FontWeight.SemiBold,
                                                color = iris.ink,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = shortcut.subtitle,
                                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                                color = iris.grey,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // 2-Column Life Cards: U净 & 胖达生活
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    WinterPanel(
                        onClick = onOpenUjing,
                        modifier = Modifier.weight(1f),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 72.dp)
                                .padding(horizontal = 13.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            WinterIconTile(
                                tint = colors.sky,
                                size = 38.dp,
                                cornerRadius = 13.dp,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.LocalLaundryService,
                                    contentDescription = null,
                                    tint = colors.sky,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = "U净",
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                )
                                Text(
                                    text = "宿舍洗衣",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = colors.dim,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }

                    WinterPanel(
                        onClick = onOpenPanda,
                        modifier = Modifier.weight(1f),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 72.dp)
                                .padding(horizontal = 13.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            WinterIconTile(
                                tint = colors.mint,
                                size = 38.dp,
                                cornerRadius = 13.dp,
                            ) {
                                Text(
                                    text = "\uD83D\uDC3C",
                                    fontSize = 19.sp,
                                )
                            }
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = "胖达生活",
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                )
                                Text(
                                    text = "扫码服务",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = colors.dim,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }

                // Grouped Utility Panel
                WinterPanel(modifier = Modifier.padding(top = 4.dp)) {
                    // Row 1: 期末突击模式
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(role = Role.Switch) { toggleExamSprint(!examSprint) }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        WinterIconTile(tint = colors.coral, size = 36.dp, cornerRadius = 11.dp) {
                            Icon(
                                imageVector = Icons.Outlined.LocalFireDepartment,
                                contentDescription = null,
                                tint = colors.coral,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "期末突击模式",
                                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                            )
                            Text(
                                text = "首页优先展示最近的考试",
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp),
                                color = iris.grey,
                            )
                        }
                        Switch(
                            checked = examSprint,
                            onCheckedChange = ::toggleExamSprint,
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = Color(0xFF557FF2),
                                uncheckedThumbColor = Color.White,
                                uncheckedTrackColor = colors.soft,
                                uncheckedBorderColor = Color.Transparent,
                            ),
                        )
                    }

                    IosDivider(startIndent = 64.dp, endIndent = 0.dp)

                    // Row 2: 宿舍电费
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(role = Role.Button, onClick = onOpenElectricity)
                            .padding(horizontal = 16.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        WinterIconTile(tint = colors.amber, size = 36.dp, cornerRadius = 11.dp) {
                            Icon(
                                imageVector = Icons.Outlined.Bolt,
                                contentDescription = null,
                                tint = colors.amber,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "宿舍与空调电费",
                                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                            )
                            Text(
                                text = powerSummary,
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp),
                                color = iris.grey,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Icon(
                            imageVector = Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = colors.dim,
                            modifier = Modifier.size(18.dp),
                        )
                    }

                    IosDivider(startIndent = 64.dp, endIndent = 0.dp)

                    // Row 3: 学期小报告
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(role = Role.Button) {
                                onOpenTermReport?.invoke() ?: run { showTermReport = true }
                            }
                            .padding(horizontal = 16.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        WinterIconTile(tint = colors.blue, size = 36.dp, cornerRadius = 11.dp) {
                            Icon(
                                imageVector = Icons.Outlined.BarChart,
                                contentDescription = null,
                                tint = colors.blue,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = "学期小报告",
                                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                            )
                            Text(
                                text = "本机课表、绩点与足迹汇总",
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp),
                                color = iris.grey,
                            )
                        }
                        Icon(
                            imageVector = Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = colors.dim,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
            }
        }
    }

    if (showAllToolsSheet) {
        ModalBottomSheet(
            onDismissRequest = { showAllToolsSheet = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = if (dark) Color(0xFF11192A) else iris.ground,
            contentColor = iris.ink,
            shape = CouiShape(26.dp, 2.5f),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = "更多校园工具",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                        )
                        Text(
                            text = "首页已展示 ${pinnedTools.size} / $MAX_HOME_PINNED_TOOLS 项 · 点击工具直接打开",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (isToolsCustomized) {
                            Surface(
                                shape = CircleShape,
                                color = colors.blue.copy(alpha = 0.14f),
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable(role = Role.Button) {
                                        haptics.perform(HapticKind.CLICK)
                                        commitPinnedTools(DEFAULT_HOME_TOOL_IDS, "已恢复首页默认 8 项工具")
                                    },
                            ) {
                                Text(
                                    text = "恢复默认",
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.blue,
                                )
                            }
                        }
                        WinterCircleIconButton(
                            icon = Icons.Rounded.Close,
                            contentDescription = "关闭",
                            onClick = { showAllToolsSheet = false },
                            size = 34.dp,
                        )
                    }
                }

                toolEditToast?.let { note ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = colors.blue.copy(alpha = 0.13f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = note,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Medium,
                            color = colors.blue,
                        )
                    }
                }

                // Section 1: 未在首页的工具（可一键添加到首页）
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "可添加到首页",
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                        )
                        Text(
                            text = if (pinnedTools.size >= MAX_HOME_PINNED_TOOLS) {
                                "首页已满 $MAX_HOME_PINNED_TOOLS 项，可先移出再添"
                            } else {
                                "点右侧「+ 添加」常驻首页"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                        )
                    }

                    if (availableMoreTools.isEmpty()) {
                        WinterPanel(modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = "所有工具均已添加到首页展示。",
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.grey,
                            )
                        }
                    } else {
                        WinterPanel(modifier = Modifier.fillMaxWidth()) {
                            availableMoreTools.forEachIndexed { idx, item ->
                                if (idx > 0) IosDivider(startIndent = 64.dp, endIndent = 0.dp)
                                val canAdd = pinnedTools.size < MAX_HOME_PINNED_TOOLS
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable(role = Role.Button) {
                                                showAllToolsSheet = false
                                                item.onClick()
                                            }
                                            .padding(vertical = 2.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(11.dp),
                                    ) {
                                        WinterIconTile(tint = item.tint, size = 38.dp, cornerRadius = 12.dp) {
                                            Icon(item.icon, null, tint = item.tint, modifier = Modifier.size(19.dp))
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                            Text(
                                                text = item.label,
                                                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.5.sp),
                                                fontWeight = FontWeight.SemiBold,
                                                color = iris.ink,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = item.subtitle,
                                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                                color = iris.grey,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                    Surface(
                                        shape = CircleShape,
                                        color = if (canAdd) colors.blue.copy(alpha = 0.14f) else colors.soft,
                                        modifier = Modifier
                                            .semantics { contentDescription = "添加${item.label}到首页" }
                                            .clip(CircleShape)
                                            .clickable(enabled = canAdd, role = Role.Button) {
                                                haptics.perform(HapticKind.CONFIRM)
                                                commitPinnedTools(
                                                    localPinnedToolIds + item.id,
                                                    "已将「${item.label}」添加到首页",
                                                )
                                            },
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(3.dp),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Add,
                                                contentDescription = null,
                                                tint = if (canAdd) colors.blue else iris.grey,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Text(
                                                text = if (canAdd) "添加到首页" else "已满",
                                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (canAdd) colors.blue else iris.grey,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Section 2: 已在首页展示（支持上移排序与移出）
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "已在首页展示（${pinnedTools.size}/$MAX_HOME_PINNED_TOOLS）",
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                        )
                        Text(
                            text = "至少保留 $MIN_HOME_PINNED_TOOLS 项",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                        )
                    }

                    WinterPanel(modifier = Modifier.fillMaxWidth()) {
                        pinnedTools.forEachIndexed { idx, item ->
                            if (idx > 0) IosDivider(startIndent = 62.dp, endIndent = 0.dp)
                            val canRemove = pinnedTools.size > MIN_HOME_PINNED_TOOLS
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable(role = Role.Button) {
                                            showAllToolsSheet = false
                                            item.onClick()
                                        }
                                        .padding(vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    WinterIconTile(tint = item.tint, size = 36.dp, cornerRadius = 11.dp) {
                                        Icon(item.icon, null, tint = item.tint, modifier = Modifier.size(18.dp))
                                    }
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                        Text(
                                            text = item.label,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                                            fontWeight = FontWeight.SemiBold,
                                            color = iris.ink,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "首页第 ${idx + 1} 位 · ${item.subtitle}",
                                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                            color = iris.grey,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (idx > 0) {
                                    Surface(
                                        shape = CircleShape,
                                        color = colors.soft,
                                        modifier = Modifier
                                            .size(30.dp)
                                            .semantics { contentDescription = "上移${item.label}" }
                                            .clip(CircleShape)
                                            .clickable(role = Role.Button) {
                                                haptics.perform(HapticKind.TICK)
                                                val mutable = localPinnedToolIds.toMutableList()
                                                val prev = mutable[idx - 1]
                                                mutable[idx - 1] = mutable[idx]
                                                mutable[idx] = prev
                                                commitPinnedTools(mutable, "已将「${item.label}」前移到第 $idx 位")
                                            },
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                imageVector = Icons.Rounded.ArrowUpward,
                                                contentDescription = null,
                                                tint = iris.ink,
                                                modifier = Modifier.size(15.dp),
                                            )
                                        }
                                    }
                                }
                                Surface(
                                    shape = CircleShape,
                                    color = if (canRemove) colors.coral.copy(alpha = 0.13f) else colors.soft,
                                    modifier = Modifier
                                        .semantics { contentDescription = "将${item.label}移出首页" }
                                        .clip(CircleShape)
                                        .clickable(enabled = canRemove, role = Role.Button) {
                                            haptics.perform(HapticKind.CLICK)
                                            commitPinnedTools(
                                                localPinnedToolIds.filterNot { it == item.id },
                                                "已将「${item.label}」移出首页",
                                            )
                                        },
                                ) {
                                    Text(
                                        text = if (canRemove) "移出" else "保留",
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (canRemove) colors.coral else iris.grey,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showWidgetGallery) {
        HomeWidgetGallerySheet(
            widgets = localHomeWidgets,
            feedback = widgetEditFeedback,
            onDismiss = { showWidgetGallery = false },
            onAddWidget = { type ->
                commitHomeWidgets(
                    addHomeWidget(localHomeWidgets, type),
                    "已添加「${type.title}」小组件到首页",
                )
            },
            onRemoveWidget = { type ->
                commitHomeWidgets(
                    removeHomeWidget(localHomeWidgets, type),
                    "已将「${type.title}」小组件移出首页",
                )
            },
            onMoveWidget = { type, delta ->
                commitHomeWidgets(moveHomeWidget(localHomeWidgets, type, delta))
            },
            onToggleWidgetSpan = { type ->
                val next = toggleHomeWidgetSpan(localHomeWidgets, type)
                val spanLabel = next.firstOrNull { it.type == type }?.span?.label ?: ""
                commitHomeWidgets(next, "已将「${type.title}」切换为$spanLabel")
            },
            onResetDefault = {
                commitHomeWidgets(DEFAULT_HOME_WIDGETS, "已恢复默认首页小组件")
            },
        )
    }
    if (showTermReport) {
        TermReportDrawer(data = data, onDismiss = { showTermReport = false })
    }
    if (showCourseAlarm) {
        CourseAlarmDrawer(onDismiss = { showCourseAlarm = false })
    }
    if (showDdlSheet) {
        ChaoxingDdlSheet(onDismiss = { showDdlSheet = false })
    }
    }
}

@Composable
private fun WinterCampusHeroHeader(
    selectedCampus: MapCampusId,
    today: LocalDate,
    nowTime: LocalTime,
    week: Int?,
    signedIn: Boolean,
    refreshing: Boolean,
    noticeUnreadCount: Int,
    scrollOffsetPx: Float,
    ambientVisible: Boolean = true,
    ambientWeather: TrustedAmbientWeather? = null,
    startInset: Dp = 0.dp,
    endInset: Dp = 0.dp,
    maxContentWidth: Dp = Dp.Unspecified,
    onToggleCampus: () -> Unit,
    onOpenMap: () -> Unit,
    onOpenNoticesTab: () -> Unit,
    onDateAction: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val skyPalette = remember(today, nowTime, dark, ambientWeather) {
        resolveAmbientSkyPalette(
            phase = resolveCircadianPhase(nowTime),
            season = resolveCampusSeason(today),
            darkTheme = dark,
            weather = ambientWeather,
        )
    }
    val weekDay = when (today.dayOfWeek.value) {
        1 -> "周一"; 2 -> "周二"; 3 -> "周三"; 4 -> "周四"
        5 -> "周五"; 6 -> "周六"; else -> "周日"
    }
    val dateSubtitle = buildString {
        append(today.format(homeDateFormatter))
        append(" ")
        append(weekDay)
        if (week != null) {
            append(" · 第 ")
            append(week)
            append(" 周")
        } else {
            append(" · 河南科技大学")
        }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(296.dp),
    ) {
        // Dynamic circadian/season sky (weather modulates only when explicitly trusted)
        DynamicAmbientSkyBackdrop(
            today = today,
            nowTime = nowTime,
            darkTheme = dark,
            isVisible = ambientVisible,
            weather = ambientWeather,
            modifier = Modifier.fillMaxSize(),
        )

        val tilt by rememberGravityParallax(enabled = ambientVisible)
        // Campus snow landscape with smooth crossfade + gentle scroll & gravity parallax
        Crossfade(
            targetState = selectedCampus,
            animationSpec = tween(360),
            label = "winterCampusHeroCrossfade",
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val hasTilt = kotlin.math.abs(tilt.x) > 0.002f || kotlin.math.abs(tilt.y) > 0.002f
                    val s = if (hasTilt) 1.04f else 1f
                    scaleX = s
                    scaleY = s
                    translationX = -tilt.x * 8.dp.toPx()
                    translationY = (scrollOffsetPx * 0.24f).coerceIn(0f, 80f) + tilt.y * 5.dp.toPx()
                },
        ) { campus ->
            val bitmap = rememberWinterCampusBitmap(campus)
            if (bitmap != null) {
                Image(
                    bitmap = bitmap,
                    contentDescription = if (campus == MapCampusId.XIYUAN) "西苑校区冬日雪景" else "开元校区冬日雪景",
                    contentScale = ContentScale.Crop,
                    alignment = Alignment.BottomCenter,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        // Subtle drifting snow/seasonal particles (or trusted weather rain/snow) with opposite depth parallax
        DynamicAmbientAtmosphereOverlay(
            today = today,
            nowTime = nowTime,
            darkTheme = dark,
            isVisible = ambientVisible,
            weather = ambientWeather,
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    translationX = tilt.x * 5.dp.toPx()
                    translationY = -tilt.y * 3.dp.toPx()
                },
        )

        // Top readability wash + bottom seamless blend into page ground
        Box(
            modifier = Modifier
                .fillMaxSize()
                .drawWithCache {
                    val topWash = Brush.verticalGradient(
                        0f to skyPalette.topReadabilityScrim,
                        0.34f to skyPalette.midReadabilityScrim,
                        0.58f to Color.Transparent,
                        0.82f to iris.ground.copy(alpha = 0.65f),
                        1f to iris.ground,
                    )
                    onDrawBehind { drawRect(topWash) }
                },
        )

        // Hero Overlay Controls & Title
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = startInset, end = endInset),
            contentAlignment = Alignment.TopCenter,
        ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .then(if (maxContentWidth != Dp.Unspecified) Modifier.widthIn(max = maxContentWidth) else Modifier)
                .statusBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(top = 8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                WinterCampusChip(
                    campusId = selectedCampus,
                    onToggle = onToggleCampus,
                    onHero = true,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    WinterCircleIconButton(
                        icon = Icons.Outlined.Map,
                        contentDescription = "打开 3D 校园导览",
                        onClick = onOpenMap,
                        onHero = true,
                        size = 36.dp,
                    )
                    WinterCircleIconButton(
                        icon = Icons.Outlined.Notifications,
                        contentDescription = "查看校园消息",
                        onClick = onOpenNoticesTab,
                        onHero = true,
                        unreadDot = noticeUnreadCount > 0,
                        size = 36.dp,
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            Text(
                text = "河南科技大学",
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontSize = 28.sp,
                    lineHeight = 34.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.2.sp,
                    shadow = Shadow(
                        color = Color(0x8806093C),
                        offset = Offset(0f, 2f),
                        blurRadius = 8f,
                    ),
                ),
                color = Color.White,
            )

            Spacer(Modifier.height(5.dp))

            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onDateAction)
                    .padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = dateSubtitle,
                    style = MaterialTheme.typography.bodyMedium.copy(
                        fontSize = 13.5.sp,
                        fontFeatureSettings = "tnum",
                        shadow = Shadow(
                            color = Color(0x8806093C),
                            offset = Offset(0f, 1f),
                            blurRadius = 6f,
                        ),
                    ),
                    color = Color(0xFFDAE6FF),
                )
                if (refreshing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(13.dp),
                        color = Color(0xFFDAE6FF),
                        strokeWidth = 1.6.dp,
                    )
                } else if (!signedIn) {
                    Text(
                        text = "· 点击登录",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF9AC2FF),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
        }
    }
}

@Composable
private fun WinterNextAgendaCard(
    agenda: HomeNextAgenda,
    todoCount: Int,
    onOpenAllTodos: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val interaction = remember { MutableInteractionSource() }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .winterPressScale(interaction)
            .clip(WinterPanelShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                role = Role.Button,
                onClick = agenda.onClick,
            ),
        shape = WinterPanelShape,
        color = if (dark) Color(0xFF1A253E) else Color.White,
        border = BorderStroke(
            width = 0.8.dp,
            color = if (dark) Color(0x26B9D3FF) else Color(0x14293C69),
        ),
        shadowElevation = if (dark) 6.dp else 8.dp,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .then(
                    if (dark) {
                        Modifier.background(
                            Brush.linearGradient(
                                colors = listOf(Color(0xFF1E2D49), Color(0xFF19223A)),
                            ),
                        )
                    } else Modifier,
                )
                .padding(horizontal = 17.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = agenda.badgeText,
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontSize = 12.5.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    fontWeight = FontWeight.SemiBold,
                    color = agenda.badgeColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable(role = Role.Button, onClick = onOpenAllTodos)
                        .padding(start = 8.dp, top = 2.dp, bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = "全部待办",
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                        color = iris.grey,
                        fontWeight = FontWeight.Medium,
                    )
                    if (todoCount > 0) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(iris.iris.copy(alpha = 0.16f))
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = todoCount.toString(),
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 11.sp,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = iris.iris,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                    Icon(
                        imageVector = Icons.Rounded.ChevronRight,
                        contentDescription = null,
                        tint = iris.grey,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f).padding(end = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = agenda.title,
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.3).sp,
                        ),
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = agenda.subtitle,
                        style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(iris.iris.copy(alpha = 0.15f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.NorthEast,
                        contentDescription = null,
                        tint = iris.iris,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}
