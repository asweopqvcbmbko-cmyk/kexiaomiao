package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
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
    fun courseColorFor(name: String): Color = when (abs(name.hashCode() % 6)) {
        0 -> courseMath
        1 -> courseMech
        2 -> courseElec
        3 -> coursePolit
        4 -> courseSport
        else -> courseLab
    }
}

val LightIrisPalette = IrisPalette(
    iris = Color(0xFF5042C3),
    irisTop = Color(0xFF5748C8),
    irisPale = Color(0xFFA99CF0),
    irisTint = Color(0x165548D9),
    washTop = Color(0xFF413BA8),
    washBottom = Color(0xFF514BB5),
    ground = Color(0xFFF4F5F9),
    groundTop = Color(0xFFF8F9FC),
    page = Color(0xFFF4F5F9),
    card = Color(0xFFFFFFFF),
    chip = Color(0xFFECEEF3),
    chipGround = Color(0xFFE8EAF1),
    hairline = Color(0x18000000),
    outline = Color(0x22000000),
    ink = Color(0xFF17181D),
    body = Color(0xFF353641),
    grey = Color(0xFF535661),
    faint = Color(0xFF616471),
    slate = Color(0xFF484B58),
    hueApricot = Color(0xFF934400),
    hueRose = Color(0xFFAD2339),
    hueBlue = Color(0xFF0058B7),
    hueIris = Color(0xFF5042C3),
    hueTeal = Color(0xFF006875),
    hueNeutral = Color(0xFF535661),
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
    iris = Color(0xFFB2A9FF),
    irisTop = Color(0xFFC7C0FF),
    irisPale = Color(0xFFB6AEF8),
    irisTint = Color(0x268F85FF),
    washTop = Color(0xFF3A3590),
    washBottom = Color(0xFF564FB3),
    ground = Color(0xFF000000),
    groundTop = Color(0xFF000000),
    page = Color(0xFF000000),
    card = Color(0xFF141418),
    chip = Color(0xFF27272E),
    chipGround = Color(0xFF1C1C22),
    hairline = Color(0x1FFFFFFF),
    outline = Color(0x2BFFFFFF),
    ink = Color(0xFFFAFAFF),
    body = Color(0xFFDFDFE8),
    grey = Color(0xFFB8B9C6),
    faint = Color(0xFFA3A5B4),
    slate = Color(0xFFCBCDD6),
    hueApricot = Color(0xFFFF9F0A),
    hueRose = Color(0xFFFF8889),
    hueBlue = Color(0xFF7AB9FF),
    hueIris = Color(0xFFB2A9FF),
    hueTeal = Color(0xFF40CBE0),
    hueNeutral = Color(0xFFB8B9C6),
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

val LightAppleBluePalette = LightIrisPalette.copy(
    iris = Color(0xFF007AFF),
    irisTop = Color(0xFF2894FF),
    irisPale = Color(0xFF8CC5FF),
    irisTint = Color(0x16007AFF),
    washTop = Color(0xFF006AE6),
    washBottom = Color(0xFF2E95FF),
    hueIris = Color(0xFF007AFF),
)

val DarkAppleBluePalette = DarkIrisPalette.copy(
    iris = Color(0xFF54A8FF),
    irisTop = Color(0xFF6CB5FF),
    irisPale = Color(0xFF9ACBFF),
    irisTint = Color(0x2654A8FF),
    washTop = Color(0xFF154E96),
    washBottom = Color(0xFF2472CC),
    hueIris = Color(0xFF54A8FF),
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

/** One hairline fading down from the lit edge. No second shadow under lists. */
@Composable
internal fun irisRim(dark: Boolean): BorderStroke = remember(dark) {
    BorderStroke(0.5.dp, Brush.verticalGradient(
        if (dark) listOf(Color(0x38FFFFFF), Color(0x12FFFFFF), Color(0x08FFFFFF))
        else listOf(Color.White, Color(0x09000000), Color(0x0D000000)),
    ))
}

@Composable
fun IrisCard(
    modifier: Modifier = Modifier,
    shape: Shape = CouiShape(IrisDimens.RadiusCard, 2.5f),
    onClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalIsDarkTheme.current
    val palette = IrisKeepsake.palette
    Surface(
        modifier = modifier.tabSwitchGroup().irisPress(onClick),
        shape = shape,
        color = palette.card,
        contentColor = palette.ink,
        border = irisRim(dark),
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

@Composable
fun IrisFocusWashCard(
    modifier: Modifier = Modifier,
    shape: Shape = CouiShape(IrisDimens.RadiusCard, 2.5f),
    onClick: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val palette = IrisKeepsake.palette
    val washBrush = remember(palette) { Brush.linearGradient(listOf(palette.washTop, palette.washBottom)) }
    Box(
        modifier = modifier.tabSwitchGroup().irisPress(onClick).clip(shape)
            .background(washBrush)
            .drawWithCache {
                val center = Offset(size.width * 0.96f, size.height * 0.94f)
                val unit = size.maxDimension
                val stroke = Stroke(width = 0.5.dp.toPx())
                onDrawBehind {
                    drawCircle(Color(0x1AFFFFFF), unit * 0.22f, center, style = stroke)
                    drawCircle(Color(0x12FFFFFF), unit * 0.38f, center, style = stroke)
                }
            },
    ) {
        CompositionLocalProvider(LocalContentColor provides Color.White) {
            content()
        }
    }
}
