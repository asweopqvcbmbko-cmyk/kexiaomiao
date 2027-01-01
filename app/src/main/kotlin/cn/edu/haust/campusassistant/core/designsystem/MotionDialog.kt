package cn.edu.haust.campusassistant.core.designsystem

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.spring
import androidx.compose.runtime.mutableFloatStateOf
import kotlin.math.exp
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.runtime.SideEffect
import android.view.WindowManager
import android.os.Build
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.snapshotFlow
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionOnScreen
import androidx.compose.ui.util.lerp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException

/** Screen coordinates allow a thumbnail and a dialog to be in different Android windows. */
internal fun LayoutCoordinates.motionBoundsOnScreen(): Rect? {
    if (!isAttached) return null
    val origin = positionOnScreen()
    if (!origin.x.isFinite() || !origin.y.isFinite() || boundsInWindow().isEmpty) return null
    return Rect(origin.x, origin.y, origin.x + size.width, origin.y + size.height)
}

@Composable
internal fun MotionDialog(
    onDismiss: () -> Unit,
    source: Rect? = null,
    canClose: () -> Boolean = { true },
    onBackLayer: () -> Unit = {},
    scrim: Color = Color.Black.copy(alpha = 0.40f),
    dimAmount: () -> Float = { 1f },
    dismissOnScrim: Boolean = false,
    blurBehind: Boolean = false,
    destination: (Rect) -> Rect = { it },
    content: @Composable BoxScope.(close: () -> Unit, progress: () -> Float) -> Unit,
) {
    val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        val view = LocalView.current
        val window = (view.parent as? DialogWindowProvider)?.window
        val blurLimit = with(LocalDensity.current) { 12.dp.toPx() }
        SideEffect {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            window?.setWindowAnimations(0)
        }
        val progress = remember(reduced) { Animatable(if (reduced) 1f else 0f) }
        LaunchedEffect(window, blurBehind, reduced, blurLimit) {
            if (window == null || !blurBehind || reduced || Build.VERSION.SDK_INT < 31) return@LaunchedEffect
            if (!window.windowManager.isCrossWindowBlurEnabled) return@LaunchedEffect
            window.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
            try {
                snapshotFlow { ((progress.value * dimAmount()).coerceIn(0f, 1f) * blurLimit / 3f).roundToInt() * 3 }
                    .collect { radius ->
                        val attrs = window.attributes
                        if (attrs.blurBehindRadius != radius) {
                            attrs.blurBehindRadius = radius
                            window.attributes = attrs
                        }
                    }
            } finally {
                window.clearFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
            }
        }
        var viewport by remember { mutableStateOf<Rect?>(null) }
        var closing by remember { mutableStateOf(false) }
        var seeking by remember { mutableStateOf(false) }
        var releaseVelocity by remember { mutableFloatStateOf(0f) }
        var releasedGesture by remember { mutableStateOf(false) }
        val settle = remember { spring<Float>(dampingRatio = 1f, stiffness = 340f, visibilityThreshold = 0.005f) }
        val close: () -> Unit = { closing = true }
        suspend fun settleGesture(at: Float) {
            progress.animateTo(at, settle, initialVelocity = releaseVelocity)
            releaseVelocity = 0f
            releasedGesture = false
        }
        LaunchedEffect(closing, viewport != null, seeking) {
            if (closing) {
                if (!reduced) {
                    if (releasedGesture) settleGesture(0f)
                    else progress.animateTo(0f, tween(230, easing = SleepDownMotionSpecs.detailEasing))
                }
                onDismiss()
            } else if (viewport != null && !reduced && !seeking) {
                if (releasedGesture) settleGesture(1f)
                else progress.animateTo(1f, tween(300, easing = SleepDownMotionSpecs.detailEasing))
            }
        }
        PredictiveBackHandler(enabled = !closing) { events ->
            val preview = canClose()
            val start = progress.value
            var lastNanos = 0L
            var lastPosition = start
            var velocity = 0f
            if (preview) seeking = true
            try {
                events.collect { event ->
                    if (preview && !reduced) {
                        val position = start * (1f - event.progress.coerceIn(0f, 1f))
                        val now = System.nanoTime()
                        val elapsed = (now - lastNanos) / 1_000_000_000f
                        if (lastNanos != 0L && elapsed >= 0.001f) {
                            val sample = ((position - lastPosition) / elapsed).coerceIn(-8f, 8f)
                            velocity += (sample - velocity) * (1f - exp(-elapsed / 0.024f))
                        }
                        lastNanos = now
                        lastPosition = position
                        progress.snapTo(position)
                    }
                }
                if (preview) close() else onBackLayer()
            } catch (_: CancellationException) {
                // The open effect resumes from the currently displayed fraction.
            } finally {
                releasedGesture = lastNanos != 0L
                releaseVelocity = if (releasedGesture && System.nanoTime() - lastNanos < 90_000_000L) velocity else 0f
                seeking = false
            }
        }
        Box(Modifier.fillMaxSize().onGloballyPositioned { viewport = it.motionBoundsOnScreen() }) {
            val scrimClick = if (dismissOnScrim) Modifier.clickable(
                interactionSource = remember { MutableInteractionSource() }, indication = null,
                onClickLabel = "关闭面板", onClick = close,
            ) else Modifier
            Box(Modifier.fillMaxSize().then(scrimClick).graphicsLayer {
                alpha = (progress.value * dimAmount()).coerceIn(0f, 1f)
            }.background(scrim))
            Box(
                Modifier.fillMaxSize().graphicsLayer {
                    val screen = viewport
                    val target = screen?.let(destination)
                    val fraction = progress.value.coerceIn(0f, 1f)
                    if (!reduced && target != null && source != null && !target.isEmpty && !source.isEmpty) {
                        val xScale = lerp(source.width / target.width, 1f, fraction)
                        val yScale = lerp(source.height / target.height, 1f, fraction)
                        transformOrigin = TransformOrigin.Center
                        scaleX = xScale
                        scaleY = yScale
                        val localCenter = target.center - screen.center
                        val translation = (source.center - target.center) * (1f - fraction)
                        translationX = translation.x - localCenter.x * (xScale - 1f)
                        translationY = translation.y - localCenter.y * (yScale - 1f)
                    } else if (!reduced) {
                        scaleX = lerp(0.97f, 1f, fraction)
                        scaleY = scaleX
                        translationY = size.height * 0.035f * (1f - fraction)
                    }
                    alpha = if (source != null) lerp(0.72f, 1f, fraction) else fraction
                },
            ) { content(close) { progress.value } }
        }
    }
}
