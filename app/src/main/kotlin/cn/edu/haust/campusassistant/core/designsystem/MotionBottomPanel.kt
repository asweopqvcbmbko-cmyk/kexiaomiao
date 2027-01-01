package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.Velocity
import com.itos.coui.shape.CouiShape
import androidx.compose.ui.unit.dp

@Composable
internal fun MotionBottomPanel(
    source: Rect?,
    onDismiss: () -> Unit,
    fraction: Float = 0.82f,
    covered: Boolean = false,
    content: @Composable BoxScope.(close: () -> Unit) -> Unit,
) {
    var offset by remember { mutableFloatStateOf(0f) }
    var extent by remember { mutableFloatStateOf(1f) }
    val iris = IrisKeepsake.palette
    val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val depth by animateFloatAsState(if (covered && !reduced) 1f else 0f, label = "covered panel")
    MotionDialog(
        onDismiss = onDismiss,
        source = source,
        dismissOnScrim = true,
        blurBehind = true,
        dimAmount = { 1f - (offset / extent).coerceIn(0f, 0.9f) },
        destination = { it.copy(top = it.bottom - it.height * fraction) },
    ) { close, _ ->
        val closePanel by rememberUpdatedState(close)
        fun movePanel(delta: Float) {
            offset = (offset + delta / (1f + 3f * offset / extent)).coerceIn(0f, extent)
        }
        suspend fun settlePanel(velocity: Float) {
            if (offset > extent * 0.18f || (offset > extent * 0.05f && velocity > extent)) {
                closePanel()
            } else {
                Animatable(offset).animateTo(0f, SleepDownMotionSpecs.spatialSpring) {
                    offset = value.coerceAtLeast(0f)
                }
            }
        }
        val drag = rememberDraggableState(::movePanel)
        val connection = remember(reduced) {
            object : NestedScrollConnection {
                override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                    if (source != NestedScrollSource.UserInput || offset <= 0f || available.y >= 0f) return Offset.Zero
                    val consumed = available.y.coerceAtLeast(-offset)
                    offset += consumed
                    return Offset(0f, consumed)
                }

                override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                    if (source != NestedScrollSource.UserInput || available.y <= 0f) return Offset.Zero
                    if (reduced) return Offset.Zero
                    movePanel(available.y)
                    return Offset(0f, available.y)
                }

                override suspend fun onPreFling(available: Velocity): Velocity {
                    if (offset <= 0f) return Velocity.Zero
                    settlePanel(available.y)
                    return Velocity(0f, available.y)
                }
            }
        }
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().fillMaxHeight(fraction)
                .onSizeChanged { extent = it.height.toFloat().coerceAtLeast(1f) }
                .graphicsLayer {
                    translationY = offset + 12.dp.toPx() * depth
                    scaleX = 1f - 0.04f * depth
                    scaleY = scaleX
                }
                .clip(CouiShape(26.dp, 2.5f)).background(iris.ground)
                .imePadding().navigationBarsPadding().nestedScroll(connection),
        ) {
            Box(Modifier.fillMaxSize().padding(top = 28.dp)) { content(close) }
            Box(
                Modifier.fillMaxWidth().height(28.dp).draggable(
                    drag, Orientation.Vertical, enabled = !reduced, onDragStopped = { settlePanel(it) },
                ),
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(36.dp, 4.dp).clip(CircleShape).background(iris.hairline))
            }
        }
    }
}
