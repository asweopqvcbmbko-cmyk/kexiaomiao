package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import com.itos.coui.shape.CouiShape
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberCombinedBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy

/**
 * 按钮连续形变反馈态：支持闲置、加载、成功与失败间平滑过渡。
 */
enum class LiquidButtonFeedback {
    IDLE,
    LOADING,
    SUCCESS,
    FAILURE,
}

@Composable
fun LiquidButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    feedback: LiquidButtonFeedback = if (loading) LiquidButtonFeedback.LOADING else LiquidButtonFeedback.IDLE,
    primary: Boolean = true,
    accentColor: Color = Color.Unspecified,
    leadingIcon: ImageVector? = null,
    trailingIcon: ImageVector? = null,
    height: Dp = 46.dp,
    shape: Shape = CircleShape,
    contentPadding: PaddingValues = PaddingValues(horizontal = 18.dp),
    floating: Boolean = false,
) {
    val iris = IrisKeepsake.palette
    val lowPower = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val effectiveFeedback = if (loading && feedback == LiquidButtonFeedback.IDLE) LiquidButtonFeedback.LOADING else feedback
    val targetAccent = when {
        accentColor.isSpecified -> accentColor
        effectiveFeedback == LiquidButtonFeedback.SUCCESS -> iris.hueTeal
        effectiveFeedback == LiquidButtonFeedback.FAILURE -> Color(0xFFC93C46)
        else -> Color.Unspecified
    }
    val animatedAccent by animateColorAsState(
        targetValue = if (targetAccent.isSpecified) targetAccent else iris.iris,
        animationSpec = if (lowPower) snap() else tween(MotionDurations.Color),
        label = "liquidButtonAccent",
    )
    val resolvedAccent = if (targetAccent.isSpecified || accentColor.isSpecified) animatedAccent else Color.Unspecified
    val isLoading = effectiveFeedback == LiquidButtonFeedback.LOADING
    val sizeSpec = if (lowPower) snap<androidx.compose.ui.unit.IntSize>() else spring(dampingRatio = 0.86f, stiffness = 460f)

    LiquidControl(
        onClick = onClick,
        modifier = modifier.animateContentSize(animationSpec = sizeSpec),
        enabled = enabled,
        loading = isLoading,
        emphasized = primary || effectiveFeedback == LiquidButtonFeedback.SUCCESS || effectiveFeedback == LiquidButtonFeedback.FAILURE,
        accentColor = resolvedAccent,
        height = height,
        shape = shape,
        contentPadding = contentPadding,
        floating = floating,
    ) {
        if (effectiveFeedback != LiquidButtonFeedback.IDLE || leadingIcon != null) {
            AnimatedContent(
                targetState = effectiveFeedback,
                transitionSpec = {
                    if (lowPower) {
                        fadeIn(snap()) togetherWith fadeOut(snap())
                    } else {
                        (fadeIn(tween(150)) + scaleIn(initialScale = 0.72f, animationSpec = tween(180))) togetherWith
                            (fadeOut(tween(110)) + scaleOut(targetScale = 0.72f, animationSpec = tween(120)))
                    }
                },
                label = "liquidButtonMorphIcon",
            ) { state ->
                when (state) {
                    LiquidButtonFeedback.LOADING -> CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = LocalContentColor.current,
                        strokeWidth = 2.dp,
                    )
                    LiquidButtonFeedback.SUCCESS -> Icon(
                        Icons.Rounded.Check,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    LiquidButtonFeedback.FAILURE -> Icon(
                        Icons.Rounded.ErrorOutline,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    LiquidButtonFeedback.IDLE -> if (leadingIcon != null) {
                        Icon(leadingIcon, contentDescription = null, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (trailingIcon != null && effectiveFeedback == LiquidButtonFeedback.IDLE) {
            Icon(trailingIcon, contentDescription = null, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
fun LiquidButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    primary: Boolean = true,
    accentColor: Color = Color.Unspecified,
    height: Dp = 46.dp,
    shape: Shape = CircleShape,
    contentPadding: PaddingValues = PaddingValues(horizontal = 18.dp),
    floating: Boolean = false,
    content: @Composable RowScope.() -> Unit,
) {
    LiquidControl(onClick, modifier, enabled, primary, accentColor, height, shape, contentPadding, floating = floating, content = content)
}

@Composable
fun LiquidChip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leadingIcon: ImageVector? = null,
    accentColor: Color = Color.Unspecified,
    badge: String? = null,
    floating: Boolean = false,
) {
    LiquidControl(
        onClick = onClick,
        modifier = modifier,
        enabled = true,
        emphasized = selected,
        accentColor = accentColor,
        height = 34.dp,
        shape = CircleShape,
        contentPadding = PaddingValues(horizontal = 12.dp),
        selected = selected,
        floating = floating,
    ) {
        if (leadingIcon != null) {
            Icon(leadingIcon, contentDescription = null, modifier = Modifier.size(15.dp))
        }
        Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (!badge.isNullOrEmpty()) {
            val ink = LocalContentColor.current
            Text(
                text = badge,
                modifier = Modifier.background(ink.copy(alpha = 0.15f), CircleShape)
                    .padding(horizontal = 6.dp, vertical = 1.dp),
                style = MaterialTheme.typography.labelSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun LiquidControl(
    onClick: () -> Unit,
    modifier: Modifier,
    enabled: Boolean,
    emphasized: Boolean,
    accentColor: Color,
    height: Dp,
    shape: Shape,
    contentPadding: PaddingValues,
    loading: Boolean = false,
    selected: Boolean? = null,
    floating: Boolean = false,
    content: @Composable RowScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val mode = LocalVisualEffectMode.current
    val lowPower = mode == VisualEffectMode.LOW_POWER
    val accelerated = LocalView.current.isHardwareAccelerated
    val backdrop = if (floating) {
        LocalLiquidBackdrop.current.takeIf { accelerated && LiquidOpticalTokens.supportsLiquidGlass() }
    } else null
    val useLiquid = floating && mode == VisualEffectMode.LIQUID_GLASS && backdrop != null
    val useGlow = floating && mode == VisualEffectMode.COUI_GLOW && backdrop != null
    val glowShape = shape as? CouiShape ?: CouiShape(100.dp)
    val backdropShape: Shape = when (shape) {
        is CornerBasedShape -> shape
        is CouiShape -> RoundedCornerShape(shape.radius)
        else -> CircleShape
    }
    val renderedShape = if (useGlow || (lowPower && shape == CircleShape)) glowShape else shape
    val hasAccent = accentColor.isSpecified
    val accent = if (hasAccent) accentColor else iris.iris
    val solid = when {
        emphasized -> accent
        hasAccent -> lerp(iris.card, accent, if (dark) 0.20f else 0.11f)
        else -> iris.chip
    }

    val ink = solid.readableInk(when {
        emphasized -> Color.White
        hasAccent -> accent
        else -> iris.ink
    })
    val press = rememberOpticalPress()
    val pressLayer: GraphicsLayerScope.() -> Unit = { pressScale(press.progress) }
    val shadow = { LiquidOpticalTokens.chromeShadow(dark).copy(radius = 8.dp, offset = DpOffset(0.dp, 3.dp)) }
    val rimBorder = if (emphasized) {
        Color.White.copy(alpha = if (dark) 0.16f else 0.22f)
    } else {
        if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f)
    }
    val opticalSurface = when {
        useLiquid -> Modifier.drawBackdrop(
            backdrop = requireNotNull(backdrop),
            shape = { backdropShape },
            effects = {
                vibrancy()
                blur(1.6.dp.toPx())
                val minDim = size.minDimension
                if (minDim >= 24.dp.toPx()) {
                    val safeH = 10.dp.toPx().coerceAtMost(minDim * 0.34f)
                    val safeA = 16.dp.toPx().coerceAtMost(minDim * 0.38f)
                    if (safeH >= 1f && safeA >= 1f) {
                        lens(safeH, safeA, depthEffect = false)
                    }
                }
            },
            highlight = {
                val rim = LiquidOpticalTokens.chromeHighlight(dark)
                if (emphasized) rim.copy(alpha = 0.55f) else rim
            },
            shadow = shadow,
            innerShadow = null,
            layerBlock = pressLayer,
            onDrawSurface = {
                if (emphasized) {
                    drawRect(accent.copy(alpha = 0.24f), blendMode = BlendMode.Hue)
                    drawRect(accent.copy(alpha = if (dark) 0.94f else 0.96f))
                } else {
                    drawRect(LiquidOpticalTokens.chromeFill(dark))
                    if (hasAccent) drawRect(accent.copy(alpha = if (dark) 0.16f else 0.10f))
                }
            },
        )
        useGlow -> Modifier.couiContourGlowEdge(
            backdrop = backdrop,
            shape = glowShape,
            tint = when {
                emphasized -> accent.copy(alpha = if (dark) 0.94f else 0.96f)
                hasAccent -> solid.copy(alpha = 0.58f)
                else -> LiquidOpticalTokens.glowSurfaceFill(dark)
            },
            dark = dark,
            fallbackFill = solid,
            shadow = shadow,
            layerBlock = pressLayer,
        )
        else -> Modifier
            .background(solid, renderedShape)
            .border(0.5.dp, rimBorder, renderedShape)
    }
    val haptics = LocalHapticFeedback.current
    val tap = {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        onClick()
    }
    val interactive = enabled && !loading
    val interaction = if (selected == null) {
        Modifier.clickable(null, indication = null, enabled = interactive, role = Role.Button, onClick = tap)
    } else {
        Modifier.selectable(selected, interactionSource = null, indication = null, role = Role.Button, onClick = tap)
    }

    Box(
        modifier = modifier.heightIn(min = height)
            .then(if (interactive) press.input else Modifier)
            .then(interaction)
            .then(if (useLiquid || useGlow) Modifier else Modifier.graphicsLayer(pressLayer))
            .then(opticalSurface),
        contentAlignment = Alignment.Center,
    ) {
        if (interactive && !lowPower) {
            Box(Modifier.matchParentSize().followLightSurface(press, renderedShape, useRuntimeShader = floating))
        }
        CompositionLocalProvider(LocalContentColor provides if (enabled) ink else ink.copy(alpha = 0.48f)) {
            ProvideTextStyle(if (selected == null) MaterialTheme.typography.labelLarge else MaterialTheme.typography.labelMedium) {
                Row(
                    modifier = Modifier.padding(contentPadding),
                    horizontalArrangement = Arrangement.spacedBy(if (selected == null) 8.dp else 6.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                    content = content,
                )
            }
        }
    }
}

private enum class DetailSlot { Header, Bottom, Content, Fade }

/** Pass the measured insets to the scrollable's content padding so it can scroll under the header. */
@Composable
fun LiquidDetailScaffold(
    title: String,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
    headerExtra: (@Composable ColumnScope.() -> Unit)? = null,
    floatingBottom: (@Composable BoxScope.() -> Unit)? = null,
    titleStyle: TextStyle? = null,
    scrollCollapseProgress: (() -> Float)? = null,
    winterHeader: Boolean = false,
    content: @Composable BoxScope.(PaddingValues) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val adaptive = LocalAdaptiveLayout.current
    val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    if (scrollCollapseProgress != null) {
        BindNavChromeCollapse(scrollCollapseProgress)
    }
    // 一级主 Tab 在平板下平滑过渡左右手悬浮液态玻璃侧边栏安全宽度，背景本身始终 100% 铺满全屏实现真正沉浸折射
    val railStartInset by animateDpAsState(
        targetValue = if (onBack == null && adaptive.isTablet) adaptive.contentStartInset else 0.dp,
        animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
        label = "detailRailStartInset",
    )
    val railEndInset by animateDpAsState(
        targetValue = if (onBack == null && adaptive.isTablet) adaptive.contentEndInset else 0.dp,
        animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
        label = "detailRailEndInset",
    )
    val safeStartInset = railStartInset.coerceAtLeast(0.dp)
    val safeEndInset = railEndInset.coerceAtLeast(0.dp)
    val maxBodyWidth = if (onBack == null && adaptive.isTablet) adaptive.contentMaxWidth else Dp.Unspecified
    val ambient = LocalLiquidBackdrop.current
    val page = rememberOpticalBackdrop()
    val backdrop = if (ambient != null && page != null) rememberCombinedBackdrop(ambient, page) else page

    SubcomposeLayout(modifier.fillMaxSize()) { constraints ->
        val overlayConstraints = constraints.copy(minHeight = 0)
        val header = subcompose(DetailSlot.Header) {
            CompositionLocalProvider(LocalLiquidBackdrop provides page, LocalContentColor provides iris.ink) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(start = safeStartInset, end = safeEndInset),
                    contentAlignment = Alignment.TopCenter,
                ) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier)
                        .statusBarsPadding()
                        .padding(horizontal = if (winterHeader) 0.dp else 16.dp),
                ) {
                    if (winterHeader) {
                        WinterPageHeader(title, includeStatusBarPadding = false, actions = actions)
                    } else Row(
                        modifier = Modifier.fillMaxWidth().heightIn(min = if (onBack == null) 62.dp else 54.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (onBack != null) {
                            LiquidCircleButton(onClick = onBack, contentDescription = "返回") {
                                Icon(
                                    Icons.AutoMirrored.Rounded.ArrowBack,
                                    contentDescription = null,
                                    modifier = Modifier.align(Alignment.Center).size(20.dp),
                                    tint = iris.ink,
                                )
                            }
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(
                                text = title,
                                modifier = Modifier
                                    .semantics { heading() }
                                    .graphicsLayer {
                                        val p = scrollCollapseProgress?.invoke()?.coerceIn(0f, 1f) ?: 0f
                                        if (p > 0.001f) {
                                            val s = lerp(1f, 0.82f, p)
                                            transformOrigin = TransformOrigin(if (isRtl) 1f else 0f, 0.5f)
                                            scaleX = s
                                            scaleY = s
                                            translationY = if (subtitle != null) p * 7.dp.toPx() else 0f
                                        }
                                    },
                                style = titleStyle ?: if (onBack == null) {
                                    MaterialTheme.typography.headlineMedium.copy(
                                        fontWeight = FontWeight.Bold,
                                        letterSpacing = (-0.4).sp,
                                    )
                                } else {
                                    MaterialTheme.typography.titleLarge.copy(
                                        fontWeight = FontWeight.SemiBold,
                                        letterSpacing = (-0.2).sp,
                                    )
                                },
                                color = iris.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (subtitle != null) {
                                Text(
                                    text = subtitle,
                                    modifier = Modifier.graphicsLayer {
                                        val p = scrollCollapseProgress?.invoke()?.coerceIn(0f, 1f) ?: 0f
                                        alpha = (1f - p * 1.45f).coerceIn(0f, 1f)
                                        translationY = -4.dp.toPx() * p
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = iris.grey,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            content = actions,
                        )
                    }
                    if (headerExtra != null) {
                        Column(Modifier.fillMaxWidth().padding(horizontal = if (winterHeader) 18.dp else 0.dp)) {
                            headerExtra()
                        }
                        Box(Modifier.heightIn(min = 8.dp))
                    }
                }
                }
            }
        }.single().measure(overlayConstraints)
        val bottom = floatingBottom?.let { overlay ->
            subcompose(DetailSlot.Bottom) {
                CompositionLocalProvider(LocalLiquidBackdrop provides page) {
                    Box(Modifier.fillMaxWidth().navigationBarsPadding(), content = overlay)
                }
            }.single().measure(overlayConstraints)
        }
        val contentPadding = PaddingValues(top = header.height.toDp(), bottom = (bottom?.height ?: 0).toDp())
        val body = subcompose(DetailSlot.Content) {
            // Only the page content is recorded; clear LocalLiquidBackdrop inside so children never sample recursively.
            Box(
                Modifier
                    .fillMaxSize()
                    .then(if (page != null) Modifier.layerBackdrop(page) else Modifier)
                    .padding(start = safeStartInset, end = safeEndInset),
                contentAlignment = Alignment.TopCenter,
            ) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .then(if (maxBodyWidth != Dp.Unspecified) Modifier.widthIn(max = maxBodyWidth) else Modifier),
                ) {
                    CompositionLocalProvider(LocalLiquidBackdrop provides null) {
                        content(contentPadding)
                    }
                }
            }
        }.single().measure(constraints)
        val fade = subcompose(DetailSlot.Fade) {
            Box(
                Modifier
                    .couiProgressiveTopFade(backdrop, iris.ground.copy(alpha = 0.96f))
                    .drawBehind {
                        val p = scrollCollapseProgress?.invoke()?.coerceIn(0f, 1f) ?: 0f
                        if (p > 0.01f) {
                            drawRect(iris.ground.copy(alpha = 0.42f * p))
                            val dividerY = size.height - 28.dp.toPx()
                            if (dividerY > 0f) {
                                drawLine(
                                    color = iris.hairline.copy(alpha = (p * 0.9f).coerceIn(0f, 0.9f)),
                                    start = Offset(0f, dividerY),
                                    end = Offset(size.width, dividerY),
                                    strokeWidth = 0.6.dp.toPx().coerceAtLeast(1f),
                                )
                            }
                        }
                    },
            )
        }.single().measure(Constraints.fixed(body.width, (header.height + 28.dp.roundToPx()).coerceAtMost(body.height)))

        layout(body.width, body.height) {
            body.placeRelative(0, 0)
            fade.placeRelative(0, 0)
            header.placeRelative(0, 0)
            bottom?.placeRelative(0, body.height - bottom.height)
        }
    }
}
