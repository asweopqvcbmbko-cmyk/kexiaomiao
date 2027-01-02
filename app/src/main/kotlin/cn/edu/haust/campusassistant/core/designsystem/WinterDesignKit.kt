package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.semantics.selected
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.ui.focus.onFocusChanged
import kotlinx.coroutines.CancellationException
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.R
import cn.edu.haust.scraper.campusmap.MapCampusId
import com.itos.coui.shape.CouiShape

@Immutable
data class WinterSemanticColors(
    val blue: Color,
    val mint: Color,
    val coral: Color,
    val lilac: Color,
    val amber: Color,
    val violet: Color,
    val sky: Color,
    val pink: Color,
    val well: Color,
    val soft: Color,
    val dim: Color,
    val unreadDot: Color,
)

@Composable
fun rememberWinterColors(): WinterSemanticColors {
    val dark = LocalIsDarkTheme.current
    val iris = IrisKeepsake.palette
    return remember(dark, iris) {
        if (dark) {
            WinterSemanticColors(
                blue = iris.iris,
                mint = Color(0xFF66DAC0),
                coral = Color(0xFFFF918B),
                lilac = Color(0xFFB9A3FF),
                amber = Color(0xFFFFC478),
                violet = Color(0xFFAC96FF),
                sky = Color(0xFF78C8FB),
                pink = Color(0xFFFC99C1),
                well = iris.chip,
                soft = iris.chipGround,
                dim = Color(0xFF8090AE),
                unreadDot = Color(0xFFFF9477),
            )
        } else {
            WinterSemanticColors(
                blue = iris.iris,
                mint = Color(0xFF087964),
                coral = Color(0xFFCF5246),
                lilac = Color(0xFF7050C7),
                amber = Color(0xFFA45E0A),
                violet = Color(0xFF7652D8),
                sky = Color(0xFF1478AC),
                pink = Color(0xFFC54682),
                well = iris.chip,
                soft = iris.chipGround,
                dim = Color(0xFF75829A),
                unreadDot = Color(0xFFFF7A5C),
            )
        }
    }
}

val WinterPanelShape: Shape = CouiShape(20.dp, 2.5f)
val WinterBannerShape: Shape = CouiShape(22.dp, 2.5f)

@Composable
fun Modifier.winterPressScale(interactionSource: MutableInteractionSource): Modifier {
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.96f else 1f,
        animationSpec = MiuixNavSpecs.pressSpring,
        label = "winterPressScale",
    )
    return this.graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

@Composable
@OptIn(ExperimentalLayoutApi::class)
fun WinterPageHeader(
    title: String,
    modifier: Modifier = Modifier,
    includeStatusBarPadding: Boolean = true,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val iris = IrisKeepsake.palette
    FlowRow(
        modifier = modifier
            .fillMaxWidth()
            .then(if (includeStatusBarPadding) Modifier.statusBarsPadding() else Modifier)
            .padding(horizontal = 18.dp)
            .padding(top = 10.dp, bottom = 14.dp)
            .heightIn(min = 44.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.headlineMedium.copy(
                fontSize = 29.sp,
                lineHeight = 35.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.5).sp,
            ),
            color = iris.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.CenterVertically).padding(end = 6.dp).semantics { heading() },
        )
        Row(
            modifier = Modifier.align(Alignment.CenterVertically),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
            content = actions,
        )
    }
}

@Composable
fun WinterCampusChip(
    campusId: MapCampusId,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
    onHero: Boolean = false,
    allCampusesLabel: String? = null,
) {
    val iris = IrisKeepsake.palette
    val interaction = remember { MutableInteractionSource() }
    val bg = if (onHero) Color(0x6E334E81) else iris.chip
    val fg = if (onHero) Color.White else iris.ink
    val border = if (onHero) BorderStroke(0.75.dp, Color(0x29E2EDFF)) else BorderStroke(0.5.dp, iris.hairline)
    val label = allCampusesLabel ?: when (campusId) {
        MapCampusId.XIYUAN -> "西苑校区"
        MapCampusId.KAIYUAN -> "开元校区"
    }

    Surface(
        modifier = modifier
            .winterPressScale(interaction)
            .height(36.dp)
            .clip(CircleShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                role = Role.Button,
                onClick = onToggle,
            ),
        shape = CircleShape,
        color = bg,
        contentColor = fg,
        border = border,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (!onHero) {
                Icon(
                    imageVector = Icons.Outlined.LocationOn,
                    contentDescription = null,
                    tint = fg.copy(alpha = 0.8f),
                    modifier = Modifier.size(15.dp),
                )
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp),
                fontWeight = FontWeight.SemiBold,
                color = fg,
                maxLines = 1,
            )
            Icon(
                imageVector = Icons.Rounded.KeyboardArrowDown,
                contentDescription = "切换校区",
                tint = fg.copy(alpha = 0.85f),
                modifier = Modifier.size(17.dp),
            )
        }
    }
}

@Composable
fun WinterCircleIconButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onHero: Boolean = false,
    active: Boolean = false,
    unreadDot: Boolean = false,
    size: Dp = 38.dp,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val interaction = remember { MutableInteractionSource() }
    val bg = when {
        onHero -> Color(0x6E334E81)
        active -> iris.irisTint
        else -> iris.chip
    }
    val fg = when {
        onHero -> Color.White
        active -> iris.iris
        else -> iris.ink
    }
    val border = if (onHero) BorderStroke(0.75.dp, Color(0x29E2EDFF)) else null

    Box(
        modifier = modifier
            .winterPressScale(interaction)
            .size(size),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .clickable(
                    interactionSource = interaction,
                    indication = null,
                    role = Role.Button,
                    onClick = onClick,
                ),
            shape = CircleShape,
            color = bg,
            contentColor = fg,
            border = border,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = contentDescription,
                    tint = fg,
                    modifier = Modifier.size(19.dp),
                )
            }
        }
        if (unreadDot) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = (-6).dp, y = 6.dp)
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(colors.unreadDot)
                    .border(1.5.dp, if (onHero) Color(0xFF1C3463) else iris.ground, CircleShape),
            )
        }
    }
}

data class WinterTabItem(
    val label: String,
    val badge: Int? = null,
    val unreadDot: Boolean = false,
)

@Composable
fun WinterUnderlineTabs(
    tabs: List<WinterTabItem>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    evenlySpaced: Boolean = false,
    swipeToSelect: Boolean = false,
    pagerPosition: (() -> Float)? = null,
) {
    if (tabs.isEmpty()) return
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()

    Column(modifier = modifier.fillMaxWidth()) {
        if (evenlySpaced) {
            BoxWithConstraints(modifier = Modifier.fillMaxWidth().height(44.dp)) {
                val tabWidth = maxWidth / tabs.size
                val indicatorWidth = 24.dp
                val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
                val tabPixels = with(LocalDensity.current) { tabWidth.toPx() }.coerceAtLeast(1f)
                val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
                var draggedIndex by remember { mutableStateOf<Float?>(null) }
                val latestSelection by rememberUpdatedState(onSelect)
                val dragState = rememberDraggableState { delta ->
                    val next = (draggedIndex ?: selectedIndex.toFloat()) - (if (rtl) -delta else delta) / tabPixels
                    draggedIndex = next.coerceIn(0f, tabs.lastIndex.toFloat())
                }
                val marker = remember { Animatable(selectedIndex.coerceAtLeast(0).toFloat()) }
                LaunchedEffect(selectedIndex, draggedIndex, reduced) {
                    val live = draggedIndex
                    val next = live ?: selectedIndex.coerceAtLeast(0).toFloat()
                    if (live != null || reduced) marker.snapTo(next)
                    else marker.animateTo(next, spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow))
                }
                val indicatorOffset = tabWidth * (draggedIndex ?: pagerPosition?.invoke() ?: marker.value) + (tabWidth - indicatorWidth) / 2f
                Row(
                    modifier = Modifier.fillMaxSize().draggable(
                        state = dragState,
                        orientation = Orientation.Horizontal,
                        enabled = swipeToSelect && tabs.size > 1,
                        onDragStarted = { draggedIndex = marker.value },
                        onDragStopped = { velocity ->
                            val direction = if (rtl) velocity else -velocity
                            val projected = (draggedIndex ?: marker.value) + (direction / tabPixels * 0.12f).coerceIn(-0.5f, 0.5f)
                            val next = kotlin.math.round(projected).toInt().coerceIn(0, tabs.lastIndex)
                            marker.snapTo(draggedIndex ?: marker.value)
                            draggedIndex = null
                            if (next != selectedIndex) latestSelection(next)
                        },
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    tabs.forEachIndexed { index, item ->
                        val selected = index == selectedIndex
                        val textColor by animateColorAsState(
                            targetValue = if (selected) iris.ink else iris.grey,
                            label = "tabColor",
                        )
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    role = Role.Tab,
                                    onClick = { onSelect(index) },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(bottom = 5.dp),
                            ) {
                                Box {
                                    Text(
                                        text = item.label,
                                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        color = textColor,
                                        maxLines = 1,
                                    )
                                    if (item.unreadDot) {
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .offset(x = 7.dp, y = (-1).dp)
                                                .size(6.dp)
                                                .clip(CircleShape)
                                                .background(colors.unreadDot),
                                        )
                                    }
                                }
                                item.badge?.takeIf { it > 0 }?.let { count ->
                                    Box(
                                        modifier = Modifier
                                            .defaultMinSize(minWidth = 18.dp, minHeight = 18.dp)
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(iris.iris.copy(alpha = 0.16f))
                                            .padding(horizontal = 5.dp, vertical = 1.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = count.toString(),
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontSize = 11.sp,
                                                fontFeatureSettings = "tnum",
                                            ),
                                            color = iris.iris,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .offset(x = indicatorOffset)
                        .width(indicatorWidth)
                        .height(3.dp)
                        .clip(CircleShape)
                        .background(iris.iris),
                )
            }
        } else {
            val tabCenters = remember(tabs.map { it.label }) { mutableStateMapOf<Int, Float>() }
            val trackPager = if (pagerPosition == null) Modifier else Modifier.drawWithContent {
                drawContent()
                val position = pagerPosition().coerceIn(0f, tabs.lastIndex.toFloat())
                val first = position.toInt()
                val second = (first + 1).coerceAtMost(tabs.lastIndex)
                val start = tabCenters[first] ?: return@drawWithContent
                val end = tabCenters[second] ?: start
                val center = start + (end - start) * (position - first)
                val height = 3.dp.toPx()
                drawRoundRect(
                    color = iris.iris,
                    topLeft = Offset(center - 11.dp.toPx(), size.height - height),
                    size = Size(22.dp.toPx(), height),
                    cornerRadius = CornerRadius(height / 2),
                )
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp)
                    .horizontalScroll(rememberScrollState())
                    .then(trackPager),
                horizontalArrangement = Arrangement.spacedBy(20.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                tabs.forEachIndexed { index, item ->
                    val selected = index == selectedIndex
                    val bringIntoView = remember { BringIntoViewRequester() }
                    LaunchedEffect(selected, item.label) {
                        if (selected) bringIntoView.bringIntoView()
                    }
                    val textColor by animateColorAsState(
                        targetValue = if (selected) iris.ink else iris.grey,
                        label = "tabColor",
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .bringIntoViewRequester(bringIntoView)
                            .then(if (pagerPosition == null) Modifier else Modifier.onPlaced {
                                tabCenters[index] = it.positionInParent().x + it.size.width / 2f
                            })
                            .semantics { this.selected = selected }
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Tab,
                                onClick = { onSelect(index) },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.padding(bottom = 5.dp),
                        ) {
                            Box {
                                Text(
                                    text = item.label,
                                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp),
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = textColor,
                                    maxLines = 1,
                                )
                                if (item.unreadDot) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .offset(x = 7.dp, y = (-1).dp)
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(colors.unreadDot),
                                    )
                                }
                            }
                            item.badge?.takeIf { it > 0 }?.let { count ->
                                Box(
                                    modifier = Modifier
                                        .defaultMinSize(minWidth = 18.dp, minHeight = 18.dp)
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(iris.iris.copy(alpha = 0.16f))
                                        .padding(horizontal = 5.dp, vertical = 1.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = count.toString(),
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = 11.sp,
                                            fontFeatureSettings = "tnum",
                                        ),
                                        color = iris.iris,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                        if (selected && pagerPosition == null) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .width(22.dp)
                                    .height(3.dp)
                                    .clip(CircleShape)
                                    .background(iris.iris),
                            )
                        }
                    }
                }
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(0.75.dp)
                .background(iris.hairline),
        )
    }
}

@Composable
fun WinterCatHeroBanner(
    scene: WinterCatScene,
    eyebrow: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    eyebrowIcon: ImageVector? = null,
    showAppIcon: Boolean = false,
    bigValue: String? = null,
    bigUnit: String? = null,
    headline: String? = null,
    minHeight: Dp = 150.dp,
    onClick: (() -> Unit)? = null,
) {
    val catBitmap = rememberWinterCatBitmap(scene)
    val interaction = remember { MutableInteractionSource() }
    val (gradStart, gradEnd, radialGlow) = when (scene) {
        WinterCatScene.STUDY -> Triple(Color(0xFF263D80), Color(0xFF3A5196), Color(0xFF7087D6))
        WinterCatScene.LIBRARY -> Triple(Color(0xFF493879), Color(0xFF5A499B), Color(0xFF9479C3))
        WinterCatScene.CHARGE -> Triple(Color(0xFF114750), Color(0xFF135361), Color(0xFF499699))
        WinterCatScene.PROFILE -> Triple(Color(0xFF213868), Color(0xFF25396A), Color(0xFF5C79BC))
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.winterPressScale(interaction) else Modifier)
            .heightIn(min = minHeight)
            .clip(WinterBannerShape)
            .drawWithCache {
                val bgLinear = Brush.linearGradient(
                    colors = listOf(gradStart, gradEnd),
                    start = Offset.Zero,
                    end = Offset(size.width * 0.95f, size.height * 0.85f),
                )
                val glowCenter = when (scene) {
                    WinterCatScene.CHARGE -> Offset(size.width * 0.86f, size.height * 0.98f)
                    WinterCatScene.PROFILE -> Offset(size.width * 0.83f, size.height * 0.68f)
                    else -> Offset(size.width * 0.88f, size.height * 0.88f)
                }
                val glowBrush = Brush.radialGradient(
                    colors = listOf(radialGlow.copy(alpha = 0.72f), Color.Transparent),
                    center = glowCenter,
                    radius = size.maxDimension * 0.56f,
                )
                val topRingCenter = Offset(size.width * 0.90f, -size.height * 0.10f)
                val topRingRadius = size.width * 0.44f
                val bottomRingCenter = Offset(size.width * 0.76f, size.height * 1.48f)
                val bottomRingRadius = size.width * 0.46f
                val borderStroke = Stroke(width = 1.dp.toPx())
                onDrawBehind {
                    drawRect(bgLinear)
                    drawCircle(brush = glowBrush, radius = size.maxDimension * 0.56f, center = glowCenter)
                    drawCircle(color = Color(0x08FFFFFF), radius = topRingRadius, center = topRingCenter)
                    drawCircle(color = Color(0x19F3F1FF), radius = topRingRadius, center = topRingCenter, style = borderStroke)
                    drawCircle(color = Color(0x0AFFFFFF), radius = bottomRingRadius, center = bottomRingCenter)
                    drawCircle(color = Color(0x1FF3F1FF), radius = bottomRingRadius, center = bottomRingCenter, style = borderStroke)
                    drawRoundRect(
                        color = Color(0x26E2EAFF),
                        cornerRadius = CornerRadius(22.dp.toPx(), 22.dp.toPx()),
                        style = Stroke(width = 0.8.dp.toPx()),
                    )
                }
            }
            .then(
                if (onClick != null) {
                    Modifier.clickable(
                        interactionSource = interaction,
                        indication = null,
                        role = Role.Button,
                        onClick = onClick,
                    )
                } else Modifier,
            ),
    ) {
        val compact = minHeight <= 128.dp
        if (catBitmap != null) {
            val catSize = when {
                compact && scene == WinterCatScene.LIBRARY -> 98.dp
                compact -> 108.dp
                scene == WinterCatScene.LIBRARY -> 124.dp
                else -> 138.dp
            }
            Image(
                bitmap = catBitmap,
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 8.dp, bottom = 2.dp)
                    .size(catSize),
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth(if (compact) 0.75f else 0.72f)
                .align(Alignment.CenterStart)
                .padding(horizontal = if (compact) 16.dp else 18.dp, vertical = if (compact) 12.dp else 16.dp),
            verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 5.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                if (showAppIcon) {
                    Image(
                        painter = painterResource(id = R.drawable.ic_kexiaomiao_brand),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(22.dp)
                            .clip(RoundedCornerShape(7.dp)),
                    )
                } else if (eyebrowIcon != null) {
                    Icon(
                        imageVector = eyebrowIcon,
                        contentDescription = null,
                        tint = Color(0xFFFFF1BC),
                        modifier = Modifier.size(if (compact) 15.dp else 16.dp),
                    )
                }
                Text(
                    text = eyebrow,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = if (compact) 12.5.sp else 13.5.sp),
                    fontWeight = FontWeight.Medium,
                    color = Color(0xFFEEF2FF),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (!bigValue.isNullOrBlank()) {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = bigValue,
                        style = MaterialTheme.typography.displayMedium.copy(
                            fontSize = if (compact) 36.sp else 44.sp,
                            lineHeight = if (compact) 40.sp else 48.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = if (compact) (-1.2).sp else (-1.4).sp,
                            fontFeatureSettings = "tnum",
                        ),
                        color = Color.White,
                        maxLines = 1,
                    )
                    if (!bigUnit.isNullOrBlank()) {
                        Text(
                            text = bigUnit,
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontSize = if (compact) 15.5.sp else 17.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            fontWeight = FontWeight.Medium,
                            color = if (scene == WinterCatScene.CHARGE) Color(0xFFD0FFF1) else Color(0xFFEEF2FF),
                            modifier = Modifier.padding(bottom = if (compact) 4.dp else 6.dp),
                            maxLines = 1,
                        )
                    }
                }
            } else if (!headline.isNullOrBlank()) {
                Text(
                    text = headline,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = if (compact) 18.5.sp else 21.sp,
                        lineHeight = if (compact) 24.sp else 29.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    color = Color.White,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = if (compact) 12.sp else 13.sp),
                    color = Color(0xFFEEF3FF).copy(alpha = 0.92f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (onClick != null) {
                    Icon(
                        imageVector = Icons.Rounded.ChevronRight,
                        contentDescription = null,
                        tint = Color(0xFFEEF3FF).copy(alpha = 0.85f),
                        modifier = Modifier.size(if (compact) 15.dp else 16.dp),
                    )
                }
            }
        }
    }
}

@Composable
fun WinterSearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    accessibilityLabel: String = placeholder,
) {
    val iris = IrisKeepsake.palette
    val focus = LocalFocusManager.current
    val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    var focused by remember { mutableStateOf(false) }
    var recovery by remember { mutableStateOf(0) }
    val motion = remember { Animatable(0f) }
    LaunchedEffect(focused, reduced, recovery) {
        if (reduced) motion.snapTo(0f)
        else motion.animateTo(if (focused) 1f else 0f, SleepDownMotionSpecs.spatialSpring)
    }
    PredictiveBackHandler(enabled = focused && LocalMotionPageVisible.current) { events ->
        val start = motion.value
        try {
            events.collect { event -> if (!reduced) motion.snapTo(start * (1f - event.progress)) }
            focus.clearFocus()
        } catch (_: CancellationException) {
            recovery++
        }
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(46.dp + 4.dp * motion.value.coerceIn(0f, 1f))
            .clip(RoundedCornerShape(15.dp + 8.dp * motion.value.coerceIn(0f, 1f)))
            .background(iris.chip)
            .padding(horizontal = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Outlined.Search,
            contentDescription = null,
            tint = iris.grey,
            modifier = Modifier.size(18.dp),
        )
        BasicTextField(
            value = query,
            onValueChange = onQueryChange,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = iris.ink, fontSize = 15.sp),
            cursorBrush = SolidColor(iris.iris),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
            modifier = Modifier.weight(1f).onFocusChanged { focused = it.isFocused }
                .semantics { contentDescription = accessibilityLabel },
            decorationBox = { inner ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (query.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                            color = iris.grey.copy(alpha = 0.88f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    inner()
                }
            },
        )
        if (query.isNotEmpty()) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .clickable(role = Role.Button) { onQueryChange("") },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Close,
                    contentDescription = "清空搜索",
                    tint = iris.grey,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
fun WinterSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 1.dp)
            .heightIn(min = 32.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium.copy(
                fontSize = 17.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.3).sp,
            ),
            color = iris.ink,
            modifier = Modifier.semantics { heading() },
        )
        if (!actionLabel.isNullOrBlank() && onAction != null) {
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onAction)
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = actionLabel,
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                    color = iris.grey,
                    fontWeight = FontWeight.Medium,
                )
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = null,
                    tint = iris.grey,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
fun WinterPanel(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val interaction = remember { MutableInteractionSource() }
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.winterPressScale(interaction) else Modifier)
            .tabSwitchGroup()
            .then(
                if (onClick != null) {
                    Modifier.clip(WinterPanelShape).clickable(
                        interactionSource = interaction,
                        indication = null,
                        role = Role.Button,
                        onClick = onClick,
                    )
                } else Modifier,
            ),
        shape = WinterPanelShape,
        color = iris.card,
        contentColor = iris.ink,
        border = BorderStroke(0.6.dp, if (dark) Color(0x16A3B5F0) else Color(0x0D293C69)),
        shadowElevation = if (dark) 0.dp else 1.dp,
    ) {
        Column(modifier = Modifier.fillMaxWidth(), content = content)
    }
}

@Composable
fun WinterIconTile(
    tint: Color,
    modifier: Modifier = Modifier,
    size: Dp = 36.dp,
    cornerRadius: Dp = 11.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val tileBg = remember(tint, iris.ground, dark) {
        lerp(iris.ground, tint, if (dark) 0.18f else 0.14f)
    }
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(tileBg)
            .border(0.5.dp, Color.White.copy(alpha = if (dark) 0.06f else 0.25f), shape),
        contentAlignment = Alignment.Center,
        content = content,
    )
}

@Composable
fun WinterFilterPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    badge: String? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val bg = if (selected) lerp(iris.ground, iris.iris, if (dark) 0.22f else 0.16f) else iris.card
    val fg = if (selected) iris.iris else iris.grey

    Row(
        modifier = modifier
            .height(35.dp)
            .clip(CircleShape)
            .background(bg)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = fg,
            maxLines = 1,
        )
        if (!badge.isNullOrBlank()) {
            Text(
                text = badge,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 11.5.sp,
                    fontFeatureSettings = "tnum",
                ),
                fontWeight = FontWeight.SemiBold,
                color = fg.copy(alpha = 0.85f),
            )
        }
    }
}

@Composable
fun WinterFileBadge(
    extension: String,
    modifier: Modifier = Modifier,
) {
    val ext = extension.trim().uppercase().removePrefix(".").take(4).ifBlank { "FILE" }
    val (topColor, bottomColor) = when {
        ext.startsWith("DOC") -> Color(0xFF73ABFF) to Color(0xFF3E72DF)
        ext == "PDF" -> Color(0xFFFF928B) to Color(0xFFDB514F)
        ext.startsWith("PPT") -> Color(0xFFFFB46D) to Color(0xFFD5702D)
        ext.startsWith("XLS") || ext == "CSV" -> Color(0xFF66DAC0) to Color(0xFF1F9A80)
        ext == "ZIP" || ext == "RAR" || ext == "7Z" -> Color(0xFFB9A3FF) to Color(0xFF7050C7)
        else -> Color(0xFF78C8FB) to Color(0xFF2D7BB5)
    }

    Box(
        modifier = modifier.size(width = 36.dp, height = 43.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val foldX = w * 0.65f
            val foldY = h * 0.29f
            val docPath = Path().apply {
                moveTo(0f, 0f)
                lineTo(foldX, 0f)
                lineTo(w, foldY)
                lineTo(w, h)
                lineTo(0f, h)
                close()
            }
            drawPath(
                path = docPath,
                brush = Brush.verticalGradient(listOf(topColor, bottomColor)),
            )
            val flapPath = Path().apply {
                moveTo(foldX, 0f)
                lineTo(w, foldY)
                lineTo(foldX, foldY)
                close()
            }
            drawPath(path = flapPath, color = Color(0x65FFFFFF))
            // Two subtle document lines matching 0.08 .filetype:after
            drawRoundRect(
                color = Color(0xAEFFFFFF),
                topLeft = Offset(w * 0.19f, h * 0.26f),
                size = Size(w * 0.28f, 2.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx(), 1.dp.toPx()),
            )
            drawRoundRect(
                color = Color(0xAEFFFFFF),
                topLeft = Offset(w * 0.19f, h * 0.38f),
                size = Size(w * 0.38f, 2.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx(), 1.dp.toPx()),
            )
        }
        Text(
            text = ext,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 8.5.sp,
                lineHeight = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.2.sp,
            ),
            color = Color.White,
            maxLines = 1,
            modifier = Modifier.padding(bottom = 5.dp),
        )
    }
}

@Composable
fun WinterSegmentedCapacityBar(
    free: Int,
    total: Int,
    accentColor: Color,
    modifier: Modifier = Modifier,
    segments: Int = 10,
) {
    val colors = rememberWinterColors()
    val filledCount = if (total <= 0) 0 else ((free.toFloat() / total.toFloat()) * segments).toInt().let { raw ->
        when {
            free <= 0 -> 0
            raw <= 0 -> 1
            else -> raw.coerceAtMost(segments)
        }
    }
    Row(
        modifier = modifier.fillMaxWidth().height(7.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for (i in 0 until segments) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(3.dp))
                    .background(if (i < filledCount) accentColor else colors.soft),
            )
        }
    }
}
