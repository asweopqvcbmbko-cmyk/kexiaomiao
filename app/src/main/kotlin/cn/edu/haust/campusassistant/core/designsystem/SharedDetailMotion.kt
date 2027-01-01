package cn.edu.haust.campusassistant.core.designsystem

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.SeekableTransitionState
import androidx.compose.animation.core.TargetBasedAnimation
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.itos.coui.shape.CouiShape
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException

internal enum class SharedDetailMotion(
    val duration: Int,
    private val interactive: Boolean = false,
    enterMillis: Int = duration,
    enterDelay: Int = 0,
    exitMillis: Int = duration,
    separatedPageFade: Boolean = false,
) {
    Open(520, enterMillis = 260, enterDelay = 60, exitMillis = 180),
    Close(420, enterMillis = 220, enterDelay = 40, exitMillis = 200),
    Gesture(420, interactive = true, separatedPageFade = true),
    Reduced(220, interactive = true);

    // Dragging and the release spring already drive progress. Only taps need an easing curve.
    private val curve = if (interactive) LinearEasing else CubicBezierEasing(0.25f, 0f, 0.20f, 1f)
    val card = tween<Rect>(duration, easing = curve)
    val badge = tween<Rect>(if (interactive) duration else 360, easing = curve)

    // Stagger chrome and body opacity so text from both pages does not overlap at mid-gesture.
    // Shared elements use the full interval and remain visible independently in the overlay.
    val pageEnter = fadeIn(
        if (separatedPageFade) tween(210, 210, LinearEasing)
        else if (interactive) tween(duration, easing = LinearEasing)
        else tween(enterMillis, enterDelay),
    )
    val pageExit = fadeOut(
        if (separatedPageFade) tween(210, easing = LinearEasing)
        else if (interactive) tween(duration, easing = LinearEasing)
        else tween(exitMillis),
    )
    val sharedEnter get() = if (interactive) fadeIn(tween(duration, easing = LinearEasing)) else pageEnter
    val sharedExit get() = if (interactive) fadeOut(tween(duration, easing = LinearEasing)) else pageExit

    companion object {
        val settle = spring<Float>(dampingRatio = 1f, stiffness = 340f, visibilityThreshold = 0.005f)
    }
}

internal val LocalDetailMotion = staticCompositionLocalOf { SharedDetailMotion.Open }
private enum class BackPhase { Idle, Dragging, Commit, Cancel }

// Going back to the start on the same timeline avoids creating a new 0% transition.
// This also lets a second drag catch a spring that's still returning to the open page.
private suspend fun <T> SeekableTransitionState<T>.settleAt(destination: T, velocity: Float) {
    if (currentState == targetState || (destination != currentState && destination != targetState)) {
        animateTo(destination, SharedDetailMotion.settle)
        return
    }
    val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
    val finalFraction = if (destination == targetState) 1f else 0f
    if (scale > 0f && fraction != finalFraction) {
        val spring = TargetBasedAnimation(
            SharedDetailMotion.settle, Float.VectorConverter, fraction, finalFraction,
            initialVelocityVector = Float.VectorConverter.convertToVector(velocity * scale),
        )
        val start = withFrameNanos { it }
        while (true) {
            val elapsed = withFrameNanos { ((it - start) / scale).toLong() }
            if (spring.isFinishedFromNanos(elapsed)) break
            seekTo(spring.getValueFromNanos(elapsed).coerceIn(0f, 1f))
        }
    }
    snapTo(destination)
}

/** One timeline for both ends of a shared transition, including predictive back. */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
internal fun <T> SharedDetailLayout(
    target: T,
    backTarget: T,
    depth: (T) -> Int,
    onBack: () -> Unit,
    backEnabled: Boolean = true,
    content: @Composable SharedTransitionScope.(Transition<T>) -> Unit,
) {
    val state = remember { SeekableTransitionState(target) }
    val transition = rememberTransition(state, label = "SharedDetail")
    var phase by remember(target) { mutableStateOf(BackPhase.Idle) }
    var releaseVelocity by remember(target) { mutableStateOf(0f) }
    val latestOnBack by rememberUpdatedState(onBack)
    val latestTarget by rememberUpdatedState(target)
    val ownsBack by rememberUpdatedState(backEnabled)
    val haptics = rememberNativeHaptics()

    // A target change or a new gesture cancels the previous effect. Never pop in finally.
    LaunchedEffect(backEnabled) {
        if (!backEnabled && phase != BackPhase.Idle) phase = BackPhase.Cancel
    }
    LaunchedEffect(target, phase) {
        when (phase) {
            BackPhase.Idle -> {
                // No outer easing: Compose advances the child animations on their own timeline.
                if (state.targetState != target || state.currentState != target) state.animateTo(target)
            }
            BackPhase.Dragging -> Unit
            BackPhase.Commit -> {
                state.settleAt(backTarget, releaseVelocity)
                if (phase == BackPhase.Commit && latestTarget == target && ownsBack) {
                    latestOnBack()
                    // The new target resets the phase, even if the ViewModel emits it asynchronously.
                }
            }
            BackPhase.Cancel -> {
                state.settleAt(target, releaseVelocity)
                phase = BackPhase.Idle
            }
        }
    }

    PredictiveBackHandler(enabled = backEnabled && depth(target) > 0) { events ->
        var dragged = false
        var reversingOpen = false
        var anchor = 0f
        var ticked = false
        var lastFraction = 0f
        var lastNanos = 0L
        var velocity = 0f
        fun recentVelocity(): Float =
            if (System.nanoTime() - lastNanos < 90_000_000L) velocity else 0f
        try {
            events.collect { event ->
                if (latestTarget != target || !ownsBack) return@collect
                if (!dragged) {
                    // Capture at the first sample, not when the handler was composed.
                    reversingOpen = state.currentState == backTarget && state.targetState == target
                    anchor = if (reversingOpen || state.targetState == backTarget) state.fraction else 0f
                    dragged = true
                    phase = BackPhase.Dragging
                }
                val fraction = event.progress.coerceIn(0f, 1f)
                val position = if (reversingOpen) anchor * (1f - fraction) else anchor + (1f - anchor) * fraction
                val now = System.nanoTime()
                val elapsed = (now - lastNanos) / 1_000_000_000f
                if (lastNanos != 0L && elapsed >= 0.001f) {
                    val sample = ((position - lastFraction) / elapsed).coerceIn(-8f, 8f)
                    velocity += (sample - velocity) * (1f - kotlin.math.exp(-elapsed / 0.024f))
                }
                lastNanos = now
                lastFraction = position
                state.seekTo(position, if (reversingOpen) target else backTarget)
                if (!ticked && fraction >= 0.25f) {
                    ticked = true
                    haptics.perform(HapticKind.GESTURE_THRESHOLD)
                } else if (fraction < 0.16f) {
                    ticked = false
                }
            }
            if (latestTarget == target && ownsBack && phase != BackPhase.Commit) {
                haptics.perform(HapticKind.CLICK)
                // A hardware back key / three-button navigation sends an empty flow.
                if (dragged) {
                    releaseVelocity = recentVelocity()
                    phase = BackPhase.Commit
                } else latestOnBack()
            }
        } catch (_: CancellationException) {
            if (dragged && phase == BackPhase.Dragging) {
                releaseVelocity = recentVelocity()
                phase = BackPhase.Cancel
            }
        }
    }

    val motion = when {
        LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER -> SharedDetailMotion.Reduced
        // Keep the opening curve and duration while scrubbing it backwards.
        state.currentState == backTarget && state.targetState == target -> SharedDetailMotion.Open
        phase != BackPhase.Idle -> SharedDetailMotion.Gesture
        depth(target) < depth(state.currentState) -> SharedDetailMotion.Close
        else -> SharedDetailMotion.Open
    }
    CompositionLocalProvider(LocalDetailMotion provides motion) {
        SharedTransitionLayout(modifier = Modifier.fillMaxSize()) {
            content(transition)
            // Intercept taps on either outgoing or incoming content, but keep system back enabled.
            if (phase == BackPhase.Commit) {
                Box(Modifier.fillMaxSize().pointerInput(Unit) {
                    awaitPointerEventScope {
                        while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
                    }
                })
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
internal fun Modifier.sharedDetailBounds(
    scope: SharedTransitionScope?,
    visibility: AnimatedVisibilityScope?,
    key: String,
    badge: Boolean = false,
    clipShape: Shape = if (badge) RoundedCornerShape(6.dp) else CouiShape(20.dp, 2.5f),
    resizeMode: SharedTransitionScope.ResizeMode = SharedTransitionScope.ResizeMode.scaleToBounds(),
): Modifier {
    if (scope == null || visibility == null) return this
    val motion = LocalDetailMotion.current
    if (motion == SharedDetailMotion.Reduced) return this
    val spec = if (badge) motion.badge else motion.card
    return with(scope) {
        this@sharedDetailBounds.sharedBounds(
            sharedContentState = rememberSharedContentState(key),
            animatedVisibilityScope = visibility,
            boundsTransform = { _, _ -> spec },
            // Matched bounds are hoisted out of the fading parent. Crossfade their contents
            // on the same clock so text from the outgoing card cannot show through.
            enter = motion.sharedEnter,
            exit = motion.sharedExit,
            zIndexInOverlay = if (badge) 1f else 0f,
            clipInOverlayDuringTransition = OverlayClip(clipShape),
            resizeMode = resizeMode,
        )
    }
}
