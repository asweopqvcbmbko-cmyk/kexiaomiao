package cn.edu.haust.campusassistant.feature.onboarding

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.preferredFrameRate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.toBitmap
import cn.edu.haust.campusassistant.R
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidPill
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.readableInk
import cn.edu.haust.campusassistant.core.designsystem.rememberOpticalBackdrop
import cn.edu.haust.campusassistant.core.designsystem.resolveUiPalette
import com.itos.coui.shape.CouiShape
import com.kyant.backdrop.backdrops.layerBackdrop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

private const val ONBOARDING_PAGES = 7
private const val FEATURE_PREVIEWS = 4
private val PrivacyBlue = Color(0xFF3B82F6)

@Composable
internal fun OnboardingOverlay(
    uiStyle: UiStyle = UiStyle.CLASSIC,
    visualEffectMode: VisualEffectMode,
    signedInUsername: String,
    homeLayer: GraphicsLayer,
    homeLayerReady: () -> Boolean,
    onRevealActive: () -> Unit,
    onSelectUiStyle: (UiStyle) -> Unit = {},
    onSelectVisualEffect: (VisualEffectMode) -> Unit,
    onRequestLogin: () -> Unit,
    onComplete: () -> Unit,
) {
    val dark = LocalIsDarkTheme.current
    val iris = IrisKeepsake.palette
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val pager = rememberPagerState { ONBOARDING_PAGES }
    val features = rememberPagerState { FEATURE_PREVIEWS }
    val page = pager.currentPage
    var showDeclineNotice by rememberSaveable { mutableStateOf(false) }
    var readyButton by remember { mutableStateOf<LayoutCoordinates?>(null) }
    var windowOrigin by remember { mutableStateOf(Offset.Zero) }
    var exitBounds by remember { mutableStateOf<Rect?>(null) }
    val reveal = remember { Animatable(0f) }
    val capsuleVeil = if (dark) Color(0xFF2B2940) else Color(0xFFF8F7FF)
    val background = if (uiStyle == UiStyle.WINTER) iris.ground else if (dark) Color.Black else Color(0xFFF7F8FD)

    DisposableEffect(homeLayer) {
        onDispose {
            homeLayer.clip = false
            homeLayer.setRectOutline()
        }
    }
    LaunchedEffect(exitBounds) {
        if (exitBounds == null) return@LaunchedEffect
        snapshotFlow(homeLayerReady).first { it }
        // Give the recorded Home frame a render turn before freezing its display list.
        withFrameNanos { }
        onRevealActive()
        reveal.snapTo(0.001f)
        reveal.animateTo(1f, SleepDownMotionSpecs.homeReveal)
        repeat(2) { withFrameNanos { } }
        onComplete()
    }

    val canNavigate = exitBounds == null && !pager.isScrollInProgress &&
        (page != 2 || !features.isScrollInProgress)
    fun moveTo(target: Int) {
        scope.launch { pager.animateScrollToPage(target, animationSpec = SleepDownMotionSpecs.spatialSpring) }
    }
    fun moveFeatureTo(target: Int) {
        scope.launch { features.animateScrollToPage(target, animationSpec = SleepDownMotionSpecs.spatialSpring) }
    }
    fun goBack() {
        if (!canNavigate || page == 0) return
        if (page == 2 && features.currentPage > 0) moveFeatureTo(features.currentPage - 1)
        else moveTo(page - 1)
    }
    BackHandler(enabled = exitBounds != null || page > 0) { goBack() }

    val backdrop = rememberOpticalBackdrop()
    Box(
        modifier = Modifier
            .fillMaxSize()
            .onGloballyPositioned { windowOrigin = it.positionInWindow() }
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Initial)
                        if (exitBounds != null) event.changes.forEach { it.consume() }
                    }
                }
            }
            .drawWithCache {
                val veil = SolidColor(background)
                val rim = Stroke(1.dp.toPx())
                val screenCorner = roundedScreenRadius(view)
                onDrawWithContent {
                    val progress = reveal.value
                    val source = exitBounds?.translate(-windowOrigin)
                    if (progress > 0f && source != null) {
                        drawHomeReveal(homeLayer, source, progress, screenCorner, veil, capsuleVeil, rim)
                    } else {
                        drawContent()
                    }
                }
            },
    ) {
        Box(
            Modifier.fillMaxSize()
                .then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)
                .background(background),
        )
        if (pager.settledPage == ONBOARDING_PAGES - 1 && exitBounds == null &&
            visualEffectMode != VisualEffectMode.LOW_POWER
        ) {
            FireworksCelebrationLayer(Modifier.fillMaxSize())
        }

        CompositionLocalProvider(LocalLiquidBackdrop provides backdrop) {
            Column(
                modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()
                    .padding(horizontal = 22.dp, vertical = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(Modifier.widthIn(max = 480.dp).fillMaxWidth().height(44.dp)) {
                    if (page in 1..(ONBOARDING_PAGES - 2)) {
                        LiquidCircleButton(onClick = ::goBack, contentDescription = "返回上一步", size = 44.dp) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, null, Modifier.align(Alignment.Center).size(20.dp))
                        }
                    }
                }

                HorizontalPager(
                    state = pager,
                    modifier = Modifier.weight(1f).widthIn(max = 480.dp).fillMaxWidth(),
                    userScrollEnabled = false,
                ) { step ->
                    Box(
                        Modifier.fillMaxSize()
                            .graphicsLayer {
                                val offset = (pager.currentPage - step + pager.currentPageOffsetFraction)
                                    .coerceIn(-1f, 1f)
                                val distance = abs(offset)
                                scaleX = 1f - distance * 0.065f
                                scaleY = scaleX
                                alpha = 1f - distance * 0.28f
                                translationX = -offset * size.width * 0.14f
                                translationY = distance * 10.dp.toPx()
                            }
                            .padding(vertical = 14.dp),
                    ) {
                        when (step) {
                            0 -> OnboardingCatHero(ready = false)
                            1 -> OnboardingPrivacyStep()
                            2 -> OnboardingFeatureStep(features)
                            3 -> OnboardingUiStyleStep(
                                selected = uiStyle,
                                onSelect = { style ->
                                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                    onSelectUiStyle(style)
                                },
                            )
                            4 -> OnboardingVisualStyleStep(
                                selected = visualEffectMode,
                                onSelect = { mode ->
                                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                    onSelectVisualEffect(mode)
                                },
                            )
                            5 -> OnboardingPermissionsStep(signedInUsername, onRequestLogin)
                            6 -> OnboardingCatHero(ready = true)
                        }
                    }
                }

                Column(
                    modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    if (page in 1..(ONBOARDING_PAGES - 2)) {
                        val progress by animateFloatAsState(
                            targetValue = page.toFloat() / (ONBOARDING_PAGES - 1),
                            animationSpec = SleepDownMotionSpecs.spatialSpring,
                            label = "引导进度",
                        )
                        Box(
                            Modifier.fillMaxWidth().height(3.dp)
                                .background(iris.outline, CircleShape)
                                .semantics { contentDescription = "第 ${page + 1} 步，共 $ONBOARDING_PAGES 步" },
                        ) {
                            Box(
                                Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).height(3.dp)
                                    .background(PrivacyBlue, CircleShape),
                            )
                        }
                    }
                    when (page) {
                        0 -> OnboardingArrowCapsule("开始设置科小喵", canNavigate, { moveTo(1) })
                        1 -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            LiquidButton(
                                text = "不同意", onClick = { showDeclineNotice = true },
                                modifier = Modifier.weight(1f), enabled = canNavigate, primary = false, height = 54.dp,
                            )
                            LiquidButton(
                                text = "同意并继续", onClick = { moveTo(2) },
                                modifier = Modifier.weight(1.5f), enabled = canNavigate, height = 54.dp,
                            )
                        }
                        2, 3, 4, 5 -> LiquidButton(
                            text = when (page) {
                                3 -> "使用${uiStyle.title} 并继续"
                                4 -> "应用视效并继续"
                                5 -> "继续，可稍后授权"
                                else -> "下一步"
                            },
                            onClick = {
                                if (page == 2 && features.currentPage < FEATURE_PREVIEWS - 1) {
                                    moveFeatureTo(features.currentPage + 1)
                                } else {
                                    moveTo(page + 1)
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = canNavigate,
                            trailingIcon = Icons.Rounded.ChevronRight,
                            height = 54.dp,
                        )
                        6 -> {
                            Text("一切准备就绪", style = MaterialTheme.typography.bodyLarge, color = iris.body)
                            OnboardingArrowCapsule(
                                description = "开启科小喵",
                                enabled = canNavigate,
                                onClick = open@{
                                    if (exitBounds != null || pager.isScrollInProgress) return@open
                                    val coordinates = readyButton ?: return@open
                                    if (coordinates.isAttached) {
                                        exitBounds = coordinates.boundsInWindow().takeUnless { it.isEmpty }
                                    }
                                },
                                modifier = Modifier.onGloballyPositioned { readyButton = it },
                            )
                        }
                    }
                }
            }
        }
    }

    if (showDeclineNotice) {
        AlertDialog(
            onDismissRequest = { showDeclineNotice = false },
            title = { Text("尚未同意隐私说明") },
            text = { Text("阅读并同意后即可继续设置科小喵。") },
            confirmButton = {
                LiquidButton(text = "返回阅读", onClick = { showDeclineNotice = false })
            },
            containerColor = iris.card,
        )
    }
}

@Composable
private fun OnboardingArrowCapsule(
    description: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LiquidButton(
        onClick = onClick,
        modifier = modifier.widthIn(max = 178.dp).fillMaxWidth().height(54.dp),
        enabled = enabled,
        height = 54.dp,
        primary = false,
        floating = true,
    ) {
        Icon(Icons.AutoMirrored.Rounded.ArrowForward, description, Modifier.size(25.dp))
    }
}

@Composable
private fun OnboardingPrivacyStep() {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(21.dp, 2.5f)
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        StepHeroBadge(Icons.Outlined.Security, PrivacyBlue)
        Text("隐私与免责声明", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = iris.ink)
        Column(
            Modifier.fillMaxWidth().background(iris.card, shape).border(Dp.Hairline, iris.outline, shape),
        ) {
            PrivacySection("100% 本地直连官方", "教务、学习通和校园卡查询由手机直接连接对应的官方系统。")
            HorizontalDivider(color = iris.outline, thickness = 0.5.dp, modifier = Modifier.padding(horizontal = 16.dp))
            PrivacySection("零学校凭据与日志上云", "学校账号、密码和会话仅保存在本机。记住的密码使用 Android Keystore 加密，错误日志不会自动上传。")
            HorizontalDivider(color = iris.outline, thickness = 0.5.dp, modifier = Modifier.padding(horizontal = 16.dp))
            PrivacySection("开源透明与随时清空", "科小喵为开源校园助手。你可在「我的」清除本地缓存，或退出账号清除登录状态。")
        }
        Text("科小喵由学生独立维护，教务信息以学校官方系统为准。", style = MaterialTheme.typography.bodySmall, color = iris.body)
    }
}

@Composable
private fun PrivacySection(title: String, body: String) {
    val iris = IrisKeepsake.palette
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
        Text(body, style = MaterialTheme.typography.bodySmall, color = iris.body, lineHeight = 20.sp)
    }
}

@Composable
private fun OnboardingFeatureStep(pager: PagerState) {
    val iris = IrisKeepsake.palette
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        StepHeroBadge(Icons.Outlined.AutoAwesome, PrivacyBlue)
        Text("认识科小喵", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = iris.ink)
        HorizontalPager(state = pager, modifier = Modifier.fillMaxWidth()) { preview ->
            val shape = CouiShape(21.dp, 2.5f)
            Column(
                Modifier.fillMaxWidth().background(iris.card, shape).border(Dp.Hairline, iris.outline, shape).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                val (title, description) = when (preview) {
                    0 -> {
                        OnboardingMapPreview()
                        "双校区 3D 地图，一屏掌控" to "查看开元与西苑校区建筑、空教室与驿站取件快码。"
                    }
                    1 -> {
                        FeaturePreviewCard(Icons.Outlined.CalendarToday, "今日课表 · 预览", "08:00  高等数学 A", "14:30  工程制图")
                        "课前实况，抬眼即见" to "在今日课表、课前提醒和实况胶囊中查看课程进度。"
                    }
                    2 -> {
                        FeaturePreviewCard(Icons.Outlined.School, "学习通 · 预览", "课程与作业", "待办与截止提醒")
                        "学习通进度随手查" to "在同一个入口查看课程、作业和学习进度。"
                    }
                    else -> {
                        FeaturePreviewCard(Icons.Outlined.Bolt, "校园工具 · 预览", "河科汇资料 · PDF 预览", "充电桩 · 查找空闲插口")
                        "常用工具随手开" to "查找复习资料、查看充电桩，或打开美食转盘。"
                    }
                }
                Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = iris.ink)
                Text(description, style = MaterialTheme.typography.bodySmall, color = iris.body)
            }
        }
        Row(
            Modifier.fillMaxWidth().semantics { contentDescription = "功能预览 ${pager.currentPage + 1}/$FEATURE_PREVIEWS" },
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            repeat(FEATURE_PREVIEWS) { index ->
                Box(
                    Modifier.size(if (pager.currentPage == index) 16.dp else 6.dp, 6.dp)
                        .background(if (pager.currentPage == index) PrivacyBlue else iris.outline, CircleShape),
                )
            }
        }
    }
}

@Composable
private fun OnboardingMapPreview() {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val ground = if (dark) Color(0xFF102327) else Color(0xFFDDEEE8)
    val street = if (dark) Color(0xFF2D484E) else Color(0xFFF5FAFA)
    val roof = if (dark) Color(0xFF668FBD) else Color(0xFFA9CBE9)
    Box(Modifier.fillMaxWidth().height(156.dp).clip(CouiShape(14.dp))) {
        Canvas(Modifier.matchParentSize()) {
            drawRect(Brush.linearGradient(listOf(ground, roof.copy(alpha = 0.42f))))
            fun point(x: Float, y: Float, height: Float = 0f) = Offset(
                size.width * (0.5f + (x - y) * 0.095f),
                size.height * (0.49f + (x + y) * 0.085f - height),
            )
            for (lane in -4..4) {
                val grid = lane.toFloat()
                drawLine(street, point(grid, -5f), point(grid, 5f), strokeWidth = if (lane == 0) 6.dp.toPx() else 1.dp.toPx())
                drawLine(street, point(-5f, grid), point(5f, grid), strokeWidth = if (lane == 0) 6.dp.toPx() else 1.dp.toPx())
            }
            val buildings = listOf(Offset(-2.7f, -1.8f), Offset(-1.7f, 0.6f), Offset(0.5f, -1.6f), Offset(1.3f, 0.8f))
            buildings.forEachIndexed { index, building ->
                val (x, y) = building
                val height = if (index == 1) 0.21f else 0.12f
                val a = point(x, y, height)
                val b = point(x + 1.28f, y, height)
                val c = point(x + 1.28f, y + 0.82f, height)
                val d = point(x, y + 0.82f, height)
                val drop = Offset(0f, size.height * height)
                drawPath(mapFace(b, c, c + drop, b + drop), Color(0xFF46678C))
                drawPath(mapFace(c, d, d + drop, c + drop), Color(0xFF577C9F))
                drawPath(mapFace(a, b, c, d), roof)
            }
        }
        Icon(
            Icons.Outlined.LocationOn, contentDescription = null, tint = PrivacyBlue,
            modifier = Modifier.align(Alignment.Center).padding(bottom = 28.dp).size(32.dp),
        )
        Text(
            "开元校区 · 图书馆",
            Modifier.align(Alignment.BottomStart).padding(10.dp).background(iris.card, CircleShape)
                .padding(horizontal = 10.dp, vertical = 5.dp),
            color = iris.ink, style = MaterialTheme.typography.labelMedium,
        )
    }
}

private fun mapFace(a: Offset, b: Offset, c: Offset, d: Offset) = Path().apply {
    moveTo(a.x, a.y)
    lineTo(b.x, b.y)
    lineTo(c.x, c.y)
    lineTo(d.x, d.y)
    close()
}

@Composable
private fun FeaturePreviewCard(icon: ImageVector, title: String, first: String, second: String) {
    val iris = IrisKeepsake.palette
    Column(
        Modifier.fillMaxWidth().height(156.dp).background(iris.irisTint, CouiShape(14.dp)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, Modifier.size(17.dp), tint = iris.iris)
            Text(title, style = MaterialTheme.typography.labelLarge, color = iris.ink)
        }
        listOf(first, second).forEach { row ->
            Text(row, Modifier.fillMaxWidth().background(iris.card, CouiShape(9.dp)).padding(8.dp),
                style = MaterialTheme.typography.bodySmall, color = iris.ink)
        }
    }
}

@Composable
internal fun OnboardingUiStyleStep(
    selected: UiStyle,
    onSelect: (UiStyle) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val compact = LocalConfiguration.current.screenHeightDp < 700
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 11.dp),
    ) {
        if (!compact) StepHeroBadge(Icons.Outlined.Palette, iris.iris)
        Text(
            text = "选择你的界面风格",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
            color = iris.ink,
        )
        Text(
            text = "默认使用经典 UI。你可以在「我的 → 外观主题」随时切换，账号和资料都会保留。",
            style = MaterialTheme.typography.bodyMedium,
            color = iris.body,
        )
        UiStyle.entries.forEach { style ->
            val active = style == selected
            val stylePalette = resolveUiPalette(dark, style)
            val shape = CouiShape(20.dp, 2.5f)
            val scale by animateFloatAsState(
                targetValue = if (active) 1f else 0.985f,
                animationSpec = SleepDownMotionSpecs.bouncySpring,
                label = "UiStyle card scale",
            )
            val borderColor = if (active) stylePalette.iris else iris.outline
            val badgeText = if (style == UiStyle.CLASSIC) "默认" else "卡片首页"
            val interactionSource = remember(style) { MutableInteractionSource() }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                    }
                    .selectable(
                        selected = active,
                        interactionSource = interactionSource,
                        indication = null,
                        role = Role.RadioButton,
                        onClick = { onSelect(style) },
                    )
                    .clip(shape)
                    .background(iris.card)
                    .border(if (active) 1.5.dp else Dp.Hairline, borderColor, shape)
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OnboardingUiStyleMiniPreview(style = style, dark = dark)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = style.title,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = iris.ink,
                            )
                            Text(
                                text = badgeText,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = stylePalette.iris,
                                modifier = Modifier
                                    .background(stylePalette.iris.copy(alpha = if (dark) 0.22f else 0.12f), CircleShape)
                                    .padding(horizontal = 7.dp, vertical = 2.dp),
                            )
                        }
                        Text(
                            text = style.description,
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.slate,
                            lineHeight = 18.sp,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .background(
                                if (active) stylePalette.iris else Color.Transparent,
                                CircleShape,
                            )
                            .border(
                                width = if (active) 0.dp else 1.2.dp,
                                color = if (active) Color.Transparent else iris.outline,
                                shape = CircleShape,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (active) {
                            Icon(Icons.Rounded.Check, null, Modifier.size(15.dp), tint = stylePalette.iris.readableInk())
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OnboardingUiStyleMiniPreview(style: UiStyle, dark: Boolean) {
    val palette = resolveUiPalette(dark, style)
    val previewShape = CouiShape(14.dp, 2.5f)
    if (style == UiStyle.CLASSIC) {
        val mapBg = if (dark) Color(0xFF102029) else Color(0xFFE3F0EB)
        val road = if (dark) Color(0xFF28424D) else Color(0xFFF7FBF9)
        val roof = if (dark) Color(0xFF5674A8) else Color(0xFF9EBBE5)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(66.dp)
                .clip(previewShape)
                .background(mapBg),
        ) {
            Canvas(Modifier.matchParentSize()) {
                drawRect(Brush.linearGradient(listOf(mapBg, palette.iris.copy(alpha = if (dark) 0.22f else 0.12f))))
                drawLine(road, Offset(size.width * 0.18f, 0f), Offset(size.width * 0.42f, size.height), strokeWidth = 4.dp.toPx())
                drawLine(road, Offset(0f, size.height * 0.56f), Offset(size.width, size.height * 0.26f), strokeWidth = 3.dp.toPx())
                drawRoundRect(
                    color = roof,
                    topLeft = Offset(size.width * 0.14f, size.height * 0.14f),
                    size = androidx.compose.ui.geometry.Size(size.width * 0.20f, size.height * 0.30f),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()),
                )
                drawRoundRect(
                    color = palette.iris.copy(alpha = 0.72f),
                    topLeft = Offset(size.width * 0.54f, size.height * 0.12f),
                    size = androidx.compose.ui.geometry.Size(size.width * 0.26f, size.height * 0.28f),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()),
                )
            }
            Row(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(8.dp)
                    .background(palette.card.copy(alpha = 0.92f), CircleShape)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Outlined.LocationOn, null, Modifier.size(12.dp), tint = palette.iris)
                Text("3D 校园地图", style = MaterialTheme.typography.labelSmall, color = palette.ink)
            }
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .background(
                        palette.card.copy(alpha = 0.95f),
                        RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp),
                    )
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box(Modifier.size(width = 24.dp, height = 3.dp).background(palette.outline, CircleShape))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("上滑抽屉 · 常用工具", style = MaterialTheme.typography.labelSmall, color = palette.slate)
                    Box(Modifier.size(width = 26.dp, height = 8.dp).background(palette.iris.copy(alpha = 0.26f), CircleShape))
                }
            }
        }
    } else {
        val skyTop = if (dark) Color(0xFF0A1633) else Color(0xFF142A5C)
        val skyBottom = if (dark) Color(0xFF19356E) else Color(0xFF28559A)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .height(66.dp)
                .clip(previewShape)
                .background(palette.ground)
                .border(Dp.Hairline, palette.outline, previewShape),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(32.dp)
                    .background(Brush.linearGradient(listOf(skyTop, skyBottom)))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Canvas(Modifier.matchParentSize()) {
                    listOf(
                        Offset(size.width * 0.72f, size.height * 0.26f) to 1.8.dp.toPx(),
                        Offset(size.width * 0.84f, size.height * 0.56f) to 1.3.dp.toPx(),
                        Offset(size.width * 0.91f, size.height * 0.22f) to 2.2.dp.toPx(),
                    ).forEach { (pt, r) ->
                        drawCircle(Color(0xFFDCEBFF).copy(alpha = 0.85f), radius = r, center = pt)
                    }
                }
                Row(
                    modifier = Modifier.align(Alignment.CenterStart),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.AutoAwesome, null, Modifier.size(13.dp), tint = Color(0xFF93C5FD))
                    Text("冬夜星蓝 · 首页看板", style = MaterialTheme.typography.labelSmall, color = Color.White)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().weight(1f).padding(horizontal = 10.dp, vertical = 5.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val dotColors = listOf(
                    palette.iris,
                    palette.hueTeal,
                    palette.hueApricot,
                    palette.hueRose,
                    palette.iris.copy(alpha = 0.75f),
                )
                dotColors.forEach { tint ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(22.dp)
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.card)
                            .border(Dp.Hairline, palette.outline, RoundedCornerShape(7.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(Modifier.size(9.dp).background(tint.copy(alpha = 0.32f), CircleShape))
                    }
                }
            }
        }
    }
}

@Composable
private fun OnboardingVisualStyleStep(
    selected: VisualEffectMode,
    onSelect: (VisualEffectMode) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        StepHeroBadge(Icons.Outlined.AutoAwesome, iris.hueTeal)
        Text(
            text = "选择你的视觉风格",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
            color = iris.ink,
        )
        Text(
            text = "点选即可预览效果，之后可在「我的 → 外观主题」切换。",
            style = MaterialTheme.typography.bodyMedium,
            color = iris.body,
        )
        OnboardingStylePreview(selected)
        VisualEffectMode.entries.forEach { mode ->
            val active = mode == selected
            val shape = CouiShape(18.dp, 2.5f)
            val accent = when (mode) {
                VisualEffectMode.LIQUID_GLASS -> iris.iris
                VisualEffectMode.COUI_GLOW -> iris.hueTeal
                VisualEffectMode.LOW_POWER -> iris.slate
            }
            val icon = when (mode) {
                VisualEffectMode.LIQUID_GLASS -> Icons.Outlined.AutoAwesome
                VisualEffectMode.COUI_GLOW -> Icons.Outlined.Palette
                VisualEffectMode.LOW_POWER -> Icons.Outlined.Bolt
            }
            val scale by animateFloatAsState(
                targetValue = if (active) 1f else 0.985f,
                animationSpec = SleepDownMotionSpecs.bouncySpring,
                label = "Visual mode card",
            )
            LiquidButton(
                onClick = { onSelect(mode) },
                modifier = Modifier.fillMaxWidth()
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                    }
                    .border(1.dp, if (active) iris.iris else Color.Transparent, shape)
                    .semantics { this.selected = active },
                primary = false,
                accentColor = if (active) accent else Color.Unspecified,
                height = 64.dp,
                shape = shape,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Box(
                    modifier = Modifier.size(34.dp).background(accent.copy(alpha = if (dark) 0.19f else 0.13f), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(icon, null, Modifier.size(18.dp), tint = if (active) iris.iris else iris.slate)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(mode.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                    Text(mode.subtitle, style = MaterialTheme.typography.bodySmall, color = iris.slate)
                }
                if (active) {
                    val checkFill = if (dark) iris.washBottom else iris.iris
                    Box(Modifier.size(24.dp).background(checkFill, CircleShape), contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.Check, null, Modifier.size(15.dp), tint = Color.White)
                    }
                }
            }
        }
    }
}

@Composable
private fun OnboardingPermissionsStep(signedInUsername: String, onLoginClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("权限与教务登录", style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold, color = iris.ink)
        PermissionChecklist()
        OnboardingSchoolLogin(signedInUsername, onLoginClick)
    }
}

@Composable
private fun OnboardingSchoolLogin(signedInUsername: String, onLoginClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(18.dp, 2.5f)
    Column(
        Modifier.fillMaxWidth().background(iris.card, shape).border(Dp.Hairline, iris.outline, shape).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("河科大教务", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = iris.ink)
        if (signedInUsername.isNotBlank()) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = iris.hueTeal)
                Text("已连接教务账号：$signedInUsername", color = iris.ink)
            }
        } else {
            Text("登录后可同步课表、考试安排与校园卡余额。", style = MaterialTheme.typography.bodySmall, color = iris.body)
            LiquidButton(
                text = "立即登录教务账号",
                onClick = onLoginClick,
                modifier = Modifier.fillMaxWidth(),
                primary = false,
                leadingIcon = Icons.Outlined.School,
            )
        }
    }
}

@Composable
private fun OnboardingCatHero(ready: Boolean) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val context = LocalContext.current
    val iconPixels = with(LocalDensity.current) { 108.dp.roundToPx() }
    val appIcon = remember(context, iconPixels) {
        ContextCompat.getDrawable(context, R.mipmap.ic_launcher)?.toBitmap(iconPixels, iconPixels)?.asImageBitmap()
    }
    val entrance = remember { Animatable(0.82f) }
    LaunchedEffect(Unit) { entrance.animateTo(1f, SleepDownMotionSpecs.bouncySpring) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier.size(174.dp).graphicsLayer {
                scaleX = entrance.value
                scaleY = entrance.value
                translationY = (1f - entrance.value) * 30.dp.toPx()
            },
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.matchParentSize()) {
                val radius = size.minDimension / 2f
                drawCircle(
                    brush = Brush.radialGradient(
                        0f to Color(0xFF60A5FA).copy(alpha = if (dark) 0.36f else 0.43f),
                        0.62f to Color(0xFF8B5CF6).copy(alpha = if (dark) 0.20f else 0.17f),
                        1f to Color.Transparent,
                        center = center,
                        radius = radius,
                    ),
                    radius = radius,
                )
            }
            if (appIcon != null) {
                Image(appIcon, contentDescription = "科小喵图标", modifier = Modifier.size(108.dp))
            }
        }
        Text(
            if (ready) "科小喵" else "欢迎使用科小喵",
            style = MaterialTheme.typography.headlineLarge,
            fontWeight = FontWeight.Bold,
            color = iris.ink,
            textAlign = TextAlign.Center,
        )
        if (!ready) {
            Spacer(Modifier.height(8.dp))
            Text("河南科技大学校园助手", style = MaterialTheme.typography.bodyLarge, color = iris.body)
        }
    }
}

@Composable
private fun StepHeroBadge(icon: ImageVector, accent: Color) {
    val scale = remember { Animatable(0.88f) }
    LaunchedEffect(Unit) { scale.animateTo(1f, SleepDownMotionSpecs.bouncySpring) }
    Box(
        modifier = Modifier
            .size(52.dp)
            .graphicsLayer {
                scaleX = scale.value
                scaleY = scale.value
            }
            .clip(CouiShape(16.dp, 2.5f))
            .background(Brush.linearGradient(listOf(accent.copy(alpha = 0.23f), accent.copy(alpha = 0.08f))))
            .border(Dp.Hairline, accent.copy(alpha = 0.24f), CouiShape(16.dp, 2.5f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(28.dp))
    }
}



private data class FireworkParticle(
    val angle: Float,
    val speed: Float,
    val radius: Float,
    val color: Color,
    val originXFrac: Float,
    val originYFrac: Float,
)

@Composable
private fun FireworksCelebrationLayer(modifier: Modifier = Modifier) {
    val view = LocalView.current
    val progress = remember { Animatable(0f) }
    val particles = remember {
        val colors = listOf(
            Color(0xFF6C63FF),
            Color(0xFF3FAFB8),
            Color(0xFFF5A623),
            Color(0xFFEC6F78),
            Color(0xFF5C82C0),
            Color(0xFFA99CF0),
        )
        val rng = Random(20261227)
        val origins = listOf(0.25f to 0.28f, 0.75f to 0.24f, 0.50f to 0.36f)
        List(72) { idx ->
            val (ox, oy) = origins[idx % origins.size]
            FireworkParticle(
                angle = rng.nextFloat() * (2f * PI.toFloat()),
                speed = 160f + rng.nextFloat() * 340f,
                radius = 4f + rng.nextFloat() * 6f,
                color = colors[idx % colors.size],
                originXFrac = ox,
                originYFrac = oy,
            )
        }
    }

    LaunchedEffect(Unit) {
        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        progress.snapTo(0f)
        progress.animateTo(1f, animationSpec = tween(durationMillis = 1500, easing = LinearEasing))
    }

    Canvas(modifier = if (progress.isRunning) modifier.preferredFrameRate(120f) else modifier) {
        val t = progress.value
        if (t <= 0f || t >= 1f) return@Canvas
        val gravity = 420f
        val alpha = (1f - t).coerceIn(0f, 1f)
        particles.forEach { p ->
            val travel = p.speed.dp.toPx() * t
            val x = size.width * p.originXFrac + cos(p.angle) * travel
            val y = size.height * p.originYFrac + sin(p.angle) * travel + 0.5f * gravity.dp.toPx() * t * t
            drawCircle(
                color = p.color.copy(alpha = alpha * 0.88f),
                radius = p.radius.dp.toPx() * (1f - t * 0.45f),
                center = Offset(x, y),
            )
        }
    }
}

private fun roundedScreenRadius(view: android.view.View): Float {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val insets = view.rootWindowInsets
        val tl = insets?.getRoundedCorner(android.view.RoundedCorner.POSITION_TOP_LEFT)?.radius ?: 0
        val bl = insets?.getRoundedCorner(android.view.RoundedCorner.POSITION_BOTTOM_LEFT)?.radius ?: 0
        val best = maxOf(tl, bl)
        if (best > 0) return best.toFloat()
    }
    return 32f * view.resources.displayMetrics.density
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawHomeReveal(
    homeLayer: androidx.compose.ui.graphics.layer.GraphicsLayer,
    source: androidx.compose.ui.geometry.Rect,
    progress: Float,
    screenCornerPx: Float,
    aurora: Brush,
    capsuleVeil: Color,
    borderStroke: androidx.compose.ui.graphics.drawscope.Stroke,
) {
    if (progress >= 1f) {
        homeLayer.clip = false
        homeLayer.setRectOutline()
        drawLayer(homeLayer)
        return
    }
    drawRect(brush = aurora)
    val scrimAlpha = 0.08f *
        (1f - ((progress - 0.85f) / 0.15f).coerceIn(0f, 1f)) *
        (progress / 0.22f).coerceIn(0f, 1f)
    if (scrimAlpha > 0.002f) {
        drawRect(Color.Black.copy(alpha = scrimAlpha))
    }
    val opening = androidx.compose.ui.geometry.Rect(
        androidx.compose.ui.util.lerp(source.left, 0f, progress).coerceIn(0f, size.width),
        androidx.compose.ui.util.lerp(source.top, 0f, progress).coerceIn(0f, size.height),
        androidx.compose.ui.util.lerp(source.right, size.width, progress).coerceIn(0f, size.width),
        androidx.compose.ui.util.lerp(source.bottom, size.height, progress).coerceIn(0f, size.height),
    )
    val startRadius = minOf(source.width, source.height) * 0.5f
    val radius = androidx.compose.ui.util.lerp(startRadius, screenCornerPx, progress)
        .coerceIn(0f, minOf(opening.width, opening.height) * 0.5f)
    val corner = androidx.compose.ui.geometry.CornerRadius(radius, radius)

    val edgeFade = ((1f - progress) / 0.14f).coerceIn(0f, 1f)
    if (edgeFade > 0.01f) {
        val haloPad = 4f * density * edgeFade
        drawRoundRect(
            color = Color.Black.copy(alpha = 0.07f * edgeFade),
            topLeft = Offset(opening.left - haloPad, opening.top - haloPad * 0.4f),
            size = androidx.compose.ui.geometry.Size(opening.width + haloPad * 2f, opening.height + haloPad * 2f),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(radius + haloPad, radius + haloPad),
        )
    }

    homeLayer.clip = true
    homeLayer.setRoundRectOutline(
        topLeft = opening.topLeft,
        size = opening.size,
        cornerRadius = radius,
    )
    drawLayer(homeLayer)

    val veilT = (1f - progress / 0.26f).coerceIn(0f, 1f)
    val veilAlpha = veilT * veilT
    if (veilAlpha > 0.004f) {
        drawRoundRect(
            color = capsuleVeil.copy(alpha = 0.92f * veilAlpha),
            topLeft = opening.topLeft,
            size = opening.size,
            cornerRadius = corner,
        )
    }
    if (edgeFade > 0.01f) {
        drawRoundRect(
            color = Color.White.copy(alpha = 0.48f * edgeFade),
            topLeft = opening.topLeft,
            size = opening.size,
            cornerRadius = corner,
            style = borderStroke,
        )
    }
}

@Composable
private fun OnboardingStylePreview(selected: VisualEffectMode) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val shape = CouiShape(20.dp, 2.5f)
    val wash = Brush.linearGradient(
        listOf(
            iris.iris.copy(alpha = if (dark) 0.48f else 0.34f),
            iris.hueTeal.copy(alpha = if (dark) 0.34f else 0.26f),
            iris.hueApricot.copy(alpha = if (dark) 0.22f else 0.26f),
        ),
    )
    CompositionLocalProvider(LocalVisualEffectMode provides selected) {
        val backdrop = rememberOpticalBackdrop()
        Box(
            modifier = Modifier.fillMaxWidth().height(80.dp).border(0.5.dp, iris.outline, shape),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                Modifier.matchParentSize()
                    .then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)
                    .clip(shape)
                    .background(iris.card)
                    .background(wash),
            )
            CompositionLocalProvider(LocalLiquidBackdrop provides backdrop) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LiquidPill(shadowElevation = 3.dp) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Outlined.CalendarToday, null, Modifier.size(16.dp), tint = iris.iris)
                            Text("今日课表", color = iris.ink, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                    LiquidPill(selected = true, shadowElevation = 3.dp) {
                        Icon(Icons.Outlined.LocationOn, null, Modifier.padding(11.dp).size(18.dp), tint = iris.iris)
                    }
                }
            }
        }
    }
}
