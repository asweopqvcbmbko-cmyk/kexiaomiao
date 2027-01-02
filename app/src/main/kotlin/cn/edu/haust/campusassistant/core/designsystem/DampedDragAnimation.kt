package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.MutatorMutex
import androidx.compose.runtime.Stable
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.util.VelocityTracker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.android.awaitFrame
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlin.math.abs

/**
 * 1:1 复刻 SleepDown-Schedule `DampedDragAnimation.kt`：
 * - value: spring(1f, 1000f, 0.001f)
 * - velocity: spring(0.5f, 300f, 0.01f)（果冻水平拉伸/纵向微压弹簧）
 * - pressProgress: spring(1f, 1000f, 0.001f)
 * - scaleX: spring(0.6f, 250f, 0.001f) / scaleY: spring(0.7f, 250f, 0.001f)
 * - pressedScaleX = 66/56, pressedScaleY = 71/55
 */
@Stable
internal class DampedDragAnimation(
    private val animationScope: CoroutineScope,
    initialValue: Float,
    private val lastIndex: Int,
    private val pressedScaleX: Float = 66f / 56f,
    private val pressedScaleY: Float = 71f / 55f,
) {
    private val valueRange = 0f..lastIndex.coerceAtLeast(1).toFloat()
    private val visibilityThreshold = 0.001f
    private val valueAnimationSpec = spring(1f, 1000f, visibilityThreshold)
    private val velocityAnimationSpec = spring(0.5f, 300f, visibilityThreshold * 10f)
    private val pressProgressAnimationSpec = spring(1f, 1000f, 0.001f)
    private val scaleXAnimationSpec = spring(0.6f, 250f, 0.001f)
    private val scaleYAnimationSpec = spring(0.7f, 250f, 0.001f)

    private val valueAnimation = Animatable(initialValue, visibilityThreshold)
    private val velocityAnimation = Animatable(0f, 5f)
    private val pressProgressAnimation = Animatable(0f, 0.001f)
    private val scaleXAnimation = Animatable(1f, 0.001f)
    private val scaleYAnimation = Animatable(1f, 0.001f)

    private val mutatorMutex = MutatorMutex()
    private val velocityTracker = VelocityTracker()

    val value: Float get() = valueAnimation.value
    val targetValue: Float get() = valueAnimation.targetValue
    val pressProgress: Float get() = pressProgressAnimation.value.coerceIn(0f, 1f)
    val scaleX: Float get() = scaleXAnimation.value
    val scaleY: Float get() = scaleYAnimation.value
    val velocity: Float get() = velocityAnimation.value

    fun press() {
        velocityTracker.resetTracking()
        animationScope.launch {
            launch { pressProgressAnimation.animateTo(1f, pressProgressAnimationSpec) }
            launch { scaleXAnimation.animateTo(pressedScaleX, scaleXAnimationSpec) }
            launch { scaleYAnimation.animateTo(pressedScaleY, scaleYAnimationSpec) }
        }
    }

    fun release() {
        animationScope.launch {
            awaitFrame()
            if (value != targetValue) {
                val threshold = (valueRange.endInclusive - valueRange.start) * 0.025f
                snapshotFlow { valueAnimation.value }
                    .filter { abs(it - valueAnimation.targetValue) < threshold }
                    .first()
            }
            launch { pressProgressAnimation.animateTo(0f, pressProgressAnimationSpec) }
            launch { scaleXAnimation.animateTo(1f, scaleXAnimationSpec) }
            launch { scaleYAnimation.animateTo(1f, scaleYAnimationSpec) }
        }
    }

    fun updateValue(slot: Float) {
        animationScope.launch {
            launch { valueAnimation.animateTo(slot, valueAnimationSpec) { updateVelocity() } }
        }
    }

    fun settleToValue(slot: Float) {
        val target = slot.coerceIn(valueRange)
        animationScope.launch {
            launch { valueAnimation.animateTo(target, valueAnimationSpec) }
            if (velocity != 0f) {
                launch { velocityAnimation.animateTo(0f, velocityAnimationSpec) }
            }
        }
    }

    fun animateToValue(slot: Float) {
        animationScope.launch {
            mutatorMutex.mutate {
                press()
                val target = slot.coerceIn(valueRange)
                launch {
                    valueAnimation.animateTo(target, valueAnimationSpec) { updateVelocity() }
                    // The last sample still contains recent motion. Queue the reset after
                    // that sample, only when this tap actually reached its destination.
                    animateVelocityTo(0f)
                }
                release()
            }
        }
    }

    fun snapValue(slot: Float) {
        val target = slot.coerceIn(valueRange)
        animationScope.launch {
            valueAnimation.snapTo(target)
        }
    }

    private fun updateVelocity() {
        velocityTracker.addPosition(System.currentTimeMillis(), Offset(value, 0f))
        val span = (valueRange.endInclusive - valueRange.start).coerceAtLeast(1f)
        animateVelocityTo(velocityTracker.calculateVelocity().x / span)
    }

    private fun animateVelocityTo(target: Float) {
        animationScope.launch { velocityAnimation.animateTo(target, velocityAnimationSpec) }
    }
}

internal fun applyDockOverscroll(raw: Float, lastIndex: Int): Float {
    val maxIndex = lastIndex.toFloat()
    val edge = raw.coerceIn(0f, maxIndex)
    val excess = raw - edge
    if (excess == 0f) return edge
    val limit = 0.11f
    val resistance = 0.20f
    return edge + excess * limit / (abs(excess) + limit / resistance)
}
