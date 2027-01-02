package cn.edu.haust.campusassistant.feature.home

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.DashboardCustomize
import androidx.compose.material.icons.outlined.EvStation
import androidx.compose.material.icons.outlined.QrCode2
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.ViewAgenda
import androidx.compose.material.icons.rounded.ViewColumn
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.TrustedAmbientWeather
import cn.edu.haust.campusassistant.core.designsystem.TrustedWeatherKind
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.WinterIconTile
import cn.edu.haust.campusassistant.core.designsystem.WinterPanel
import cn.edu.haust.campusassistant.core.designsystem.WinterPanelShape
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterColors
import cn.edu.haust.campusassistant.data.CampusDirectory
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.academics.ExamOccurrence
import cn.edu.haust.campusassistant.feature.focus.FocusSummary
import cn.edu.haust.campusassistant.feature.schedule.cleanCourseName
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.eams.CourseItem
import com.itos.coui.shape.CouiShape
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Locale

enum class HomeWidgetSpan(val key: String, val label: String) {
    HALF("half", "小卡"),
    FULL("full", "宽卡");

    fun toggled(): HomeWidgetSpan = if (this == FULL) HALF else FULL

    companion object {
        fun fromKey(raw: String?, fallback: HomeWidgetSpan): HomeWidgetSpan =
            entries.firstOrNull { it.key.equals(raw?.trim(), ignoreCase = true) } ?: fallback
    }
}

enum class HomeWidgetType(
    val id: String,
    val title: String,
    val description: String,
    val defaultSpan: HomeWidgetSpan,
) {
    TODAY_CLASSES("today_classes", "今日课表", "今日课程节次、上课时间与教室一览", HomeWidgetSpan.FULL),
    CHAOXING_TODO("chaoxing_todo", "学习通待办", "作业与 24h 紧急 DDL 倒计时", HomeWidgetSpan.HALF),
    ELECTRICITY("electricity", "宿舍电费", "照明与空调双电表余额预警", HomeWidgetSpan.HALF),
    CHARGERS("chargers", "校园充电桩", "实时空闲充电端口与站点统计", HomeWidgetSpan.HALF),
    EXAM_COUNTDOWN("exam_countdown", "考试倒计时", "最近一场考试倒计时与考场位置", HomeWidgetSpan.HALF),
    PARCELS("parcels", "顺路取件码", "本机加密待取包裹数与驿站提醒", HomeWidgetSpan.HALF),
    FOCUS_TIMER("focus_timer", "自习专注", "今日专注时长与快捷番茄钟入口", HomeWidgetSpan.HALF),
    CAMPUS_WEATHER("campus_weather", "校历与天象", "教学周进度与校区实景天象状态", HomeWidgetSpan.HALF);

    companion object {
        fun fromId(raw: String?): HomeWidgetType? =
            entries.firstOrNull { it.id.equals(raw?.trim(), ignoreCase = true) }
    }
}

data class HomeWidgetPlacement(
    val type: HomeWidgetType,
    val span: HomeWidgetSpan = type.defaultSpan,
)

internal const val HOME_WIDGETS_EMPTY_SENTINEL = "NONE"

internal val DEFAULT_HOME_WIDGETS: List<HomeWidgetPlacement> = listOf(
    HomeWidgetPlacement(HomeWidgetType.TODAY_CLASSES, HomeWidgetSpan.HALF),
    HomeWidgetPlacement(HomeWidgetType.ELECTRICITY, HomeWidgetSpan.HALF),
)

internal fun parseHomeWidgets(raw: String): List<HomeWidgetPlacement> {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return DEFAULT_HOME_WIDGETS
    if (trimmed.equals(HOME_WIDGETS_EMPTY_SENTINEL, ignoreCase = true)) return emptyList()

    val seen = HashSet<HomeWidgetType>()
    val result = mutableListOf<HomeWidgetPlacement>()
    trimmed.split(',').forEach { token ->
        val clean = token.trim()
        if (clean.isEmpty()) return@forEach
        val parts = clean.split(':', limit = 2)
        val type = HomeWidgetType.fromId(parts[0]) ?: return@forEach
        if (!seen.add(type)) return@forEach
        val span = HomeWidgetSpan.fromKey(parts.getOrNull(1), type.defaultSpan)
        result += HomeWidgetPlacement(type = type, span = span)
    }
    return if (result.isEmpty()) DEFAULT_HOME_WIDGETS else result
}

internal fun encodeHomeWidgets(items: List<HomeWidgetPlacement>): String {
    val normalized = items.distinctBy { it.type }
    if (normalized.isEmpty()) return HOME_WIDGETS_EMPTY_SENTINEL
    if (normalized == DEFAULT_HOME_WIDGETS) return ""
    return normalized.joinToString(",") { "${it.type.id}:${it.span.key}" }
}

internal fun addHomeWidget(
    items: List<HomeWidgetPlacement>,
    type: HomeWidgetType,
    span: HomeWidgetSpan = type.defaultSpan,
): List<HomeWidgetPlacement> {
    if (items.any { it.type == type }) return items
    return items + HomeWidgetPlacement(type = type, span = span)
}

internal fun removeHomeWidget(
    items: List<HomeWidgetPlacement>,
    type: HomeWidgetType,
): List<HomeWidgetPlacement> = items.filterNot { it.type == type }

internal fun moveHomeWidget(
    items: List<HomeWidgetPlacement>,
    type: HomeWidgetType,
    delta: Int,
): List<HomeWidgetPlacement> {
    val index = items.indexOfFirst { it.type == type }
    if (index < 0) return items
    val target = (index + delta).coerceIn(0, items.lastIndex)
    if (target == index) return items
    return items.toMutableList().apply {
        val moved = removeAt(index)
        add(target, moved)
    }
}

internal fun toggleHomeWidgetSpan(
    items: List<HomeWidgetPlacement>,
    type: HomeWidgetType,
): List<HomeWidgetPlacement> = items.map { item ->
    if (item.type == type) item.copy(span = item.span.toggled()) else item
}

/**
 * 将混合宽卡（FULL）与小卡（HALF）的列表智能排布为 1~2 列的行：
 * - 宽卡独占一行；
 * - 连续两张小卡自动并排为两列；
 * - 落单小卡独立成单元素行（展示态铺满以免留白洞，编辑态左侧半宽并配右侧“+ 添加”占位卡）。
 */
internal fun packHomeWidgetRows(items: List<HomeWidgetPlacement>): List<List<HomeWidgetPlacement>> {
    val rows = mutableListOf<List<HomeWidgetPlacement>>()
    var pendingHalf: HomeWidgetPlacement? = null
    for (item in items) {
        if (item.span == HomeWidgetSpan.FULL) {
            pendingHalf?.let {
                rows += listOf(it)
                pendingHalf = null
            }
            rows += listOf(item)
        } else {
            val prev = pendingHalf
            if (prev == null) {
                pendingHalf = item
            } else {
                rows += listOf(prev, item)
                pendingHalf = null
            }
        }
    }
    pendingHalf?.let { rows += listOf(it) }
    return rows
}

internal data class HomeWidgetRenderData(
    val data: CampusSnapshot,
    val settings: AppSettings,
    val chaoxingSummary: ChaoxingSummary,
    val chargerSnapshot: ChargerSnapshot,
    val selectedCampus: MapCampusId,
    val today: LocalDate,
    val week: Int?,
    val now: Long,
    val signedIn: Boolean,
    val todayClasses: List<CourseItem>,
    val nextExam: ExamOccurrence?,
    val parcelsSummary: HomeParcelsSummary,
    val focusSummary: FocusSummary,
    val ambientWeather: TrustedAmbientWeather?,
    val onLogin: () -> Unit,
    val onOpenSchedule: () -> Unit,
    val onOpenChaoxingTab: () -> Unit,
    val onOpenElectricity: () -> Unit,
    val onOpenChargersTab: () -> Unit,
    val onOpenExams: () -> Unit,
    val onOpenParcels: () -> Unit,
    val onOpenFocus: () -> Unit,
    val onOpenMap: () -> Unit,
)

@Composable
internal fun HomeWidgetsSection(
    widgets: List<HomeWidgetPlacement>,
    editing: Boolean,
    renderData: HomeWidgetRenderData,
    onEditingChange: (Boolean) -> Unit,
    onOpenGallery: () -> Unit,
    onRemoveWidget: (HomeWidgetType) -> Unit,
    onMoveWidget: (HomeWidgetType, Int) -> Unit,
    onToggleWidgetSpan: (HomeWidgetType) -> Unit,
    onResetDefault: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val dark = LocalIsDarkTheme.current
    val haptics = rememberNativeHaptics()
    val rows = remember(widgets) { packHomeWidgetRows(widgets) }
    val isCustomized = widgets != DEFAULT_HOME_WIDGETS

    BackHandler(enabled = editing) {
        onEditingChange(false)
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .animateContentSize(animationSpec = spring(dampingRatio = 0.88f, stiffness = 420f)),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Section Header: 首页小组件 + 极简文字操作（不堆砌重胶囊）
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 1.dp)
                .heightIn(min = 30.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Text(
                    text = "首页小组件",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.3).sp,
                    ),
                    color = iris.ink,
                    modifier = Modifier.semantics { heading() },
                )
                if (editing) {
                    Surface(
                        shape = CircleShape,
                        color = colors.blue.copy(alpha = 0.14f),
                    ) {
                        Text(
                            text = "编辑中",
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
                            fontWeight = FontWeight.SemiBold,
                            color = colors.blue,
                        )
                    }
                }
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable(role = Role.Button) {
                            haptics.perform(HapticKind.CLICK)
                            onOpenGallery()
                        }
                        .padding(horizontal = 4.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = null,
                        tint = colors.blue,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = "添加",
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.5.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = colors.blue,
                    )
                }
                if (editing) {
                    Surface(
                        shape = CircleShape,
                        color = colors.blue,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(role = Role.Button) {
                                haptics.perform(HapticKind.CLICK)
                                onEditingChange(false)
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = "完成",
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                        }
                    }
                } else {
                    Text(
                        text = "编辑",
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.5.sp),
                        fontWeight = FontWeight.Medium,
                        color = iris.grey,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(role = Role.Button) {
                                haptics.perform(HapticKind.CLICK)
                                onEditingChange(true)
                            }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                }
            }
        }

        if (widgets.isEmpty()) {
            WinterPanel(
                onClick = {
                    haptics.perform(HapticKind.CLICK)
                    onOpenGallery()
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    WinterIconTile(tint = colors.blue, size = 38.dp, cornerRadius = 12.dp) {
                        Icon(
                            imageVector = Icons.Outlined.DashboardCustomize,
                            contentDescription = null,
                            tint = colors.blue,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = "添加首页小组件",
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                        )
                        Text(
                            text = "课表、待办、电费、充电桩与考期卡片随心组合",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = "打开小组件库",
                        tint = colors.blue,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        } else {
            rows.forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    rowItems.forEach { placement ->
                        val flatIndex = widgets.indexOfFirst { it.type == placement.type }
                        val renderAsWide = placement.span == HomeWidgetSpan.FULL ||
                            (!editing && rowItems.size == 1)
                        EditableHomeWidgetContainer(
                            placement = placement,
                            editing = editing,
                            canMoveEarlier = flatIndex > 0,
                            canMoveLater = flatIndex in 0 until widgets.lastIndex,
                            onEnterEdit = {
                                haptics.perform(HapticKind.CONFIRM)
                                onEditingChange(true)
                            },
                            onRemove = {
                                haptics.perform(HapticKind.CLICK)
                                onRemoveWidget(placement.type)
                            },
                            onMoveEarlier = {
                                haptics.perform(HapticKind.TICK)
                                onMoveWidget(placement.type, -1)
                            },
                            onMoveLater = {
                                haptics.perform(HapticKind.TICK)
                                onMoveWidget(placement.type, +1)
                            },
                            onToggleSpan = {
                                haptics.perform(HapticKind.CLICK)
                                onToggleWidgetSpan(placement.type)
                            },
                            onClick = {
                                when (placement.type) {
                                    HomeWidgetType.TODAY_CLASSES -> if (renderData.signedIn) renderData.onOpenSchedule() else renderData.onLogin()
                                    HomeWidgetType.CHAOXING_TODO -> renderData.onOpenChaoxingTab()
                                    HomeWidgetType.ELECTRICITY -> renderData.onOpenElectricity()
                                    HomeWidgetType.CHARGERS -> renderData.onOpenChargersTab()
                                    HomeWidgetType.EXAM_COUNTDOWN -> renderData.onOpenExams()
                                    HomeWidgetType.PARCELS -> renderData.onOpenParcels()
                                    HomeWidgetType.FOCUS_TIMER -> renderData.onOpenFocus()
                                    HomeWidgetType.CAMPUS_WEATHER -> renderData.onOpenMap()
                                }
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            HomeWidgetCardContent(
                                type = placement.type,
                                wide = renderAsWide,
                                renderData = renderData,
                            )
                        }
                    }
                    // 编辑态落单小卡右侧自动补位一个"+ 添加小组件"半宽快捷槽
                    if (editing && rowItems.size == 1 && rowItems[0].span == HomeWidgetSpan.HALF && widgets.size < HomeWidgetType.entries.size) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 122.dp)
                                .clip(WinterPanelShape)
                                .background(if (dark) Color(0xFF141E34) else colors.blue.copy(alpha = 0.06f))
                                .border(1.dp, colors.blue.copy(alpha = 0.32f), WinterPanelShape)
                                .clickable(role = Role.Button) {
                                    haptics.perform(HapticKind.CLICK)
                                    onOpenGallery()
                                }
                                .padding(14.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = null,
                                    tint = colors.blue,
                                    modifier = Modifier.size(22.dp),
                                )
                                Text(
                                    text = "添加小组件",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.blue,
                                )
                            }
                        }
                    }
                }
            }
        }

        AnimatedVisibility(visible = editing, enter = fadeIn(), exit = fadeOut()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = colors.blue.copy(alpha = 0.12f),
                    border = BorderStroke(0.75.dp, colors.blue.copy(alpha = 0.28f)),
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .clickable(role = Role.Button) {
                            haptics.perform(HapticKind.CLICK)
                            onOpenGallery()
                        },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = colors.blue,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(5.dp))
                        Text(
                            text = "打开小组件库 (${widgets.size}/${HomeWidgetType.entries.size})",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.blue,
                        )
                    }
                }
                if (isCustomized) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = iris.chip,
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .clickable(role = Role.Button) {
                                haptics.perform(HapticKind.CLICK)
                                onResetDefault()
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.RestartAlt,
                                contentDescription = null,
                                tint = iris.body,
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                text = "恢复默认",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Medium,
                                color = iris.body,
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun EditableHomeWidgetContainer(
    placement: HomeWidgetPlacement,
    editing: Boolean,
    canMoveEarlier: Boolean,
    canMoveLater: Boolean,
    onEnterEdit: () -> Unit,
    onRemove: () -> Unit,
    onMoveEarlier: () -> Unit,
    onMoveLater: () -> Unit,
    onToggleSpan: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val dark = LocalIsDarkTheme.current
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER

    val wiggleAngle = if (editing && !lowPower) {
        val infinite = rememberInfiniteTransition(label = "widgetEditWiggle_${placement.type.id}")
        val angle by infinite.animateFloat(
            initialValue = -0.45f,
            targetValue = 0.45f,
            animationSpec = infiniteRepeatable(tween(260), RepeatMode.Reverse),
            label = "widgetWiggleDeg",
        )
        angle
    } else {
        0f
    }

    val borderColor = when {
        editing -> colors.blue.copy(alpha = 0.62f)
        dark -> Color(0x1EB9D3FF)
        else -> Color(0x14293C69)
    }

    Surface(
        modifier = modifier
            .graphicsLayer { rotationZ = wiggleAngle }
            .clip(WinterPanelShape)
            .combinedClickable(
                onClick = { if (!editing) onClick() },
                onLongClick = { if (!editing) onEnterEdit() },
                onLongClickLabel = "编辑首页小组件",
                role = Role.Button,
            ),
        shape = WinterPanelShape,
        color = iris.card,
        border = BorderStroke(if (editing) 1.25.dp else 0.65.dp, borderColor),
        shadowElevation = if (editing) 4.dp else 0.dp,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            if (editing) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(if (dark) Color(0xFF19253F) else colors.blue.copy(alpha = 0.08f))
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    // 移出按钮
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(colors.coral.copy(alpha = 0.16f))
                            .semantics { contentDescription = "移除${placement.type.title}小组件" }
                            .clickable(role = Role.Button, onClick = onRemove),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Remove,
                            contentDescription = null,
                            tint = colors.coral,
                            modifier = Modifier.size(15.dp),
                        )
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        // 尺寸切换（小卡 / 宽卡）
                        Surface(
                            shape = CircleShape,
                            color = if (dark) Color(0xFF233252) else Color.White,
                            modifier = Modifier
                                .semantics { contentDescription = "切换${placement.type.title}尺寸" }
                                .clip(CircleShape)
                                .clickable(role = Role.Button, onClick = onToggleSpan),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Icon(
                                    imageVector = if (placement.span == HomeWidgetSpan.FULL) Icons.Rounded.ViewColumn else Icons.Rounded.ViewAgenda,
                                    contentDescription = null,
                                    tint = colors.blue,
                                    modifier = Modifier.size(12.dp),
                                )
                                Text(
                                    text = if (placement.span == HomeWidgetSpan.FULL) "切小卡" else "切宽卡",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.blue,
                                )
                            }
                        }
                        if (canMoveEarlier) {
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .background(if (dark) Color(0xFF233252) else Color.White)
                                    .semantics { contentDescription = "上移${placement.type.title}小组件" }
                                    .clickable(role = Role.Button, onClick = onMoveEarlier),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.ArrowUpward,
                                    contentDescription = null,
                                    tint = iris.ink,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                        if (canMoveLater) {
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .background(if (dark) Color(0xFF233252) else Color.White)
                                    .semantics { contentDescription = "下移${placement.type.title}小组件" }
                                    .clickable(role = Role.Button, onClick = onMoveLater),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.ArrowDownward,
                                    contentDescription = null,
                                    tint = iris.ink,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                    }
                }
            }
            content()
        }
    }
}

@Composable
private fun HomeWidgetCardContent(
    type: HomeWidgetType,
    wide: Boolean,
    renderData: HomeWidgetRenderData,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()

    when (type) {
        HomeWidgetType.TODAY_CLASSES -> {
            val classes = renderData.todayClasses
            WidgetFrame(
                icon = Icons.Outlined.CalendarToday,
                tint = colors.blue,
                title = "今日课表",
                badge = if (renderData.signedIn) "${classes.size} 节" else "未登录",
                wide = wide,
            ) {
                if (!renderData.signedIn) {
                    Text(
                        text = "登录教务同步课表",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "自动展示每日节次与教室",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else if (classes.isEmpty()) {
                    Text(
                        text = "今日暂无排课",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                    )
                    Text(
                        text = "可自由安排自习或查看整周课表",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else if (wide) {
                    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        classes.take(3).forEach { course ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(7.dp),
                                    color = colors.blue.copy(alpha = 0.13f),
                                ) {
                                    Text(
                                        text = "${course.startPeriod}-${course.endPeriod}节",
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = 10.5.sp,
                                            fontFeatureSettings = "tnum",
                                        ),
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.blue,
                                    )
                                }
                                Text(
                                    text = cleanCourseName(course.name),
                                    modifier = Modifier.weight(1f),
                                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp),
                                    fontWeight = FontWeight.Medium,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (course.room.isNotBlank()) {
                                    Text(
                                        text = course.room,
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                        color = iris.grey,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                        if (classes.size > 3) {
                            Text(
                                text = "还有 ${classes.size - 3} 节课 · 点击查看全部",
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                color = colors.blue,
                            )
                        }
                    }
                } else {
                    val first = classes.first()
                    Text(
                        text = cleanCourseName(first.name),
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = listOf("${first.startPeriod}-${first.endPeriod}节", first.room.ifBlank { "查看课表" })
                            .joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        HomeWidgetType.CHAOXING_TODO -> {
            val summary = renderData.chaoxingSummary
            val tint = if (summary.urgentCount > 0) colors.coral else colors.violet
            val badge = when {
                !summary.loggedIn -> "未绑定"
                summary.urgentCount > 0 -> "${summary.urgentCount} 紧急"
                summary.todoCount > 0 -> "${summary.todoCount} 项"
                else -> "清零"
            }
            WidgetFrame(
                icon = Icons.Outlined.CheckCircle,
                tint = tint,
                title = "学习通待办",
                badge = badge,
                wide = wide,
            ) {
                when {
                    !summary.loggedIn -> {
                        Text(
                            text = "点击绑定学习通",
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            maxLines = 1,
                        )
                        Text(
                            text = "实时追踪作业与考试 DDL",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    summary.todoCount <= 0 -> {
                        Text(
                            text = "暂无待办任务",
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            maxLines = 1,
                        )
                        Text(
                            text = "点击刷新或查看课程进度",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    else -> {
                        Text(
                            text = summary.nextTitle.orEmpty().ifBlank { "共 ${summary.todoCount} 项待完成" },
                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            maxLines = if (wide) 2 else 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = listOf(
                                summary.nextCourse.orEmpty().ifBlank { "学习通任务" },
                                if (summary.urgentCount > 0) "24h 内截止 ${summary.urgentCount} 项" else "待办 ${summary.todoCount} 项",
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                            color = if (summary.urgentCount > 0) colors.coral else iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }

        HomeWidgetType.ELECTRICITY -> {
            val dorm = renderData.settings.dormBalance?.yuan
            val aircon = renderData.settings.airconBalance?.yuan
            val isLow = (dorm != null && dorm < 20.0) || (aircon != null && aircon < 20.0)
            val tint = if (isLow) colors.coral else colors.amber
            val primaryYuan = aircon ?: dorm
            WidgetFrame(
                icon = Icons.Outlined.Bolt,
                tint = tint,
                title = "宿舍电费",
                badge = if (isLow) "偏低" else if (primaryYuan != null) "已缓存" else "去查询",
                wide = wide,
            ) {
                if (dorm == null && aircon == null) {
                    Text(
                        text = "未绑定宿舍电表",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                    )
                    Text(
                        text = "绑定查看照明与空调余额",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else if (wide) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        ElectricityMiniMetric(
                            label = "空调电费",
                            yuan = aircon,
                            lowColor = colors.coral,
                            modifier = Modifier.weight(1f),
                        )
                        ElectricityMiniMetric(
                            label = "照明电费",
                            yuan = dorm,
                            lowColor = colors.coral,
                            modifier = Modifier.weight(1f),
                        )
                    }
                } else {
                    Text(
                        text = "¥${String.format(Locale.CHINA, "%.2f", primaryYuan ?: 0.0)}",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = if (isLow) colors.coral else iris.ink,
                        maxLines = 1,
                    )
                    val sub = buildList {
                        aircon?.let { add("空调 ¥${String.format(Locale.CHINA, "%.1f", it)}") }
                        dorm?.let { add("照明 ¥${String.format(Locale.CHINA, "%.1f", it)}") }
                    }.joinToString(" · ")
                    Text(
                        text = sub,
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        HomeWidgetType.CHARGERS -> {
            val snap = renderData.chargerSnapshot
            val hasData = snap.totalPorts > 0
            val tint = if (hasData && snap.freePorts > 0) colors.mint else colors.sky
            WidgetFrame(
                icon = Icons.Outlined.EvStation,
                tint = tint,
                title = "校园充电桩",
                badge = if (hasData) "${snap.totalStations} 站" else "待刷新",
                wide = wide,
            ) {
                if (!hasData) {
                    Text(
                        text = "暂无实时端口缓存",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                    )
                    Text(
                        text = "点击进入充电桩页查看四平台空闲",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else {
                    Text(
                        text = "${snap.freePorts} 空闲端口",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = if (snap.freePorts > 0) colors.mint else colors.coral,
                        maxLines = 1,
                    )
                    Text(
                        text = "充电中 ${snap.chargingPorts} · 共 ${snap.totalPorts} 端口",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 11.5.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        HomeWidgetType.EXAM_COUNTDOWN -> {
            val exam = renderData.nextExam
            val daysLeft = exam?.date?.let {
                ChronoUnit.DAYS.between(renderData.today, it).toInt().coerceAtLeast(0)
            }
            WidgetFrame(
                icon = Icons.AutoMirrored.Outlined.EventNote,
                tint = colors.coral,
                title = "考试倒计时",
                badge = daysLeft?.let { if (it == 0) "今日开考" else "$it 天后" } ?: "暂无",
                wide = wide,
            ) {
                if (exam == null) {
                    Text(
                        text = if (renderData.signedIn) "近期暂无未考科目" else "登录后同步考试安排",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "点击打开学习通统一考试中心",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else {
                    Text(
                        text = cleanCourseName(exam.exam.courseName),
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = listOf(
                            exam.exam.timeText.ifBlank { exam.exam.dateText.ifBlank { exam.date?.toString().orEmpty() } },
                            exam.exam.room,
                        ).filter(String::isNotBlank).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        HomeWidgetType.PARCELS -> {
            val parcels = renderData.parcelsSummary
            WidgetFrame(
                icon = Icons.Outlined.QrCode2,
                tint = colors.sky,
                title = "顺路取件码",
                badge = if (parcels.count > 0) "${parcels.count} 件待取" else "已取完",
                wide = wide,
            ) {
                Text(
                    text = if (parcels.count > 0) "待取 ${parcels.count} 件快递" else "暂无待取快递",
                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.ink,
                    maxLines = 1,
                )
                Text(
                    text = if (parcels.count > 0 && parcels.stations.isNotBlank()) {
                        parcels.stations
                    } else {
                        "粘贴取件短信或开启本机通知自动识别"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        HomeWidgetType.FOCUS_TIMER -> {
            val focus = renderData.focusSummary
            WidgetFrame(
                icon = Icons.Outlined.Timer,
                tint = colors.lilac,
                title = "自习专注",
                badge = if (focus.streakDays > 0) "连续 ${focus.streakDays} 天" else "番茄钟",
                wide = wide,
            ) {
                Text(
                    text = if (focus.todayMinutes > 0) "今日已专注 ${focus.todayMinutes} 分钟" else "开始 25 分钟番茄钟",
                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (focus.totalMinutes > 0) {
                        "累计 ${focus.totalMinutes} 分钟 · 共 ${focus.sessionCount} 次"
                    } else {
                        "支持勿扰联动与纯内存合成白噪音"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        HomeWidgetType.CAMPUS_WEATHER -> {
            val campus = CampusDirectory.profile(renderData.selectedCampus)
            val trustedWeather = renderData.ambientWeather?.takeIf { it.trusted }
            val weatherLabel = when (trustedWeather?.kind) {
                TrustedWeatherKind.CLEAR -> "晴朗"
                TrustedWeatherKind.CLOUDY -> "多云"
                TrustedWeatherKind.RAIN -> "降雨"
                TrustedWeatherKind.SNOW -> "降雪"
                null -> "校历与 3D 导览"
            }
            WidgetFrame(
                icon = Icons.Outlined.WbSunny,
                tint = colors.blue,
                title = "校历与天象",
                badge = renderData.week?.let { "第 $it 周" } ?: renderData.selectedCampus.shortLabel,
                wide = wide,
            ) {
                Text(
                    text = "${campus.displayName} · $weatherLabel",
                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (trustedWeather != null) {
                        "实时校区天象已同步 · 点击查看 3D 地图"
                    } else {
                        "${renderData.today.monthValue}月${renderData.today.dayOfMonth}日 · 点击打开 3D 校园导览"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun WidgetFrame(
    icon: ImageVector,
    tint: Color,
    title: String,
    badge: String,
    wide: Boolean,
    body: @Composable () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = if (wide) 88.dp else 98.dp)
            .padding(horizontal = 13.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            WinterIconTile(tint = tint, size = 26.dp, cornerRadius = 8.dp) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = tint,
                    modifier = Modifier.size(15.dp),
                )
            }
            Text(
                text = title,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.5.sp),
                fontWeight = FontWeight.SemiBold,
                color = iris.body,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Surface(
                shape = CircleShape,
                color = tint.copy(alpha = 0.13f),
            ) {
                Text(
                    text = badge,
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 10.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    fontWeight = FontWeight.SemiBold,
                    color = tint,
                    maxLines = 1,
                )
            }
            if (wide) {
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = null,
                    tint = colors.dim,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            body()
        }
    }
}

@Composable
private fun ElectricityMiniMetric(
    label: String,
    yuan: Double?,
    lowColor: Color,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val isLow = yuan != null && yuan < 20.0
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = iris.grey,
        )
        Text(
            text = yuan?.let { "¥${String.format(Locale.CHINA, "%.2f", it)}" } ?: "未绑定",
            style = MaterialTheme.typography.titleMedium.copy(
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                fontFeatureSettings = "tnum",
            ),
            color = if (isLow) lowColor else iris.ink,
            maxLines = 1,
        )
    }
}

private fun HomeWidgetType.icon(): ImageVector = when (this) {
    HomeWidgetType.TODAY_CLASSES -> Icons.Outlined.CalendarToday
    HomeWidgetType.CHAOXING_TODO -> Icons.Outlined.CheckCircle
    HomeWidgetType.ELECTRICITY -> Icons.Outlined.Bolt
    HomeWidgetType.CHARGERS -> Icons.Outlined.EvStation
    HomeWidgetType.EXAM_COUNTDOWN -> Icons.AutoMirrored.Outlined.EventNote
    HomeWidgetType.PARCELS -> Icons.Outlined.QrCode2
    HomeWidgetType.FOCUS_TIMER -> Icons.Outlined.Timer
    HomeWidgetType.CAMPUS_WEATHER -> Icons.Outlined.WbSunny
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HomeWidgetGallerySheet(
    widgets: List<HomeWidgetPlacement>,
    feedback: String?,
    onDismiss: () -> Unit,
    onAddWidget: (HomeWidgetType) -> Unit,
    onRemoveWidget: (HomeWidgetType) -> Unit,
    onMoveWidget: (HomeWidgetType, Int) -> Unit,
    onToggleWidgetSpan: (HomeWidgetType) -> Unit,
    onResetDefault: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val dark = LocalIsDarkTheme.current
    val haptics = rememberNativeHaptics()
    val activeTypes = remember(widgets) { widgets.map { it.type }.toSet() }
    val availableTypes = remember(activeTypes) { HomeWidgetType.entries.filter { it !in activeTypes } }
    val isCustomized = widgets != DEFAULT_HOME_WIDGETS

    ModalBottomSheet(
        onDismissRequest = onDismiss,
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
                        text = "编辑首页小组件",
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 18.sp),
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = "自由添加、移出、排序或切换宽卡/小卡（${widgets.size}/${HomeWidgetType.entries.size}）",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (isCustomized) {
                        Surface(
                            shape = CircleShape,
                            color = iris.chip,
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable(role = Role.Button) {
                                    haptics.perform(HapticKind.CLICK)
                                    onResetDefault()
                                },
                        ) {
                            Text(
                                text = "恢复默认",
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.body,
                            )
                        }
                    }
                    Surface(
                        shape = CircleShape,
                        color = iris.chip,
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClick = onDismiss),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "关闭小组件编辑",
                                tint = iris.ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            if (feedback != null) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = colors.blue.copy(alpha = 0.12f),
                    border = BorderStroke(0.6.dp, colors.blue.copy(alpha = 0.25f)),
                ) {
                    Text(
                        text = feedback,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.blue,
                    )
                }
            }

            if (availableTypes.isNotEmpty()) {
                Text(
                    text = "小组件库 · 一键添加到首页",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.body,
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    availableTypes.forEach { type ->
                        val tint = widgetAccentColor(type, colors)
                        WinterPanel(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 13.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(11.dp),
                            ) {
                                WinterIconTile(tint = tint, size = 36.dp, cornerRadius = 11.dp) {
                                    Icon(
                                        imageVector = type.icon(),
                                        contentDescription = null,
                                        tint = tint,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = type.title,
                                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                    )
                                    Text(
                                        text = type.description,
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
                                        .semantics { contentDescription = "添加${type.title}小组件到首页" }
                                        .clip(CircleShape)
                                        .clickable(role = Role.Button) {
                                            haptics.perform(HapticKind.CLICK)
                                            onAddWidget(type)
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
                                            tint = colors.blue,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Text(
                                            text = "添加",
                                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                            fontWeight = FontWeight.SemiBold,
                                            color = colors.blue,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (widgets.isNotEmpty()) {
                Text(
                    text = "已添加到首页 · 排序与尺寸",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.body,
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    widgets.forEachIndexed { index, placement ->
                        val tint = widgetAccentColor(placement.type, colors)
                        WinterPanel(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                WinterIconTile(tint = tint, size = 34.dp, cornerRadius = 10.dp) {
                                    Icon(
                                        imageVector = placement.type.icon(),
                                        contentDescription = null,
                                        tint = tint,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(
                                        text = placement.type.title,
                                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.sp),
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                    )
                                    Text(
                                        text = "当前：${placement.span.label}",
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                        color = iris.grey,
                                    )
                                }
                                Surface(
                                    shape = CircleShape,
                                    color = colors.blue.copy(alpha = 0.12f),
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .clickable(role = Role.Button) {
                                            haptics.perform(HapticKind.CLICK)
                                            onToggleWidgetSpan(placement.type)
                                        },
                                ) {
                                    Text(
                                        text = if (placement.span == HomeWidgetSpan.FULL) "切小卡" else "切宽卡",
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.blue,
                                    )
                                }
                                if (index > 0) {
                                    Surface(
                                        shape = CircleShape,
                                        color = iris.chip,
                                        modifier = Modifier
                                            .size(28.dp)
                                            .semantics { contentDescription = "前移${placement.type.title}" }
                                            .clip(CircleShape)
                                            .clickable(role = Role.Button) {
                                                haptics.perform(HapticKind.TICK)
                                                onMoveWidget(placement.type, -1)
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
                                if (index < widgets.lastIndex) {
                                    Surface(
                                        shape = CircleShape,
                                        color = iris.chip,
                                        modifier = Modifier
                                            .size(28.dp)
                                            .semantics { contentDescription = "后移${placement.type.title}" }
                                            .clip(CircleShape)
                                            .clickable(role = Role.Button) {
                                                haptics.perform(HapticKind.TICK)
                                                onMoveWidget(placement.type, +1)
                                            },
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                imageVector = Icons.Rounded.ArrowDownward,
                                                contentDescription = null,
                                                tint = iris.ink,
                                                modifier = Modifier.size(15.dp),
                                            )
                                        }
                                    }
                                }
                                Surface(
                                    shape = CircleShape,
                                    color = colors.coral.copy(alpha = 0.14f),
                                    modifier = Modifier
                                        .semantics { contentDescription = "将${placement.type.title}移出首页" }
                                        .clip(CircleShape)
                                        .clickable(role = Role.Button) {
                                            haptics.perform(HapticKind.CLICK)
                                            onRemoveWidget(placement.type)
                                        },
                                ) {
                                    Text(
                                        text = "移出",
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.coral,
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

private fun widgetAccentColor(
    type: HomeWidgetType,
    colors: cn.edu.haust.campusassistant.core.designsystem.WinterSemanticColors,
): Color = when (type) {
    HomeWidgetType.TODAY_CLASSES -> colors.blue
    HomeWidgetType.CHAOXING_TODO -> colors.violet
    HomeWidgetType.ELECTRICITY -> colors.amber
    HomeWidgetType.CHARGERS -> colors.mint
    HomeWidgetType.EXAM_COUNTDOWN -> colors.coral
    HomeWidgetType.PARCELS -> colors.sky
    HomeWidgetType.FOCUS_TIMER -> colors.lilac
    HomeWidgetType.CAMPUS_WEATHER -> colors.blue
}
