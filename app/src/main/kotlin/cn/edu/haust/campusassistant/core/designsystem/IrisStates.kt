package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Use for confirmed empty results. Keep auth prompts and stale results separate. */
@Composable
fun IrisEmptyState(
    title: String,
    detail: String? = null,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Outlined.Inbox,
) {
    IrisStateCard(title, detail, modifier, icon)
}

@Composable
fun IrisRetryCard(
    title: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    detail: String? = null,
    action: String = "重试",
    icon: ImageVector = Icons.Outlined.Refresh,
) {
    IrisStateCard(title, detail, modifier, icon) {
        LiquidButton(action, onRetry, primary = false, height = 40.dp, floating = false)
    }
}

@Composable
private fun IrisStateCard(
    title: String,
    detail: String?,
    modifier: Modifier,
    icon: ImageVector,
    action: (@Composable () -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier.fillMaxWidth()) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 22.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(icon, null, Modifier.size(42.dp).background(iris.irisTint, CircleShape).padding(10.dp), tint = iris.iris)
            Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
            if (!detail.isNullOrBlank()) {
                Text(detail, color = iris.grey, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            }
            action?.invoke()
        }
    }
}

internal val LocalMotionPageVisible = staticCompositionLocalOf { true }

/** Only draw the pulse, keep text, layout and accessibility stable. */
@Composable
fun IrisLoadingState(label: String, modifier: Modifier = Modifier) {
    val iris = IrisKeepsake.palette
    val pulse = if (LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER || !LocalMotionPageVisible.current) null else {
        rememberInfiniteTransition(label = "Loading").animateFloat(
            0.45f, 0.86f, infiniteRepeatable(tween(980), RepeatMode.Reverse), label = "Skeleton opacity",
        )
    }
    IrisCard(modifier.fillMaxWidth().semantics(mergeDescendants = true) {
        progressBarRangeInfo = ProgressBarRangeInfo.Indeterminate
    }) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(label, color = iris.grey, style = MaterialTheme.typography.bodyMedium)
            Canvas(Modifier.fillMaxWidth().height(32.dp)) {
                val color = iris.chip.copy(alpha = pulse?.value ?: 0.8f)
                val r = CornerRadius(6.dp.toPx())
                drawRoundRect(color, size = Size(size.width * 0.84f, 10.dp.toPx()), cornerRadius = r)
                drawRoundRect(color, Offset(0f, 21.dp.toPx()), Size(size.width * 0.55f, 10.dp.toPx()), r)
            }
        }
    }
}

/** Keep the panel mounted through the exit, including an interrupted reopen. */
@Composable
fun IrisPanelTransition(visible: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = fadeIn(tween(155)) + slideInVertically(SleepDownMotionSpecs.spatialIntOffsetSpring) { it / 5 },
        exit = fadeOut(tween(140)) + slideOutVertically(tween(185, easing = SleepDownMotionSpecs.detailEasing)) { it / 6 },
    ) { content() }
}

internal sealed interface IrisRefreshStatus {
    data object Hidden : IrisRefreshStatus
    data object Syncing : IrisRefreshStatus
    data class Notice(val text: String) : IrisRefreshStatus
    data class Success(val text: String) : IrisRefreshStatus
}

/** A status change leaves already loaded rows mounted and keeps their scroll position. */
@Composable
internal fun IrisRefreshStatusBar(
    status: IrisRefreshStatus,
    noticeColor: Color,
    modifier: Modifier = Modifier,
    topPadding: Dp = 0.dp,
) {
    val iris = IrisKeepsake.palette
    val duration = if (LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER) 0 else MotionDurations.Status
    AnimatedContent(
        targetState = status,
        modifier = modifier.fillMaxWidth(),
        contentKey = { it::class },
        transitionSpec = {
            (fadeIn(tween(duration)) togetherWith fadeOut(tween(duration)))
                .using(SizeTransform { _, _ -> tween(duration) })
        },
        label = "Refresh status",
    ) { current ->
        when (current) {
            IrisRefreshStatus.Hidden -> Unit
            IrisRefreshStatus.Syncing -> LinearProgressIndicator(
                modifier = Modifier.padding(top = topPadding).fillMaxWidth().height(3.dp).clip(CircleShape),
                color = iris.iris,
                trackColor = iris.chip,
            )
            is IrisRefreshStatus.Success -> Text(
                text = current.text,
                modifier = Modifier.padding(top = topPadding).semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodySmall,
                color = iris.iris,
            )
            is IrisRefreshStatus.Notice -> Surface(
                shape = RoundedCornerShape(14.dp),
                color = noticeColor.copy(alpha = 0.14f),
                border = BorderStroke(0.8.dp, noticeColor.copy(alpha = 0.3f)),
                modifier = Modifier.padding(top = topPadding).fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
            ) {
                Text(
                    text = current.text,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.body,
                )
            }
        }
    }
}
