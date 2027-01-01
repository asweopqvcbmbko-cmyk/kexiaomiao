package cn.edu.haust.campusassistant.feature.schedule

import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.MiuixNavSpecs
import cn.edu.haust.campusassistant.core.designsystem.MotionDurations
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatusBar
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatus
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackBus
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackEvent
import cn.edu.haust.campusassistant.feature.assistant.KxmCatReaction
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.zIndex
import androidx.compose.ui.unit.IntOffset
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.AnimatedContent
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.Job
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import androidx.compose.ui.platform.testTag
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.key
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.Crossfade
import androidx.compose.ui.graphics.Shape
import cn.edu.haust.campusassistant.core.designsystem.LocalDetailMotion
import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Alarm
import androidx.compose.material.icons.outlined.CalendarViewWeek
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.FileDownload
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.ColorUtils
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisEmptyState
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import cn.edu.haust.campusassistant.core.designsystem.IrisRetryCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.SharedDetailLayout
import cn.edu.haust.campusassistant.core.designsystem.sharedDetailBounds
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.campusassistant.core.designsystem.readableInk
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.data.CampusData
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.feature.main.DataStatus
import cn.edu.haust.campusassistant.feature.main.weekDate
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.PeriodSchedule
import cn.edu.haust.scraper.model.DataTrustLevel
import com.itos.coui.shape.CouiShape
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.cbrt
import kotlin.math.pow
import kotlin.math.sqrt
import kotlinx.coroutines.delay
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private val shortWeekdays = listOf("一", "二", "三", "四", "五", "六", "日")
private val fullWeekdays = listOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")
private val shortDayFmt = DateTimeFormatter.ofPattern("M/d")
private val courseShape = CouiShape(9.dp, 2.5f)
private val spaceRuns = Regex("\\s+")
private val dayCardShape = CouiShape(16.dp, 2.5f)
private val controlCardShape = CouiShape(20.dp, 2.5f)
private val weekCellShape = CouiShape(12.dp, 2.5f)
private val dayPillShape = CouiShape(15.dp, 2.5f)
private val htmlTagRegex = Regex("<[^>]+>")
private val eamsSectionCodeRegex = Regex("""\s*[(\uFF08]\s*(?:[A-Za-z0-9_-]*\d+\.\d+[A-Za-z0-9_.-]*|[A-Za-z]?\d{5,})\s*[)\uFF09]\s*$""")

// A hue stays with the course across weeks. Adjacent courses get separated in OKLab.
internal val courseSeeds = listOf(
    Color(0xFF557AC8), Color(0xFFBA6780), Color(0xFF428374), Color(0xFFB37C3B),
    Color(0xFF8266BF), Color(0xFF357F99), Color(0xFFC46C51), Color(0xFF6078A0),
)
private val courseDistances by lazy {
    Array(courseSeeds.size) { i ->
        DoubleArray(courseSeeds.size) { j -> courseCardPerceptualDistance(courseSeeds[i], courseSeeds[j]) }
    }
}

@Immutable
internal data class CourseSwatch(val fill: Color, val title: Color, val room: Color)

internal fun courseSwatch(seed: Color, dark: Boolean, card: Color): CourseSwatch {
    val fill = seed.copy(alpha = if (dark) 0.33f else 0.16f).compositeOver(card)
    val ink = if (dark) Color.White else Color.Black
    return CourseSwatch(
        fill,
        fill.readableInk(lerp(seed, ink, if (dark) 0.74f else 0.66f)),
        fill.readableInk(lerp(seed, ink, if (dark) 0.57f else 0.49f)),
    )
}

private fun seedIndex(name: String): Int = Math.floorMod(name.hashCode(), courseSeeds.size)

internal fun cleanCourseName(raw: String): String {
    val normalized = raw.replace(htmlTagRegex, " ").replace(spaceRuns, " ").trim()
    val stripped = normalized.replace(eamsSectionCodeRegex, "").trim()
    return stripped.ifBlank { normalized }
}

internal fun formatWeeksRange(weeks: List<Int>, fallback: String = ""): String {
    val sorted = weeks.filter { it > 0 }.distinct().sorted()
    if (sorted.isEmpty()) return fallback.trim()
    if (sorted.size == 1) return "第 ${sorted.first()} 周"
    if (sorted.size >= 3 && sorted.zipWithNext().all { (a, b) -> b - a == 2 }) {
        val parity = if (sorted.first() % 2 == 1) "单" else "双"
        return "第 ${sorted.first()}–${sorted.last()} 周（$parity）"
    }
    val ranges = mutableListOf<String>()
    var start = sorted.first()
    var prev = start
    for (i in 1 until sorted.size) {
        val current = sorted[i]
        if (current == prev + 1) {
            prev = current
        } else {
            ranges.add(if (start == prev) "$start" else "$start–$prev")
            start = current
            prev = current
        }
    }
    ranges.add(if (start == prev) "$start" else "$start–$prev")
    return "第 ${ranges.joinToString("、")} 周"
}

private fun bellTableFooterLabel(date: LocalDate): String =
    if (date.monthValue in 5..9) "第一套 · 夏季 05/01–09/30" else "第二套 · 冬季 10/01–04/30"

private fun courseCardPerceptualDistance(first: Color, second: Color): Double {
    fun linear(channel: Float): Double {
        val value = channel.toDouble()
        return if (value <= 0.04045) value / 12.92 else ((value + 0.055) / 1.055).pow(2.4)
    }
    fun lab(color: Color): DoubleArray {
        val r = linear(color.red)
        val g = linear(color.green)
        val b = linear(color.blue)
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return doubleArrayOf(
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
        )
    }
    val a = lab(first)
    val b = lab(second)
    return sqrt((a[0] - b[0]).pow(2) + (a[1] - b[1]).pow(2) + (a[2] - b[2]).pow(2))
}

internal fun assignCourseColors(courses: List<CourseItem>): Map<String, Color> {
    if (courses.isEmpty()) return emptyMap()
    val named = courses.map { cleanCourseName(it.name) to it }
    val neighbors = mutableMapOf<String, MutableSet<String>>()
    for (i in named.indices) {
        val (nameA, a) = named[i]
        neighbors.getOrPut(nameA) { mutableSetOf() }
        for (j in i + 1 until named.size) {
            val (nameB, b) = named[j]
            if (nameA == nameB) continue
            val sameDayAdjacent = a.dayOfWeek == b.dayOfWeek &&
                a.endPeriod + 1 >= b.startPeriod && b.endPeriod + 1 >= a.startPeriod
            val sideBySide = abs(a.dayOfWeek - b.dayOfWeek) == 1 &&
                a.startPeriod <= b.endPeriod && b.startPeriod <= a.endPeriod
            if (sameDayAdjacent || sideBySide) {
                neighbors.getOrPut(nameA) { mutableSetOf() }.add(nameB)
                neighbors.getOrPut(nameB) { mutableSetOf() }.add(nameA)
            }
        }
    }
    val orderedNames = named
        .sortedWith(compareBy<Pair<String, CourseItem>> { it.second.dayOfWeek }.thenBy { it.second.startPeriod }.thenBy { it.first })
        .map { it.first }
        .distinct()
    val assigned = mutableMapOf<String, Int>()
    val usageCounts = IntArray(courseSeeds.size)
    for (name in orderedNames) {
        val neighborColors = neighbors[name].orEmpty().mapNotNull { assigned[it] }
        val preferredIdx = seedIndex(name)
        var bestIdx = preferredIdx
        var bestScore = Double.NEGATIVE_INFINITY
        for (offset in courseSeeds.indices) {
            val idx = (preferredIdx + offset) % courseSeeds.size
            val minDist = if (neighborColors.isEmpty()) {
                1.0
            } else {
                neighborColors.minOf { courseDistances[idx][it] }
            }
            val score = minDist * 100.0 - usageCounts[idx] * 6.0 - offset * 0.01
            if (score > bestScore) {
                bestScore = score
                bestIdx = idx
            }
        }
        assigned[name] = bestIdx
        usageCounts[bestIdx]++
    }
    return assigned.mapValues { courseSeeds[it.value] }
}

internal fun currentTimePeriodPosition(now: LocalTime, date: LocalDate, periodCount: Int): Float? {
    val seconds = now.toSecondOfDay()
    for (period in 1..periodCount.coerceAtMost(PeriodSchedule.periodCount)) {
        val (start, end) = PeriodSchedule.timesFor(period, date) ?: continue
        if (now < start) return if (period == 1) null else (period - 1).toFloat()
        if (now <= end) {
            return (period - 1) + (seconds - start.toSecondOfDay()).toFloat() /
                (end.toSecondOfDay() - start.toSecondOfDay()).coerceAtLeast(1)
        }
    }
    return null
}

@Composable
private fun currentCampusTime(): State<LocalTime> {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    return produceState(remember { LocalTime.now(CampusZone) }, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                val instant = System.currentTimeMillis()
                value = Instant.ofEpochMilli(instant).atZone(CampusZone).toLocalTime().withSecond(0).withNano(0)
                delay(60_000L - instant % 60_000L)
            }
        }
    }
}

// Follow the parser's accepted bound. Times for later periods are not in the local bell table.
internal const val lastEamsPeriod = 20
internal fun CourseItem.hasPeriods() = dayOfWeek in 1..7 && startPeriod in 1..lastEamsPeriod &&
    endPeriod in startPeriod..lastEamsPeriod

internal fun CourseItem.hasBellTimes() = hasPeriods() && endPeriod <= PeriodSchedule.periodCount

internal fun CourseItem.overlaps(other: CourseItem): Boolean =
    other != this && dayOfWeek == other.dayOfWeek && startPeriod <= other.endPeriod && endPeriod >= other.startPeriod

// Separate from the serialized edit key. Include the room for parallel sections with the same id.
internal fun CourseItem.rowKey(): String = "$id/$dayOfWeek/$startPeriod/$endPeriod/${room.hashCode()}/${name.hashCode()}/${weeks.hashCode()}/${teacher.hashCode()}"

@Serializable
internal data class ScheduleEdits(
    val custom: List<CourseItem> = emptyList(),
    val overrides: Map<String, CourseItem> = emptyMap(),
)

internal fun CourseItem.slotKey(): String = Json.encodeToString(
    listOf(id, dayOfWeek.toString(), startPeriod.toString(), endPeriod.toString(), room, weeks.sorted().joinToString(",")),
)

private fun CourseItem.motionKey(weekView: Boolean) =
    "schedule_${if (weekView) "grid" else "day"}_${rowKey()}"

private fun readScheduleEdits(raw: String): ScheduleEdits = runCatching {
    if (raw.trimStart().startsWith("[")) ScheduleEdits(custom = Json.decodeFromString<List<CourseItem>>(raw))
    else Json.decodeFromString<ScheduleEdits>(raw)
}.getOrDefault(ScheduleEdits())

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun ScheduleScreen(
    data: CampusData<CourseItem>,
    username: String,
    today: LocalDate,
    termStart: LocalDate?,
    currentWeek: Int?,
    busy: Boolean,
    bottomPadding: Dp,
    onLogin: () -> Unit,
    onRefresh: () -> Unit,
    onBack: (() -> Unit)? = null,
    onLocateRoom: ((String) -> Unit)? = null,
    navigation: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val context = LocalContext.current
    val haptics = rememberNativeHaptics()
    val storage = remember(context) { SchoolLocalStorage.from(context) }
    val owner = storage?.owner?.collectAsState()?.value?.takeIf { it.username == username }
    var edits by remember(owner) {
        mutableStateOf(storage?.readSchedule(owner)?.let(::readScheduleEdits) ?: ScheduleEdits())
    }
    var courseNotes by remember(owner) {
        mutableStateOf(CourseNotesCodec.readAll(storage, owner))
    }
    var edit by remember(username, owner) { mutableStateOf<CourseItem?>(null) }
    var originalEdit by remember(username, owner) { mutableStateOf<CourseItem?>(null) }
    var chooseCalendarCourse by remember(username, owner) { mutableStateOf(false) }
    var showCalendarSyncSheet by remember(username, owner) { mutableStateOf(false) }
    var showAlarmSheet by remember(username, owner) { mutableStateOf(false) }
    var showCommonFreeSheet by remember(username, owner) { mutableStateOf(false) }
    var weeksOpen by rememberSaveable { mutableStateOf(false) }
    val schedulePrefs = remember(context) { context.getSharedPreferences("haust_schedule_ui_v1", Context.MODE_PRIVATE) }
    var weekView by rememberSaveable { mutableStateOf(schedulePrefs.getBoolean("week_view", true)) }
    var followCurrentWeek by rememberSaveable(username) { mutableStateOf(true) }
    var selectedDay by rememberSaveable(username) { mutableStateOf<Int?>(null) }
    var forceSevenDays by rememberSaveable {
        mutableStateOf(
            when (schedulePrefs.getInt("week_days_pref", 0)) {
                5 -> false
                7 -> true
                else -> null
            },
        )
    }
    var detail by remember(username, owner) { mutableStateOf<CourseItem?>(null) }
    var draggingCourse by remember { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }
    var refreshBeforeFetchedAt by remember { mutableStateOf<Long?>(null) }
    var catRefreshOutcome by remember { mutableStateOf(CatRefreshOutcome.IDLE) }
    var prevBusy by remember { mutableStateOf(busy) }
    LaunchedEffect(busy, data.fetchedAt, data.trust) {
        if (busy && !prevBusy) {
            refreshBeforeFetchedAt = data.fetchedAt
            catRefreshOutcome = CatRefreshOutcome.REFRESHING
        } else if (!busy && prevBusy) {
            val fresh = data.fetchedAt != null && data.fetchedAt != refreshBeforeFetchedAt
            val trusted = data.trust == DataTrustLevel.TRUSTED_LIVE || data.trust == DataTrustLevel.TRUSTED_EMPTY
            catRefreshOutcome = when {
                data.trust == DataTrustLevel.AUTH_EXPIRED || data.trust == DataTrustLevel.NETWORK_OR_PARSE_ERROR -> CatRefreshOutcome.FAILURE
                trusted && fresh -> CatRefreshOutcome.SUCCESS
                else -> CatRefreshOutcome.NEUTRAL_DONE
            }
            if (catRefreshOutcome == CatRefreshOutcome.FAILURE) {
                KxmCatFeedbackBus.emit(KxmCatFeedbackEvent("schedule_err:${System.currentTimeMillis()}", KxmCatReaction.FAILURE_DROOP))
            }
        }
        prevBusy = busy
    }

    val referenceWeek = (currentWeek ?: 1).coerceIn(1, 20)
    val weekScope = rememberCoroutineScope()
    val weekPager = key(username) { rememberPagerState(initialPage = referenceWeek - 1) { 20 } }
    var weekNavigation by remember(weekPager) { mutableStateOf<Job?>(null) }
    var currentWeekPulse by remember(weekPager) { mutableStateOf(0) }
    var weekGridMounted by remember(weekPager) { mutableStateOf(false) }
    val latestReferenceWeek by rememberUpdatedState(referenceWeek)
    val latestCalendarWeekView by rememberUpdatedState(weekView)
    val latestFollowCurrentWeek by rememberUpdatedState(followCurrentWeek)
    val week = weekPager.currentPage + 1
    LaunchedEffect(referenceWeek, weekPager) {
        if (latestFollowCurrentWeek && weekPager.currentPage != referenceWeek - 1) {
            weekNavigation?.cancel()
            weekPager.requestScrollToPage(referenceWeek - 1)
        }
    }
    LaunchedEffect(weekPager) {
        snapshotFlow { weekPager.settledPage }.drop(1).collect { page ->
            followCurrentWeek = page + 1 == latestReferenceWeek
        }
    }
    val reducedMotion = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    fun showWeek(target: Int, resetDay: Boolean = false) {
        val page = target.coerceIn(1, 20) - 1
        weekNavigation?.cancel()
        followCurrentWeek = page == referenceWeek - 1
        if (resetDay) selectedDay = null
        weeksOpen = false
        val canAnimateWeek = latestCalendarWeekView && weekGridMounted &&
            weekPager.layoutInfo.visiblePagesInfo.isNotEmpty() && !reducedMotion
        weekNavigation = if (canAnimateWeek) {
            weekScope.launch {
                weekPager.animateScrollToPage(page, animationSpec = SleepDownMotionSpecs.spatialSpring)
                if (resetDay) currentWeekPulse++
            }
        } else {
            // The week grid is absent in day view, on an empty account, or outside the lazy list viewport.
            // Update its selected page without waiting for a pager layout.
            weekPager.requestScrollToPage(page)
            null
        }
    }
    val day = selectedDay ?: today.dayOfWeek.value
    val isCurrentWeek = week == referenceWeek
    val calendarStart = termStart ?: today.minusDays((today.dayOfWeek.value - 1).toLong())
        .minusWeeks((referenceWeek - 1).toLong())
    val weekMonday = today.weekDate(calendarStart, week, 1)
    val weekSunday = today.weekDate(calendarStart, week, 7)
    val headerSubtitle = "${weekMonday.format(shortDayFmt)} – ${weekSunday.format(shortDayFmt)}"

    val originals = remember(data.items, edits) {
        data.items.associateBy { edits.overrides[it.slotKey()] ?: it }
    }
    val allCourses = remember(username, originals, edits.custom) {
        if (username.isBlank()) emptyList() else (originals.keys + edits.custom).toList()
    }
    val weekCourses = remember(allCourses, week) { allCourses.filter { week in it.weeks } }
    val hasWeekendCourses = remember(weekCourses) { weekCourses.any { it.dayOfWeek in 6..7 } }
    val showSevenDays = forceSevenDays ?: hasWeekendCourses
    val dayCount = if (showSevenDays) 7 else 5
    val (scheduled, unscheduled) = remember(weekCourses) {
        val (regular, other) = weekCourses.partition(CourseItem::hasPeriods)
        regular.sortedWith(compareBy(CourseItem::dayOfWeek, CourseItem::startPeriod)) to other
    }
    val timetableCourses = remember(scheduled, dayCount) { scheduled.filter { it.dayOfWeek <= dayCount } }
    val coursesByWeek = remember(allCourses) {
        allCourses.flatMap { course -> course.weeks.map { it to course } }
            .groupBy({ it.first }, { it.second })
    }
    val dayCourses = remember(scheduled, day) { scheduled.filter { it.dayOfWeek == day } }
    val calendarCourses = remember(weekView, timetableCourses, dayCourses) {
        (if (weekView) timetableCourses else dayCourses).filter(CourseItem::hasBellTimes)
    }
    val dayListState = rememberLazyListState()
    val weekListState = rememberLazyListState()
    // A local override keeps its original identity while the scheduled coordinates change.
    val placementKey: (CourseItem) -> String = remember(originals) {
        { course -> originals[course]?.rowKey() ?: course.id.ifBlank { course.rowKey() } }
    }
    val alarmCourses = remember(scheduled) { scheduled.filter(CourseItem::hasBellTimes) }
    val exportCourses = remember(allCourses) { allCourses.filter(CourseItem::hasBellTimes) }
    val courseColors = remember(allCourses) { assignCourseColors(allCourses) }
    val nowTime by currentCampusTime()
    val selectedDate = today.weekDate(calendarStart, week, day)
    val displayDate = when {
        !weekView -> selectedDate
        today in weekMonday..weekSunday -> today
        else -> weekMonday
    }
    val nextCourse = remember(selectedDate, today, dayCourses, nowTime, weekView) {
        if (weekView || selectedDate != today) null
        else dayCourses.firstOrNull { PeriodSchedule.timesFor(it.startPeriod, selectedDate)?.first?.isAfter(nowTime) == true }
    }
    val loggedIn = username.isNotBlank()
    val hasScheduleContent = loggedIn && (data.hasSnapshot || edits.custom.isNotEmpty())

    fun editLocally(next: ScheduleEdits): Boolean {
        if (storage?.writeSchedule(owner, Json.encodeToString(next)) != true) return false
        haptics.perform(HapticKind.CONFIRM)
        edits = next
        edit = null
        originalEdit = null
        return true
    }

    fun syncToCalendar(course: CourseItem) {
        haptics.perform(HapticKind.CONFIRM)
        openSystemCalendar(context, course, today.weekDate(calendarStart, week, course.dayOfWeek))
    }

    val selectedKey = remember(detail, weekView) { detail?.motionKey(weekView) }
    val activeHeaderListState = if (weekView) weekListState else dayListState
    val headerCollapse = rememberLazyListCollapseProgress(activeHeaderListState)
    SharedDetailLayout(
        target = selectedKey,
        backTarget = null,
        depth = { if (it == null) 0 else 1 },
        onBack = { detail = null },
    ) { detailTransition ->
        Box(modifier = Modifier.fillMaxSize()) {
    LiquidDetailScaffold(
        title = "课表",
        subtitle = headerSubtitle,
        onBack = onBack,
        scrollCollapseProgress = { headerCollapse.value },
        actions = {
            LiquidCircleButton(
                onClick = {
                    when {
                        !loggedIn -> onLogin()
                        owner != null -> edit = newScheduleEvent(day, week)
                    }
                },
                size = 42.dp,
                contentDescription = "添加日程",
            ) {
                Icon(
                    Icons.Rounded.Add,
                    contentDescription = null,
                    tint = iris.ink,
                    modifier = Modifier.align(Alignment.Center).size(20.dp),
                )
            }
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = busy || (!showSevenDays && hasWeekendCourses),
                items = listOf(
                    LiquidMorphMenuItem(
                        label = "添加个人日程",
                        icon = Icons.Rounded.Add,
                        onClick = {
                            when {
                                !loggedIn -> onLogin()
                                owner != null -> edit = newScheduleEvent(day, week)
                            }
                        },
                    ),
                    LiquidMorphMenuItem(
                        label = "拼课表 · 查共同空闲",
                        icon = Icons.Outlined.Groups,
                        onClick = { showCommonFreeSheet = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "同步日历 / 导出 .ics",
                        icon = Icons.Outlined.Event,
                        onClick = { showCalendarSyncSheet = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "课表闹钟",
                        icon = Icons.Outlined.Alarm,
                        onClick = { showAlarmSheet = true },
                    ),
                    LiquidMorphMenuItem(
                        label = if (showSevenDays) "切换为 5 天视图" else "切换为 7 天视图",
                        icon = Icons.Outlined.CalendarViewWeek,
                        badge = if (showSevenDays) "7天" else "5天",
                        dividerBefore = true,
                        onClick = {
                            val next = !showSevenDays
                            forceSevenDays = next
                            schedulePrefs.edit().putInt("week_days_pref", if (next) 7 else 5).apply()
                        },
                    ),
                    LiquidMorphMenuItem(
                        label = if (!loggedIn) "登录教务同步课表" else "刷新教务课表",
                        icon = Icons.Outlined.Refresh,
                        badge = if (busy) "同步中" else null,
                        enabled = !busy,
                        onClick = { if (!loggedIn) onLogin() else onRefresh() },
                    ),
                ),
            )
        },
        headerExtra = navigation,
    ) { insets ->
        CatPullToRefreshContainer(
            refreshing = busy,
            enabled = loggedIn && !busy && !draggingCourse,
            outcome = catRefreshOutcome,
            indicatorTopPadding = insets.calculateTopPadding() + 4.dp,
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
        AnimatedContent(
            targetState = weekView,
            label = "Schedule day or week",
            transitionSpec = {
                val duration = if (reducedMotion) 0 else MotionDurations.Layout
                fadeIn(tween(duration)) togetherWith fadeOut(tween(duration))
            },
        ) { showWeekGrid ->
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                state = if (showWeekGrid) weekListState else dayListState,
                contentPadding = PaddingValues(
                    start = 12.dp,
                    top = insets.calculateTopPadding() + 8.dp,
                    end = 12.dp,
                    bottom = bottomPadding + 16.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(key = "controls", contentType = "controls") {
                    Column(verticalArrangement = Arrangement.spacedBy(if (busy && hasScheduleContent) 6.dp else 0.dp)) {
                        IrisRefreshStatusBar(
                            if (busy && hasScheduleContent) IrisRefreshStatus.Syncing else IrisRefreshStatus.Hidden,
                            noticeColor = iris.hueRose,
                        )
                        ScheduleControlCard(
                            week = week,
                            referenceWeek = referenceWeek,
                            isCurrentWeek = isCurrentWeek,
                            weeksOpen = weeksOpen,
                            weekView = showWeekGrid,
                            showSevenDays = showSevenDays,
                            hasWeekendCourses = hasWeekendCourses,
                            onToggleWeeks = { weeksOpen = !weeksOpen },
                            onSelectWeek = { target ->
                                haptics.perform(HapticKind.TICK)
                                showWeek(target)
                            },
                            onResetWeek = {
                                haptics.perform(HapticKind.TICK)
                                showWeek(referenceWeek, resetDay = true)
                            },
                            onToggleSevenDays = {
                                haptics.perform(HapticKind.CLICK)
                                val next = !showSevenDays
                                forceSevenDays = next
                                schedulePrefs.edit().putInt("week_days_pref", if (next) 7 else 5).apply()
                            },
                            onSelectView = { isWeek ->
                                haptics.perform(HapticKind.CLICK)
                                weekView = isWeek
                                schedulePrefs.edit().putBoolean("week_view", isWeek).apply()
                            },
                        )
                    }
                }

                if (!showWeekGrid) {
                    item(key = "days", contentType = "days") {
                        DaySelectorRow(
                            week = week,
                            selectedDay = day,
                            today = today,
                            calendarStart = calendarStart,
                            scheduled = scheduled,
                            onSelectDay = { selectedDay = it },
                        )
                    }

                    item(key = "date", contentType = "date") {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${selectedDate.monthValue}月${selectedDate.dayOfMonth}日 ${fullWeekdays[day - 1]}",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = iris.ink,
                            )
                            if (dayCourses.isNotEmpty()) {
                                Text(
                                    text = "${dayCourses.size} 门课程",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = iris.grey,
                                )
                            }
                        }
                    }

                }

                when {
                    !loggedIn -> item(key = "login", contentType = "state") {
                        IrisRetryCard("登录后查看课表", onLogin, detail = "同步教务课程，也能自行调课。", action = "登录教务", icon = Icons.Outlined.Event)
                    }
                    !hasScheduleContent && busy -> item(key = "loading", contentType = "state") {
                        IrisLoadingState("正在同步课表…")
                    }
                    data.trust != DataTrustLevel.TRUSTED_LIVE && data.trust != DataTrustLevel.TRUSTED_EMPTY ->
                        item(key = "status", contentType = "state") { DataStatus(data, true, busy, onLogin, onRefresh) }
                }

                if (!showWeekGrid) {
                    if (hasScheduleContent && dayCourses.isEmpty()) {
                        item(key = "day-empty", contentType = "state") {
                            IrisEmptyState("${fullWeekdays[day - 1]}没有固定课程", icon = Icons.Outlined.Event)
                        }
                    } else {
                        val isSelectedToday = selectedDate == today
                        items(dayCourses, key = placementKey, contentType = { "day-course" }) { course ->
                            val name = remember(course.name) { cleanCourseName(course.name) }
                            val seed = courseColors[name] ?: courseSeeds[seedIndex(name)]
                            val startClock = PeriodSchedule.timesFor(course.startPeriod, selectedDate)?.first
                            val endClock = PeriodSchedule.timesFor(course.endPeriod, selectedDate)?.second
                            val isLive = isSelectedToday && startClock != null && endClock != null &&
                                !nowTime.isBefore(startClock) && nowTime.isBefore(endClock)
                            val isEnded = selectedDate < today || (isSelectedToday && endClock != null && nowTime >= endClock)
                            val isNext = !isLive && course == nextCourse
                            val overlapCount = remember(dayCourses, course) { dayCourses.count(course::overlaps) }

                            CourseRowSource(
                                this@SharedDetailLayout, detailTransition, course, false, dayCardShape,
                                Modifier.animateItem(placementSpec = SleepDownMotionSpecs.spatialIntOffsetSpring),
                            ) { shared ->
                                DayCourseCard(
                                    modifier = Modifier.fillMaxWidth().modeCourseBounds(this@SharedDetailLayout, this@AnimatedContent, course)
                                        .then(shared),
                                    course = course,
                                    cleanName = name,
                                    seedColor = seed,
                                    startText = startClock?.toString() ?: "第${course.startPeriod}节",
                                    endText = endClock?.toString() ?: "第${course.endPeriod}节",
                                    isLive = isLive,
                                    isNext = isNext,
                                    isEnded = isEnded,
                                    overlapCount = overlapCount,
                                    dark = dark,
                                    onClick = { detail = course },
                                )
                            }
                        }
                    }
                } else if (hasScheduleContent) {
                    item(key = "grid", contentType = "grid") {
                        DisposableEffect(weekPager) {
                            weekGridMounted = true
                            onDispose { weekGridMounted = false }
                        }
                        HorizontalPager(
                            state = weekPager,
                            modifier = Modifier.fillMaxWidth().testTag("schedule-week-pager"),
                            verticalAlignment = Alignment.Top,
                            userScrollEnabled = detailTransition.currentState == null &&
                                detailTransition.targetState == null && detail == null && !draggingCourse,
                            key = { it + 1 },
                        ) { index ->
                            val pageWeek = index + 1
                            val all = coursesByWeek[pageWeek].orEmpty()
                            val regular = remember(all) { all.filter(CourseItem::hasPeriods) }
                            val days = if (forceSevenDays ?: all.any { it.dayOfWeek in 6..7 }) 7 else 5
                            val visible = remember(regular, days) { regular.filter { it.dayOfWeek <= days } }
                            if (visible.isEmpty()) {
                                if (regular.isEmpty()) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        IrisEmptyState("这一周没有固定课程", icon = Icons.Outlined.Event)
                                        if (loggedIn && owner != null) {
                                            LiquidButton(
                                                text = "快捷添加课程 / 个人日程",
                                                leadingIcon = Icons.Rounded.Add,
                                                primary = false,
                                                onClick = {
                                                    edit = newScheduleEvent(day, pageWeek, 1, 2)
                                                    originalEdit = null
                                                },
                                            )
                                        }
                                    }
                                } else {
                                    IrisRetryCard("课程安排在周末", {
                                        forceSevenDays = true
                                        schedulePrefs.edit().putInt("week_days_pref", 7).apply()
                                    }, action = "显示 7 天", icon = Icons.Outlined.CalendarViewWeek)
                                }
                            } else {
                                val active = index == weekPager.currentPage
                                WeekTimetableCard(
                                    nowTime = nowTime,
                                    courses = visible,
                                    courseColors = courseColors,
                                    today = today,
                                    termStart = calendarStart,
                                    week = pageWeek,
                                    dayCount = days,
                                    modeVisibility = if (active) this@AnimatedContent else null,
                                    placementKey = placementKey,
                                    morphDay = day,
                                    todayPulse = if (active && pageWeek == referenceWeek) currentWeekPulse else 0,
                                    notedCourseNames = courseNotes.keys,
                                    sharedTransitionScope = if (active) this@SharedDetailLayout else null,
                                    detailTransition = if (active) detailTransition else null,
                                    canEdit = loggedIn && owner != null,
                                    onDragActiveChange = { draggingCourse = it },
                                    onEmptySlotTap = { slot ->
                                        edit = newScheduleEvent(slot.dayOfWeek, pageWeek, slot.startPeriod, slot.endPeriod)
                                        originalEdit = null
                                    },
                                    onMoveCourse = { course, target ->
                                        val previous = edits
                                        val next = applyCourseReschedule(edits, originals, course, target)
                                        if (editLocally(next)) {
                                            val dayName = shortWeekdays.getOrElse(target.dayOfWeek - 1) { "" }
                                            KxmCatFeedbackBus.emit(
                                                KxmCatFeedbackEvent(
                                                    "schedule_move:${course.id}:${System.currentTimeMillis()}",
                                                    KxmCatReaction.SUCCESS_NOD,
                                                ),
                                            )
                                            weekScope.launch {
                                                snackbarHostState.currentSnackbarData?.dismiss()
                                                val res = snackbarHostState.showSnackbar(
                                                    message = "已将《${cleanCourseName(course.name)}》调至 周$dayName 第${target.startPeriod}–${target.endPeriod}节",
                                                    actionLabel = "撤销",
                                                    duration = SnackbarDuration.Short,
                                                )
                                                if (res == SnackbarResult.ActionPerformed) {
                                                    editLocally(previous)
                                                }
                                            }
                                        }
                                    },
                                    onCourse = {
                                        if (!weekPager.isScrollInProgress && active) detail = it
                                    },
                                )
                            }
                        }
                    }
                }

                if (unscheduled.isNotEmpty()) {
                    item(key = "other-title", contentType = "heading") {
                        Text(
                            text = "本周实践 / 无固定节次实验",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                    }
                    items(unscheduled, key = CourseItem::rowKey, contentType = { "other-course" }) { course ->
                        CourseRowSource(this@SharedDetailLayout, detailTransition, course, showWeekGrid, courseShape) { shared ->
                            IrisCard(Modifier.fillMaxWidth().then(shared), shape = courseShape, onClick = { detail = course }) {
                                Text(
                                    text = cleanCourseName(course.name),
                                    modifier = Modifier.padding(14.dp),
                                    style = MaterialTheme.typography.titleSmall,
                                    color = iris.ink,
                                )
                            }
                        }
                    }
                }

                if (hasScheduleContent) item(key = "hours", contentType = "hours") {
                    Text(
                        text = if (showWeekGrid && bellTableFooterLabel(weekMonday) != bellTableFooterLabel(weekSunday)) {
                            "本周切换作息，时间轴按${if (displayDate == today) "今天" else "周一"}显示。点击课程查看当日时间。"
                        } else {
                            "${bellTableFooterLabel(displayDate)} · 作息时间仅供参考"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = iris.grey,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 6.dp),
                    )
                }
            }
        }
        }
    }

    SnackbarHost(
        hostState = snackbarHostState,
        modifier = Modifier
            .align(Alignment.BottomCenter)
            .padding(bottom = bottomPadding + 12.dp),
    )

    if (showCommonFreeSheet) {
        CommonFreeTimeSheet(
            courses = allCourses,
            week = week,
            includeWeekendDefault = showSevenDays,
            onDismiss = { showCommonFreeSheet = false },
        )
    }

    if (showCalendarSyncSheet) {
        ScheduleCalendarSyncSheet(
            canSyncCalendar = calendarCourses.isNotEmpty(),
            canExportIcs = exportCourses.isNotEmpty(),
            onDismiss = { showCalendarSyncSheet = false },
            onSyncCalendar = {
                showCalendarSyncSheet = false
                val onlyCourse = calendarCourses.singleOrNull()
                if (onlyCourse != null) syncToCalendar(onlyCourse) else chooseCalendarCourse = true
            },
            onExportIcs = {
                showCalendarSyncSheet = false
                ScheduleIcsExporter.exportAndShare(context, exportCourses, calendarStart)
            },
        )
    }

    if (showAlarmSheet) {
        ScheduleAlarmHelperSheet(
            courses = alarmCourses,
            week = week,
            today = today,
            nowTime = nowTime,
            calendarStart = calendarStart,
            onDismiss = { showAlarmSheet = false },
            onSetAlarm = { course, date ->
                haptics.perform(HapticKind.CONFIRM)
                showAlarmSheet = false
                openSystemCourseAlarm(context, course, date)
            },
        )
    }

    val activeDetail = detail
    var lastDetail by remember(username, owner) { mutableStateOf(activeDetail) }
    if (activeDetail != null) lastDetail = activeDetail
    val renderedDetail = activeDetail ?: lastDetail
    val renderedDetailKey = remember(renderedDetail, weekView) { renderedDetail?.motionKey(weekView) }
    val motion = LocalDetailMotion.current
    detailTransition.AnimatedVisibility(
        visible = { it != null },
        enter = motion.pageEnter,
        exit = motion.pageExit,
        modifier = Modifier.fillMaxSize(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.42f))
                .clickable(onClick = { detail = null }),
            contentAlignment = Alignment.BottomCenter,
        ) {
            if (renderedDetail != null) {
                val detailSharedMod = if (renderedDetailKey != null) {
                    Modifier.sharedDetailBounds(this@SharedDetailLayout, this@AnimatedVisibility, renderedDetailKey, clipShape = CouiShape(28.dp, 2.5f))
                } else Modifier

                Box(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 12.dp)) {
                    IrisCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .then(detailSharedMod)
                            .clickable(enabled = true, onClick = {}),
                        shape = CouiShape(28.dp, 2.5f),
                    ) {
                        Crossfade(renderedDetail, animationSpec = tween(160), label = "CourseConflict") { course ->
                            val conflicts = scheduled.filter { other ->
                                other != course && course.startPeriod > 0 && other.dayOfWeek == course.dayOfWeek &&
                                    other.startPeriod <= course.endPeriod && other.endPeriod >= course.startPeriod
                            }
                            val detailCourse = course.copy(
                                teacher = sanitizeTeacherText(course.teacher).ifBlank { "未标注" },
                                weeksText = formatWeeksRange(course.weeks, course.weeksText),
                            )
                            val date = today.weekDate(calendarStart, week, course.dayOfWeek)
                            val start = PeriodSchedule.timesFor(detailCourse.startPeriod, date)?.first
                            val end = PeriodSchedule.timesFor(detailCourse.endPeriod, date)?.second
                            val hasTime = start != null && end != null && end > start
                            val weekday = fullWeekdays.getOrNull(detailCourse.dayOfWeek - 1)?.let { " · $it" }.orEmpty()
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .verticalScroll(rememberScrollState())
                                    .padding(horizontal = 20.dp, vertical = 18.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.CenterHorizontally)
                                        .size(width = 36.dp, height = 4.dp)
                                        .clip(CircleShape)
                                        .background(iris.hairline),
                                )
                                val kind = when {
                                    detailCourse.isExperiment -> "实验课"
                                    course !in originals -> "自定义日程"
                                    else -> "课程详情"
                                }
                                Text("$kind · 第 $week 周$weekday", style = MaterialTheme.typography.labelLarge, color = iris.iris)
                                Text(
                                    text = cleanCourseName(detailCourse.name),
                                    style = MaterialTheme.typography.headlineSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                )
                                ScheduleDetailInfoRow(
                                    label = "上课时间",
                                    value = if (hasTime) "第 ${detailCourse.startPeriod}–${detailCourse.endPeriod} 节 · $start–$end" else "待定",
                                )
                                if (detailCourse.room.isNotBlank()) ScheduleDetailInfoRow("地点", detailCourse.room)
                                if (detailCourse.teacher.isNotBlank()) {
                                    ScheduleDetailInfoRow(if (course !in originals) "教师 / 备注" else "教师", detailCourse.teacher)
                                }
                                if (detailCourse.weeksText.isNotBlank()) ScheduleDetailInfoRow("周次", detailCourse.weeksText)
                                val noteKey = CourseNotesCodec.noteKey(detailCourse.name)
                                val savedNote = courseNotes[noteKey].orEmpty()
                                var noteDraft by remember(noteKey, savedNote) { mutableStateOf(savedNote) }
                                var editingNote by remember(noteKey) { mutableStateOf(false) }
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(iris.ground)
                                        .padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(Icons.Outlined.EditNote, null, tint = iris.iris, modifier = Modifier.size(16.dp))
                                            Text(
                                                text = "单科课程笔记（本机私有）",
                                                style = MaterialTheme.typography.labelLarge,
                                                fontWeight = FontWeight.SemiBold,
                                                color = iris.ink,
                                            )
                                        }
                                        if (!editingNote && owner != null) {
                                            Text(
                                                text = if (savedNote.isBlank()) "添加笔记" else "编辑",
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.Bold,
                                                color = iris.iris,
                                                modifier = Modifier
                                                    .clip(CircleShape)
                                                    .clickable { editingNote = true }
                                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                                            )
                                        }
                                    }
                                    if (editingNote) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(iris.card)
                                                .border(0.75.dp, iris.hairline, RoundedCornerShape(10.dp))
                                                .padding(10.dp),
                                        ) {
                                            BasicTextField(
                                                value = noteDraft,
                                                onValueChange = { noteDraft = it.take(500) },
                                                textStyle = MaterialTheme.typography.bodySmall.copy(color = iris.ink, lineHeight = 19.sp),
                                                cursorBrush = SolidColor(iris.iris),
                                                modifier = Modifier.fillMaxWidth(),
                                                decorationBox = { inner ->
                                                    if (noteDraft.isEmpty()) {
                                                        Text(
                                                            "记录老师点名规律、平时分占比、QQ 群号或考试重点…",
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = iris.grey,
                                                        )
                                                    }
                                                    inner()
                                                },
                                            )
                                        }
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            LiquidButton(
                                                text = "取消",
                                                onClick = { noteDraft = savedNote; editingNote = false },
                                                primary = false,
                                                height = 34.dp,
                                                modifier = Modifier.weight(1f),
                                            )
                                            LiquidButton(
                                                text = "保存笔记",
                                                onClick = {
                                                    val updated = if (noteDraft.isBlank()) {
                                                        courseNotes - noteKey
                                                    } else {
                                                        courseNotes + (noteKey to noteDraft.trim())
                                                    }
                                                    if (CourseNotesCodec.writeAll(storage, owner, updated)) {
                                                        courseNotes = updated
                                                        editingNote = false
                                                        haptics.perform(HapticKind.CONFIRM)
                                                    }
                                                },
                                                height = 34.dp,
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                    } else {
                                        Text(
                                            text = savedNote.ifBlank {
                                                if (owner != null) "暂无笔记 · 点击右上角记录老师要求、QQ 群或重点"
                                                else "登录教务后可为本课程添加私有笔记"
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (savedNote.isBlank()) iris.grey else iris.body,
                                            lineHeight = 19.sp,
                                        )
                                    }
                                }
                                if (conflicts.isNotEmpty()) {
                                    Text("同一时段还有 ${conflicts.size} 门课", style = MaterialTheme.typography.labelLarge, color = iris.hueRose)
                                    conflicts.forEach { conflict ->
                                        LiquidButton(
                                            cleanCourseName(conflict.name),
                                            {
                                                haptics.perform(HapticKind.CLICK)
                                                detail = conflict
                                            },
                                            Modifier.fillMaxWidth(),
                                            primary = false,
                                        )
                                    }
                                }
                                onLocateRoom?.takeIf { detailCourse.room.isNotBlank() }?.let { locate ->
                                    LiquidButton("定位楼栋", { detail = null; locate(detailCourse.room) }, Modifier.fillMaxWidth())
                                }
                                if (hasTime) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        LiquidButton(
                                            "设为系统闹钟",
                                            {
                                                haptics.perform(HapticKind.CONFIRM)
                                                openSystemCourseAlarm(context, detailCourse, date)
                                            },
                                            Modifier.weight(1f),
                                            primary = false,
                                            contentPadding = PaddingValues(horizontal = 8.dp),
                                        )
                                        LiquidButton(
                                            "同步日历",
                                            { syncToCalendar(detailCourse) },
                                            Modifier.weight(1f),
                                            primary = false,
                                            contentPadding = PaddingValues(horizontal = 8.dp),
                                        )
                                    }
                                }
                                if (owner != null && !course.isExperiment && course in scheduled) {
                                    LiquidButton(
                                        if (course !in originals) "编辑自定义日程" else "编辑 / 调课",
                                        {
                                            haptics.perform(HapticKind.CLICK)
                                            detail = null
                                            originalEdit = originals[course]
                                            edit = course
                                        },
                                        Modifier.fillMaxWidth(),
                                        primary = false,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    }

    if (chooseCalendarCourse) {
        ScheduleCalendarPicker(
            courses = calendarCourses,
            onDismiss = { chooseCalendarCourse = false },
            onSelect = {
                chooseCalendarCourse = false
                syncToCalendar(it)
            },
        )
    }

    edit?.let { course ->
        val originalKey = originalEdit?.slotKey()
        val exists = edits.custom.any { it.id == course.id }
        ScheduleEventSheet(
            course = course,
            existing = exists,
            official = originalKey != null,
            overridden = originalKey != null && originalKey in edits.overrides,
            week = week,
            dateForDay = { today.weekDate(calendarStart, week, it) },
            onDismiss = { edit = null; originalEdit = null },
            onSave = { edited ->
                val next = when {
                    originalKey != null -> edits.copy(overrides = edits.overrides + (originalKey to edited))
                    exists -> edits.copy(custom = edits.custom.map { if (it.id == edited.id) edited else it })
                    else -> edits.copy(custom = edits.custom + edited)
                }
                editLocally(next)
            },
            onDelete = {
                val previous = edits
                val next = if (originalKey != null) previous.copy(overrides = previous.overrides - originalKey)
                else previous.copy(custom = previous.custom.filterNot { it.id == course.id })
                val saved = editLocally(next)
                if (saved) {
                    weekScope.launch {
                        snackbarHostState.currentSnackbarData?.dismiss()
                        val result = snackbarHostState.showSnackbar(
                            message = if (originalKey == null) "已删除课程" else "已恢复原课表",
                            actionLabel = "撤销",
                            duration = SnackbarDuration.Short,
                        )
                        if (result == SnackbarResult.ActionPerformed && edits == next) editLocally(previous)
                    }
                }
                saved
            },
        )
    }
    }
}

@Composable
private fun ScheduleControlCard(
    week: Int,
    referenceWeek: Int,
    isCurrentWeek: Boolean,
    weeksOpen: Boolean,
    weekView: Boolean,
    showSevenDays: Boolean,
    hasWeekendCourses: Boolean,
    onToggleWeeks: () -> Unit,
    onSelectWeek: (Int) -> Unit,
    onResetWeek: () -> Unit,
    onToggleSevenDays: () -> Unit,
    onSelectView: (Boolean) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val chevronRotation by animateFloatAsState(
        targetValue = if (weeksOpen) 180f else 0f,
        label = "weekChevronRotation",
    )

    IrisCard(modifier = Modifier.fillMaxWidth(), shape = controlCardShape) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val scale = LocalDensity.current.fontScale.coerceAtLeast(1f)
                val twoLines = maxWidth < (225.dp + 89.dp * scale + if (isCurrentWeek) 0.dp else 68.dp * scale)
                val picker: @Composable () -> Unit = {
                    Row(
                        Modifier.background(iris.chip, CircleShape),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IrisIconAction({ onSelectWeek(week - 1) }, enabled = week > 1) {
                            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, "上一周",
                                tint = if (week > 1) iris.iris else iris.grey.copy(alpha = 0.45f))
                        }
                        Row(
                            Modifier.heightIn(min = 44.dp).irisPress(onToggleWeeks).padding(horizontal = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("第 $week 周", style = MaterialTheme.typography.labelLarge, color = iris.ink)
                            Icon(Icons.Rounded.KeyboardArrowDown, if (weeksOpen) "收起周次" else "展开周次",
                                Modifier.size(16.dp).rotate(chevronRotation), tint = iris.grey)
                        }
                        IrisIconAction({ onSelectWeek(week + 1) }, enabled = week < 20) {
                            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, "下一周",
                                tint = if (week < 20) iris.iris else iris.grey.copy(alpha = 0.45f))
                        }
                    }
                }
                val reset: @Composable () -> Unit = {
                    if (!isCurrentWeek) {
                        LiquidButton("回本周", onResetWeek, primary = false, height = 42.dp,
                            contentPadding = PaddingValues(horizontal = 10.dp))
                    } else if (twoLines) {
                        Text("本周", style = MaterialTheme.typography.labelLarge, color = iris.iris,
                            modifier = Modifier.padding(end = 12.dp))
                    }
                }
                val view: @Composable () -> Unit = {
                    LiquidSegmentedControl(
                        listOf("日", "周"), if (weekView) 1 else 0, { onSelectView(it == 1) },
                        Modifier.width(if (twoLines) 120.dp else 85.dp),
                    )
                }
                val days: @Composable () -> Unit = {
                    if (weekView) {
                        Box(
                            Modifier.heightIn(min = 44.dp).irisPress(onToggleSevenDays)
                                .padding(horizontal = 5.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(if (showSevenDays) "7 天" else "5 天",
                                style = MaterialTheme.typography.labelLarge, color = iris.iris)
                            if (!showSevenDays && hasWeekendCourses) {
                                Box(Modifier.align(Alignment.TopEnd).offset(4.dp, 6.dp)
                                    .size(6.dp).background(iris.hueRose, CircleShape))
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween) {
                        picker()
                        reset()
                        if (!twoLines) {
                            days()
                            view()
                        }
                    }
                    if (twoLines) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween) {
                            if (weekView) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                    days()
                                    Text(if (hasWeekendCourses && !showSevenDays) "周末有课" else "周视图",
                                        style = MaterialTheme.typography.labelSmall, color = iris.grey)
                                }
                            } else {
                                Text("按日查看", Modifier.padding(start = 6.dp),
                                    style = MaterialTheme.typography.labelMedium, color = iris.grey)
                            }
                            view()
                        }
                    }
                }
            }
            AnimatedVisibility(
                visible = weeksOpen,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    HorizontalDivider(
                        thickness = 0.5.dp,
                        color = iris.hairline,
                        modifier = Modifier.padding(bottom = 2.dp),
                    )
                    remember { (1..20).chunked(5) }.forEach { rowWeeks ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            rowWeeks.forEach { target ->
                                val isSelected = target == week
                                val isRealCurrent = target == referenceWeek
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .heightIn(min = 46.dp)
                                        .clip(weekCellShape)
                                        .background(
                                            if (isSelected) iris.irisTint
                                            else iris.chip.copy(alpha = if (dark) 0.55f else 0.72f),
                                        )
                                        .then(
                                            if (isSelected) Modifier.border(1.5.dp, iris.iris, weekCellShape)
                                            else Modifier,
                                        )
                                        .irisPress({ onSelectWeek(target) }),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.Center,
                                    ) {
                                        Text(
                                            text = "$target",
                                            fontSize = 13.5.sp,
                                            lineHeight = 16.sp,
                                            fontWeight = if (isSelected || isRealCurrent) FontWeight.Bold else FontWeight.Medium,
                                            color = if (isSelected) iris.iris else iris.ink,
                                        )
                                        if (isRealCurrent) {
                                            Text(
                                                text = "本周",
                                                fontSize = 11.sp,
                                                lineHeight = 14.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = iris.iris,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DaySelectorRow(
    week: Int,
    selectedDay: Int,
    today: LocalDate,
    calendarStart: LocalDate,
    scheduled: List<CourseItem>,
    onSelectDay: (Int) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val selectedInk = iris.iris.readableInk()
    val counts = remember(scheduled) { IntArray(8).also { bins -> scheduled.forEach { bins[it.dayOfWeek]++ } } }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        for (d in 1..7) {
            val date = today.weekDate(calendarStart, week, d)
            val isSelected = d == selectedDay
            val isToday = date == today
            val courseCount = counts[d]
            val borderColor = when {
                isSelected -> Color.Transparent
                isToday -> iris.iris.copy(alpha = 0.45f)
                else -> iris.hairline
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 70.dp)
                    .clip(dayPillShape)
                    .background(if (isSelected) iris.iris else iris.card)
                    .then(
                        if (!isSelected) Modifier.border(0.75.dp, borderColor, dayPillShape)
                        else Modifier,
                    )
                    .irisPress({ onSelectDay(d) }).padding(vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = shortWeekdays[d - 1],
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = if (isSelected || isToday) FontWeight.SemiBold else FontWeight.Medium,
                        color = when {
                            isSelected -> selectedInk
                            isToday -> iris.iris
                            else -> iris.grey
                        },
                    )
                    Text(
                        text = date.dayOfMonth.toString(),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = when {
                            isSelected -> selectedInk
                            isToday -> iris.iris
                            else -> iris.ink
                        },
                    )
                    // Today indicator dot (when not selected) or course count dots
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(2.5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.height(6.dp),
                    ) {
                        when {
                            isToday && !isSelected -> {
                                Box(
                                    modifier = Modifier
                                        .size(5.dp)
                                        .clip(CircleShape)
                                        .background(iris.iris),
                                )
                            }
                            courseCount > 0 -> {
                                repeat(minOf(3, courseCount)) {
                                    Box(
                                        modifier = Modifier
                                            .size(3.5.dp)
                                            .clip(CircleShape)
                                            .background(
                                            if (isSelected) selectedInk
                                                else iris.iris.copy(alpha = 0.48f),
                                            ),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayCourseCard(
    modifier: Modifier,
    course: CourseItem,
    cleanName: String,
    seedColor: Color,
    startText: String,
    endText: String,
    isLive: Boolean,
    isNext: Boolean,
    isEnded: Boolean,
    overlapCount: Int,
    dark: Boolean,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val swatch = remember(seedColor, dark, iris.card) { courseSwatch(seedColor, dark, iris.card) }
    val timeWidth = (if (course.hasBellTimes()) 46.dp else 60.dp) * LocalDensity.current.fontScale.coerceAtLeast(1f)
    val teacher = remember(course.teacher) { sanitizeTeacherText(course.teacher) }
    val periodLabel = if (course.endPeriod > course.startPeriod) {
        "第 ${course.startPeriod}–${course.endPeriod} 节"
    } else {
        "第 ${course.startPeriod} 节"
    }

    IrisCard(modifier = modifier, shape = dayCardShape, onClick = onClick) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(
                modifier = Modifier.width(timeWidth),
                horizontalAlignment = Alignment.Start,
            ) {
                Text(
                    text = startText,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = if (isEnded) iris.grey else iris.ink,
                )
                Text(
                    text = endText,
                    style = MaterialTheme.typography.labelSmall,
                    color = iris.grey,
                )
            }
            Box(
                modifier = Modifier
                    .size(width = 4.dp, height = 44.dp)
                    .clip(CircleShape)
                    .background(if (isEnded) iris.grey else seedColor),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        periodLabel,
                        Modifier.background(swatch.fill, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp),
                        style = MaterialTheme.typography.labelSmall, color = swatch.title,
                    )
                    if (course.isExperiment) {
                        Text("实验", Modifier.padding(vertical = 2.dp), color = iris.iris, style = MaterialTheme.typography.labelSmall)
                    }
                    val state = when {
                        isLive -> "上课中" to iris.hueTeal
                        isNext -> "下一节" to iris.iris
                        isEnded -> "已结束" to iris.grey
                        else -> null
                    }
                    if (state != null) {
                        Text(state.first, Modifier.padding(vertical = 2.dp), style = MaterialTheme.typography.labelSmall,
                            color = state.second, fontWeight = FontWeight.Bold)
                    }
                }
                Text(
                    text = cleanName,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = if (isEnded) iris.body else iris.ink,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    CourseMetadata(Icons.Outlined.LocationOn, course.room.ifBlank { "教室待定" })
                    if (teacher.isNotBlank()) CourseMetadata(Icons.Outlined.Person, teacher)
                }
                if (overlapCount > 0) {
                    Text(
                        text = "同时段还有 $overlapCount 门课",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Medium,
                        color = iris.hueRose,
                    )
                }
            }
        }
    }
}

@Composable
private fun CourseMetadata(icon: ImageVector, text: String) {
    val iris = IrisKeepsake.palette
    Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(15.dp), tint = iris.grey)
        Text(text, style = MaterialTheme.typography.bodySmall, color = iris.body)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ScheduleCalendarSyncSheet(
    canSyncCalendar: Boolean,
    canExportIcs: Boolean,
    onDismiss: () -> Unit,
    onSyncCalendar: () -> Unit,
    onExportIcs: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = CouiShape(30.dp, 2.5f),
        containerColor = iris.card,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "同步日历 / 导出课表",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
            )
            Text(
                text = "选择一门课添加到系统日历，或导出全学期 .ics 文件。",
                style = MaterialTheme.typography.bodySmall,
                color = iris.grey,
            )
            LiquidButton(
                text = "添加到系统日历",
                onClick = onSyncCalendar,
                enabled = canSyncCalendar,
                leadingIcon = Icons.Outlined.Event,
                modifier = Modifier.fillMaxWidth(),
            )
            LiquidButton(
                text = "导出 .ics 文件",
                onClick = onExportIcs,
                enabled = canExportIcs,
                primary = false,
                leadingIcon = Icons.Outlined.FileDownload,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ScheduleAlarmHelperSheet(
    courses: List<CourseItem>,
    week: Int,
    today: LocalDate,
    nowTime: LocalTime,
    calendarStart: LocalDate,
    onDismiss: () -> Unit,
    onSetAlarm: (CourseItem, LocalDate) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val datedCourses = remember(courses, week, calendarStart) {
        courses.map { it to today.weekDate(calendarStart, week, it.dayOfWeek) }
    }
    val nextCoursePair = remember(datedCourses, today, nowTime) {
        datedCourses.firstOrNull { (course, date) ->
            val start = PeriodSchedule.timesFor(course.startPeriod, date)?.first
            when {
                date.isAfter(today) -> true
                date == today && start != null -> start.isAfter(nowTime)
                else -> false
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = CouiShape(30.dp, 2.5f),
        containerColor = iris.card,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "课表闹钟",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
            )
            Text(
                text = "提前 20 分钟响铃。在系统闹钟中确认每周重复的时间，课程结束后请手动关闭。",
                style = MaterialTheme.typography.bodySmall,
                color = iris.grey,
            )
            if (nextCoursePair != null) {
                val (nextCourse, nextDate) = nextCoursePair
                val nextStart = PeriodSchedule.timesFor(nextCourse.startPeriod, nextDate)?.first?.toString().orEmpty()
                val dayLabel = fullWeekdays.getOrNull(nextCourse.dayOfWeek - 1).orEmpty()
                IrisCard(modifier = Modifier.fillMaxWidth(), shape = courseShape) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = "下一节推荐 · $dayLabel $nextStart",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = iris.iris,
                        )
                        Text(
                            text = cleanCourseName(nextCourse.name),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                        )
                        if (nextCourse.room.isNotBlank()) {
                            Text(
                                text = nextCourse.room,
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.body,
                            )
                        }
                        LiquidButton(
                            text = "为下一节课设闹钟",
                            onClick = { onSetAlarm(nextCourse, nextDate) },
                            leadingIcon = Icons.Outlined.Alarm,
                            modifier = Modifier.fillMaxWidth(),
                            height = 42.dp,
                        )
                    }
                }
            } else {
                Text(
                    text = if (datedCourses.isEmpty()) "本周暂无可设置闹钟的固定节次课程。" else "本周课程已结束，仍可设置每周闹钟。",
                    style = MaterialTheme.typography.bodyMedium,
                    color = iris.grey,
                )
            }

            val otherCourses = remember(datedCourses, nextCoursePair) { datedCourses.filterNot { it == nextCoursePair } }
            if (otherCourses.isNotEmpty()) {
                Text(
                    text = "选择第 $week 周其他课程",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = iris.grey,
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    otherCourses.forEach { (course, date) ->
                        val startText = PeriodSchedule.timesFor(course.startPeriod, date)?.first?.toString().orEmpty()
                        val dayLabel = fullWeekdays.getOrNull(course.dayOfWeek - 1).orEmpty()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(courseShape)
                                .background(iris.chip.copy(alpha = 0.6f))
                                    .irisPress({ onSetAlarm(course, date) })
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Alarm,
                                contentDescription = null,
                                tint = iris.iris,
                                modifier = Modifier.size(18.dp),
                            )
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = cleanCourseName(course.name),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "$dayLabel · 第 ${course.startPeriod}–${course.endPeriod} 节" +
                                        if (startText.isNotBlank()) " · $startText" else "",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = iris.grey,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun sanitizeTeacherText(raw: String): String {
    val t = raw.trim()
    if (t.isBlank() || t.contains(".join(") || t.equals("actTeacherName", ignoreCase = true)) return ""
    return t
}

private data class PositionedCourse(
    val course: CourseItem,
    val lane: Int,
    val clusterLanes: Int,
    val conflicts: Int,
)

/**
 * Per-cluster overlap positioning (Apple Calendar / SleepDown style):
 * - Non-overlapping courses ALWAYS get full column width (`clusterLanes = 1`).
 * - Courses in the same overlapping time cluster compute their own local `clusterLanes`.
 */
private fun positionCourses(courses: List<CourseItem>): List<PositionedCourse> {
    if (courses.isEmpty()) return emptyList()
    val sorted = courses.sortedWith(compareBy<CourseItem> { it.startPeriod }.thenByDescending { it.endPeriod })
    val clusters = mutableListOf<MutableList<CourseItem>>()
    var currentCluster = mutableListOf<CourseItem>()
    var clusterEnd = -1
    for (course in sorted) {
        if (currentCluster.isEmpty() || course.startPeriod <= clusterEnd) {
            currentCluster.add(course)
            clusterEnd = maxOf(clusterEnd, course.endPeriod)
        } else {
            clusters.add(currentCluster)
            currentCluster = mutableListOf(course)
            clusterEnd = course.endPeriod
        }
    }
    if (currentCluster.isNotEmpty()) clusters.add(currentCluster)

    val result = mutableListOf<PositionedCourse>()
    for (cluster in clusters) {
        val laneEnds = mutableListOf<Int>()
        val assigned = cluster.map { course ->
            val lane = laneEnds.indexOfFirst { it < course.startPeriod }
            if (lane == -1) {
                laneEnds.add(course.endPeriod)
                course to laneEnds.lastIndex
            } else {
                laneEnds[lane] = course.endPeriod
                course to lane
            }
        }
        val totalLanes = laneEnds.size.coerceAtLeast(1)
        assigned.forEach { (course, lane) ->
            result.add(PositionedCourse(course, lane, totalLanes, cluster.count(course::overlaps)))
        }
    }
    return result
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun CourseRowSource(
    scope: SharedTransitionScope,
    transition: Transition<String?>,
    course: CourseItem,
    weekView: Boolean,
    shape: Shape,
    modifier: Modifier = Modifier,
    content: @Composable (Modifier) -> Unit,
) {
    val key = remember(course, weekView) { course.motionKey(weekView) }
    var height by remember(key) { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    val inTransition = transition.currentState == key || transition.targetState == key
    Box(modifier.fillMaxWidth().heightIn(min = if (inTransition) height else 0.dp)) {
        CourseSource(scope, transition, key, shape) { shared ->
            Box(Modifier.onSizeChanged {
                if (!inTransition && it.height > 0) height = with(density) { it.height.toDp() }
            }) { content(shared) }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun CourseSource(
    scope: SharedTransitionScope?,
    transition: Transition<String?>?,
    key: String,
    shape: Shape = courseShape,
    content: @Composable (Modifier) -> Unit,
) {
    if (transition == null || scope == null) {
        content(Modifier)
        return
    }
    val motion = LocalDetailMotion.current
    transition.AnimatedVisibility(
        visible = { it != key },
        enter = motion.pageEnter,
        exit = motion.pageExit,
    ) {
        content(Modifier.sharedDetailBounds(scope, this, key, clipShape = shape))
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun Modifier.modeCourseBounds(
    scope: SharedTransitionScope?,
    visibility: AnimatedVisibilityScope?,
    course: CourseItem,
): Modifier {
    if (scope == null || visibility == null || LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER) return this
    return with(scope) {
        this@modeCourseBounds.sharedBounds(
            sharedContentState = rememberSharedContentState("schedule_mode_${course.rowKey()}"),
            animatedVisibilityScope = visibility,
            boundsTransform = { _, _ -> tween(MotionDurations.Bounds) },
            enter = fadeIn(tween(MotionDurations.Layout)),
            exit = fadeOut(tween(MotionDurations.Color)),
            clipInOverlayDuringTransition = OverlayClip(courseShape),
        )
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
internal fun WeekTimetableCard(
    courses: List<CourseItem>,
    courseColors: Map<String, Color>,
    today: LocalDate,
    termStart: LocalDate?,
    week: Int,
    dayCount: Int,
    nowTime: LocalTime,
    notedCourseNames: Set<String> = emptySet(),
    todayPulse: Int = 0,
    modeVisibility: AnimatedVisibilityScope? = null,
    placementKey: (CourseItem) -> String = CourseItem::rowKey,
    morphDay: Int = 0,
    sharedTransitionScope: SharedTransitionScope? = null,
    detailTransition: Transition<String?>? = null,
    canEdit: Boolean = false,
    onDragActiveChange: (Boolean) -> Unit = {},
    onMoveCourse: ((CourseItem, GridSlot) -> Unit)? = null,
    onEmptySlotTap: ((GridSlot) -> Unit)? = null,
    onCourse: (CourseItem) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val haptics = rememberNativeHaptics()
    val density = LocalDensity.current
    val positioned = remember(courses) {
        courses.groupBy(CourseItem::dayOfWeek).values.flatMap(::positionCourses)
    }
    val swatches = remember(iris.card, dark) { courseSeeds.associateWith { courseSwatch(it, dark, iris.card) } }
    val dates = remember(termStart, today, week, dayCount) { (1..dayCount).map { today.weekDate(termStart, week, it) } }
    val shownDate = if (today in dates) today else dates.first()
    val todayColumn = dates.indexOf(today)
    val highlight = remember { Animatable(0f) }
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    var draggedKey by remember(week) { mutableStateOf<String?>(null) }
    var draggedCourse by remember(week) { mutableStateOf<CourseItem?>(null) }
    var dragOffset by remember(week) { mutableStateOf(Offset.Zero) }
    var hoveredSlot by remember(week) { mutableStateOf<GridSlot?>(null) }
    var tappedPreviewSlot by remember(week) { mutableStateOf<GridSlot?>(null) }
    LaunchedEffect(tappedPreviewSlot) {
        if (tappedPreviewSlot != null) {
            kotlinx.coroutines.delay(240L)
            tappedPreviewSlot = null
        }
    }
    val latestOnDragActiveChange by rememberUpdatedState(onDragActiveChange)
    val latestOnMoveCourse by rememberUpdatedState(onMoveCourse)
    val latestOnEmptySlotTap by rememberUpdatedState(onEmptySlotTap)
    val latestCourses by rememberUpdatedState(courses)
    // Remember the last played event so scrolling a page offscreen cannot replay it.
    var playedPulse by rememberSaveable(week) { mutableStateOf(todayPulse) }
    LaunchedEffect(todayPulse, todayColumn, lowPower) {
        if (todayPulse > 0 && todayPulse != playedPulse && todayColumn >= 0 && !lowPower) {
            playedPulse = todayPulse
            highlight.snapTo(0.16f)
            highlight.animateTo(0f, tween(620))
        } else {
            highlight.snapTo(0f)
        }
    }
    val count = remember(courses) {
        maxOf(PeriodSchedule.periodCount, courses.maxOfOrNull(CourseItem::endPeriod) ?: 0)
    }
    val position = if (todayColumn >= 0) currentTimePeriodPosition(nowTime, today, count) else null
    val scale = LocalDensity.current.fontScale.coerceAtLeast(1f)
    val periodHeight = with(LocalDensity.current) { (65.dp * scale).roundToPx().toDp() }
    val gutter = 40.dp * scale
    val gridColor = iris.hairline
    val todayInk = iris.iris.readableInk()
    IrisCard(Modifier.fillMaxWidth()) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val width = maxOf(maxWidth, gutter + (30.dp * scale + 1.dp) * dayCount)
            val columnWidth = (width - gutter) / dayCount
            val scroll = if (width > maxWidth) Modifier.horizontalScroll(rememberScrollState()) else Modifier
            Column(scroll.width(width)) {
                Row(Modifier.fillMaxWidth().height(54.dp * scale), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(gutter), contentAlignment = Alignment.Center) {
                        Text(if (position != null) nowTime.format(clockFormat) else "节次",
                            style = MaterialTheme.typography.labelSmall, fontSize = 11.sp,
                            color = if (position != null) iris.hueRose else iris.grey, maxLines = 1)
                    }
                    dates.forEachIndexed { index, date ->
                        val isToday = index == todayColumn
                        Column(
                            Modifier.width(columnWidth),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(shortWeekdays[index], style = MaterialTheme.typography.labelSmall,
                                color = if (isToday) iris.iris else iris.grey)
                            Box(Modifier.size(25.dp * scale).background(
                                if (isToday) iris.iris else Color.Transparent, CircleShape,
                            ), contentAlignment = Alignment.Center) {
                                Text(date.dayOfMonth.toString(), style = MaterialTheme.typography.labelLarge,
                                    color = if (isToday) todayInk else iris.ink, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(periodHeight * count)
                        .pointerInput(canEdit, dayCount, count, columnWidth, periodHeight, gutter) {
                            if (!canEdit || latestOnEmptySlotTap == null) return@pointerInput
                            val gutterPx = gutter.toPx()
                            val colPx = columnWidth.toPx()
                            val rowPx = periodHeight.toPx()
                            detectTapGestures(
                                onTap = { offset ->
                                    val slot = computeTappedEmptySlot(
                                        tapX = offset.x,
                                        tapY = offset.y,
                                        gutterPx = gutterPx,
                                        columnWidthPx = colPx,
                                        periodHeightPx = rowPx,
                                        dayCount = dayCount,
                                        periodCount = count,
                                        courses = latestCourses,
                                    )
                                    if (slot != null) {
                                        tappedPreviewSlot = slot
                                        haptics.perform(HapticKind.CLICK)
                                        latestOnEmptySlotTap?.invoke(slot)
                                    }
                                },
                                onLongPress = { offset ->
                                    val slot = computeTappedEmptySlot(
                                        tapX = offset.x,
                                        tapY = offset.y,
                                        gutterPx = gutterPx,
                                        columnWidthPx = colPx,
                                        periodHeightPx = rowPx,
                                        dayCount = dayCount,
                                        periodCount = count,
                                        courses = latestCourses,
                                    )
                                    if (slot != null) {
                                        tappedPreviewSlot = slot
                                        haptics.perform(HapticKind.GESTURE_THRESHOLD)
                                        latestOnEmptySlotTap?.invoke(slot)
                                    }
                                },
                            )
                        }
                        .drawBehind {
                        val hairline = 0.5.dp.toPx().coerceAtLeast(1f)
                        val x0 = gutter.toPx()
                        val cell = columnWidth.toPx()
                        if (todayColumn >= 0) {
                            drawRect(iris.iris.copy(alpha = (if (dark) 0.075f else 0.035f) + highlight.value),
                                Offset(x0 + cell * todayColumn, 0f), Size(cell, size.height))
                        }
                        tappedPreviewSlot?.let { slot ->
                            drawRect(
                                color = iris.iris.copy(alpha = if (dark) 0.22f else 0.14f),
                                topLeft = Offset(x0 + cell * (slot.dayOfWeek - 1), periodHeight.toPx() * (slot.startPeriod - 1)),
                                size = Size(cell, periodHeight.toPx() * slot.span),
                            )
                        }
                        for (period in 0 until count) {
                            val y = periodHeight.toPx() * period
                            drawLine(gridColor, Offset(0f, y), Offset(size.width, y), hairline)
                        }
                        for (day in 0 until dayCount) {
                            val x = x0 + cell * day
                            drawLine(gridColor, Offset(x, 0f), Offset(x, size.height), hairline)
                        }
                        // Draw under the text. At a live event only edge marks remain visible.
                        if (position != null) {
                            val x = x0 + cell * todayColumn
                            val y = periodHeight.toPx() * position
                            drawLine(iris.hueRose, Offset(x, y), Offset(x + cell, y), 1.5.dp.toPx())
                        }
                    },
                ) {
                    Column(Modifier.width(gutter)) {
                        for (period in 1..count) {
                            val clock = remember(period, shownDate) {
                                PeriodSchedule.timesFor(period, shownDate)?.first?.format(clockFormat)
                            }
                            Column(Modifier.fillMaxWidth().height(periodHeight), horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center) {
                                Text("$period", style = MaterialTheme.typography.labelMedium, color = iris.ink)
                                if (clock != null) {
                                    Text(clock, fontSize = 10.sp, style = MaterialTheme.typography.labelSmall,
                                        color = iris.grey, maxLines = 1)
                                }
                            }
                        }
                    }
                    hoveredSlot?.let { preview ->
                        val previewLabel = "周${shortWeekdays.getOrElse(preview.dayOfWeek - 1) { "" }} · ${preview.startPeriod}–${preview.endPeriod}节"
                        Box(
                            modifier = Modifier
                                .zIndex(10f)
                                .offset(
                                    x = gutter + columnWidth * (preview.dayOfWeek - 1),
                                    y = periodHeight * (preview.startPeriod - 1),
                                )
                                .width(columnWidth)
                                .height(periodHeight * preview.span)
                                .padding(2.dp)
                                .background(iris.iris.copy(alpha = if (dark) 0.24f else 0.14f), courseShape)
                                .border(1.5.dp, iris.iris.copy(alpha = 0.85f), courseShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = previewLabel,
                                style = MaterialTheme.typography.labelSmall,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.iris,
                                textAlign = TextAlign.Center,
                                maxLines = 2,
                                modifier = Modifier
                                    .background(iris.card.copy(alpha = 0.88f), CircleShape)
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                    for ((course, lane, lanes, conflicts) in positioned) {
                        val stacked = lanes > 1 && columnWidth / lanes < 45.dp * scale
                        if (stacked && lane > 0) continue
                        val courseKey = placementKey(course)
                        key(courseKey) {
                            val columnX = gutter + columnWidth * (course.dayOfWeek - 1)
                            val laneWidth = if (stacked) columnWidth else columnWidth / lanes
                            val span = course.endPeriod - course.startPeriod + 1
                            val name = remember(course.name) { cleanCourseName(course.name) }
                            val seed = courseColors[name] ?: courseSeeds[seedIndex(name)]
                            val spec = if (lowPower) snap() else tween<Dp>(MotionDurations.Data)
                            val x = animateDpAsState(columnX + laneWidth * lane, spec, label = "Course day")
                            val y = animateDpAsState(periodHeight * (course.startPeriod - 1), spec, label = "Course period")
                            val w = animateDpAsState(laneWidth, spec, label = "Course width")
                            val h = animateDpAsState(periodHeight * span, spec, label = "Course span")
                            val isDragging = draggedKey == courseKey
                            val liftScale by animateFloatAsState(
                                targetValue = if (isDragging && !lowPower) 1.05f else 1f,
                                animationSpec = if (lowPower) snap() else MiuixNavSpecs.pressSpring,
                                label = "courseDragLiftScale",
                            )
                            val dragModifier = if (canEdit && onMoveCourse != null) {
                                Modifier.pointerInput(courseKey, course.dayOfWeek, course.startPeriod, span, dayCount, count, columnWidth, periodHeight) {
                                    val colPx = columnWidth.toPx()
                                    val rowPx = periodHeight.toPx()
                                    detectDragGesturesAfterLongPress(
                                        onDragStart = {
                                            draggedKey = courseKey
                                            draggedCourse = course
                                            dragOffset = Offset.Zero
                                            hoveredSlot = GridSlot(course.dayOfWeek, course.startPeriod, course.endPeriod)
                                            latestOnDragActiveChange(true)
                                            haptics.perform(HapticKind.GESTURE_THRESHOLD)
                                        },
                                        onDrag = { change, dragAmount ->
                                            change.consume()
                                            val nextOffset = dragOffset + dragAmount
                                            dragOffset = nextOffset
                                            val nextSlot = computeDraggedSlot(
                                                originalDay = course.dayOfWeek,
                                                originalStartPeriod = course.startPeriod,
                                                span = span,
                                                dragOffsetX = nextOffset.x,
                                                dragOffsetY = nextOffset.y,
                                                columnWidthPx = colPx,
                                                periodHeightPx = rowPx,
                                                dayCount = dayCount,
                                                periodCount = count,
                                            )
                                            if (nextSlot != hoveredSlot) {
                                                hoveredSlot = nextSlot
                                                haptics.perform(HapticKind.TICK)
                                            }
                                        },
                                        onDragEnd = {
                                            val target = hoveredSlot
                                            val activeCourse = draggedCourse
                                            draggedKey = null
                                            draggedCourse = null
                                            dragOffset = Offset.Zero
                                            hoveredSlot = null
                                            latestOnDragActiveChange(false)
                                            if (activeCourse != null && target != null &&
                                                (target.dayOfWeek != activeCourse.dayOfWeek || target.startPeriod != activeCourse.startPeriod)
                                            ) {
                                                latestOnMoveCourse?.invoke(activeCourse, target)
                                            }
                                        },
                                        onDragCancel = {
                                            draggedKey = null
                                            draggedCourse = null
                                            dragOffset = Offset.Zero
                                            hoveredSlot = null
                                            latestOnDragActiveChange(false)
                                        },
                                    )
                                }
                            } else Modifier
                            Box(
                                modifier = Modifier
                                    .zIndex(if (isDragging) 20f else 0f)
                                    .offset { IntOffset(x.value.roundToPx(), y.value.roundToPx()) }
                                    .width(w.value)
                                    .height(h.value)
                                    .then(dragModifier)
                                    .graphicsLayer {
                                        if (isDragging) {
                                            translationX = dragOffset.x
                                            translationY = dragOffset.y
                                            alpha = 1f
                                            shadowElevation = if (lowPower) 0f else with(density) { 14.dp.toPx() }
                                            shape = courseShape
                                            clip = false
                                        }
                                        scaleX = liftScale
                                        scaleY = liftScale
                                    }
                                    .padding(1.5.dp),
                            ) {
                                CourseSource(
                                    sharedTransitionScope, detailTransition, remember(course) { course.motionKey(weekView = true) },
                                ) { cellSharedMod ->
                                    WeekCourseBlock(
                                        course, name, swatches.getValue(seed), span, if (stacked) conflicts else 0,
                                        name in notedCourseNames,
                                        onCourse, Modifier.fillMaxSize()
                                            .modeCourseBounds(
                                                sharedTransitionScope,
                                                modeVisibility.takeIf { course.dayOfWeek == morphDay },
                                                course,
                                            )
                                            .then(cellSharedMod),
                                    )
                                }
                            }
                        }
                    }
                    if (position != null) {
                        Box(Modifier.offset(gutter + columnWidth * todayColumn - 3.dp, periodHeight * position - 3.dp)
                            .size(6.dp).background(iris.hueRose, CircleShape))
                    }
                }
            }
        }
    }
}

private val clockFormat = DateTimeFormatter.ofPattern("HH:mm")
private val roomNumber = Regex("""^(.+?)\s*[-－—]\s*(\d{2,4})(?:室)?$""")

internal fun gridRoomLabel(raw: String, singlePeriod: Boolean): String {
    val short = raw.removePrefix("开元").removePrefix("西苑").removePrefix("校区").trim()
    val (building, number) = roomNumber.matchEntire(short)?.destructured ?: return short
    return if (singlePeriod) number else "$building\n$number"
}

@Composable
private fun WeekCourseBlock(
    course: CourseItem,
    name: String,
    swatch: CourseSwatch,
    span: Int,
    conflicts: Int,
    hasNote: Boolean,
    onCourse: (CourseItem) -> Unit,
    modifier: Modifier,
) {
    val compact = span == 1
    val room = remember(course.room, compact) { gridRoomLabel(course.room, compact) }
    val lines = if (compact && conflicts > 0) 1 else if (compact) 2 else if (span == 2) 4 else 7
    val label = remember(name, course.room, conflicts, hasNote) {
        listOfNotNull(name, course.room.ifBlank { null }, if (hasNote) "有课程笔记" else null, if (conflicts > 0) "另有 $conflicts 门课" else null).joinToString("，")
    }
    Column(
        modifier.irisPress({ onCourse(course) }).background(swatch.fill, courseShape)
            .semantics(mergeDescendants = true) { contentDescription = label }
            .padding(horizontal = 1.5.dp, vertical = 5.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(if (hasNote) "✎ $name" else name, style = MaterialTheme.typography.labelSmall.copy(lineBreak = LineBreak.Heading),
            textAlign = TextAlign.Center, fontSize = 11.sp, lineHeight = 14.sp,
            fontWeight = FontWeight.Bold, color = swatch.title, maxLines = lines, overflow = TextOverflow.Ellipsis)
        if (room.isNotBlank()) {
            Text(room, style = MaterialTheme.typography.labelSmall, fontSize = 10.sp, lineHeight = 13.sp,
                textAlign = TextAlign.Center, color = swatch.room, maxLines = if (compact) 1 else 3, overflow = TextOverflow.Ellipsis)
        }
        if (conflicts > 0) {
            Text("+$conflicts", style = MaterialTheme.typography.labelSmall, fontSize = 10.sp, lineHeight = 13.sp,
                modifier = Modifier.background(swatch.title, CircleShape).padding(horizontal = 4.dp),
                color = swatch.title.readableInk(), maxLines = 1)
        }
    }
}

@Composable
private fun ScheduleDetailInfoRow(label: String, value: String) {
    val iris = IrisKeepsake.palette
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = iris.grey)
        Text(value, Modifier.weight(3f), style = MaterialTheme.typography.bodyMedium, color = iris.body)
    }
}
