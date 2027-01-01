package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculateCentroidSize
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import kotlin.math.abs
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

internal data class MotionImage(val bitmap: ImageBitmap, val bounds: Rect?)

internal fun fitMotionImage(bounds: Rect, bitmap: ImageBitmap): Rect {
    val fit = minOf(bounds.width / bitmap.width, bounds.height / bitmap.height)
    val half = Offset(bitmap.width * fit / 2f, bitmap.height * fit / 2f)
    return Rect(bounds.center - half, bounds.center + half)
}

@Stable
private class ImageMotionState {
    var zoom by mutableFloatStateOf(1f)
    var pan by mutableStateOf(Offset.Zero)
    var pull by mutableFloatStateOf(0f)
    var animation: Job? = null

    fun constrained(offset: Offset, zoom: Float, fitted: Rect, size: IntSize): Offset {
        val x = ((fitted.width * zoom - size.width) / 2f).coerceAtLeast(0f)
        val y = ((fitted.height * zoom - size.height) / 2f).coerceAtLeast(0f)
        return Offset(offset.x.coerceIn(-x, x), offset.y.coerceIn(-y, y))
    }

    suspend fun settle(targetZoom: Float, targetPan: Offset) {
        val startZoom = zoom
        val startPan = pan
        val startPull = pull
        Animatable(0f).animateTo(1f, spring(dampingRatio = 0.90f, stiffness = 470f)) {
            val t = value.coerceIn(0f, 1f)
            zoom = lerp(startZoom, targetZoom, t)
            pan = Offset(lerp(startPan.x, targetPan.x, t), lerp(startPan.y, targetPan.y, t))
            pull = lerp(startPull, 0f, t)
        }
    }
}

@Composable
internal fun MotionImageViewer(
    image: MotionImage,
    label: String,
    onDismiss: () -> Unit,
    onOpenExternal: (() -> Unit)? = null,
) {
    val state = remember(image.bitmap) { ImageMotionState() }
    var height by remember { mutableFloatStateOf(1f) }
    MotionDialog(
        source = image.bounds,
        onDismiss = onDismiss,
        scrim = Color.Black.copy(alpha = 0.96f),
        dimAmount = { (1f - abs(state.pull) / height * 2f).coerceIn(0f, 1f) },
        destination = { fitMotionImage(it, image.bitmap) },
    ) { close, progress ->
        MotionZoomableImage(
            bitmap = image.bitmap, label = label, state = state, onDismiss = close,
            onHeight = { height = it.coerceAtLeast(1f) },
            transformFraction = progress,
        )
        Row(
            Modifier.fillMaxWidth().statusBarsPadding().padding(16.dp)
                .graphicsLayer { alpha = progress().coerceIn(0f, 1f) },
            horizontalArrangement = if (onOpenExternal == null) Arrangement.End else Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (onOpenExternal != null) LiquidButton("浏览器打开", onOpenExternal, primary = false)
            LiquidCircleButton(onClick = close, size = 40.dp, contentDescription = "关闭图片预览") {
                Icon(Icons.Rounded.Close, null, Modifier.align(Alignment.Center).size(20.dp), tint = Color.White)
            }
        }
    }
}

@Composable
internal fun MotionZoomableImage(
    bitmap: ImageBitmap,
    label: String,
    modifier: Modifier = Modifier,
    onOpen: (() -> Unit)? = null,
) {
    MotionZoomableImage(bitmap, label, remember(bitmap) { ImageMotionState() }, modifier, onOpen = onOpen)
}

@Composable
private fun MotionZoomableImage(
    bitmap: ImageBitmap,
    label: String,
    state: ImageMotionState,
    modifier: Modifier = Modifier,
    onDismiss: (() -> Unit)? = null,
    onOpen: (() -> Unit)? = null,
    onHeight: (Float) -> Unit = {},
    transformFraction: () -> Float = { 1f },
) {
    val scope = rememberCoroutineScope()
    val dismiss by rememberUpdatedState(onDismiss)
    val open by rememberUpdatedState(onOpen)
    Box(
        modifier.fillMaxSize()
            .then(if (onOpen != null) Modifier.semantics {
                onClick(label = "全屏查看图片") { open?.invoke(); true }
            } else Modifier)
            .pointerInput(bitmap) {
                detectTapGestures(
                    onTap = { if (state.zoom <= 1.01f) (open ?: dismiss)?.invoke() },
                    onDoubleTap = { center ->
                        state.animation?.cancel()
                        val target = if (state.zoom > 1.05f) 1f else 2.5f
                        val middle = Offset(size.width / 2f, size.height / 2f)
                        val fitted = fitMotionImage(Rect(0f, 0f, size.width.toFloat(), size.height.toFloat()), bitmap)
                        val offset = if (target == 1f) Offset.Zero else
                            state.constrained((middle - center) * (target - 1f), target, fitted, size)
                        state.animation = scope.launch { state.settle(target, offset) }
                    },
                )
            }
            .pointerInput(bitmap) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    state.animation?.cancel()
                    onHeight(size.height.toFloat())
                    val tracker = VelocityTracker()
                    tracker.addPosition(down.uptimeMillis, down.position)
                    val middle = Offset(size.width / 2f, size.height / 2f)
                    val fitted = fitMotionImage(Rect(0f, 0f, size.width.toFloat(), size.height.toFloat()), bitmap)
                    var cumulative = Offset.Zero
                    var cumulativeZoom = 1f
                    var dragging = false
                    var pinching = false
                    var cancelled = false
                    do {
                        val event = awaitPointerEvent()
                        cancelled = event.changes.any { it.isConsumed }
                        if (cancelled) break
                        val pan = event.calculatePan()
                        val zoom = event.calculateZoom()
                        val centroid = event.calculateCentroid(useCurrent = false)
                        cumulative += pan
                        cumulativeZoom *= zoom
                        if (!dragging) {
                            dragging = cumulative.getDistance() > viewConfiguration.touchSlop ||
                                abs(1f - cumulativeZoom) * event.calculateCentroidSize(useCurrent = false) > viewConfiguration.touchSlop
                        }
                        if (dragging && centroid.x.isFinite()) {
                            pinching = pinching || event.changes.count { it.pressed } > 1
                            if (pinching || state.zoom > 1.01f) {
                                val raw = state.zoom * zoom
                                val next = when {
                                    raw < 1f -> 1f + (raw - 1f) * 0.24f
                                    raw > 4.5f -> 4.5f + (raw - 4.5f) * 0.24f
                                    else -> raw
                                }.coerceIn(0.85f, 4.8f)
                                val factor = next / state.zoom
                                val nextPan = (state.pan - (centroid - middle)) * factor + (centroid - middle) + pan
                                state.zoom = next
                                state.pan = state.constrained(nextPan, next, fitted, size)
                                state.pull = 0f
                            } else if (dismiss != null && abs(cumulative.y) > abs(cumulative.x)) {
                                state.pull += pan.y * (1f - abs(state.pull) / size.height).coerceIn(0.35f, 1f)
                                event.changes.firstOrNull { it.id == down.id }?.let {
                                    tracker.addPosition(it.uptimeMillis, it.position)
                                }
                            }
                            event.changes.filter { it.position != it.previousPosition }.forEach { it.consume() }
                        }
                    } while (event.changes.any { it.pressed })
                    if (dragging) {
                        val velocity = tracker.calculateVelocity().y
                        val shouldDismiss = !cancelled && state.pull > 0f &&
                            (state.pull > size.height * 0.20f || (state.pull > size.height * 0.06f && velocity > size.height))
                        if (shouldDismiss && dismiss != null) dismiss?.invoke()
                        else {
                            val target = state.zoom.coerceIn(1f, 4.5f)
                            state.animation = scope.launch {
                                state.settle(target, state.constrained(state.pan, target, fitted, size))
                            }
                        }
                    }
                }
            },
    ) {
        Image(
            bitmap, label,
            Modifier.fillMaxSize().graphicsLayer {
                val amount = transformFraction().coerceIn(0f, 1f)
                val shrink = (1f - abs(state.pull) / size.height.coerceAtLeast(1f) * 0.55f).coerceIn(0.66f, 1f)
                scaleX = lerp(1f, state.zoom * shrink, amount)
                scaleY = scaleX
                translationX = state.pan.x * amount
                translationY = (state.pan.y + state.pull) * amount
            },
            contentScale = ContentScale.Fit,
        )
    }
}
