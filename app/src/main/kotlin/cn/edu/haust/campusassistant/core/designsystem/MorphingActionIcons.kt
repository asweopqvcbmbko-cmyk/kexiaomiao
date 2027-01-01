package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.coroutines.coroutineContext
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

enum class FavoriteIconStyle { HEART, BOOKMARK }

enum class DownloadVisualState {
    IDLE,
    INDETERMINATE,
    PROGRESS,
    SUCCESS,
    FAILED,
}

data class DownloadIconState(
    val status: DownloadVisualState = DownloadVisualState.IDLE,
    val progress: Float? = null,
)

/**
 * 收藏/书签动态图标：
 * - 按稳定 `itemId` 跟踪状态，列表滚出再滚入/复用时不重播动画；
 * - 仅在真实状态变化时播放颜色渐变（180ms）、轻回弹缩放与 6 点粒子扩散；
 * - 支持 `pending` 禁止重复点击、`errorPulseKey` 失败回滚轻微抖动。
 */
@Composable
fun MorphingFavoriteIcon(
    itemId: String,
    selected: Boolean,
    onToggle: (() -> Unit)?,
    modifier: Modifier = Modifier,
    style: FavoriteIconStyle = FavoriteIconStyle.HEART,
    activeTint: Color = IrisKeepsake.palette.hueRose,
    inactiveTint: Color = IrisKeepsake.palette.grey,
    selectedDescription: String = "取消收藏",
    unselectedDescription: String = "收藏资料",
    iconSize: Dp = 21.dp,
    pending: Boolean = false,
    errorPulseKey: Int = 0,
) {
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val popScale = remember { Animatable(1f) }
    val burstProgress = remember { Animatable(0f) }
    val shakeOffset = remember { Animatable(0f) }
    var lastItemId by remember { mutableStateOf(itemId) }
    var lastSelected by remember { mutableStateOf(selected) }
    var lastErrorKey by remember { mutableStateOf(errorPulseKey) }

    val tint by animateColorAsState(
        targetValue = if (selected) activeTint else inactiveTint,
        animationSpec = tween(durationMillis = if (lowPower) 0 else 180),
        label = "morphFavTint",
    )

    LaunchedEffect(itemId, selected) {
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (itemId != lastItemId) {
            // Item recycled or switched: snap cleanly with ZERO replay
            lastItemId = itemId
            lastSelected = selected
            popScale.snapTo(1f)
            burstProgress.snapTo(0f)
            return@LaunchedEffect
        }
        if (selected != lastSelected) {
            lastSelected = selected
            if (scale <= 0f || lowPower) {
                popScale.snapTo(1f)
                burstProgress.snapTo(0f)
                return@LaunchedEffect
            }
            if (selected) {
                popScale.snapTo(0.82f)
                burstProgress.snapTo(0f)
                popScale.animateTo(1.18f, tween(110))
                burstProgress.animateTo(1f, tween(240))
                popScale.animateTo(1f, spring(dampingRatio = 0.62f, stiffness = 520f))
                burstProgress.snapTo(0f)
            } else {
                popScale.snapTo(1f)
                popScale.animateTo(0.86f, tween(90))
                popScale.animateTo(1f, spring(dampingRatio = 0.80f, stiffness = 460f))
            }
        }
    }

    LaunchedEffect(itemId, errorPulseKey) {
        if (itemId != lastItemId) {
            lastErrorKey = errorPulseKey
            shakeOffset.snapTo(0f)
            return@LaunchedEffect
        }
        if (errorPulseKey != lastErrorKey && errorPulseKey > 0) {
            lastErrorKey = errorPulseKey
            val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
            if (scale <= 0f) {
                shakeOffset.snapTo(0f)
            } else {
                shakeOffset.snapTo(0f)
                shakeOffset.animateTo(1f, tween(260))
                shakeOffset.snapTo(0f)
            }
        }
    }

    val icon = when (style) {
        FavoriteIconStyle.HEART -> if (selected) Icons.Rounded.Favorite else Icons.Outlined.FavoriteBorder
        FavoriteIconStyle.BOOKMARK -> if (selected) Icons.Rounded.Bookmark else Icons.Outlined.BookmarkBorder
    }

    Box(
        modifier = modifier
            .then(
                if (onToggle == null) Modifier else Modifier
                    .defaultMinSize(minWidth = 44.dp, minHeight = 44.dp)
                    .semantics {
                        contentDescription = if (selected) selectedDescription else unselectedDescription
                    }
                    .irisPress(onClick = onToggle, enabled = !pending),
            )
            .graphicsLayer {
                val shake = shakeOffset.value
                translationX = if (shake > 0f) sin(shake * PI * 4.0).toFloat() * 4.dp.toPx() * (1f - shake) else 0f
                alpha = if (pending) 0.58f else 1f
            },
        contentAlignment = Alignment.Center,
    ) {
        if (!lowPower) {
            Canvas(Modifier.size(iconSize + 16.dp)) {
                val b = burstProgress.value
                if (b in 0.01f..0.99f) {
                    val alpha = (1f - b) * 0.72f
                    val radius = (size.minDimension * 0.28f) + (size.minDimension * 0.24f) * b
                    val dotR = 2.dp.toPx() * (1f - b * 0.45f)
                    for (i in 0 until 6) {
                        val angle = (i * 60.0 - 90.0) * PI / 180.0
                        drawCircle(
                            color = activeTint.copy(alpha = alpha),
                            radius = dotR,
                            center = center + Offset(
                                x = (cos(angle) * radius).toFloat(),
                                y = (sin(angle) * radius).toFloat(),
                            ),
                        )
                    }
                }
            }
        }
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = tint,
            modifier = Modifier
                .size(iconSize)
                .graphicsLayer {
                    scaleX = popScale.value
                    scaleY = popScale.value
                },
        )
    }
}

/**
 * 完成勾选动态圆环：
 * - 按稳定 `itemId` 保存状态，滚出再滚入不重播；
 * - 真实勾选时播放圆环填充 + 两段对勾笔迹 + 轻微弹跳。
 */
@Composable
fun MorphingCheckIcon(
    itemId: String,
    checked: Boolean,
    contentDescription: String,
    idleColor: Color,
    accentColor: Color,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val haptics = rememberNativeHaptics()
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val checkInk = accentColor.readableInk()
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()

    val fillAnim = remember { Animatable(if (checked) 1f else 0f) }
    val tickAnim = remember { Animatable(if (checked) 1f else 0f) }
    val popAnim = remember { Animatable(1f) }
    val pressAnim = remember { Animatable(1f) }
    var lastItemId by remember { mutableStateOf(itemId) }
    var lastChecked by remember { mutableStateOf(checked) }

    LaunchedEffect(pressed) {
        val target = if (pressed && enabled) 0.85f else 1f
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (scale <= 0f) pressAnim.snapTo(target)
        else pressAnim.animateTo(target, if (pressed) spring(dampingRatio = 0.86f, stiffness = 820f) else spring(dampingRatio = 0.72f, stiffness = 460f))
    }

    LaunchedEffect(itemId, checked) {
        val target = if (checked) 1f else 0f
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (itemId != lastItemId) {
            lastItemId = itemId
            lastChecked = checked
            fillAnim.snapTo(target)
            tickAnim.snapTo(target)
            popAnim.snapTo(1f)
            return@LaunchedEffect
        }
        if (checked != lastChecked) {
            lastChecked = checked
            if (scale <= 0f || lowPower) {
                fillAnim.snapTo(target)
                tickAnim.snapTo(target)
                popAnim.snapTo(1f)
                return@LaunchedEffect
            }
            if (checked) {
                fillAnim.animateTo(1f, tween(180))
                tickAnim.animateTo(1f, tween(170))
                popAnim.snapTo(0.90f)
                popAnim.animateTo(1.12f, tween(100))
                popAnim.animateTo(1f, spring(dampingRatio = 0.66f, stiffness = 480f))
            } else {
                tickAnim.animateTo(0f, tween(110))
                fillAnim.animateTo(0f, tween(160))
                popAnim.snapTo(1f)
            }
        }
    }

    Box(
        modifier = modifier
            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
            .semantics { this.contentDescription = contentDescription }
            .toggleable(
                value = checked,
                role = Role.Checkbox,
                enabled = enabled,
                interactionSource = interaction,
                indication = null,
            ) {
                haptics.perform(if (it) HapticKind.CONFIRM else HapticKind.TICK)
                onToggle()
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(
            modifier = Modifier
                .size(23.dp)
                .graphicsLayer {
                    val s = pressAnim.value * popAnim.value
                    scaleX = s
                    scaleY = s
                },
        ) {
            val p = fillAnim.value.coerceIn(0f, 1f)
            val r = (size.minDimension - 1.6.dp.toPx()) / 2f
            drawCircle(lerp(idleColor, accentColor, p), r, style = Stroke(1.55.dp.toPx()))
            if (p > 0f) drawCircle(accentColor, r * p)
            val v = tickAnim.value.coerceIn(0f, 1f)
            if (v > 0f) {
                val a = center + Offset(-0.48f, 0.00f) * r
                val b = center + Offset(-0.13f, 0.34f) * r
                val c = center + Offset(0.52f, -0.36f) * r
                val pen = 2.dp.toPx()
                drawLine(checkInk, a, a + (b - a) * (v / 0.34f).coerceAtMost(1f), pen, StrokeCap.Round)
                if (v > 0.34f) drawLine(checkInk, b, b + (c - b) * ((v - 0.34f) / 0.66f), pen, StrokeCap.Round)
            }
        }
    }
}

/**
 * 下载状态动态图标（空闲箭头 → 不定旋转/定量进度环 → 成功对勾 / 失败重试叉号）。
 * 同样按稳定 `itemId` 防止列表复用重播。
 */
@Composable
fun MorphingDownloadIcon(
    itemId: String,
    state: DownloadIconState,
    modifier: Modifier = Modifier,
    tint: Color = IrisKeepsake.palette.iris,
    successTint: Color = IrisKeepsake.palette.hueTeal,
    errorTint: Color = IrisKeepsake.palette.hueRose,
    size: Dp = 20.dp,
) {
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val progressAnim = remember { Animatable(state.progress?.coerceIn(0f, 1f) ?: 0f) }
    val statusAnim = remember { Animatable(1f) }
    var lastItemId by remember { mutableStateOf(itemId) }
    var lastStatus by remember { mutableStateOf(state.status) }

    LaunchedEffect(itemId, state.status) {
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (itemId != lastItemId) {
            lastItemId = itemId
            lastStatus = state.status
            statusAnim.snapTo(1f)
            progressAnim.snapTo(state.progress?.coerceIn(0f, 1f) ?: 0f)
            return@LaunchedEffect
        }
        if (state.status != lastStatus) {
            lastStatus = state.status
            if (scale <= 0f || lowPower) {
                statusAnim.snapTo(1f)
            } else {
                statusAnim.snapTo(0f)
                statusAnim.animateTo(1f, tween(if (state.status == DownloadVisualState.FAILED) 260 else 240))
            }
        }
    }

    LaunchedEffect(itemId, state.progress) {
        val target = state.progress?.coerceIn(0f, 1f) ?: 0f
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (scale <= 0f || lowPower || state.status != DownloadVisualState.PROGRESS) {
            progressAnim.snapTo(target)
        } else {
            progressAnim.animateTo(target, tween(180))
        }
    }

    val spinAngle = if (state.status == DownloadVisualState.INDETERMINATE && !lowPower && LocalMotionPageVisible.current) {
        val inf = rememberInfiniteTransition(label = "downloadSpin")
        val deg by inf.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Restart),
            label = "downloadSpinDeg",
        )
        deg
    } else 0f

    val semanticLabel = when (state.status) {
        DownloadVisualState.IDLE -> "下载"
        DownloadVisualState.INDETERMINATE -> "正在下载"
        DownloadVisualState.PROGRESS -> "正在下载 ${((state.progress ?: 0f) * 100).toInt()}%"
        DownloadVisualState.SUCCESS -> "下载完成"
        DownloadVisualState.FAILED -> "下载失败，可重试"
    }

    val activeColor = when (state.status) {
        DownloadVisualState.SUCCESS -> successTint
        DownloadVisualState.FAILED -> errorTint
        else -> tint
    }

    Canvas(
        modifier = modifier
            .size(size)
            .semantics { contentDescription = semanticLabel }
            .graphicsLayer {
                val p = statusAnim.value
                when (state.status) {
                    DownloadVisualState.SUCCESS -> {
                        val pop = 0.85f + 0.15f * p + 0.10f * sin(p * PI).toFloat()
                        scaleX = pop
                        scaleY = pop
                    }
                    DownloadVisualState.FAILED -> {
                        translationX = if (p < 0.99f) sin(p * PI * 4.0).toFloat() * 3.dp.toPx() * (1f - p) else 0f
                    }
                    else -> Unit
                }
            },
    ) {
        val stroke = 1.9.dp.toPx()
        val inset = stroke * 0.9f
        val arcSize = Size(this.size.width - inset * 2f, this.size.height - inset * 2f)
        val topLeft = Offset(inset, inset)
        val p = statusAnim.value.coerceIn(0f, 1f)

        when (state.status) {
            DownloadVisualState.IDLE -> {
                val cx = center.x
                drawLine(activeColor, Offset(cx, this.size.height * 0.16f), Offset(cx, this.size.height * 0.64f), stroke, StrokeCap.Round)
                drawLine(activeColor, Offset(cx - this.size.width * 0.22f, this.size.height * 0.45f), Offset(cx, this.size.height * 0.66f), stroke, StrokeCap.Round)
                drawLine(activeColor, Offset(cx + this.size.width * 0.22f, this.size.height * 0.45f), Offset(cx, this.size.height * 0.66f), stroke, StrokeCap.Round)
                drawLine(activeColor, Offset(this.size.width * 0.18f, this.size.height * 0.82f), Offset(this.size.width * 0.82f, this.size.height * 0.82f), stroke, StrokeCap.Round)
            }
            DownloadVisualState.INDETERMINATE -> {
                drawArc(activeColor.copy(alpha = 0.2f), 0f, 360f, false, topLeft, arcSize, style = Stroke(stroke))
                drawArc(activeColor, -90f + spinAngle, 125f, false, topLeft, arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
            }
            DownloadVisualState.PROGRESS -> {
                drawArc(activeColor.copy(alpha = 0.2f), 0f, 360f, false, topLeft, arcSize, style = Stroke(stroke))
                val sweep = (progressAnim.value.coerceIn(0f, 1f) * 360f).coerceAtLeast(14f)
                drawArc(activeColor, -90f, sweep, false, topLeft, arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
            }
            DownloadVisualState.SUCCESS -> {
                val r = arcSize.minDimension / 2f
                drawCircle(activeColor, r, style = Stroke(stroke))
                val a = center + Offset(-0.46f, 0.02f) * r
                val b = center + Offset(-0.12f, 0.36f) * r
                val c = center + Offset(0.48f, -0.32f) * r
                drawLine(activeColor, a, a + (b - a) * (p / 0.4f).coerceAtMost(1f), stroke, StrokeCap.Round)
                if (p > 0.4f) {
                    drawLine(activeColor, b, b + (c - b) * ((p - 0.4f) / 0.6f), stroke, StrokeCap.Round)
                }
            }
            DownloadVisualState.FAILED -> {
                val r = arcSize.minDimension / 2f
                drawCircle(activeColor, r, style = Stroke(stroke))
                val d = r * 0.36f
                drawLine(activeColor, center + Offset(-d, -d), center + Offset(d, d), stroke, StrokeCap.Round)
                drawLine(activeColor, center + Offset(d, -d), center + Offset(-d, d), stroke, StrokeCap.Round)
            }
        }
    }
}
