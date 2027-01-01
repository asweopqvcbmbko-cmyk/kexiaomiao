package cn.edu.haust.campusassistant.core.designsystem

import android.os.Build
import androidx.activity.compose.PredictiveBackHandler
import kotlinx.coroutines.CancellationException
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.unit.lerp
import kotlin.coroutines.coroutineContext
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import kotlinx.coroutines.Job
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.itos.coui.shape.CouiShape
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberCombinedBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import com.kyant.backdrop.highlight.Highlight
import com.kyant.backdrop.shadow.InnerShadow
import com.kyant.backdrop.shadow.Shadow
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.materials.ExperimentalHazeMaterialsApi
import dev.chrisbanes.haze.materials.HazeMaterials
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class AppTab(
    val label: String,
    val icon: ImageVector,
    val activeIcon: ImageVector,
) {
    HOME("首页", Icons.Outlined.Home, Icons.Rounded.Home),
    STUDY("学习通", Icons.AutoMirrored.Outlined.MenuBook, Icons.AutoMirrored.Rounded.MenuBook),
    RESOURCES("资料", Icons.Outlined.Folder, Icons.Rounded.Folder),
    CHARGERS("充电桩", Icons.Outlined.Bolt, Icons.Rounded.Bolt),
    PROFILE("我的", Icons.Outlined.PersonOutline, Icons.Rounded.Person);

    fun displayLabel(uiStyle: UiStyle): String =
        if (this == RESOURCES && uiStyle == UiStyle.WINTER) "资料&信息" else label
}

@Composable
fun LiquidFloatingTabBar(
    tabs: List<AppTab>,
    selected: AppTab,
    onSelect: (AppTab) -> Unit,
    modifier: Modifier = Modifier,
    pagerPosition: Float? = null,
) {
    if (tabs.isEmpty()) return

    val dark = LocalIsDarkTheme.current
    val uiStyle = LocalUiStyle.current
    // 1:1 SleepDown-Schedule HomeChromeTokens.kt dock colors
    val activeTint = if (dark) Color(0xFF9DCFFF) else Color(0xFF004F9F)
    val inactiveTint = if (dark) Color.White.copy(alpha = 0.78f) else Color.Black.copy(alpha = 0.78f)
    LiquidSelectionTrack(
        labels = remember(tabs, uiStyle) { tabs.map { it.displayLabel(uiStyle) } },
        selectedIndex = tabs.indexOf(selected),
        onSelect = { onSelect(tabs[it]) },
        modifier = modifier,
        pagerPosition = pagerPosition,
        itemHeight = LiquidOpticalTokens.DockIndicatorHeight,
        dock = true,
        activeContent = { index ->
            val tab = tabs[index]
            Column(
                modifier = Modifier.padding(horizontal = 2.dp, vertical = 3.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
            ) {
                Icon(tab.activeIcon, contentDescription = null, tint = activeTint, modifier = Modifier.size(23.dp))
                Text(
                    text = tab.displayLabel(uiStyle),
                    color = activeTint,
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 12.sp),
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        },
    ) { index ->
        val tab = tabs[index]
        Column(
            modifier = Modifier.padding(horizontal = 2.dp, vertical = 3.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
        ) {
            Icon(tab.icon, contentDescription = null, tint = inactiveTint, modifier = Modifier.size(22.dp))
            Text(
                text = tab.displayLabel(uiStyle),
                color = inactiveTint,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 12.sp),
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * 平板 / 大屏（screenWidthDp >= 600dp）真·液态玻璃垂直水滴侧边栏：
 * - 与 [LiquidFloatingTabBar] 100% 同源三层光学折射（外层玻璃槽 + 乳白磨砂面 + Kyant0 水晶折射水滴胶囊）；
 * - 支持点击与垂直上下拖拽跟手切 Tab（垂直果冻阻尼弹簧 + 系统清脆 TextHandleMove 触感）；
 * - 支持左手/右手一键切边，以及滑动浏览时自动弹簧收起成贴边微把手（轻点或向内拉立刻弹回）。
 */
@Composable
fun LiquidFloatingSideRail(
    tabs: List<AppTab>,
    selected: AppTab,
    onSelect: (AppTab) -> Unit,
    modifier: Modifier = Modifier,
    position: SideRailPosition = SideRailPosition.LEFT,
    collapsed: Boolean = false,
    onCollapsedChange: (Boolean) -> Unit = {},
    onTogglePosition: () -> Unit = {},
) {
    if (tabs.isEmpty()) return

    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val uiStyle = LocalUiStyle.current
    val mode = LocalVisualEffectMode.current
    val accelerated = LocalView.current.isHardwareAccelerated
    val backdrop = LocalLiquidBackdrop.current.takeIf { accelerated && LiquidOpticalTokens.supportsLiquidGlass() }
    val useLiquid = mode == VisualEffectMode.LIQUID_GLASS && backdrop != null
    val haze = LocalAmbientHaze.current
    val haptics = LocalHapticFeedback.current
    val activeTint = if (dark) Color(0xFF9DCFFF) else Color(0xFF004F9F)
    val inactiveTint = if (dark) Color.White.copy(alpha = 0.78f) else Color.Black.copy(alpha = 0.78f)

    AnimatedContent(
        targetState = collapsed,
        transitionSpec = {
            (fadeIn(spring(stiffness = Spring.StiffnessMedium)) + scaleIn(
                initialScale = 0.88f,
                animationSpec = SleepDownMotionSpecs.spatialSpring,
            )) togetherWith (fadeOut(spring(stiffness = Spring.StiffnessMedium)) + scaleOut(
                targetScale = 0.88f,
                animationSpec = SleepDownMotionSpecs.spatialSpring,
            )) using SizeTransform(clip = false)
        },
        contentAlignment = if (position == SideRailPosition.LEFT) Alignment.CenterStart else Alignment.CenterEnd,
        modifier = modifier,
        label = "sideRailCollapse",
    ) { isCollapsed ->
        if (isCollapsed) {
            // 贴边极简液态玻璃微把手（滑动收起时几乎零遮挡，轻点即刻弹簧呼出完整侧栏）
            val handleShape = RoundedCornerShape(
                topStart = if (position == SideRailPosition.LEFT) 4.dp else 16.dp,
                bottomStart = if (position == SideRailPosition.LEFT) 4.dp else 16.dp,
                topEnd = if (position == SideRailPosition.LEFT) 16.dp else 4.dp,
                bottomEnd = if (position == SideRailPosition.LEFT) 16.dp else 4.dp,
            )
            val handleChrome = when {
                useLiquid -> Modifier.drawBackdrop(
                    backdrop = backdrop!!,
                    shape = { handleShape },
                    effects = {
                        blur(4.dp.toPx())
                        sleepDownGlassOptics(
                            dark = dark,
                            tier = 3f,
                            tint = if (dark) Color(0xFF1C1C22).copy(alpha = 0.68f) else Color(0xFFFAFAFA).copy(alpha = 0.74f),
                            lensHeight = 8.dp,
                            lensAmount = 14.dp,
                            rimAlpha = if (dark) 0.56f else 0.46f,
                            rimWidth = 1.4.dp,
                            rimInnerGlow = if (dark) 0.04f else 0.08f,
                            saturation = 1.15f,
                            cornerRadius = 16.dp,
                        )
                    },
                    highlight = null,
                    shadow = { LiquidOpticalTokens.chromeShadow(dark).copy(radius = 8.dp) },
                    innerShadow = null,
                    onDrawSurface = null,
                )
                else -> Modifier
                    .shadow(6.dp, handleShape, clip = false)
                    .background(iris.card.copy(alpha = 0.92f), handleShape)
                    .border(0.5.dp, iris.hairline, handleShape)
            }
            Box(
                modifier = Modifier
                    .width(22.dp)
                    .height(74.dp)
                    .then(handleChrome)
                    .clickable(interactionSource = null, indication = null, role = Role.Button) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onCollapsedChange(false)
                    }
                    .semantics { text = AnnotatedString("展开导航侧栏") },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier
                        .width(4.dp)
                        .height(28.dp)
                        .clip(CircleShape)
                        .background(activeTint.copy(alpha = 0.78f)),
                )
            }
        } else {
            val selectedIndex = tabs.indexOf(selected).coerceIn(0, tabs.lastIndex)
            val lastIndex = tabs.lastIndex
            val scope = rememberCoroutineScope()
            val animation = remember(lastIndex) {
                DampedDragAnimation(scope, selectedIndex.toFloat(), lastIndex, pressedScaleX = 1.14f, pressedScaleY = 1.20f)
            }
            val latestSelected by rememberUpdatedState(selectedIndex)
            val latestSelect by rememberUpdatedState(onSelect)
            var dragging by remember(animation) { mutableStateOf(false) }
            val offsetAnimation = remember(animation) { Animatable(0f) }
            LaunchedEffect(selectedIndex, dragging) {
                if (!dragging && abs(animation.targetValue - selectedIndex.toFloat()) > 0.01f) {
                    animation.settleToValue(selectedIndex.toFloat())
                }
            }

            val dockSurfaceBackdrop = if (useLiquid) rememberLayerBackdrop() else null
            val indicatorBackdrop = dockSurfaceBackdrop
            val spotlight = if (mode == VisualEffectMode.COUI_GLOW) rememberOpticalPress() else null
            val railShape = RoundedCornerShape(34.dp)
            val railWidth = 74.dp
            val slotHeight = 58.dp
            val inset = 5.dp
            val density = LocalDensity.current
            val insetPx = with(density) { inset.toPx() }
            val slotHeightPx = with(density) { slotHeight.toPx() }
            val pillWidthPx = with(density) { (railWidth - inset * 2).toPx() }
            val trackHeightPx = slotHeightPx * tabs.size + insetPx * 2
            val pressExpansionPx = with(density) { 10.dp.toPx() }
            val lifted by remember(animation, indicatorBackdrop) {
                derivedStateOf { indicatorBackdrop != null && animation.pressProgress > 0.001f }
            }

            fun panelOffsetY(): Float {
                val fraction = (offsetAnimation.value / trackHeightPx.coerceAtLeast(1f)).coerceIn(-1f, 1f)
                return with(density) { 4.dp.toPx() * fraction.sign * EaseOut.transform(abs(fraction)) }
            }

            fun panelPressScale(heightPx: Float): Float {
                val target = 1f + pressExpansionPx / heightPx.coerceAtLeast(1f)
                return 1f + (target - 1f) * animation.pressProgress
            }

            fun centerY(): Float = insetPx + slotHeightPx * (animation.value + 0.5f)

            fun thumbScaleX(): Float {
                val v = animation.velocity / 10f
                return animation.scaleX * (1f - (v * 0.25f).coerceIn(-0.2f, 0.2f))
            }

            fun thumbScaleY(): Float {
                val v = animation.velocity / 10f
                return animation.scaleY / (1f - (v * 0.75f).coerceIn(-0.2f, 0.2f))
            }

            fun selectionPath(path: Path, width: Float) {
                val sx = thumbScaleX()
                val sy = thumbScaleY()
                val halfW = pillWidthPx * sx / 2f
                val halfH = slotHeightPx * sy / 2f
                val r = minOf(pillWidthPx, slotHeightPx) / 2f
                val cx = width / 2f
                val cy = centerY()
                path.reset()
                path.addRoundRect(
                    RoundRect(cx - halfW, cy - halfH, cx + halfW, cy + halfH, CornerRadius(r * sx, r * sy)),
                )
            }

            fun Modifier.railSelectionMask(clipOp: ClipOp): Modifier = drawWithCache {
                val path = Path()
                onDrawWithContent {
                    selectionPath(path, size.width)
                    clipPath(path, clipOp) { this@onDrawWithContent.drawContent() }
                }
            }

            val chromeModifier = when {
                useLiquid -> Modifier.drawBackdrop(
                    backdrop = backdrop!!,
                    shape = { railShape },
                    effects = {
                        blur(4.5.dp.toPx())
                        sleepDownGlassOptics(
                            dark = dark,
                            tier = 3f,
                            tint = if (dark) Color(0xFF1C1C22).copy(alpha = 0.72f) else Color(0xFFFAFAFA).copy(alpha = 0.76f),
                            lensHeight = 14.dp,
                            lensAmount = 18.dp,
                            rimAlpha = if (dark) 0.56f else 0.46f,
                            rimWidth = 1.8.dp,
                            rimInnerGlow = if (dark) 0.03f else 0.07f,
                            saturation = 1.15f,
                            cornerRadius = 34.dp,
                        )
                    },
                    highlight = null,
                    shadow = { LiquidOpticalTokens.chromeShadow(dark) },
                    innerShadow = null,
                    onDrawSurface = null,
                )
                mode == VisualEffectMode.COUI_GLOW -> Modifier
                    .couiContourGlowEdge(
                        backdrop = backdrop,
                        shape = CouiShape(34.dp, 2.5f),
                        tint = LiquidOpticalTokens.glowSurfaceFill(dark),
                        dark = dark,
                        fallbackFill = iris.card,
                        shadow = { LiquidOpticalTokens.chromeShadow(dark).copy(radius = 12.dp) },
                    )
                    .then(if (spotlight != null) Modifier.followLightSurface(spotlight, CouiShape(34.dp, 2.5f)) else Modifier)
                mode == VisualEffectMode.LIQUID_GLASS && haze != null && accelerated -> Modifier
                    .shadow(12.dp, railShape, clip = false)
                    .clip(railShape)
                    .hazeEffect(haze, HazeMaterials.ultraThin())
                    .background(LiquidOpticalTokens.chromeFill(dark))
                else -> Modifier
                    .shadow(6.dp, railShape, clip = false, ambientColor = Color(0x18000000), spotColor = Color(0x22000000))
                    .background(iris.card, railShape)
                    .border(0.5.dp, iris.hairline, railShape)
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // 三层真液态玻璃垂直水滴主轨道
                Box(
                    modifier = Modifier
                        .width(railWidth)
                        .height(slotHeight * tabs.size + inset * 2)
                        .then(spotlight?.input ?: Modifier),
                ) {
                    // Layer 1: 外层玻璃槽（采样全屏地图/列表实时折射）
                    Box(
                        Modifier
                            .matchParentSize()
                            .graphicsLayer {
                                translationY = panelOffsetY()
                                val scale = panelPressScale(size.height)
                                scaleX = scale
                                scaleY = scale
                            }
                            .then(chromeModifier),
                    )

                    // Layer 2: 乳白磨砂表面 + 静止胶囊 + 未选中/选中图标文字（录制到 dockSurfaceBackdrop）
                    val dockMilkBacking = if (dark) Color(0xFF1C1C22).copy(alpha = 0.84f) else Color(0xFFFAFAFA).copy(alpha = 0.86f)
                    Box(
                        Modifier
                            .matchParentSize()
                            .graphicsLayer {
                                translationY = panelOffsetY()
                                val scale = panelPressScale(size.height)
                                scaleX = scale
                                scaleY = scale
                            }
                            .then(if (dockSurfaceBackdrop != null) Modifier.layerBackdrop(dockSurfaceBackdrop) else Modifier)
                            .then(if (useLiquid) Modifier.background(dockMilkBacking, railShape) else Modifier),
                    ) {
                        if (!lifted || indicatorBackdrop == null) {
                            val path = remember { Path() }
                            Canvas(Modifier.matchParentSize()) {
                                selectionPath(path, size.width)
                                drawPath(path, LiquidOpticalTokens.dockIndicatorFill(dark))
                            }
                        }

                        // 未选中图标与文字（被滑块挖空）
                        Column(
                            Modifier
                                .matchParentSize()
                                .padding(inset)
                                .clearAndSetSemantics { }
                                .railSelectionMask(ClipOp.Difference),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            tabs.forEach { tab ->
                                Box(Modifier.fillMaxWidth().height(slotHeight), contentAlignment = Alignment.Center) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Icon(tab.icon, null, tint = inactiveTint, modifier = Modifier.size(22.dp))
                                        Text(
                                            tab.displayLabel(uiStyle),
                                            color = inactiveTint,
                                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 12.sp),
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }

                        // 激活态图标与文字（仅在滑块内部显现并按压放大）
                        Column(
                            Modifier
                                .matchParentSize()
                                .padding(inset)
                                .clearAndSetSemantics { }
                                .railSelectionMask(ClipOp.Intersect),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            tabs.forEach { tab ->
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .height(slotHeight)
                                        .graphicsLayer {
                                            val s = 1f + 0.16f * animation.pressProgress
                                            scaleX = s
                                            scaleY = s
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Icon(tab.activeIcon, null, tint = activeTint, modifier = Modifier.size(23.dp))
                                        Text(
                                            tab.displayLabel(uiStyle),
                                            color = activeTint,
                                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 12.sp),
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Layer 3: 按压/拖拽时悬起的水晶折射水滴胶囊（与底栏完全一致的光学折射与彩虹色散高光）
                    if (lifted && indicatorBackdrop != null) {
                        Box(
                            Modifier
                                .align(Alignment.TopCenter)
                                .width(railWidth - inset * 2)
                                .height(slotHeight)
                                .drawBackdrop(
                                    backdrop = indicatorBackdrop,
                                    shape = { CircleShape },
                                    effects = {
                                        val lift = animation.pressProgress
                                        lens(
                                            refractionHeight = 22.dp.toPx() * lift,
                                            refractionAmount = 32.dp.toPx() * lift,
                                            depthEffect = true,
                                            chromaticAberration = true,
                                        )
                                    },
                                    highlight = {
                                        Highlight.Default.copy(alpha = (if (dark) 0.58f else 0.85f) * animation.pressProgress)
                                    },
                                    shadow = {
                                        Shadow(
                                            radius = 16.dp,
                                            offset = DpOffset(0.dp, 5.dp),
                                            color = Color.Black.copy(alpha = (if (dark) 0.24f else 0.13f) * animation.pressProgress),
                                        )
                                    },
                                    innerShadow = {
                                        InnerShadow(
                                            radius = 8.dp * animation.pressProgress,
                                            alpha = (if (dark) 0.35f else 0.52f) * animation.pressProgress,
                                        )
                                    },
                                    layerBlock = {
                                        val panelScale = panelPressScale(trackHeightPx)
                                        val barCenterY = trackHeightPx / 2f
                                        val localCenterY = centerY()
                                        translationY = barCenterY + panelOffsetY() + (localCenterY - barCenterY) * panelScale - size.height / 2f
                                        scaleX = thumbScaleX() * panelScale
                                        scaleY = thumbScaleY() * panelScale
                                    },
                                ),
                        )
                    }

                    // 交互层：支持点击 + 上下拖拽跟手滑过 5 个 Tab
                    Column(
                        Modifier
                            .matchParentSize()
                            .padding(inset)
                            .selectableGroup()
                            .pointerInput(animation, haptics) {
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    var preview = latestSelected
                                    var completed = false
                                    animation.press()
                                    try {
                                        val start = awaitVerticalTouchSlopOrCancellation(down.id) { change, _ ->
                                            change.consume()
                                        }
                                        if (start != null) {
                                            dragging = true
                                            var dragRaw = animation.value
                                            fun scrub(deltaY: Float, y: Float) {
                                                dragRaw += deltaY / slotHeightPx.coerceAtLeast(1f)
                                                val slot = y * tabs.size / size.height.coerceAtLeast(1) - 0.5f
                                                val next = slot.roundToInt().coerceIn(0, lastIndex)
                                                if (next != preview) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                preview = next
                                                animation.updateValue(applyDockOverscroll(dragRaw, lastIndex))
                                                scope.launch { offsetAnimation.snapTo(offsetAnimation.value + deltaY) }
                                            }
                                            scrub(0f, start.position.y)
                                            completed = verticalDrag(start.id) { change ->
                                                val dy = change.position.y - change.previousPosition.y
                                                scrub(dy, change.position.y)
                                                change.consume()
                                            }
                                        }
                                    } finally {
                                        if (dragging) {
                                            val changed = completed && preview != latestSelected
                                            animation.settleToValue(if (completed) preview.toFloat() else latestSelected.toFloat())
                                            dragging = false
                                            scope.launch { offsetAnimation.animateTo(0f, spring(1f, 300f, 0.5f)) }
                                            if (changed) latestSelect(tabs[preview])
                                        }
                                        animation.release()
                                    }
                                }
                            },
                    ) {
                        tabs.forEachIndexed { index, tab ->
                            Box(
                                Modifier
                                    .fillMaxWidth()
                                    .height(slotHeight)
                                    .selectable(
                                        selected = index == selectedIndex,
                                        interactionSource = null,
                                        indication = null,
                                        role = Role.Tab,
                                    ) {
                                        if (index != selectedIndex) {
                                            animation.animateToValue(index.toFloat())
                                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            onSelect(tab)
                                        } else {
                                            animation.press()
                                            animation.release()
                                        }
                                    }
                                    .semantics { text = AnnotatedString(tab.displayLabel(uiStyle)) },
                            )
                        }
                    }
                }

                // 侧栏下方精巧的液态玻璃圆钮：一键切换左手 / 右手停靠侧
                LiquidCircleButton(
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onTogglePosition()
                    },
                    size = 38.dp,
                    contentDescription = if (position == SideRailPosition.LEFT) "切换到右手侧栏" else "切换到左手侧栏",
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SwapHoriz,
                        contentDescription = null,
                        tint = iris.grey,
                        modifier = Modifier.align(Alignment.Center).size(18.dp),
                    )
                }
            }
        }
    }
}

@Composable
fun LiquidSegmentedControl(
    items: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    pagerPosition: Float? = null,
) {
    if (items.isEmpty()) return

    val iris = IrisKeepsake.palette
    LiquidSelectionTrack(
        labels = items,
        selectedIndex = selectedIndex,
        onSelect = onSelect,
        modifier = modifier,
        itemHeight = 40.dp,
        pagerPosition = pagerPosition,
    ) { index ->
        Text(
            text = items[index],
            modifier = Modifier.padding(horizontal = if (items.size >= 4) 2.dp else 8.dp),
            color = iris.body,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (index == selectedIndex) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
internal fun LiquidSelectionTrack(
    labels: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier,
    itemHeight: Dp,
    dock: Boolean = false,
    pagerPosition: Float? = null,
    activeContent: (@Composable BoxScope.(Int) -> Unit)? = null,
    content: @Composable BoxScope.(Int) -> Unit,
) {
    val lastIndex = labels.lastIndex
    val committedSlot = selectedIndex.coerceIn(0, lastIndex).toFloat()
    val pageSlot = (pagerPosition?.takeIf { it.isFinite() } ?: committedSlot).coerceIn(0f, lastIndex.toFloat())
    val scope = rememberCoroutineScope()
    val animation = remember(lastIndex, dock) {
        if (dock) DampedDragAnimation(scope, pageSlot, lastIndex)
        else DampedDragAnimation(scope, pageSlot, lastIndex, pressedScaleX = 1.06f, pressedScaleY = 1.12f)
    }
    val latestSelected by rememberUpdatedState(selectedIndex)
    val latestSelect by rememberUpdatedState(onSelect)
    val latestPageSlot by rememberUpdatedState(pageSlot)
    val hasPager by rememberUpdatedState(pagerPosition != null)
    var dragging by remember(animation) { mutableStateOf(false) }
    var pendingPage by remember(animation) { mutableStateOf<Int?>(null) }
    val offsetAnimation = remember(animation) { Animatable(0f) }
    LaunchedEffect(pageSlot, dragging, pendingPage) {
        if (!dragging && pendingPage?.let { abs(pageSlot - it) > 0.04f } != true) {
            pendingPage = null
            if (abs(animation.targetValue - pageSlot) > 0.01f) {
                animation.settleToValue(pageSlot)
            }
        }
    }
    LaunchedEffect(pendingPage) {
        if (pendingPage != null) {
            // The pager can cross intermediate pages as it catches up to the drag selection.
            delay(700)
            pendingPage = null
        }
    }

    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val uiStyle = LocalUiStyle.current
    val mode = LocalVisualEffectMode.current
    val accelerated = LocalView.current.isHardwareAccelerated
    val backdrop = LocalLiquidBackdrop.current.takeIf { accelerated && LiquidOpticalTokens.supportsLiquidGlass() }
    val useLiquid = mode == VisualEffectMode.LIQUID_GLASS && backdrop != null
    val dockSurfaceBackdrop = if (useLiquid) rememberLayerBackdrop() else null
    // Droplet refracts ONLY the milky frosted dock surface + icons/labels — NEVER raw unblurred page text underneath.
    val indicatorBackdrop = dockSurfaceBackdrop
    val spotlight = if (mode == VisualEffectMode.COUI_GLOW) rememberOpticalPress() else null
    val haptics = LocalHapticFeedback.current
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val inset = 4.dp

    BoxWithConstraints(modifier.fillMaxWidth()) {
        val density = LocalDensity.current
        val insetPx = with(density) { inset.roundToPx() }
        val trackWidth = constraints.maxWidth
        val barWidthPx = trackWidth.toFloat().coerceAtLeast(1f)
        val railWidth = (trackWidth - insetPx * 2).coerceAtLeast(0)
        val slotWidth = railWidth.toFloat() / labels.size
        val itemWidth = with(density) { slotWidth.toDp() }
        val pillHeight = with(density) { itemHeight.roundToPx().toFloat() }
        val pillWidth = slotWidth.roundToInt().toFloat()
        val pressExpansionPx = with(density) { (if (dock) LiquidOpticalTokens.PressExpansion else 4.dp).toPx() }
        val showPill = selectedIndex in labels.indices || dragging
        val lifted by remember(animation, indicatorBackdrop) {
            derivedStateOf { indicatorBackdrop != null && animation.pressProgress > 0.001f }
        }

        fun panelOffset(): Float = if (dock) {
            val fraction = (offsetAnimation.value / barWidthPx).coerceIn(-1f, 1f)
            with(density) { 4.dp.toPx() * fraction.sign * EaseOut.transform(abs(fraction)) }
        } else 0f

        fun panelPressScale(widthPx: Float): Float {
            if (!dock) return 1f
            val target = 1f + pressExpansionPx / widthPx.coerceAtLeast(1f)
            return 1f + (target - 1f) * animation.pressProgress
        }

        fun centerX(width: Float): Float {
            val fromStart = insetPx + slotWidth * (animation.value + 0.5f)
            return if (rtl) width - fromStart else fromStart
        }

        // 1:1 SleepDown LiquidBottomTabs.kt jelly velocity deformation
        fun thumbScaleX(): Float {
            val v = animation.velocity / 10f
            return animation.scaleX / (1f - (v * 0.75f).coerceIn(-0.2f, 0.2f))
        }

        fun thumbScaleY(): Float {
            val v = animation.velocity / 10f
            return animation.scaleY * (1f - (v * 0.25f).coerceIn(-0.2f, 0.2f))
        }

        fun selectionPath(path: Path, width: Float, height: Float) {
            val sx = thumbScaleX()
            val sy = thumbScaleY()
            val halfWidth = pillWidth * sx / 2f
            val halfHeight = pillHeight * sy / 2f
            val radius = minOf(pillWidth, pillHeight) / 2f
            val x = centerX(width)
            val y = height / 2f
            path.reset()
            path.addRoundRect(
                RoundRect(x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight, CornerRadius(radius * sx, radius * sy)),
            )
        }

        fun Modifier.selectionMask(clipOp: ClipOp): Modifier = if (!showPill) this else drawWithCache {
            val path = Path()
            onDrawWithContent {
                selectionPath(path, size.width, size.height)
                clipPath(path, clipOp) { this@onDrawWithContent.drawContent() }
            }
        }

        Box(
            Modifier
                .fillMaxWidth()
                .then(spotlight?.input ?: Modifier),
        ) {
            // Layer 1: Dock glass bar chrome (kept OUTSIDE tabsBackdrop so drawBackdrop is NEVER
            // nested inside layerBackdrop — fixes empty capture on Android RenderNode!).
            Box(
                Modifier
                    .matchParentSize()
                    .graphicsLayer {
                        translationX = panelOffset()
                        val scale = panelPressScale(size.width)
                        scaleX = scale
                        scaleY = scale
                    }
                    .then(liquidTrackChrome(backdrop, dock, spotlight)),
            )

            // Layer 2: Milky frosted dock surface backing + resting pill + tab icons & labels,
            // recorded cleanly into dockSurfaceBackdrop so Layer 3 refracts ONLY the dock surface
            // and icons/labels (zero raw unblurred page text bleeding through the droplet).
            val dockMilkBacking = if (dark) Color(0xFF1C1C22).copy(alpha = 0.86f) else Color(0xFFFAFAFA).copy(alpha = 0.88f)
            Box(
                Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        translationX = panelOffset()
                        val scale = panelPressScale(size.width)
                        scaleX = scale
                        scaleY = scale
                    }
                    .then(if (dockSurfaceBackdrop != null) Modifier.layerBackdrop(dockSurfaceBackdrop) else Modifier)
                    .then(if (dock && useLiquid) Modifier.background(dockMilkBacking, CircleShape) else Modifier),
            ) {
                if (showPill && pillWidth > 0f && (!lifted || indicatorBackdrop == null)) {
                    val path = remember { Path() }
                    Canvas(Modifier.matchParentSize()) {
                        selectionPath(path, size.width, size.height)
                        val rest = LiquidOpticalTokens.dockIndicatorFill(dark)
                        val tint = if (dock) rest
                        else LiquidOpticalTokens.segmentFill(dark)
                        drawPath(path, tint)
                    }
                }

                // Unselected icons & labels cut out by live animated pill geometry
                SelectionTrackLabels(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clearAndSetSemantics { }
                        .selectionMask(ClipOp.Difference),
                    count = labels.size,
                    inset = inset,
                    itemHeight = itemHeight,
                    content = content,
                )

                // Active colored icons & labels inside the live pill geometry (magnified on press)
                if (showPill) {
                    SelectionTrackLabels(
                        modifier = Modifier
                            .matchParentSize()
                            .clearAndSetSemantics { }
                            .then(if (activeContent == null) Modifier.graphicsLayer(colorFilter = ColorFilter.tint(iris.iris)) else Modifier)
                            .selectionMask(ClipOp.Intersect),
                        count = labels.size,
                        inset = inset,
                        itemHeight = itemHeight,
                        scale = { 1f + (if (dock) 0.18f else 0.06f) * animation.pressProgress },
                        content = activeContent ?: content,
                    )
                }
            }

            // Layer 3: Lifted Kyant0 crystal glass droplet ON TOP of Layer 2 —
            // samples combined (page backdrop + pure Compose tabsBackdrop) and applies native
            // lens(depthEffect = true, chromaticAberration = true) + Highlight + InnerShadow.
            if (showPill && pillWidth > 0f && lifted && indicatorBackdrop != null) {
                Box(
                    Modifier
                        .align(AbsoluteAlignment.CenterLeft)
                        .width(itemWidth)
                        .height(itemHeight)
                        .drawBackdrop(
                            backdrop = indicatorBackdrop,
                            shape = { CircleShape },
                            effects = {
                                val lift = animation.pressProgress
                                val lensH = if (dock) 24.dp else 14.dp
                                val lensA = if (dock) 34.dp else 18.dp
                                lens(
                                    refractionHeight = lensH.toPx() * lift,
                                    refractionAmount = lensA.toPx() * lift,
                                    depthEffect = true,
                                    chromaticAberration = dock,
                                )
                            },
                            highlight = {
                                Highlight.Default.copy(alpha = (if (dark) 0.58f else 0.85f) * animation.pressProgress)
                            },
                            shadow = {
                                Shadow(
                                    radius = 16.dp,
                                    offset = DpOffset(0.dp, 5.dp),
                                    color = Color.Black.copy(alpha = (if (dark) 0.24f else 0.13f) * animation.pressProgress),
                                )
                            },
                            innerShadow = {
                                InnerShadow(
                                    radius = 8.dp * animation.pressProgress,
                                    alpha = (if (dark) 0.35f else 0.52f) * animation.pressProgress,
                                )
                            },
                            layerBlock = {
                                val panelScale = panelPressScale(barWidthPx)
                                val barCenterX = barWidthPx / 2f
                                val localCenterX = centerX(barWidthPx)
                                translationX = barCenterX + panelOffset() + (localCenterX - barCenterX) * panelScale - size.width / 2f
                                scaleX = thumbScaleX() * panelScale
                                scaleY = thumbScaleY() * panelScale
                            },
                            onDrawSurface = {
                                val lift = animation.pressProgress
                                val rest = LiquidOpticalTokens.dockIndicatorFill(dark)
                                if (rest.alpha * (1f - lift) > 0.001f) {
                                    drawRect(rest.copy(alpha = rest.alpha * (1f - lift)))
                                }
                                if (lift > 0.001f) {
                                    val sheen = if (dark) Color.White.copy(alpha = 0.06f * lift)
                                    else Color.White.copy(alpha = 0.12f * lift)
                                    drawRect(sheen)
                                }
                            },
                        ),
                )
            }

            Row(
                Modifier.matchParentSize()
                    .padding(inset)
                    .selectableGroup()
                    .pointerInput(animation, haptics, rtl) {
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            var preview = latestSelected
                            var completed = false
                            animation.press()
                            try {
                                val start = awaitHorizontalTouchSlopOrCancellation(down.id) { change, _ ->
                                    change.consume()
                                }
                                if (start != null) {
                                    dragging = true
                                    var dragRaw = animation.value
                                    fun scrub(deltaX: Float, x: Float) {
                                        val dir = if (rtl) -1f else 1f
                                        dragRaw += deltaX / slotWidth.coerceAtLeast(1f) * dir
                                        val fromStart = if (rtl) size.width - x else x
                                        val slot = fromStart * labels.size / size.width.coerceAtLeast(1) - 0.5f
                                        val next = slot.roundToInt().coerceIn(0, lastIndex)
                                        if (next != preview) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        preview = next
                                        animation.updateValue(applyDockOverscroll(dragRaw, lastIndex))
                                        scope.launch { offsetAnimation.snapTo(offsetAnimation.value + deltaX) }
                                    }
                                    scrub(0f, start.position.x)
                                    completed = horizontalDrag(start.id) { change ->
                                        val deltaX = change.position.x - change.previousPosition.x
                                        scrub(deltaX, change.position.x)
                                        change.consume()
                                    }
                                }
                            } finally {
                                if (dragging) {
                                    val changed = completed && preview != latestSelected
                                    if (changed && hasPager) pendingPage = preview
                                    animation.settleToValue(if (completed) preview.toFloat() else latestPageSlot)
                                    dragging = false
                                    scope.launch { offsetAnimation.animateTo(0f, spring(1f, 300f, 0.5f)) }
                                    if (changed) latestSelect(preview)
                                }
                                animation.release()
                            }
                        }
                    },
            ) {
                labels.forEachIndexed { index, label ->
                    Box(
                        Modifier.weight(1f).fillMaxHeight()
                            .selectable(
                                selected = index == selectedIndex,
                                interactionSource = null,
                                indication = null,
                                role = Role.Tab,
                            ) {
                                if (index != selectedIndex) {
                                    if (hasPager) pendingPage = index
                                    animation.animateToValue(index.toFloat())
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    onSelect(index)
                                } else {
                                    animation.press()
                                    animation.release()
                                }
                            }
                            .semantics { text = AnnotatedString(label) },
                    )
                }
            }
        }
    }
}

@Composable
private fun SelectionTrackLabels(
    modifier: Modifier,
    count: Int,
    inset: Dp,
    itemHeight: Dp,
    scale: (() -> Float)? = null,
    content: @Composable BoxScope.(Int) -> Unit,
) {
    Row(modifier.padding(inset), verticalAlignment = Alignment.CenterVertically) {
        repeat(count) { index ->
            Box(
                Modifier.weight(1f).defaultMinSize(minHeight = itemHeight)
                    .then(if (scale == null) Modifier else Modifier.graphicsLayer {
                        val zoom = scale()
                        scaleX = zoom
                        scaleY = zoom
                    }),
                contentAlignment = Alignment.Center,
            ) {
                content(index)
            }
        }
    }
}

@OptIn(ExperimentalHazeMaterialsApi::class)
@Composable
private fun liquidTrackChrome(backdrop: Backdrop?, dock: Boolean, spotlight: OpticalPress?): Modifier {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val uiStyle = LocalUiStyle.current
    val mode = LocalVisualEffectMode.current
    val coupledShape = CouiShape(100.dp)
    val haze = LocalAmbientHaze.current
    val shadow = if (dock) 14.dp else 4.dp
    return when {
        mode == VisualEffectMode.LIQUID_GLASS && backdrop != null && dock -> Modifier.drawBackdrop(
            backdrop = backdrop,
            shape = { CircleShape },
            effects = {
                blur(4.5.dp.toPx())
                sleepDownGlassOptics(
                    dark = dark,
                    tier = 3f,
                    tint = if (dark) Color(0xFF1C1C22).copy(alpha = 0.72f) else Color(0xFFFAFAFA).copy(alpha = 0.76f),
                    lensHeight = 14.dp,
                    lensAmount = 18.dp,
                    rimAlpha = if (dark) 0.54f else 0.44f,
                    rimWidth = 1.8.dp,
                    rimInnerGlow = if (dark) 0.03f else 0.07f,
                    saturation = 1.15f,
                )
            },
            highlight = null,
            shadow = { LiquidOpticalTokens.chromeShadow(dark) },
            innerShadow = null,
            onDrawSurface = null,
        )
        mode == VisualEffectMode.LIQUID_GLASS && backdrop != null -> Modifier.drawBackdrop(
            backdrop = backdrop,
            shape = { CircleShape },
            effects = {
                blur(LiquidOpticalTokens.PillBlur.toPx())
                sleepDownGlassOptics(
                    dark = dark,
                    tier = 1f,
                    tint = LiquidOpticalTokens.chromeFill(dark),
                    lensHeight = 10.dp,
                    lensAmount = 18.dp,
                    rimAlpha = if (dark) 0.50f else 0.40f,
                    rimWidth = 1.8.dp,
                    rimInnerGlow = if (dark) 0.03f else 0.07f,
                    saturation = 1.2f,
                )
            },
            highlight = null,
            shadow = { LiquidOpticalTokens.chromeShadow(dark).copy(radius = 6.dp) },
            innerShadow = null,
            onDrawSurface = null,
        )
        mode == VisualEffectMode.COUI_GLOW -> Modifier
            .couiContourGlowEdge(
                backdrop = backdrop,
                shape = coupledShape,
                tint = LiquidOpticalTokens.glowSurfaceFill(dark),
                dark = dark,
                fallbackFill = iris.card,
                shadow = { LiquidOpticalTokens.chromeShadow(dark).copy(radius = shadow) },
            )
            .then(if (spotlight != null) Modifier.followLightSurface(spotlight, coupledShape) else Modifier)
        mode == VisualEffectMode.LIQUID_GLASS && haze != null && LocalView.current.isHardwareAccelerated ->
            Modifier.shadow(shadow, CircleShape, clip = false)
                .clip(CircleShape)
                .hazeEffect(haze, HazeMaterials.ultraThin())
                .background(LiquidOpticalTokens.chromeFill(dark))
        else -> Modifier
            .shadow(if (dock) 5.dp else 0.dp, coupledShape, clip = false, ambientColor = Color(0x18000000), spotColor = Color(0x22000000))
            .background(if (dock) iris.card else iris.chip, coupledShape)
            .border(0.5.dp, iris.hairline, coupledShape)
    }
}

@Composable
fun LiquidPill(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    selected: Boolean = false,
    shadowElevation: Dp = 6.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    LiquidSurface(
        modifier = modifier,
        shape = CircleShape,
        selected = selected,
        shadowElevation = shadowElevation,
        onClick = onClick,
        role = if (onClick != null) Role.Button else null,
        content = content,
    )
}

@Composable
fun LiquidCircleButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = IrisDimens.ControlSize,
    contentDescription: String? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val descModifier = if (contentDescription != null) {
        Modifier.semantics { this.contentDescription = contentDescription }
    } else {
        Modifier
    }
    LiquidSurface(
        modifier = modifier.size(size).then(descModifier),
        shape = CircleShape,
        shadowElevation = 6.dp,
        onClick = onClick,
        role = Role.Button,
        content = content,
    )
}

@Composable
fun LiquidIconButton(
    onClick: () -> Unit,
    icon: ImageVector,
    contentDescription: String?,
    badgeCount: Int = 0,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val badgeSemantics = if (badgeCount > 0) {
        Modifier.semantics { stateDescription = "${badgeCount} 条未读通知" }
    } else {
        Modifier
    }
    LiquidSurface(
        modifier = modifier.size(IrisDimens.ControlSize).then(badgeSemantics),
        shape = CircleShape,
        shadowElevation = 6.dp,
        onClick = onClick,
        role = Role.Button,
    ) {
        Icon(icon, contentDescription, Modifier.align(Alignment.Center).size(19.dp), tint = iris.ink)
        if (badgeCount > 0) {
            Box(
                Modifier.align(Alignment.TopEnd)
                    .padding(top = 7.dp, end = 7.dp)
                    .size(7.dp)
                    .background(iris.hueRose, CircleShape)
                    .border(Dp.Hairline, iris.card, CircleShape),
            )
        }
    }
}

@Composable
fun LiquidGlassCard(
    modifier: Modifier = Modifier,
    shape: Shape = LiquidOpticalTokens.CardShape,
    onClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    if (LocalVisualEffectMode.current == VisualEffectMode.COUI_GLOW && shape is CouiShape) {
        LiquidSurface(
            modifier = modifier,
            shape = shape,
            shadowElevation = 8.dp,
            onClick = onClick,
            role = if (onClick != null) Role.Button else null,
            content = content,
        )
    } else {
        IrisCard(modifier = modifier, shape = shape, onClick = onClick, content = content)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LiquidExpandableSearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    expanded: Boolean? = null,
    onExpandedChange: ((Boolean) -> Unit)? = null,
    onSubmit: (() -> Unit)? = null,
    handleBack: Boolean = true,
    collapseOnBack: Boolean = true,
    expandAlignment: Alignment = Alignment.CenterStart,
) {
    var internalExpanded by rememberSaveable { mutableStateOf(false) }
    val isExpanded = expanded ?: internalExpanded
    val setExpanded: (Boolean) -> Unit = { next ->
        internalExpanded = next
        onExpandedChange?.invoke(next)
    }
    val focusRequester = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val imeVisible = WindowInsets.isImeVisible
    val iris = IrisKeepsake.palette
    var isFocused by remember { mutableStateOf(false) }
    val collapse: () -> Unit = {
        focusManager.clearFocus()
        keyboardController?.hide()
        setExpanded(false)
    }

    val morphScope = rememberCoroutineScope()
    val morph = remember { Animatable(if (isExpanded) 1f else 0f) }
    val focusGlow = remember { Animatable(0f) }
    var isBackDragging by remember { mutableStateOf(false) }
    var morphJob by remember { mutableStateOf<Job?>(null) }

    // Single interruptible timeline: rapid expand -> collapse -> expand continues smoothly from morph.value.
    LaunchedEffect(isExpanded) {
        if (isBackDragging) return@LaunchedEffect
        morphJob?.cancel()
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        val target = if (isExpanded) 1f else 0f
        if (scale <= 0f) {
            morph.snapTo(target)
        } else {
            morph.animateTo(
                targetValue = target,
                animationSpec = tween(durationMillis = if (isExpanded) 300 else 250, easing = CubicBezierEasing(0.25f, 0f, 0.20f, 1f)),
            )
        }
        if (isExpanded && !isBackDragging) {
            runCatching { focusRequester.requestFocus() }
        }
    }

    LaunchedEffect(isFocused, isExpanded) {
        val target = if (isFocused && isExpanded) 1f else 0f
        val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
        if (scale <= 0f) {
            focusGlow.snapTo(target)
        } else {
            focusGlow.animateTo(target, tween(180))
        }
    }

    // Predictive back directly scrubs the capsule width; cancel restores 100% preserving query & focus;
    // commit hides keyboard & collapses search ONLY without bubbling to the host page.
    PredictiveBackHandler(enabled = handleBack && isExpanded) { progressFlow ->
        morphJob?.cancel()
        isBackDragging = true
        val startValue = morph.value.coerceIn(0f, 1f)
        val wasFocused = isFocused
        try {
            progressFlow.collect { event ->
                val raw = event.progress.coerceIn(0f, 1f)
                val target = (startValue * (1f - raw * 0.65f)).coerceIn(0.32f, 1f)
                morph.snapTo(target)
            }
            isBackDragging = false
            if (imeVisible) {
                keyboardController?.hide()
            }
            if (collapseOnBack) {
                collapse()
            } else {
                morphJob = morphScope.launch {
                    morph.animateTo(1f, spring(dampingRatio = 0.90f, stiffness = 420f))
                }
            }
        } catch (_: CancellationException) {
            isBackDragging = false
            morphJob = morphScope.launch {
                val scale = coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f
                if (scale <= 0f) morph.snapTo(1f)
                else morph.animateTo(1f, spring(dampingRatio = 0.90f, stiffness = 420f))
            }
            if (wasFocused) {
                runCatching { focusRequester.requestFocus() }
            }
        }
    }

    BoxWithConstraints(modifier = modifier, contentAlignment = expandAlignment) {
        val expandedWidth = if (maxWidth == Dp.Infinity) 320.dp else maxWidth
        val collapsedWidth = minOf(42.dp, expandedWidth)
        val p = morph.value.coerceIn(0f, 1f)
        val width = lerp(collapsedWidth, expandedWidth, p)
        val inputAlpha = ((p - 0.22f) / 0.50f).coerceIn(0f, 1f)
        val trailingScale = ((p - 0.35f) / 0.45f).coerceIn(0f, 1f)
        val interactiveExpanded = isExpanded || p > 0.2f
        val iconStartPad = lerp(((collapsedWidth - 19.dp) / 2f).coerceAtLeast(0.dp), 14.dp, p)
        val iconTint = lerp(iris.ink, if (isFocused) iris.iris else iris.grey, p)
        val focusRingAlpha = focusGlow.value * 0.48f

        LiquidSurface(
            modifier = Modifier
                .width(width)
                .defaultMinSize(minHeight = 42.dp)
                .border(
                    width = 1.dp,
                    color = iris.iris.copy(alpha = focusRingAlpha),
                    shape = CircleShape,
                ),
            shape = CircleShape,
            shadowElevation = 6.dp,
            onClick = if (interactiveExpanded) null else ({ setExpanded(true) }),
            role = if (interactiveExpanded) null else Role.Button,
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 42.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                // Persistent leading search icon glides smoothly from center to leading edge
                Icon(
                    imageVector = Icons.Rounded.Search,
                    contentDescription = if (interactiveExpanded) null else "搜索",
                    tint = iconTint,
                    modifier = Modifier
                        .padding(start = iconStartPad)
                        .size(19.dp),
                )

                // Input field & trailing clear/collapse control cross-fade continuously inside capsule
                if (interactiveExpanded) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 41.dp, end = 2.dp)
                            .graphicsLayer { alpha = inputAlpha },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BasicTextField(
                            value = query,
                            onValueChange = onQueryChange,
                            enabled = isExpanded,
                            modifier = Modifier
                                .weight(1f)
                                .focusRequester(focusRequester)
                                .onFocusChanged { isFocused = it.isFocused },
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = iris.ink),
                            singleLine = true,
                            cursorBrush = SolidColor(iris.iris),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(
                                onSearch = {
                                    focusManager.clearFocus()
                                    keyboardController?.hide()
                                    onSubmit?.invoke()
                                },
                            ),
                            decorationBox = { input ->
                                Box {
                                    if (query.isEmpty()) {
                                        Text(
                                            text = placeholder,
                                            color = iris.grey,
                                            style = MaterialTheme.typography.bodyMedium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    input()
                                }
                            },
                        )
                        IrisIconAction(
                            onClick = { if (query.isEmpty()) collapse() else onQueryChange("") },
                            enabled = trailingScale > 0.2f,
                            modifier = Modifier
                                .size(38.dp)
                                .graphicsLayer {
                                    alpha = trailingScale
                                    scaleX = 0.72f + 0.28f * trailingScale
                                    scaleY = scaleX
                                    rotationZ = (1f - trailingScale) * -45f
                                },
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = if (query.isEmpty()) "收起搜索" else "清除搜索内容",
                                tint = iris.grey,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalHazeMaterialsApi::class)
@Composable
private fun LiquidSurface(
    modifier: Modifier,
    shape: Shape,
    selected: Boolean = false,
    shadowElevation: Dp = 0.dp,
    onClick: (() -> Unit)? = null,
    role: Role? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalIsDarkTheme.current
    val iris = IrisKeepsake.palette
    val mode = LocalVisualEffectMode.current
    val accelerated = LocalView.current.isHardwareAccelerated
    val backdrop = LocalLiquidBackdrop.current.takeIf { accelerated }
    val haze = LocalAmbientHaze.current
    val nativeBackdrop = backdrop != null && LiquidOpticalTokens.supportsLiquidGlass()
    val useLiquid = mode == VisualEffectMode.LIQUID_GLASS && nativeBackdrop
    val useGlow = mode == VisualEffectMode.COUI_GLOW && nativeBackdrop
    val useHaze = !nativeBackdrop && mode != VisualEffectMode.LOW_POWER &&
        accelerated && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && haze != null
    val glowShape = shape as? CouiShape ?: CouiShape(100.dp)
    val renderedShape = if (mode == VisualEffectMode.COUI_GLOW) glowShape else shape
    val solid = if (selected) lerp(iris.card, iris.iris, if (dark) 0.28f else 0.12f) else iris.card
    val press = if (onClick != null) rememberOpticalPress() else null
    val haptics = LocalHapticFeedback.current
    val bloom: (GraphicsLayerScope.() -> Unit)? = if (press != null) {
        { pressScale(press.progress) }
    } else null
    val opticalShadow = if (shadowElevation > 0.dp) {
        { LiquidOpticalTokens.chromeShadow(dark) }
    } else null
    val backdropShape: Shape = when (renderedShape) {
        is CornerBasedShape -> renderedShape
        is CouiShape -> RoundedCornerShape(renderedShape.radius)
        else -> CircleShape
    }
    val glass = when {
        useLiquid -> Modifier.drawBackdrop(
            backdrop = requireNotNull(backdrop),
            shape = { backdropShape },
            effects = {
                blur(LiquidOpticalTokens.PillBlur.toPx())
                sleepDownGlassOptics(
                    dark = dark,
                    tier = 3f,
                    tint = if (selected) {
                        if (dark) Color.White.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.065f)
                    } else LiquidOpticalTokens.chromeFill(dark),
                    lensHeight = LiquidOpticalTokens.PillLensHeight,
                    lensAmount = LiquidOpticalTokens.PillLensAmount,
                    rimAlpha = if (dark) 0.62f else 0.48f,
                    rimWidth = 1.2.dp,
                    rimInnerGlow = if (dark) 0.04f else 0.095f,
                    saturation = 1.12f,
                )
            },
            layerBlock = bloom,
            shadow = opticalShadow,
            highlight = null,
            innerShadow = null,
            onDrawSurface = null,
        )
        mode == VisualEffectMode.COUI_GLOW && !useHaze -> Modifier.couiContourGlowEdge(
            backdrop = backdrop,
            shape = glowShape,
            tint = if (selected) {
                lerp(LiquidOpticalTokens.glowSurfaceFill(dark), iris.iris, if (dark) 0.24f else 0.10f)
                    .copy(alpha = if (dark) 0.56f else 0.60f)
            } else LiquidOpticalTokens.glowSurfaceFill(dark),
            dark = dark,
            fallbackFill = solid,
            shadow = opticalShadow,
            layerBlock = bloom,
        )
        useHaze -> Modifier.clip(renderedShape).hazeEffect(haze, HazeMaterials.ultraThin())
        else -> Modifier.border(Dp.Hairline, iris.hairline, renderedShape)
    }
    val hasOptics = useLiquid || useGlow
    val fallbackShadow = if (!hasOptics && shadowElevation > 0.dp) {
        Modifier.shadow(shadowElevation.coerceAtMost(if (dark) 2.dp else 5.dp), renderedShape, clip = false)
    } else Modifier
    val followLight = if (press != null && mode != VisualEffectMode.LOW_POWER) {
        Modifier.followLightSurface(press, renderedShape)
    } else Modifier
    val click = if (onClick != null) {
        Modifier.clickable(interactionSource = null, indication = null, role = role) {
            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onClick()
        }
    } else Modifier
    Surface(
        modifier = modifier
            .then(press?.input ?: Modifier)
            .then(click)
            .then(if (!hasOptics && bloom != null) Modifier.graphicsLayer(bloom) else Modifier)
            .then(fallbackShadow)
            .then(glass)
            .then(followLight),
        shape = renderedShape,
        color = when {
            hasOptics || mode == VisualEffectMode.COUI_GLOW && !useHaze -> Color.Transparent
            useHaze -> solid.copy(alpha = 0.68f)
            else -> solid
        },
        contentColor = iris.ink,
    ) {
        CompositionLocalProvider(LocalLiquidBackdrop provides null) {
            Box(content = content)
        }
    }
}
