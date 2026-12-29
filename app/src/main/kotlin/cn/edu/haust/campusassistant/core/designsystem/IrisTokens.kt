package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.itos.coui.shape.CouiShape
import kotlin.math.abs

@Immutable
data class IrisPalette(
    val iris: Color,
    val irisTop: Color,
    val irisPale: Color,
    val irisTint: Color,
    val washTop: Color,
    val washBottom: Color,
    val ground: Color,
    val groundTop: Color,
    val page: Color,
    val card: Color,
    val chip: Color,
    val chipGround: Color,
    val hairline: Color,
    val outline: Color,
    val ink: Color,
    val body: Color,
    val grey: Color,
    val faint: Color,
    val slate: Color,
    val hueApricot: Color,
    val hueRose: Color,
    val hueBlue: Color,
    val hueIris: Color,
    val hueTeal: Color,
    val hueNeutral: Color,
    val courseMath: Color,
    val courseMech: Color,
    val courseElec: Color,
    val coursePolit: Color,
    val courseSport: Color,
    val courseLab: Color,
    val powerFrom: Color,
    val powerTo: Color,
    val warnFrom: Color,
    val warnTo: Color,
) {
    fun courseColorFor(name: String): Color {
        val list = listOf(courseMath, courseMech, courseElec, coursePolit, courseSport, courseLab)
        return list[abs(name.hashCode()) % list.size]
    }
}

val LightIrisPalette = IrisPalette(
    iris = Color(0xFF5548D9),
    irisTop = Color(0xFF675CE4),
    irisPale = Color(0xFFA99CF0),
    irisTint = Color(0x165548D9),
    washTop = Color(0xFF524FD0),
    washBottom = Color(0xFF6F6CE0),
    ground = Color(0xFFF2F2F7),
    groundTop = Color(0xFFF2F2F7),
    page = Color(0xFFF2F2F7),
    card = Color(0xFFFFFFFF),
    chip = Color(0xFFE9E9EE),
    chipGround = Color(0xFFE5E5EA),
    hairline = Color(0x18000000),
    outline = Color(0x22000000),
    ink = Color(0xFF111114),
    body = Color(0xFF3C3C43),
    grey = Color(0xFF8E8E93),
    faint = Color(0xFFC7C7CC),
    slate = Color(0xFF48484A),
    hueApricot = Color(0xFFFF9500),
    hueRose = Color(0xFFFF3B30),
    hueBlue = Color(0xFF007AFF),
    hueIris = Color(0xFF5548D9),
    hueTeal = Color(0xFF30B0C7),
    hueNeutral = Color(0xFF8E8E93),
    courseMath = Color(0xFF007AFF),
    courseMech = Color(0xFF30B0C7),
    courseElec = Color(0xFF5856D6),
    coursePolit = Color(0xFFAF52DE),
    courseSport = Color(0xFFFF9500),
    courseLab = Color(0xFFFF2D55),
    powerFrom = Color(0xFF289FA8),
    powerTo = Color(0xFF34C759),
    warnFrom = Color(0xFFD94A52),
    warnTo = Color(0xFFFF3B30),
)

val DarkIrisPalette = IrisPalette(
    iris = Color(0xFF8F85FF),
    irisTop = Color(0xFF9E95FF),
    irisPale = Color(0xFFB6AEF8),
    irisTint = Color(0x268F85FF),
    washTop = Color(0xFF3A3590),
    washBottom = Color(0xFF564FB3),
    ground = Color(0xFF000000),
    groundTop = Color(0xFF000000),
    page = Color(0xFF000000),
    card = Color(0xFF1C1C1E),
    chip = Color(0xFF2C2C2E),
    chipGround = Color(0xFF242426),
    hairline = Color(0x1FFFFFFF),
    outline = Color(0x2BFFFFFF),
    ink = Color(0xFFFFFFFF),
    body = Color(0xFFEBEBF5).copy(alpha = 0.86f),
    grey = Color(0xFF8E8E93),
    faint = Color(0xFF636366),
    slate = Color(0xFFAEAEB2),
    hueApricot = Color(0xFFFF9F0A),
    hueRose = Color(0xFFFF453A),
    hueBlue = Color(0xFF0A84FF),
    hueIris = Color(0xFF8F85FF),
    hueTeal = Color(0xFF40CBE0),
    hueNeutral = Color(0xFF98989D),
    courseMath = Color(0xFF64B5FF),
    courseMech = Color(0xFF40CBE0),
    courseElec = Color(0xFF7D7AFF),
    coursePolit = Color(0xFFBF5AF2),
    courseSport = Color(0xFFFF9F0A),
    courseLab = Color(0xFFFF375F),
    powerFrom = Color(0xFF1B5E66),
    powerTo = Color(0xFF26897A),
    warnFrom = Color(0xFF8C333B),
    warnTo = Color(0xFFC9444F),
)

val LightWinterNightPalette = LightIrisPalette.copy(
    iris = Color(0xFF3667D6),
    irisTop = Color(0xFF4D7FEE),
    irisPale = Color(0xFF92B3FF),
    irisTint = Color(0x1A3667D6),
    washTop = Color(0xFF263D80),
    washBottom = Color(0xFF3D5BA8),
    ground = Color(0xFFF0F3FA),
    groundTop = Color(0xFFF0F3FA),
    page = Color(0xFFF1F4FC),
    chip = Color(0xFFE5EAF5),
    chipGround = Color(0xFFDCE3F1),
    hairline = Color(0x17293C69),
    ink = Color(0xFF162039),
    body = Color(0xFF22314F),
    grey = Color(0xFF61708A),
    hueApricot = Color(0xFFA45E0A),
    hueRose = Color(0xFFCF5246),
    hueBlue = Color(0xFF3667D6),
    hueIris = Color(0xFF3667D6),
    hueTeal = Color(0xFF087964),
)

val DarkWinterNightPalette = DarkIrisPalette.copy(
    iris = Color(0xFF8CAEFF),
    irisTop = Color(0xFF9EBCFF),
    irisPale = Color(0xFFB9CEFF),
    irisTint = Color(0x298CAEFF),
    washTop = Color(0xFF213868),
    washBottom = Color(0xFF345192),
    ground = Color(0xFF0C1120),
    groundTop = Color(0xFF11192A),
    page = Color(0xFF0C1120),
    card = Color(0xFF171E30),
    chip = Color(0xFF1C2539),
    chipGround = Color(0xFF253047),
    hairline = Color(0x20A0B6DE),
    outline = Color(0x29A0B6DE),
    ink = Color(0xFFF4F6FF),
    body = Color(0xFFDCE4F8).copy(alpha = 0.88f),
    grey = Color(0xFF9CA9C3),
    hueApricot = Color(0xFFFFC478),
    hueRose = Color(0xFFFF918B),
    hueBlue = Color(0xFF8CAEFF),
    hueIris = Color(0xFF8CAEFF),
    hueTeal = Color(0xFF66DAC0),
)

val LocalIrisPalette = staticCompositionLocalOf { LightIrisPalette }

object IrisKeepsake {
    val palette: IrisPalette
        @Composable get() = LocalIrisPalette.current
}

object IrisDimens {
    val RadiusThumb = 10.dp
    val RadiusPicture = 14.dp
    val RadiusTile = 20.dp
    val RadiusCard = 24.dp
    val RadiusSheet = 34.dp
    val ControlSize = 38.dp
    val SidePadding = 16.dp
    val CardGap = 14.dp
}

/**
 * iOS 26 grouped surface card: crisp pure white on `#F2F2F7` in Light mode,
 * `#1C1C1E` on `#000000` OLED black in Dark mode, with continuous 24dp superellipse corners.
 */
@Composable
fun IrisCard(
    modifier: Modifier = Modifier,
    shape: Shape = CouiShape(IrisDimens.RadiusCard, 2.5f),
    onClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalIsDarkTheme.current
    val palette = IrisKeepsake.palette
    val clickModifier = if (onClick != null) {
        Modifier.clip(shape).clickable(role = Role.Button, onClick = onClick)
    } else {
        Modifier
    }
    Surface(
        modifier = modifier.tabSwitchGroup().then(clickModifier),
        shape = shape,
        color = palette.card,
        contentColor = palette.ink,
        border = if (dark) BorderStroke(0.5.dp, palette.hairline) else BorderStroke(0.5.dp, Color(0x0A000000)),
    ) {
        Box(content = content)
    }
}

@Composable
fun IosSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = title,
        modifier = modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
        style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, letterSpacing = 0.2.sp),
        fontWeight = FontWeight.Medium,
        color = IrisKeepsake.palette.grey,
    )
}

@Composable
fun IosDivider(
    startIndent: Dp = 16.dp,
    endIndent: Dp = 16.dp,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = startIndent, end = endIndent)
            .height(0.5.dp)
            .background(IrisKeepsake.palette.hairline),
    )
}

@Composable
fun IosGroupedSection(
    header: String? = null,
    footer: String? = null,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        if (!header.isNullOrBlank()) {
            IosSectionHeader(header)
        }
        IrisCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.fillMaxWidth(), content = content)
        }
        if (!footer.isNullOrBlank()) {
            Text(
                text = footer,
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp),
                style = MaterialTheme.typography.labelSmall.copy(lineHeight = 16.sp),
                color = IrisKeepsake.palette.grey,
            )
        }
    }
}

/**
 * Signature Iris Keepsake focus wash card (`#524FD0 -> #6F6CE0` Light / `#373789 -> #534DA8` Dark)
 * with subtle concentric white arc rings and soft top-left glow.
 */
@Composable
fun IrisFocusWashCard(
    modifier: Modifier = Modifier,
    shape: Shape = CouiShape(IrisDimens.RadiusCard, 2.5f),
    onClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalIsDarkTheme.current
    val palette = IrisKeepsake.palette
    val washBrush = Brush.linearGradient(
        colors = listOf(palette.washTop, palette.washBottom),
    )
    val shadowModifier = Modifier.shadow(
        elevation = if (dark) 12.dp else 14.dp,
        shape = shape,
        clip = false,
        ambientColor = palette.washTop.copy(alpha = if (dark) 0.36f else 0.28f),
        spotColor = palette.washTop.copy(alpha = if (dark) 0.36f else 0.32f),
    )
    val clickModifier = if (onClick != null) {
        Modifier.clickable(role = Role.Button, onClick = onClick)
    } else {
        Modifier
    }

    Box(
        modifier = modifier
            .tabSwitchGroup()
            .then(shadowModifier)
            .clip(shape)
            .background(washBrush)
            .then(clickModifier),
    ) {
        Canvas(Modifier.matchParentSize()) {
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color.White.copy(alpha = 0.14f), Color.Transparent),
                    center = Offset(size.width * 0.05f, size.height * 0.02f),
                    radius = size.maxDimension * 0.48f,
                ),
                radius = size.maxDimension * 0.48f,
                center = Offset(size.width * 0.05f, size.height * 0.02f),
            )
            val ringCenter = Offset(size.width * 0.94f, size.height * 0.98f)
            listOf(
                0.22f to 0.12f,
                0.36f to 0.10f,
                0.50f to 0.07f,
                0.64f to 0.045f,
            ).forEach { (ratio, alpha) ->
                drawCircle(
                    color = Color.White.copy(alpha = alpha),
                    radius = size.maxDimension * ratio,
                    center = ringCenter,
                    style = Stroke(width = 1.dp.toPx()),
                )
            }
        }
        CompositionLocalProvider(LocalContentColor provides Color.White) {
            content()
        }
    }
}
