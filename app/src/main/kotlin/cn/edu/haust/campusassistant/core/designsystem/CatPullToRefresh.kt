package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.scraper.model.DataTrustLevel
import kotlin.coroutines.coroutineContext
import kotlin.math.abs
import kotlin.math.exp
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * 真实刷新结果枚举：区分「刷新成功」、「刷新失败」与「结束但无法确认是否更新（NEUTRAL_DONE）」。
 * 禁止将 `refreshing` 从 `true -> false` 直接当作成功。
 */
enum class CatRefreshOutcome {
    IDLE,
    REFRESHING,
    SUCCESS,
    FAILURE,
    NEUTRAL_DONE,
}

enum class CatPullVisualPhase {
    IDLE,
    PULLING,
    ARMED,
    REFRESHING,
    SUCCESS_NOD,
    FAILURE_DROOP,
    NEUTRAL_SETTLE,
}

data class CampusRefreshFingerprint(
    val coursesFetchedAt: Long? = null,
    val examsFetchedAt: Long? = null,
    val gradesFetchedAt: Long? = null,
) {
    companion object {
        fun of(snapshot: CampusSnapshot): CampusRefreshFingerprint = CampusRefreshFingerprint(
            coursesFetchedAt = snapshot.courses.fetchedAt,
            examsFetchedAt = snapshot.exams.fetchedAt,
            gradesFetchedAt = snapshot.grades.fetchedAt,
        )
    }
}

/**
 * 指数阻尼下拉距离计算：跟手柔和，绝不硬撞上限。
 */
fun computeCatPullDampedPx(rawPullPx: Float, maxPullPx: Float): Float {
    if (rawPullPx <= 0f || maxPullPx <= 0f) return 0f
    return maxPullPx * (1f - exp(-rawPullPx / (maxPullPx * 1.15f)))
}

/**
 * 带迟滞回差的刷新阈值判定，防止手指在阈值线附近轻微抖动时反复震动/切态。
 */
fun evaluateCatPullThreshold(
    dampedPx: Float,
    thresholdPx: Float,
    wasArmed: Boolean,
): Boolean {
    if (thresholdPx <= 0f) return false
    return if (wasArmed) {
        dampedPx >= thresholdPx * 0.82f
    } else {
        dampedPx >= thresholdPx
    }
}

/**
 * 严格基于真实数据指纹与可信度判定教务刷新结果。
 */
fun resolveCampusRefreshOutcome(
    before: CampusRefreshFingerprint,
    after: CampusSnapshot,
): CatRefreshOutcome {
    val trusted = setOf(DataTrustLevel.TRUSTED_LIVE, DataTrustLevel.TRUSTED_EMPTY)
    if (
        after.authExpired ||
        after.courses.trust == DataTrustLevel.NETWORK_OR_PARSE_ERROR ||
        after.exams.trust == DataTrustLevel.NETWORK_OR_PARSE_ERROR
    ) {
        return CatRefreshOutcome.FAILURE
    }
    val hasFreshTimestamp =
        (after.courses.fetchedAt != null && after.courses.fetchedAt != before.coursesFetchedAt) ||
        (after.exams.fetchedAt != null && after.exams.fetchedAt != before.examsFetchedAt) ||
        (after.grades.fetchedAt != null && after.grades.fetchedAt != before.gradesFetchedAt)
    return if (after.courses.trust in trusted && after.exams.trust in trusted && hasFreshTimestamp) {
        CatRefreshOutcome.SUCCESS
    } else {
        CatRefreshOutcome.NEUTRAL_DONE
    }
}

/**
 * 原生猫咪下拉刷新容器：
 * - 严格仅响应 `NestedScrollSource.UserInput` 且纵向分量大于横向分量，避免抢占 `HorizontalPager` 与边缘返回；
 * - 到顶继续下拉露出科小喵，越过阈值竖耳 + 单次轻触觉，回拖可无缝取消；
 * - 已有刷新进行中时严禁重复触发；
 * - 仅根据真实 `outcome` 播放成功点头 / 失败垂耳 / 中性收起，尊重低功耗与动画缩放 0。
 */
@Composable
fun CatPullToRefreshContainer(
    refreshing: Boolean,
    enabled: Boolean,
    outcome: CatRefreshOutcome? = null,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    threshold: Dp = 68.dp,
    maxPull: Dp = 112.dp,
    restingHeight: Dp = 58.dp,
    indicatorTopPadding: Dp? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val haptics = rememberNativeHaptics()
    val dark = LocalIsDarkTheme.current
    val iris = IrisKeepsake.palette
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER

    val thresholdPx = with(density) { threshold.toPx() }
    val maxPullPx = with(density) { maxPull.toPx() }
    val restingPx = with(density) { restingHeight.toPx() }

    val pullOffset = remember { Animatable(0f) }
    val reactionProgress = remember { Animatable(0f) }
    var rawAccumulatedPull by remember { mutableStateOf(0f) }
    var armed by remember { mutableStateOf(false) }
    var visualPhase by remember { mutableStateOf(CatPullVisualPhase.IDLE) }
    var triggeredByGesture by remember { mutableStateOf(false) }
    var wasRefreshing by remember { mutableStateOf(refreshing) }
    var settleJob by remember { mutableStateOf<Job?>(null) }

    val latestEnabled by rememberUpdatedState(enabled)
    val latestRefreshing by rememberUpdatedState(refreshing)
    val latestOnRefresh by rememberUpdatedState(onRefresh)
    val latestOutcome by rememberUpdatedState(outcome)

    LaunchedEffect(refreshing) {
        val prev = wasRefreshing
        wasRefreshing = refreshing
        if (refreshing) {
            settleJob?.cancel()
            armed = false
            rawAccumulatedPull = 0f
            visualPhase = CatPullVisualPhase.REFRESHING
            if (triggeredByGesture || pullOffset.value > 2f) {
                val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
                if (scale <= 0f) {
                    pullOffset.snapTo(restingPx)
                } else {
                    pullOffset.animateTo(restingPx, spring(dampingRatio = 0.88f, stiffness = 360f))
                }
            }
        } else if (prev) {
            val resolved = latestOutcome ?: CatRefreshOutcome.NEUTRAL_DONE
            val fromGesture = triggeredByGesture || pullOffset.value > 4f
            val showOutcomePill = fromGesture ||
                resolved == CatRefreshOutcome.SUCCESS ||
                resolved == CatRefreshOutcome.FAILURE
            triggeredByGesture = false
            if (!showOutcomePill) {
                visualPhase = CatPullVisualPhase.IDLE
                pullOffset.snapTo(0f)
                return@LaunchedEffect
            }
            val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
            settleJob?.cancel()
            settleJob = scope.launch {
                when (resolved) {
                    CatRefreshOutcome.SUCCESS -> {
                        visualPhase = CatPullVisualPhase.SUCCESS_NOD
                        haptics.perform(HapticKind.CONFIRM)
                        if (scale > 0f) {
                            reactionProgress.snapTo(0f)
                            reactionProgress.animateTo(1f, tween(520))
                            delay(160L)
                        }
                    }
                    CatRefreshOutcome.FAILURE -> {
                        visualPhase = CatPullVisualPhase.FAILURE_DROOP
                        haptics.perform(HapticKind.REJECT)
                        if (scale > 0f) {
                            reactionProgress.snapTo(0f)
                            reactionProgress.animateTo(1f, tween(560))
                            delay(240L)
                        }
                    }
                    else -> {
                        visualPhase = CatPullVisualPhase.NEUTRAL_SETTLE
                        if (scale > 0f) delay(120L)
                    }
                }
                if (scale <= 0f) {
                    pullOffset.snapTo(0f)
                } else {
                    pullOffset.animateTo(0f, spring(dampingRatio = 0.92f, stiffness = 380f))
                }
                reactionProgress.snapTo(0f)
                visualPhase = CatPullVisualPhase.IDLE
            }
        }
    }

    val nestedScrollConnection = remember(thresholdPx, maxPullPx, restingPx) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput) return Offset.Zero
                if (latestRefreshing || visualPhase == CatPullVisualPhase.REFRESHING) return Offset.Zero
                if (available.y < 0f && pullOffset.value > 0f) {
                    settleJob?.cancel()
                    val nextRaw = (rawAccumulatedPull + available.y).coerceAtLeast(0f)
                    rawAccumulatedPull = nextRaw
                    val damped = computeCatPullDampedPx(nextRaw, maxPullPx)
                    val nextArmed = evaluateCatPullThreshold(damped, thresholdPx, armed)
                    armed = nextArmed
                    visualPhase = when {
                        damped <= 1f -> CatPullVisualPhase.IDLE
                        nextArmed -> CatPullVisualPhase.ARMED
                        else -> CatPullVisualPhase.PULLING
                    }
                    scope.launch { pullOffset.snapTo(damped) }
                    return Offset(0f, available.y)
                }
                return Offset.Zero
            }

            override fun onPostScroll(
                consumed: Offset,
                available: Offset,
                source: NestedScrollSource,
            ): Offset {
                if (source != NestedScrollSource.UserInput) return Offset.Zero
                if (!latestEnabled || latestRefreshing || visualPhase == CatPullVisualPhase.REFRESHING) {
                    return Offset.Zero
                }
                if (available.y <= 0f) return Offset.Zero
                // Avoid fighting HorizontalPager swipes or diagonal edge-back drags
                if (abs(available.y) < abs(available.x) * 1.15f) return Offset.Zero
                settleJob?.cancel()
                rawAccumulatedPull = (rawAccumulatedPull + available.y).coerceAtLeast(0f)
                val damped = computeCatPullDampedPx(rawAccumulatedPull, maxPullPx)
                val nextArmed = evaluateCatPullThreshold(damped, thresholdPx, armed)
                if (nextArmed && !armed) {
                    haptics.perform(HapticKind.GESTURE_THRESHOLD)
                }
                armed = nextArmed
                visualPhase = if (nextArmed) CatPullVisualPhase.ARMED else CatPullVisualPhase.PULLING
                scope.launch { pullOffset.snapTo(damped) }
                return Offset(0f, available.y)
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (pullOffset.value <= 0f && rawAccumulatedPull <= 0f) return Velocity.Zero
                if (latestRefreshing || visualPhase == CatPullVisualPhase.REFRESHING) {
                    rawAccumulatedPull = 0f
                    armed = false
                    return Velocity.Zero
                }
                val shouldRefresh = armed && latestEnabled && !latestRefreshing
                rawAccumulatedPull = 0f
                armed = false
                if (shouldRefresh) {
                    triggeredByGesture = true
                    visualPhase = CatPullVisualPhase.REFRESHING
                    latestOnRefresh()
                    val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
                    if (scale <= 0f) {
                        pullOffset.snapTo(restingPx)
                    } else {
                        pullOffset.animateTo(restingPx, spring(dampingRatio = 0.88f, stiffness = 360f))
                    }
                    // Guard against callers that ignore onRefresh() without toggling refreshing = true
                    settleJob?.cancel()
                    settleJob = scope.launch {
                        delay(400L)
                        if (!latestRefreshing && visualPhase == CatPullVisualPhase.REFRESHING) {
                            triggeredByGesture = false
                            visualPhase = CatPullVisualPhase.NEUTRAL_SETTLE
                            val curScale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
                            if (curScale <= 0f) pullOffset.snapTo(0f)
                            else pullOffset.animateTo(0f, spring(dampingRatio = 0.92f, stiffness = 380f))
                            visualPhase = CatPullVisualPhase.IDLE
                        }
                    }
                } else {
                    visualPhase = CatPullVisualPhase.IDLE
                    val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
                    if (scale <= 0f) {
                        pullOffset.snapTo(0f)
                    } else {
                        pullOffset.animateTo(0f, spring(dampingRatio = 0.88f, stiffness = 380f))
                    }
                }
                return available
            }
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .nestedScroll(nestedScrollConnection),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    translationY = pullOffset.value * 0.42f
                },
            content = content,
        )

        val showIndicator = visualPhase != CatPullVisualPhase.IDLE || pullOffset.value > 2f
        AnimatedVisibility(
            visible = showIndicator,
            enter = fadeIn(tween(120)),
            exit = fadeOut(tween(160)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .then(
                    if (indicatorTopPadding != null) {
                        Modifier.padding(top = indicatorTopPadding)
                    } else {
                        Modifier.statusBarsPadding().padding(top = 6.dp)
                    },
                ),
        ) {
            val petFrame = when (visualPhase) {
                CatPullVisualPhase.REFRESHING -> KxmPetFrame.THINKING
                CatPullVisualPhase.ARMED -> KxmPetFrame.TALKING
                CatPullVisualPhase.SUCCESS_NOD -> KxmPetFrame.IDLE
                CatPullVisualPhase.FAILURE_DROOP -> KxmPetFrame.BLINK
                else -> KxmPetFrame.IDLE
            }
            val petBitmap = rememberKxmPetBitmap(petFrame)
            val statusLabel = when (visualPhase) {
                CatPullVisualPhase.PULLING -> "继续下拉刷新"
                CatPullVisualPhase.ARMED -> "松开即可刷新"
                CatPullVisualPhase.REFRESHING -> "科小喵正在同步…"
                CatPullVisualPhase.SUCCESS_NOD -> "已同步最新"
                CatPullVisualPhase.FAILURE_DROOP -> "同步未完成，保留旧内容"
                CatPullVisualPhase.NEUTRAL_SETTLE -> "刷新已结束"
                CatPullVisualPhase.IDLE -> ""
            }
            val accentTint = when (visualPhase) {
                CatPullVisualPhase.SUCCESS_NOD -> iris.hueTeal
                CatPullVisualPhase.FAILURE_DROOP -> iris.hueRose
                CatPullVisualPhase.ARMED -> iris.iris
                else -> iris.grey
            }
            val busyTilt = if (visualPhase == CatPullVisualPhase.REFRESHING && !lowPower && LocalMotionPageVisible.current) {
                val inf = rememberInfiniteTransition(label = "catPullBusy")
                val tilt by inf.animateFloat(
                    initialValue = -6f,
                    targetValue = 6f,
                    animationSpec = infiniteRepeatable(
                        animation = tween(680, easing = EaseInOutSine),
                        repeatMode = RepeatMode.Reverse,
                    ),
                    label = "catPullTilt",
                )
                tilt
            } else 0f

            Surface(
                shape = CircleShape,
                color = if (dark) Color(0xEC1B2338) else Color(0xF5FFFFFF),
                border = BorderStroke(0.8.dp, if (dark) Color(0x36B9D3FF) else Color(0x1E293C69)),
                shadowElevation = 6.dp,
                modifier = Modifier
                    .height(42.dp)
                    .graphicsLayer {
                        val norm = (pullOffset.value / thresholdPx).coerceIn(0f, 1.1f)
                        val r = reactionProgress.value
                        val isRestingPhase = visualPhase == CatPullVisualPhase.REFRESHING ||
                            visualPhase == CatPullVisualPhase.SUCCESS_NOD ||
                            visualPhase == CatPullVisualPhase.FAILURE_DROOP ||
                            visualPhase == CatPullVisualPhase.NEUTRAL_SETTLE
                        translationY = if (isRestingPhase && pullOffset.value < restingPx) {
                            0f
                        } else {
                            (pullOffset.value - restingPx).coerceIn(-44f, 34f) * 0.45f
                        }
                        val scale = 0.84f + 0.16f * norm.coerceAtMost(1f)
                        val nodY = if (visualPhase == CatPullVisualPhase.SUCCESS_NOD) {
                            kotlin.math.sin(r * kotlin.math.PI * 4.0).toFloat() * 3.5.dp.toPx() * (1f - r)
                        } else if (visualPhase == CatPullVisualPhase.FAILURE_DROOP) {
                            2.5.dp.toPx() * kotlin.math.sin(r * kotlin.math.PI).toFloat()
                        } else 0f
                        val droopRot = when (visualPhase) {
                            CatPullVisualPhase.FAILURE_DROOP -> -7f * kotlin.math.sin(r * kotlin.math.PI).toFloat()
                            CatPullVisualPhase.ARMED -> 3.5f
                            else -> 0f
                        }
                        scaleX = scale
                        scaleY = scale
                        translationY += nodY
                        rotationZ = droopRot
                    }
                    .semantics {
                        contentDescription = statusLabel
                    },
            ) {
                Row(
                    modifier = Modifier.padding(start = 7.dp, end = 13.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .graphicsLayer {
                                val r = reactionProgress.value
                                val earPerk = if (visualPhase == CatPullVisualPhase.ARMED) 1.10f else 1f
                                val nodRot = if (visualPhase == CatPullVisualPhase.SUCCESS_NOD) {
                                    kotlin.math.sin(r * kotlin.math.PI * 4.0).toFloat() * 10f * (1f - r)
                                } else 0f
                                transformOrigin = TransformOrigin(0.5f, 0.85f)
                                scaleX = earPerk
                                scaleY = if (visualPhase == CatPullVisualPhase.FAILURE_DROOP) 0.94f else earPerk
                                rotationZ = busyTilt + nodRot
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (petBitmap != null) {
                            Image(
                                bitmap = petBitmap,
                                contentDescription = null,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            Text("🐱", fontSize = 18.sp)
                        }
                    }
                    if (visualPhase == CatPullVisualPhase.REFRESHING) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(13.dp),
                            color = iris.iris,
                            strokeWidth = 1.8.dp,
                        )
                    }
                    Text(
                        text = statusLabel,
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        ),
                        color = if (visualPhase == CatPullVisualPhase.SUCCESS_NOD || visualPhase == CatPullVisualPhase.FAILURE_DROOP) {
                            accentTint
                        } else {
                            iris.ink
                        },
                        maxLines = 1,
                    )
                }
            }
        }
    }
}
