package cn.edu.haust.campusassistant.feature.chaoxing

import android.os.SystemClock
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.MorphingCheckIcon
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.campusassistant.core.designsystem.readableInk
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.chaoxing.ChaoxingTodo
import cn.edu.haust.scraper.chaoxing.ChaoxingTodoKind
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

internal val ChaoxingTodo.kindLabel: String
    get() = when (kind) {
        ChaoxingTodoKind.EXAM -> "考试"
        ChaoxingTodoKind.WORK -> "作业"
        ChaoxingTodoKind.ACTIVITY -> activityType.ifBlank { "活动" }
    }

internal data class CourseGroup(val id: String, val title: String, val tasks: List<ChaoxingTodo>)

internal fun courseGroups(rows: List<ChaoxingTodo>): List<CourseGroup> =
    rows.groupBy { it.courseId.ifBlank { it.course } }.map { (key, items) ->
        CourseGroup(key, items.first().course.ifBlank { "学习通课程" }, items)
    }

@Composable
internal fun CourseGroupCard(
    group: CourseGroup,
    checking: Map<String, Job>,
    nowMs: Long,
    onToggle: (String, String) -> Unit,
    onVisit: (String, String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().animateContentSize().padding(vertical = 5.dp)) {
            Text(
                group.title, color = iris.grey, style = MaterialTheme.typography.labelMedium,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 2.dp),
            )
            group.tasks.forEachIndexed { index, item ->
                key(item.key) {
                    if (index > 0) HorizontalDivider(Modifier.padding(start = 54.dp), thickness = 0.5.dp, color = iris.hairline)
                    val time = remember(item.minutes, item.rawTimeText, item.kind, nowMs / MINUTE_MS) {
                        ChaoxingParser.formatCountdown(
                            item.minutes, if (item.kind == ChaoxingTodoKind.WORK) "" else item.rawTimeText, nowMs,
                        )?.short
                    }
                    TaskRow(
                        itemId = item.key,
                        title = item.title,
                        category = item.kindLabel,
                        note = time ?: item.status.ifBlank { "待处理" },
                        done = item.key in checking,
                        urgent = item.urgent,
                        onCheck = { onToggle(item.key, item.title) },
                        onClick = { onVisit(item.url, item.title) },
                    )
                }
            }
        }
    }
}

internal val LocalTaskBrowserSource = staticCompositionLocalOf<(Rect?) -> Unit> { {} }

@Composable
internal fun TaskRow(
    title: String,
    category: String,
    note: String,
    done: Boolean,
    urgent: Boolean = false,
    itemId: String = title,
    onCheck: (() -> Unit)? = null,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val tint = when {
        done -> iris.hueTeal
        urgent -> iris.hueRose
        else -> iris.iris
    }
    val browserSource = LocalTaskBrowserSource.current
    val rowCoordinates = remember(itemId) { arrayOfNulls<LayoutCoordinates>(1) }
    val stroke = animateFloatAsState(
        if (done && onCheck != null) 1f else 0f,
        tween(durationMillis = if (done) 240 else 130, delayMillis = if (done) 85 else 0),
        label = "Task strike",
    )
    Row(
        Modifier.fillMaxWidth().padding(start = 6.dp, end = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onCheck != null) {
            TaskCheckCircle(itemId, done, title, if (urgent) iris.hueRose else iris.grey, onCheck)
        } else Spacer(Modifier.width(10.dp))
        Row(
            Modifier.weight(1f)
                .onGloballyPositioned { rowCoordinates[0] = it }
                .irisPress(onClick = {
                    browserSource(rowCoordinates[0]?.motionBoundsOnScreen())
                    onClick()
                })
                .padding(vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                // Text layout is cached once, only the stroke redraws while the check settles.
                val layout = remember { mutableStateOf<TextLayoutResult?>(null) }
                Text(
                    title,
                    style = MaterialTheme.typography.titleSmall,
                    color = if (done) iris.grey else iris.ink,
                    onTextLayout = { layout.value = it },
                    modifier = Modifier.drawWithContent {
                        drawContent()
                        val progress = stroke.value
                        val text = layout.value
                        if (progress <= 0f || text == null) return@drawWithContent
                        for (i in 0 until text.lineCount) {
                            val part = (progress * text.lineCount - i).coerceIn(0f, 1f)
                            if (part == 0f) break
                            val x = text.getLineLeft(i)
                            val y = (text.getLineTop(i) + text.getLineBottom(i)) / 2
                            val end = x + (text.getLineRight(i) - x) * part
                            drawLine(iris.grey, Offset(x, y), Offset(end, y), 1.15.dp.toPx(), StrokeCap.Round)
                        }
                    },
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(category, color = iris.grey, style = MaterialTheme.typography.labelMedium)
                    Text(
                        note, color = if (done) iris.grey else tint,
                        style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            Icon(Icons.Rounded.ChevronRight, null, tint = iris.grey, modifier = Modifier.size(17.dp))
        }
    }
}

@Composable
private fun TaskCheckCircle(itemId: String, done: Boolean, title: String, idle: Color, onClick: () -> Unit) {
    val accent = IrisKeepsake.palette.hueTeal
    MorphingCheckIcon(
        itemId = itemId,
        checked = done,
        contentDescription = if (done) "撤销完成：$title" else "标记完成：$title",
        idleColor = idle,
        accentColor = accent,
        onToggle = onClick,
    )
}

@Composable
internal fun CriticalDdlBanner(item: CriticalDdl, nowMs: Long, count: Int, onOpen: () -> Unit) {
    val iris = IrisKeepsake.palette
    val label = when {
        item.opens -> "距开考"
        item.todo.kind == ChaoxingTodoKind.EXAM -> "距结束"
        else -> "距截止"
    }
    IrisCard(Modifier.fillMaxWidth(), onClick = onOpen) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    if (count > 1) "$label · 另有 ${count - 1} 项临近" else "$label · ${item.todo.kindLabel}",
                    color = iris.hueRose, style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f),
                )
                key(item.todo.key) { DeadlineDigits((item.at - nowMs).coerceAtLeast(0)) }
            }
            Text(item.todo.title, style = MaterialTheme.typography.titleMedium, color = iris.ink)
            Text(item.todo.course, color = iris.grey, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun DeadlineDigits(remaining: Long) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val base = remember(remaining) { SystemClock.elapsedRealtime() }
    var seconds by remember(remaining) { mutableLongStateOf((remaining + 999L) / 1000L) }
    LaunchedEffect(lifecycle, remaining) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                val left = (remaining - (SystemClock.elapsedRealtime() - base)).coerceAtLeast(0)
                seconds = (left + 999L) / 1000L
                if (left == 0L) break
                delay((left - 1) % 1000 + 1)
            }
        }
    }
    val label = remember(seconds) {
        fun two(n: Long) = n.toString().padStart(2, '0')
        "${two(seconds / 3600)}:${two(seconds / 60 % 60)}:${two(seconds % 60)}"
    }
    Text(label, style = MaterialTheme.typography.headlineSmall, color = IrisKeepsake.palette.hueRose)
}
