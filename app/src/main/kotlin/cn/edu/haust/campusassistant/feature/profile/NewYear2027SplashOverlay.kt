package cn.edu.haust.campusassistant.feature.profile

import android.graphics.BitmapFactory
import androidx.activity.compose.BackHandler
import androidx.annotation.DrawableRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.R
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import java.time.LocalDate
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sin
import kotlin.random.Random
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * 2027 元旦跨年开屏时间窗（严格从 2027-01-01 00:00 至 2027-01-03 23:59，不提前触发）。
 */
internal fun isNewYear2027SplashWindow(today: LocalDate): Boolean =
    today.year == 2027 && today.monthValue == 1 && today.dayOfMonth in 1..3

internal enum class NewYearShellType {
    WILLOW,
    PISTIL,
    HEART,
    STAR,
    CHRYSANTHEMUM,
}

internal enum class NewYearSplashPhase {
    ARRIVAL,
    SALUTE,
    TITLE,
}

internal sealed interface NewYearEntrance {
    val startMs: Long
    val endMs: Long

    data class Run(
        val door: Int,
        val steps: Int,
        override val startMs: Long,
        override val endMs: Long,
    ) : NewYearEntrance

    data class Fly(
        val side: Int,
        override val startMs: Long,
        override val endMs: Long,
    ) : NewYearEntrance
}

internal enum class NewYearCharTier {
    BACK,
    MID,
    CENTER,
}

internal data class NewYearCharacterSpec(
    val id: String,
    val name: String,
    val shout: String,
    val tier: NewYearCharTier,
    val bounceMs: Int,
    val tiltDeg: Float,
    val shell: NewYearShellType,
    val paletteIndex: Int,
    @DrawableRes val drawableRes: Int,
    val entrance: NewYearEntrance,
)

/**
 * 与 v0.4.3 应天门跨年开屏 1:1 对齐的 6 位贺岁伙伴队列：
 * - 喜羊羊（左侧冰蓝星轨）与灰太狼（右侧暖金星轨）空中俯冲飞入；
 * - 慢羊羊、懒羊羊、美羊羊、沸羊羊从应天门三道城门跑出会合；
 * - 合影站定后齐射烟花并揭幕「2027 新年快乐」。
 */
internal val NEW_YEAR_2027_SQUAD: List<NewYearCharacterSpec> = listOf(
    NewYearCharacterSpec(
        id = "man",
        name = "慢羊羊",
        shout = "稳过!",
        tier = NewYearCharTier.BACK,
        bounceMs = 1620,
        tiltDeg = -2.4f,
        shell = NewYearShellType.WILLOW,
        paletteIndex = 0,
        drawableRes = R.drawable.profile_new_year_man,
        entrance = NewYearEntrance.Run(door = -1, steps = 8, startMs = 420L, endMs = 2210L),
    ),
    NewYearCharacterSpec(
        id = "lan",
        name = "懒羊羊",
        shout = "开饭啦!",
        tier = NewYearCharTier.MID,
        bounceMs = 1240,
        tiltDeg = 3.2f,
        shell = NewYearShellType.STAR,
        paletteIndex = 0,
        drawableRes = R.drawable.profile_new_year_lan,
        entrance = NewYearEntrance.Run(door = 0, steps = 7, startMs = 590L, endMs = 2150L),
    ),
    NewYearCharacterSpec(
        id = "xi",
        name = "喜羊羊",
        shout = "新年好!",
        tier = NewYearCharTier.CENTER,
        bounceMs = 1080,
        tiltDeg = -3.8f,
        shell = NewYearShellType.PISTIL,
        paletteIndex = 1,
        drawableRes = R.drawable.profile_new_year_xi,
        entrance = NewYearEntrance.Fly(side = -1, startMs = 40L, endMs = 2320L),
    ),
    NewYearCharacterSpec(
        id = "wolf",
        name = "灰太狼",
        shout = "新年别跑!",
        tier = NewYearCharTier.CENTER,
        bounceMs = 1440,
        tiltDeg = 3.6f,
        shell = NewYearShellType.PISTIL,
        paletteIndex = 4,
        drawableRes = R.drawable.profile_new_year_wolf,
        entrance = NewYearEntrance.Fly(side = 1, startMs = 180L, endMs = 2440L),
    ),
    NewYearCharacterSpec(
        id = "mei",
        name = "美羊羊",
        shout = "新年美美!",
        tier = NewYearCharTier.MID,
        bounceMs = 1260,
        tiltDeg = 2.8f,
        shell = NewYearShellType.HEART,
        paletteIndex = 3,
        drawableRes = R.drawable.profile_new_year_mei,
        entrance = NewYearEntrance.Run(door = 0, steps = 7, startMs = 970L, endMs = 2280L),
    ),
    NewYearCharacterSpec(
        id = "fei",
        name = "沸羊羊",
        shout = "加油干!",
        tier = NewYearCharTier.BACK,
        bounceMs = 1180,
        tiltDeg = -3.0f,
        shell = NewYearShellType.WILLOW,
        paletteIndex = 1,
        drawableRes = R.drawable.profile_new_year_fei,
        entrance = NewYearEntrance.Run(door = 1, steps = 9, startMs = 350L, endMs = 2040L),
    ),
)

internal const val NEW_YEAR_GATHERED_MS: Long = 2520L
internal const val NEW_YEAR_REVEAL_MS: Long = NEW_YEAR_GATHERED_MS + 1430L

private data class FireworkPalette(
    val core: Color,
    val mid: Color,
    val glow: Color,
)

private val FIREWORK_PALETTES = listOf(
    FireworkPalette(Color(0xFFFFFEF5), Color(0xFFFFE08A), Color(0xFFFFD676)), // 0 鎏金香槟
    FireworkPalette(Color(0xFFFFF6F5), Color(0xFFFF7B7B), Color(0xFFFF6C6C)), // 1 盛世绯红
    FireworkPalette(Color(0xFFFFFFFF), Color(0xFF8ECBFF), Color(0xFF82C6FF)), // 2 冰雾琉璃蓝
    FireworkPalette(Color(0xFFFFF7FB), Color(0xFFFF99CC), Color(0xFFFF92CC)), // 3 桃花粉金
    FireworkPalette(Color(0xFFFAF5FF), Color(0xFFC49BFF), Color(0xFFBE8EFF)), // 4 星云紫晶
    FireworkPalette(Color(0xFFF4FFF8), Color(0xFF7CF0B2), Color(0xFF6EECAA)), // 5 翡翠青金
)

private data class FireworkCue(
    val offsetMs: Long,
    val xRatio: Float,
    val yRatio: Float,
    val shell: NewYearShellType,
    val paletteIndex: Int,
)

private val BASE_FIREWORK_CUES = listOf(
    FireworkCue(50L, 0.50f, 0.14f, NewYearShellType.WILLOW, 0),
    FireworkCue(120L, 0.18f, 0.24f, NewYearShellType.PISTIL, 1),
    FireworkCue(145L, 0.82f, 0.24f, NewYearShellType.PISTIL, 2),
    FireworkCue(360L, 0.34f, 0.15f, NewYearShellType.STAR, 0),
    FireworkCue(420L, 0.66f, 0.15f, NewYearShellType.HEART, 3),
    FireworkCue(680L, 0.08f, 0.32f, NewYearShellType.WILLOW, 0),
    FireworkCue(750L, 0.92f, 0.31f, NewYearShellType.WILLOW, 0),
    FireworkCue(910L, 0.46f, 0.25f, NewYearShellType.CHRYSANTHEMUM, 4),
    FireworkCue(1380L, 0.18f, 0.18f, NewYearShellType.WILLOW, 0),
    FireworkCue(1430L, 0.82f, 0.20f, NewYearShellType.PISTIL, 1),
    FireworkCue(1690L, 0.30f, 0.36f, NewYearShellType.HEART, 3),
    FireworkCue(1740L, 0.70f, 0.36f, NewYearShellType.PISTIL, 2),
    FireworkCue(2340L, 0.14f, 0.25f, NewYearShellType.PISTIL, 1),
    FireworkCue(2390L, 0.86f, 0.24f, NewYearShellType.WILLOW, 0),
)

private val PREVIEW_EXTRA_CUES = listOf(
    FireworkCue(3320L, 0.25f, 0.20f, NewYearShellType.STAR, 0),
    FireworkCue(3490L, 0.75f, 0.18f, NewYearShellType.HEART, 3),
    FireworkCue(4210L, 0.46f, 0.14f, NewYearShellType.WILLOW, 0),
    FireworkCue(4500L, 0.15f, 0.26f, NewYearShellType.PISTIL, 2),
    FireworkCue(4740L, 0.85f, 0.24f, NewYearShellType.PISTIL, 1),
    FireworkCue(5470L, 0.32f, 0.29f, NewYearShellType.HEART, 3),
    FireworkCue(5570L, 0.68f, 0.28f, NewYearShellType.PISTIL, 4),
    FireworkCue(5940L, 0.18f, 0.17f, NewYearShellType.WILLOW, 0),
    FireworkCue(6000L, 0.82f, 0.18f, NewYearShellType.WILLOW, 0),
    FireworkCue(6480L, 0.50f, 0.15f, NewYearShellType.PISTIL, 1),
)

internal class NewYearFireworksEngine(
    private val lowPowerInitial: Boolean = false,
    private val random: Random = Random.Default,
) {
    private data class Star(
        val x: Float,
        val y: Float,
        val r: Float,
        val a: Float,
        val phase: Float,
        val speed: Float,
    )

    private data class Rocket(
        var x: Float,
        var y: Float,
        var vx: Float,
        var vy: Float,
        val g: Float,
        val targetY: Float,
        var life: Float,
        val maxLife: Float,
        val startY: Float,
        val palette: FireworkPalette,
        val shell: NewYearShellType,
    )

    private data class Particle(
        var x: Float,
        var y: Float,
        var vx: Float,
        var vy: Float,
        val drag: Float,
        val gravity: Float,
        var alpha: Float,
        val decay: Float,
        val size: Float,
        val palette: FireworkPalette,
        var tailX: Float,
        var tailY: Float,
        val maxTrail: Float,
        val glitter: Boolean,
        val glitterPhase: Float,
    )

    private data class Flash(
        val x: Float,
        val y: Float,
        val radius: Float,
        var alpha: Float,
        val glow: Color,
    )

    private data class Flake(
        var x: Float,
        var y: Float,
        val r: Float,
        val vx: Float,
        val vy: Float,
        val a: Float,
        val phase: Float,
        val isSnow: Boolean,
    )

    private val stars = ArrayList<Star>(90)
    private val rockets = ArrayList<Rocket>(MAX_ROCKETS)
    private val particles = ArrayList<Particle>(MAX_PARTICLES)
    private val flashes = ArrayList<Flash>(MAX_FLASHES)
    private val flakes = ArrayList<Flake>(72)
    private val trailPath = Path()

    private var width = 1f
    private var height = 1f
    private var densityScale = 1f
    private var lowPower = lowPowerInitial
    private var slowFrames = 0
    private var sparkLimit = 400
    private var tick = 0f
    private var nextCueIndex = 0
    private var cues: List<FireworkCue> = BASE_FIREWORK_CUES

    var sceneFlashLight: Float = 0f
        private set

    val activeParticleCount: Int get() = particles.size
    val activeRocketCount: Int get() = rockets.size

    fun reset(previewMode: Boolean) {
        cues = if (previewMode) BASE_FIREWORK_CUES + PREVIEW_EXTRA_CUES else BASE_FIREWORK_CUES
        nextCueIndex = 0
        rockets.clear()
        particles.clear()
        flashes.clear()
        sceneFlashLight = 0f
    }

    fun resize(wPx: Float, hPx: Float, density: Float) {
        val safeW = max(1f, wPx)
        val safeH = max(1f, hPx)
        if (abs(safeW - width) < 1f && abs(safeH - height) < 1f && stars.isNotEmpty()) return
        width = safeW
        height = safeH
        densityScale = max(1f, density)
        rockets.clear()
        particles.clear()
        flashes.clear()
        initAtmosphere()
        recomputeBudget()
    }

    private fun initAtmosphere() {
        val widthDp = width / densityScale
        val heightDp = height / densityScale
        stars.clear()
        val starCount = min(86, ((widthDp * heightDp) / 4200f).toInt().coerceAtLeast(32))
        repeat(starCount) {
            stars.add(
                Star(
                    x = random.nextFloat() * width,
                    y = random.nextFloat() * height * 0.56f,
                    r = (0.45f + random.nextFloat() * 1.25f) * densityScale,
                    a = 0.22f + random.nextFloat() * 0.58f,
                    phase = random.nextFloat() * TWO_PI,
                    speed = 0.7f + random.nextFloat() * 1.4f,
                ),
            )
        }
        flakes.clear()
        val snowCount = if (widthDp < 520f) 28 else 42
        repeat(snowCount) {
            flakes.add(
                Flake(
                    x = random.nextFloat() * width,
                    y = random.nextFloat() * height,
                    r = (1.0f + random.nextFloat() * 2.1f) * densityScale,
                    vx = (-0.25f + random.nextFloat() * 0.5f) * densityScale,
                    vy = (0.35f + random.nextFloat() * 0.65f) * densityScale,
                    a = 0.22f + random.nextFloat() * 0.42f,
                    phase = random.nextFloat() * TWO_PI,
                    isSnow = true,
                ),
            )
        }
        val emberCount = if (widthDp < 520f) 14 else 22
        repeat(emberCount) {
            flakes.add(
                Flake(
                    x = random.nextFloat() * width,
                    y = height * (0.45f + random.nextFloat() * 0.55f),
                    r = (0.9f + random.nextFloat() * 1.6f) * densityScale,
                    vx = (-0.2f + random.nextFloat() * 0.4f) * densityScale,
                    vy = -(0.35f + random.nextFloat() * 0.55f) * densityScale,
                    a = 0.35f + random.nextFloat() * 0.45f,
                    phase = random.nextFloat() * TWO_PI,
                    isSnow = false,
                ),
            )
        }
    }

    private fun recomputeBudget() {
        val widthDp = width / densityScale
        val budget = when {
            lowPower -> 320
            widthDp < 640f -> 510
            else -> MAX_PARTICLES
        }
        sparkLimit = (budget - stars.size - flakes.size - MAX_ROCKETS - MAX_FLASHES).coerceAtLeast(120)
        if (particles.size > sparkLimit) {
            particles.subList(0, particles.size - sparkLimit).clear()
        }
    }

    private fun pickShell(): NewYearShellType {
        val r = random.nextFloat()
        return when {
            r < 0.34f -> NewYearShellType.WILLOW
            r < 0.62f -> NewYearShellType.PISTIL
            r < 0.78f -> NewYearShellType.HEART
            r < 0.90f -> NewYearShellType.STAR
            else -> NewYearShellType.CHRYSANTHEMUM
        }
    }

    fun launchRocket(
        targetX: Float,
        targetY: Float,
        shell: NewYearShellType? = null,
        paletteIndex: Int? = null,
    ) {
        if (rockets.size >= MAX_ROCKETS || width <= 1f || height <= 1f) return
        val startX = targetX + (random.nextFloat() - 0.5f) * 64f * densityScale
        val startY = height * 0.68f
        val distY = max(110f * densityScale, startY - targetY)
        val flight = 24f + random.nextFloat() * 12f
        val g = 0.11f * densityScale
        val vy = -(distY / flight + 0.5f * g * flight)
        val vx = (targetX - startX) / flight
        val pal = FIREWORK_PALETTES[
            paletteIndex?.coerceIn(0, FIREWORK_PALETTES.lastIndex) ?: random.nextInt(FIREWORK_PALETTES.size)
        ]
        rockets.add(
            Rocket(
                x = startX,
                y = startY,
                vx = vx,
                vy = vy,
                g = g,
                targetY = targetY,
                life = 0f,
                maxLife = flight,
                startY = startY,
                palette = pal,
                shell = shell ?: pickShell(),
            ),
        )
    }

    fun launchVolley() {
        val volley = listOf(
            Triple(0.18f, 0.22f, NewYearShellType.PISTIL to 1),
            Triple(0.34f, 0.16f, NewYearShellType.HEART to 3),
            Triple(0.50f, 0.14f, NewYearShellType.WILLOW to 0),
            Triple(0.66f, 0.16f, NewYearShellType.STAR to 0),
            Triple(0.82f, 0.22f, NewYearShellType.CHRYSANTHEMUM to 2),
        )
        volley.forEach { (xr, yr, pair) ->
            launchRocket(width * xr, height * yr, pair.first, pair.second)
        }
    }

    private fun burst(x: Float, y: Float, shell: NewYearShellType, palette: FireworkPalette) {
        val radius = min(width, height) * if (shell == NewYearShellType.WILLOW) 0.54f else 0.42f
        if (flashes.size >= MAX_FLASHES) flashes.removeAt(0)
        flashes.add(Flash(x = x, y = y, radius = radius, alpha = 0.34f, glow = palette.glow))

        val widthDp = width / densityScale
        val densityFactor = when {
            lowPower -> 0.46f
            widthDp < 640f -> 0.68f
            else -> 1f
        }
        val scale = (min(width, height * 0.78f) / (420f * densityScale)).coerceIn(0.75f, 1.52f) * densityScale
        val baseOuter = when (shell) {
            NewYearShellType.HEART -> 68
            NewYearShellType.STAR -> 70
            NewYearShellType.WILLOW -> 94
            NewYearShellType.PISTIL -> 76
            NewYearShellType.CHRYSANTHEMUM -> 82
        }
        val outer = (baseOuter * densityFactor).roundToInt().coerceAtLeast(18)
        val inner = if (shell == NewYearShellType.PISTIL) (outer / 2).coerceAtLeast(10) else 0
        val overflow = particles.size + outer + inner - sparkLimit
        if (overflow > 0) {
            particles.subList(0, min(overflow, particles.size)).clear()
        }

        val total = outer + inner
        for (i in 0 until total) {
            val isCore = i >= outer
            val fraction = if (isCore) (i - outer).toFloat() / inner else i.toFloat() / outer
            var angle = fraction * TWO_PI
            var speed = 0f
            var gravity = 0.044f * densityScale
            var drag = 0.966f
            var decay = 0.009f + random.nextFloat() * 0.0045f
            var maxTrail = 14f
            var color = palette
            var vx = 0f
            var vy = 0f

            when (shell) {
                NewYearShellType.HEART -> {
                    val s = sin(angle)
                    vx = 16f * s * s * s * 0.23f
                    vy = -(13f * cos(angle) - 5f * cos(2f * angle) - 2f * cos(3f * angle) - cos(4f * angle)) * 0.23f
                    color = FIREWORK_PALETTES[3]
                    drag = 0.962f
                    gravity = 0.030f * densityScale
                    maxTrail = 10f
                }
                NewYearShellType.STAR -> {
                    angle -= (PI / 2.0).toFloat()
                    speed = 1.8f + 2.7f * abs(((fraction * 10f) % 2f) - 1f)
                    color = FIREWORK_PALETTES[0]
                    gravity = 0.028f * densityScale
                    maxTrail = 11f
                }
                NewYearShellType.WILLOW -> {
                    angle += (random.nextFloat() - 0.5f) * 0.14f
                    speed = 2.1f + random.nextFloat() * 4.4f
                    vy = -0.85f
                    drag = 0.971f
                    gravity = 0.068f * densityScale
                    decay = 0.0068f + random.nextFloat() * 0.0035f
                    maxTrail = 18f
                    color = FIREWORK_PALETTES[0]
                }
                NewYearShellType.PISTIL -> {
                    angle += (random.nextFloat() - 0.5f) * 0.08f
                    speed = if (isCore) 1.45f + random.nextFloat() * 1.2f else 3.6f + random.nextFloat() * 1.9f
                    if (isCore) color = FIREWORK_PALETTES[0]
                    drag = if (isCore) 0.958f else 0.964f
                    gravity = (if (isCore) 0.030f else 0.038f) * densityScale
                }
                NewYearShellType.CHRYSANTHEMUM -> {
                    angle = random.nextFloat() * TWO_PI
                    speed = 1.9f + random.nextFloat() * 3.9f
                }
            }

            particles.add(
                Particle(
                    x = x,
                    y = y,
                    tailX = x,
                    tailY = y,
                    maxTrail = maxTrail,
                    vx = (vx + cos(angle) * speed) * scale,
                    vy = (vy + sin(angle) * speed) * scale,
                    drag = drag,
                    gravity = gravity,
                    decay = decay,
                    alpha = 1f,
                    palette = color,
                    size = (if (isCore) 1.35f else 1.45f + random.nextFloat() * 0.8f) * densityScale,
                    glitter = random.nextFloat() < 0.72f,
                    glitterPhase = random.nextFloat() * TWO_PI,
                ),
            )
        }
    }

    fun step(totalElapsedMs: Long, deltaMs: Float): NewYearSplashPhase {
        val elapsedSinceGathered = totalElapsedMs - NEW_YEAR_GATHERED_MS
        while (nextCueIndex < cues.size && cues[nextCueIndex].offsetMs <= elapsedSinceGathered) {
            val cue = cues[nextCueIndex++]
            if (elapsedSinceGathered - cue.offsetMs < 350L) {
                launchRocket(width * cue.xRatio, height * cue.yRatio, cue.shell, cue.paletteIndex)
            }
        }

        if (!lowPower) {
            slowFrames = if (deltaMs > 24f) slowFrames + 1 else max(0, slowFrames - 1)
            if (slowFrames >= 12) {
                lowPower = true
                recomputeBudget()
            }
        }

        val dt = min(3f, deltaMs.coerceAtLeast(1f) * 0.06f)
        tick += dt * 0.04f

        var totalFlash = 0f
        for (i in flashes.lastIndex downTo 0) {
            val f = flashes[i]
            totalFlash += f.alpha
            f.alpha -= 0.012f * dt
            if (f.alpha <= 0.004f) flashes.removeAt(i)
        }
        sceneFlashLight = (min(0.6f, totalFlash) * 16f).roundToInt() / 16f

        for (i in rockets.lastIndex downTo 0) {
            val rk = rockets[i]
            rk.x += (rk.vx + sin(rk.life * 0.6f) * 0.18f * densityScale) * dt
            rk.y += rk.vy * dt
            rk.vy += rk.g * dt
            rk.life += dt
            if (rk.life >= rk.maxLife || rk.vy >= -0.4f * densityScale || rk.y <= rk.targetY) {
                rockets.removeAt(i)
                burst(rk.x, rk.y, rk.shell, rk.palette)
            }
        }

        var alive = 0
        for (i in 0 until particles.size) {
            val p = particles[i]
            p.alpha -= p.decay * dt
            if (p.alpha <= 0.015f) continue
            particles[alive++] = p
            val catchUp = min(1f, dt * 1.5f / p.maxTrail)
            p.tailX += (p.x - p.tailX) * catchUp
            p.tailY += (p.y - p.tailY) * catchUp
            val drag = 1f - (1f - p.drag) * dt
            p.vx *= drag
            p.vy = p.vy * drag + p.gravity * dt
            p.x += p.vx * dt
            p.y += p.vy * dt
        }
        while (particles.size > alive) particles.removeAt(particles.lastIndex)

        val margin = 8f * densityScale
        for (fl in flakes) {
            fl.x += (fl.vx + sin(tick * 0.85f + fl.phase) * 0.35f * densityScale) * dt
            fl.y += fl.vy * dt
            if (fl.x < -margin) fl.x = width + margin
            if (fl.x > width + margin) fl.x = -margin
            if (fl.isSnow) {
                if (fl.y > height + margin) {
                    fl.y = -margin
                    fl.x = random.nextFloat() * width
                }
            } else {
                if (fl.y < height * 0.25f) {
                    fl.y = height + margin
                    fl.x = random.nextFloat() * width
                }
            }
        }

        return when {
            totalElapsedMs < NEW_YEAR_GATHERED_MS -> NewYearSplashPhase.ARRIVAL
            totalElapsedMs < NEW_YEAR_REVEAL_MS -> NewYearSplashPhase.SALUTE
            else -> NewYearSplashPhase.TITLE
        }
    }

    fun drawSky(scope: DrawScope) = with(scope) {
        for (s in stars) {
            val a = (s.a * (0.58f + 0.42f * sin(tick * s.speed + s.phase))).coerceIn(0f, 1f)
            drawCircle(
                color = Color(0xFFEBF2FF).copy(alpha = a),
                radius = s.r,
                center = Offset(s.x, s.y),
                blendMode = BlendMode.Plus,
            )
        }

        for (f in flashes) {
            if (f.alpha <= 0.005f || f.radius <= 1f) continue
            drawCircle(
                brush = Brush.radialGradient(
                    colorStops = arrayOf(
                        0f to f.glow.copy(alpha = (0.95f * f.alpha).coerceIn(0f, 1f)),
                        0.45f to f.glow.copy(alpha = (0.34f * f.alpha).coerceIn(0f, 1f)),
                        1f to Color.Transparent,
                    ),
                    center = Offset(f.x, f.y),
                    radius = f.radius,
                ),
                radius = f.radius,
                center = Offset(f.x, f.y),
                blendMode = BlendMode.Plus,
            )
        }

        for (rk in rockets) {
            val tailLen = min(7f, rk.life)
            drawLine(
                color = Color(0xFFFFE098).copy(alpha = 0.62f),
                start = Offset(rk.x - rk.vx * tailLen, min(rk.startY, rk.y - rk.vy * 7f)),
                end = Offset(rk.x, rk.y),
                strokeWidth = 1.7f * densityScale,
                cap = StrokeCap.Round,
                blendMode = BlendMode.Plus,
            )
            drawCircle(
                color = Color(0xFFFFFDF4),
                radius = 1.9f * densityScale,
                center = Offset(rk.x, rk.y),
                blendMode = BlendMode.Plus,
            )
        }

        val pad = 80f * densityScale
        for (p in particles) {
            if (p.x < -pad || p.x > width + pad || p.y < -pad || p.y > height) continue
            val a = p.alpha.coerceIn(0f, 1f)
            trailPath.reset()
            trailPath.moveTo(p.tailX, p.tailY)
            trailPath.quadraticTo(p.x - p.vx * 3f, p.y - p.vy * 3f, p.x, p.y)
            drawPath(
                path = trailPath,
                color = p.palette.mid.copy(alpha = a * 0.65f),
                style = Stroke(width = max(0.8f, p.size * a), cap = StrokeCap.Round),
                blendMode = BlendMode.Plus,
            )
            val pulse = if (p.glitter && a < 0.65f) 0.75f + 0.38f * sin(tick * 16f + p.glitterPhase) else 1f
            val dotColor = if (a > 0.7f) p.palette.core else p.palette.mid
            drawCircle(
                color = dotColor.copy(alpha = min(1f, a * pulse)),
                radius = max(0.8f, p.size * pulse),
                center = Offset(p.x, p.y),
                blendMode = BlendMode.Plus,
            )
        }
    }

    fun drawForegroundFlakes(scope: DrawScope) = with(scope) {
        for (fl in flakes) {
            if (fl.isSnow) {
                drawCircle(
                    color = Color(0xFFF0F7FF).copy(alpha = fl.a.coerceIn(0f, 1f)),
                    radius = fl.r,
                    center = Offset(fl.x, fl.y),
                )
            } else {
                val emberAlpha = (fl.a * (0.55f + 0.45f * sin(tick * 5.2f + fl.phase))).coerceIn(0f, 1f)
                drawCircle(
                    color = Color(0xFFFFD67E).copy(alpha = emberAlpha),
                    radius = fl.r,
                    center = Offset(fl.x, fl.y),
                    blendMode = BlendMode.Plus,
                )
            }
        }
    }

    companion object {
        private const val MAX_PARTICLES = 780
        private const val MAX_ROCKETS = 8
        private const val MAX_FLASHES = 6
        private const val TWO_PI = (PI * 2.0).toFloat()
    }
}

private data class MeasuredActorBox(
    val centerX: Float = 0f,
    val bottomY: Float = 0f,
    val width: Float = 0f,
    val height: Float = 0f,
) {
    val valid: Boolean get() = width > 2f && height > 2f
}

private fun clamp01(v: Float): Float = v.coerceIn(0f, 1f)
private fun mix(from: Float, to: Float, p: Float): Float = from + (to - from) * p
private fun smoothStep(p: Float): Float = p * p * (3f - 2f * p)

private fun DrawScope.drawEntranceActors(
    elapsedMs: Long,
    stageWidth: Float,
    stageHeight: Float,
    palaceRect: Rect,
    actorBoxes: Array<MeasuredActorBox>,
    bitmaps: List<ImageBitmap?>,
) {
    if (palaceRect.width <= 2f || palaceRect.height <= 2f) return
    val rw = max(palaceRect.width, palaceRect.height * 1440f / 556f)
    val rh = rw * 556f / 1440f
    val renderedLeft = palaceRect.left + (palaceRect.width - rw) / 2f
    val renderedTop = palaceRect.top
    fun doorX(door: Int): Float = renderedLeft + rw * (721f + door * 74f) / 1440f
    val sillY = renderedTop + rh * 308f / 556f

    fun drawGroundShadow(cx: Float, by: Float, w: Float, alpha: Float) {
        val ry = max(1.5f, w * 0.047f)
        drawOval(
            color = Color(0xFF280D26).copy(alpha = alpha.coerceIn(0f, 1f)),
            topLeft = Offset(cx - w * 0.33f, by - ry),
            size = Size(w * 0.66f, ry * 2f),
        )
    }

    fun drawGlow(cx: Float, cy: Float, radius: Float, color: Color, alpha: Float) {
        if (radius <= 1f || alpha <= 0.005f) return
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(color.copy(alpha = alpha.coerceIn(0f, 1f)), Color.Transparent),
                center = Offset(cx, cy),
                radius = radius,
            ),
            radius = radius,
            center = Offset(cx, cy),
            blendMode = BlendMode.Plus,
        )
    }

    fun drawSnowKick(cx: Float, by: Float, w: Float, t: Float, baseAlpha: Float = 1f) {
        val a = (baseAlpha * 0.82f * (1f - t)).coerceIn(0f, 1f)
        if (a <= 0.01f) return
        for (i in 0 until 8) {
            val dir = if (i % 2 == 1) 1f else -1f
            val dx = dir * (0.17f + (0.25f + 0.043f * i) * t)
            val dy = (0.08f + 0.035f * (i % 4)) * 4f * t * (1f - t)
            drawCircle(
                color = Color(0xFFFFF4D4).copy(alpha = a),
                radius = (0.7f + 0.35f * (i % 3)) * density,
                center = Offset(cx + dx * w, by - dy * w),
            )
        }
    }

    val gatePulse = clamp01((elapsedMs - 180f) / 300f) * clamp01((1460f - elapsedMs) / 500f)
    if (gatePulse > 0.01f) {
        val glowY = sillY - palaceRect.height * 0.025f
        val glowR = palaceRect.height * 0.075f
        for (door in listOf(-1, 0, 1)) {
            drawGlow(doorX(door), glowY, glowR, Color(0xFFFF9F32), gatePulse * 0.85f)
        }
    }

    NEW_YEAR_2027_SQUAD.forEachIndexed { index, spec ->
        val box = actorBoxes[index]
        val bmp = bitmaps.getOrNull(index) ?: return@forEachIndexed
        if (!box.valid || elapsedMs < spec.entrance.startMs) return@forEachIndexed
        val entry = spec.entrance
        val p = clamp01((elapsedMs - entry.startMs).toFloat() / (entry.endMs - entry.startMs).coerceAtLeast(1L))
        val w = box.width
        val h = box.height

        if (p >= 1f) {
            drawGroundShadow(box.centerX, box.bottomY, w, 0.32f)
            drawImage(
                image = bmp,
                dstOffset = IntOffset((box.centerX - w / 2f).roundToInt(), (box.bottomY - h).roundToInt()),
                dstSize = IntSize(w.roundToInt().coerceAtLeast(1), h.roundToInt().coerceAtLeast(1)),
            )
            return@forEachIndexed
        }

        when (entry) {
            is NewYearEntrance.Run -> {
                val depth = p * (0.48f + 0.52f * p)
                val x = mix(doorX(entry.door), box.centerX, 1f - (1f - p).pow(1.35f))
                val y = mix(sillY, box.bottomY, depth)
                val scale = mix(min(0.52f, palaceRect.height * 0.054f / h), 1f, depth)
                val stride = (p * entry.steps * PI).toFloat()
                val power = clamp01((1f - p) * 6f)
                val lift = abs(sin(stride)) * power
                val bounce = lift * h * scale * if (spec.id == "lan") 0.14f else 0.09f
                val alpha = clamp01(p * 12f)

                drawGroundShadow(x, y, w * scale, (0.32f - 0.12f * lift) * alpha)
                if (p > 0.3f) {
                    drawSnowKick(x, y, w * scale, (p * entry.steps) % 1f, alpha)
                }

                val rotRad = (0.072f * cos(stride) + 0.04f * sign(box.centerX - stageWidth / 2f)) * power
                val rotDeg = (rotRad * 180f / PI).toFloat()
                val hip = h * if (spec.id == "lan") 0.20f else 0.165f
                val split = if (spec.id == "lan") w * 0.08f else 0f
                val dstSize = IntSize(w.roundToInt().coerceAtLeast(1), h.roundToInt().coerceAtLeast(1))
                val dstTopLeft = IntOffset((-w / 2f).roundToInt(), (-h).roundToInt())

                withTransform({
                    translate(left = x, top = y - bounce)
                    scale(scaleX = scale, scaleY = scale, pivot = Offset.Zero)
                    rotate(degrees = rotDeg, pivot = Offset.Zero)
                }) {
                    for (legSide in listOf(-1f, 1f)) {
                        val swing = legSide * sin(stride) * power
                        val foot = w * legSide * 0.15f
                        val legDeg = (-swing * 0.43f * 180f / PI).toFloat()
                        val clipLeft = if (legSide < 0f) -w / 2f else split
                        val clipRight = clipLeft + (w / 2f - legSide * split)
                        withTransform({
                            translate(left = foot, top = -hip)
                            rotate(degrees = legDeg, pivot = Offset.Zero)
                            scale(
                                scaleX = 1f + 0.08f * swing,
                                scaleY = 1f + min(0f, swing) * 0.52f,
                                pivot = Offset.Zero,
                            )
                            translate(left = -foot, top = hip)
                        }) {
                            clipRect(left = clipLeft, top = -hip - 1f, right = clipRight, bottom = 1f) {
                                drawImage(image = bmp, dstOffset = dstTopLeft, dstSize = dstSize, alpha = alpha)
                            }
                        }
                    }
                    clipRect(left = -w / 2f, top = -h, right = w / 2f, bottom = -hip + 1f) {
                        drawImage(image = bmp, dstOffset = dstTopLeft, dstSize = dstSize, alpha = alpha)
                    }
                }
            }
            is NewYearEntrance.Fly -> {
                val side = entry.side.toFloat()
                fun pathPoint(t: Float): Offset {
                    val bank = smoothStep(clamp01(t / 0.48f))
                    val dive = smoothStep(clamp01((t - 0.38f) / 0.55f))
                    val startX = stageWidth * (0.5f + side * 0.49f)
                    val cruiseX = stageWidth * (0.5f + side * 0.19f)
                    val turn = smoothStep(clamp01((t - 0.38f) / 0.39f))
                    val px = mix(mix(startX, cruiseX, bank), box.centerX, turn) +
                        side * sin(turn * PI.toFloat()) * min(stageWidth * 0.045f, 45f * density)
                    val arch = 1f - (1f - clamp01(t / 0.46f)).pow(2f)
                    val py = mix(mix(-h * 0.45f, stageHeight * 0.26f, arch), box.bottomY - h / 2f, dive)
                    return Offset(px, py)
                }

                val pos = pathPoint(p)
                val scale = 0.52f + 0.48f * smoothStep(clamp01(p * 2.8f)) +
                    sin(PI.toFloat() * p) * 0.42f * (1f - smoothStep(clamp01((p - 0.54f) / 0.25f)))
                val land = clamp01((p - 0.92f) / 0.08f)
                val squash = sin(land * PI.toFloat()) * 0.15f
                val tint = if (side < 0f) Color(0xFF90E9FF) else Color(0xFFFFD27C)
                val trail = clamp01((0.9f - p) * 6f)

                if (trail > 0.01f) {
                    for (i in 18 downTo 1) {
                        val sPt = pathPoint(max(0f, p - i * 0.012f))
                        val ePt = pathPoint(max(0f, p - (i - 1) * 0.012f))
                        val weight = (19 - i) / 18f
                        drawLine(
                            color = tint.copy(alpha = (trail * weight * 0.8f).coerceIn(0f, 1f)),
                            start = sPt,
                            end = ePt,
                            strokeWidth = 1f * density + weight * w * 0.085f,
                            cap = StrokeCap.Round,
                            blendMode = BlendMode.Plus,
                        )
                        val sparkColor = if (i % 2 == 1) tint else Color(0xFFFFF9D4)
                        val dx = sin(i * 12.45f + p * 13f) * w * 0.29f
                        val dy = cos(i * 1.72f) * h * 0.18f
                        drawCircle(
                            color = sparkColor.copy(alpha = (trail * weight * 0.8f).coerceIn(0f, 1f)),
                            radius = (0.6f + weight * 1.6f) * density,
                            center = Offset(sPt.x + dx, sPt.y + dy),
                            blendMode = BlendMode.Plus,
                        )
                    }
                    drawGlow(pos.x, pos.y, h, tint, trail * 0.58f)
                }

                if (p > 0.72f) {
                    drawGroundShadow(box.centerX, box.bottomY, w, 0.32f * clamp01((p - 0.72f) * 5f))
                }
                if (land > 0f) {
                    drawSnowKick(box.centerX, box.bottomY, w, land)
                }

                val tiltRad = side * (0.28f * cos(p * PI.toFloat() * 2.8f) - 0.08f) * trail
                val tiltDeg = (tiltRad * 180f / PI).toFloat()
                val dstSize = IntSize(w.roundToInt().coerceAtLeast(1), h.roundToInt().coerceAtLeast(1))
                val dstTopLeft = IntOffset((-w / 2f).roundToInt(), (-h / 2f).roundToInt())

                withTransform({
                    translate(left = pos.x, top = pos.y + squash * h / 2f)
                    rotate(degrees = tiltDeg, pivot = Offset.Zero)
                    scale(scaleX = scale + squash, scaleY = scale - squash, pivot = Offset.Zero)
                }) {
                    drawImage(image = bmp, dstOffset = dstTopLeft, dstSize = dstSize)
                }
            }
        }
    }
}

@Composable
internal fun NewYearSplashOverlay(
    autoTriggered: Boolean = false,
    previewMode: Boolean = !autoTriggered,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val haptics = rememberNativeHaptics()
    val visualMode = LocalVisualEffectMode.current
    val lowPower = visualMode == VisualEffectMode.LOW_POWER

    val durationSec = if (previewMode) 10 else 6
    var replaySeed by remember { mutableIntStateOf(0) }
    var fading by remember { mutableStateOf(false) }
    var secondsLeft by remember(replaySeed, durationSec) { mutableIntStateOf(durationSec) }
    var phase by remember(replaySeed) { mutableStateOf(NewYearSplashPhase.ARRIVAL) }
    var elapsedMs by remember(replaySeed) { mutableLongStateOf(0L) }
    var frameTick by remember { mutableIntStateOf(0) }
    var palaceRect by remember { mutableStateOf(Rect.Zero) }
    val actorBoxes = remember { Array(NEW_YEAR_2027_SQUAD.size) { MeasuredActorBox() } }

    val bitmaps = remember(context) {
        NEW_YEAR_2027_SQUAD.map { spec ->
            runCatching {
                BitmapFactory.decodeResource(context.resources, spec.drawableRes)?.asImageBitmap()
            }.getOrNull()
        }
    }

    val engine = remember { NewYearFireworksEngine(lowPowerInitial = lowPower) }

    fun dismiss() {
        if (!fading) fading = true
    }

    BackHandler(enabled = !fading) { dismiss() }

    val overlayAlpha by animateFloatAsState(
        targetValue = if (fading) 0f else 1f,
        animationSpec = tween(durationMillis = 560, easing = FastOutSlowInEasing),
        label = "ny27OverlayFade",
    )

    LaunchedEffect(fading) {
        if (fading) {
            delay(580L)
            onDismiss()
        }
    }

    LaunchedEffect(replaySeed, fading, durationSec) {
        if (fading) return@LaunchedEffect
        secondsLeft = durationSec
        while (secondsLeft > 1 && !fading) {
            delay(1000L)
            secondsLeft -= 1
        }
        if (!fading) {
            delay(1000L)
            dismiss()
        }
    }

    LaunchedEffect(replaySeed, previewMode, fading) {
        if (fading) return@LaunchedEffect
        engine.reset(previewMode = previewMode)
        var startNanos = -1L
        var prevNanos = -1L
        while (!fading) {
            withFrameNanos { frameTimeNanos ->
                if (startNanos < 0L) {
                    startNanos = frameTimeNanos
                    prevNanos = frameTimeNanos
                }
                val totalMs = ((frameTimeNanos - startNanos) / 1_000_000L).coerceAtLeast(0L)
                val deltaMs = ((frameTimeNanos - prevNanos) / 1_000_000f).coerceIn(1f, 50f)
                prevNanos = frameTimeNanos
                elapsedMs = totalMs
                val nextPhase = engine.step(totalMs, deltaMs)
                if (nextPhase != phase) phase = nextPhase
                frameTick += 1
            }
        }
    }

    val assembled = phase != NewYearSplashPhase.ARRIVAL
    val showTitle = phase == NewYearSplashPhase.TITLE

    val palaceDrift = remember(replaySeed) { Animatable(1f) }
    LaunchedEffect(replaySeed) {
        palaceDrift.snapTo(1f)
        delay(2600L)
        palaceDrift.animateTo(1.045f, tween(8000, easing = FastOutSlowInEasing))
    }

    val titleRevealProgress = remember(replaySeed) { Animatable(0f) }
    LaunchedEffect(showTitle, replaySeed) {
        if (showTitle) {
            titleRevealProgress.snapTo(0f)
            titleRevealProgress.animateTo(1f, tween(750, easing = FastOutSlowInEasing))
        } else {
            titleRevealProgress.snapTo(0f)
        }
    }

    val infinite = rememberInfiniteTransition(label = "ny27Ambient")
    val auraPulse by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1600, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "ny27AuraPulse",
    )
    val titleFloat by infinite.animateFloat(
        initialValue = 0f,
        targetValue = -4f,
        animationSpec = infiniteRepeatable(tween(2100, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "ny27TitleFloat",
    )

    val sceneLight = engine.sceneFlashLight
    val palaceBright = 1f + sceneLight * 0.25f
    val palaceGlowAlpha = (0.22f + sceneLight * 0.72f).coerceIn(0f, 1f)
    val squadBright = 1f + sceneLight * 0.24f
    val squadGlowAlpha = (0.18f + sceneLight * 0.80f).coerceIn(0f, 1f)

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .alpha(overlayAlpha)
            .background(
                Brush.verticalGradient(
                    colorStops = arrayOf(
                        0.00f to Color(0xFF040819),
                        0.44f to Color(0xFF09153C),
                        0.70f to Color(0xFF181E4F),
                        1.00f to Color(0xFF2A183B),
                    ),
                ),
            )
            .semantics { contentDescription = "洛阳应天门 · 2027 新年快乐开屏" }
            .pointerInput(assembled, fading) {
                detectTapGestures { offset ->
                    if (!assembled || fading) return@detectTapGestures
                    val clampedY = offset.y.coerceIn(size.height * 0.10f, size.height * 0.46f)
                    engine.launchRocket(offset.x, clampedY)
                    haptics.perform(HapticKind.CLICK)
                }
            },
    ) {
        val stageWidthPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val stageHeightPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)
        val isWide = maxWidth >= 640.dp

        LaunchedEffect(stageWidthPx, stageHeightPx, density.density) {
            engine.resize(stageWidthPx, stageHeightPx, density.density)
        }

        // L0 + L1：深蓝星夜与城楼后置烟花层
        Canvas(modifier = Modifier.fillMaxSize()) {
            @Suppress("UNUSED_EXPRESSION")
            frameTick
            engine.drawSky(this)
        }

        // L2：洛阳应天门雪夜实景层
        val palaceHeightFraction = if (isWide) {
            ((stageWidthPx * 1.02f * 556f / 1440f) / stageHeightPx).coerceIn(0.52f, 0.68f)
        } else {
            0.54f
        }
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .fillMaxHeight(palaceHeightFraction),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.radialGradient(
                            colorStops = arrayOf(
                                0f to Color(0xFFFFB253).copy(alpha = palaceGlowAlpha * 0.55f),
                                0.69f to Color.Transparent,
                            ),
                            center = Offset(stageWidthPx * 0.5f, stageHeightPx * palaceHeightFraction * 0.30f),
                            radius = max(stageWidthPx, stageHeightPx * palaceHeightFraction) * 0.58f,
                        ),
                    ),
            )
            val palaceMatrix = remember(palaceBright) {
                ColorMatrix(
                    floatArrayOf(
                        palaceBright, 0f, 0f, 0f, 0f,
                        0f, palaceBright, 0f, 0f, 0f,
                        0f, 0f, palaceBright, 0f, 0f,
                        0f, 0f, 0f, 1f, 0f,
                    ),
                )
            }
            Image(
                painter = painterResource(R.drawable.profile_new_year_palace),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                alignment = Alignment.TopCenter,
                colorFilter = ColorFilter.colorMatrix(palaceMatrix),
                modifier = Modifier
                    .fillMaxSize()
                    .onGloballyPositioned { coords ->
                        val pos = coords.positionInRoot()
                        palaceRect = Rect(
                            offset = pos,
                            size = Size(coords.size.width.toFloat(), coords.size.height.toFloat()),
                        )
                    }
                    .graphicsLayer {
                        scaleX = palaceDrift.value
                        scaleY = palaceDrift.value
                        transformOrigin = TransformOrigin(0.5f, 0.72f)
                    },
            )
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(148.dp)
                    .background(
                        Brush.verticalGradient(
                            colorStops = arrayOf(
                                0f to Color(0x00160E22),
                                0.54f to Color(0x5C180E20),
                                1f to Color(0xD60E0916),
                            ),
                        ),
                    ),
            )
        }

        // L3：鎏金立体书法标题 + 洛阳应天门副标（第一轮齐射后揭幕）
        val titleTopPadding = if (isWide) {
            (maxHeight * 0.06f).coerceIn(36.dp, 64.dp)
        } else {
            (maxHeight * 0.10f).coerceIn(54.dp, 96.dp)
        }
        val titleScale = when {
            !showTitle -> 0.55f
            titleRevealProgress.value < 0.58f -> mix(0.55f, 1.08f, titleRevealProgress.value / 0.58f)
            else -> mix(1.08f, 1f, (titleRevealProgress.value - 0.58f) / 0.42f)
        }
        val titleAlpha = if (showTitle) clamp01(titleRevealProgress.value * 1.72f) else 0f
        val captionAlpha = if (showTitle) clamp01((titleRevealProgress.value - 0.46f) / 0.54f) else 0f

        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(top = titleTopPadding, start = 18.dp, end = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Box(
                    modifier = Modifier
                        .widthIn(max = 480.dp)
                        .fillMaxWidth(0.86f)
                        .height(132.dp)
                        .graphicsLayer {
                            alpha = titleAlpha * (0.78f + 0.22f * auraPulse)
                            val s = 1f + 0.08f * auraPulse
                            scaleX = s
                            scaleY = s
                        }
                        .background(
                            Brush.radialGradient(
                                colorStops = arrayOf(
                                    0f to Color(0x4DFFCE62),
                                    0.48f to Color(0x1FFF863E),
                                    1f to Color.Transparent,
                                ),
                            ),
                        ),
                )
                Image(
                    painter = painterResource(R.drawable.profile_new_year_title),
                    contentDescription = "2027 新年快乐",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .widthIn(max = if (isWide) 420.dp else 390.dp)
                        .fillMaxWidth(if (isWide) 0.52f else 0.80f)
                        .height(if (isWide) 126.dp else 112.dp)
                        .graphicsLayer {
                            alpha = titleAlpha
                            scaleX = titleScale
                            scaleY = titleScale
                            translationY = if (showTitle) titleFloat.dp.toPx() else 12.dp.toPx()
                        },
                )
            }
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .alpha(captionAlpha)
                    .clip(CircleShape)
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color(0xE0421818), Color(0xEB1C1024)),
                        ),
                    )
                    .border(1.dp, Color(0x75FFDA80), CircleShape)
                    .padding(horizontal = 15.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(Modifier.size(5.dp).clip(CircleShape).background(Color(0xFFFFD978)))
                Text(
                    text = "洛阳 · 应天门 · 科小喵 2027 跨年献礼",
                    color = Color(0xFFFFF0C8),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.4.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Box(Modifier.size(5.dp).clip(CircleShape).background(Color(0xFFFFD978)))
            }
            Spacer(Modifier.height(7.dp))
            Text(
                text = "新岁启封 · 喜气“羊羊” · 轻触夜空放烟花",
                color = Color(0xD6FFF0D6),
                fontSize = 11.5.sp,
                letterSpacing = 1.1.sp,
                textAlign = TextAlign.Center,
                style = TextStyle(
                    shadow = Shadow(color = Color(0xFF040819), offset = Offset(0f, 1f), blurRadius = 6f),
                ),
                modifier = Modifier.alpha(captionAlpha),
            )
        }

        // L4：6 位贺岁伙伴（入场阶段精准定位，站定后无缝交接给可点击角色列队）
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 6.dp, vertical = 14.dp),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = if (isWide) 680.dp else 460.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.Bottom,
            ) {
                NEW_YEAR_2027_SQUAD.forEachIndexed { index, spec ->
                    NewYearSquadMember(
                        spec = spec,
                        index = index,
                        assembled = assembled,
                        squadBright = squadBright,
                        squadGlowAlpha = squadGlowAlpha,
                        modifier = Modifier.weight(1f),
                        onImagePositioned = { box -> actorBoxes[index] = box },
                        onTap = { centerX ->
                            haptics.perform(HapticKind.CONFIRM)
                            val targetY = stageHeightPx * (0.14f + Random.nextFloat() * 0.16f)
                            engine.launchRocket(centerX, targetY, spec.shell, spec.paletteIndex)
                        },
                    )
                }
            }
        }

        // L5：入场动画层（0..2520ms 期间渲染双人飞入与四人出城）+ 前景轻雪与暖金流火
        Canvas(modifier = Modifier.fillMaxSize()) {
            @Suppress("UNUSED_EXPRESSION")
            frameTick
            if (!assembled) {
                drawEntranceActors(
                    elapsedMs = elapsedMs,
                    stageWidth = stageWidthPx,
                    stageHeight = stageHeightPx,
                    palaceRect = palaceRect,
                    actorBoxes = actorBoxes,
                    bitmaps = bitmaps,
                )
            }
            engine.drawForegroundFlakes(this)
        }

        // 右上角操作栏（预览模式附带齐射烟花与重播按钮，自动开屏展示极简倒计时跳过）
        Row(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(top = 14.dp, end = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (previewMode) {
                NewYearGlassPillButton(
                    label = "齐射烟花",
                    onClick = {
                        haptics.perform(HapticKind.CLICK)
                        engine.launchVolley()
                    },
                )
                NewYearGlassPillButton(
                    label = "重播",
                    onClick = {
                        haptics.perform(HapticKind.CLICK)
                        replaySeed += 1
                    },
                )
            }
            NewYearGlassPillButton(
                label = if (previewMode) "关闭预览" else "跳过",
                badge = "${secondsLeft}s",
                contentDescription = if (previewMode) "关闭跨年预览" else "跳过跨年开屏",
                onClick = {
                    haptics.perform(HapticKind.CLICK)
                    dismiss()
                },
            )
        }
    }
}

@Composable
private fun NewYearSquadMember(
    spec: NewYearCharacterSpec,
    index: Int,
    assembled: Boolean,
    squadBright: Float,
    squadGlowAlpha: Float,
    modifier: Modifier = Modifier,
    onImagePositioned: (MeasuredActorBox) -> Unit,
    onTap: (centerX: Float) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val leapProgress = remember { Animatable(0f) }
    val shoutProgress = remember { Animatable(0f) }
    var centerX by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(assembled) {
        if (assembled) {
            delay((abs(index - 2.5f) * 60f + 140f).toLong())
            shoutProgress.animateTo(1f, tween(420, easing = FastOutSlowInEasing))
        } else {
            shoutProgress.snapTo(0f)
        }
    }

    val cheerTransition = rememberInfiniteTransition(label = "ny27Cheer_${spec.id}")
    val cheerPhase by cheerTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = spec.bounceMs, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "ny27CheerPhase_${spec.id}",
    )

    val cheerLiftDp = if (assembled) {
        when {
            cheerPhase < 0.28f -> mix(0f, 2f, cheerPhase / 0.28f)
            cheerPhase < 0.55f -> mix(2f, -10f, (cheerPhase - 0.28f) / 0.27f)
            cheerPhase < 0.80f -> mix(-10f, 1f, (cheerPhase - 0.55f) / 0.25f)
            else -> mix(1f, 0f, (cheerPhase - 0.80f) / 0.20f)
        }
    } else 0f

    val leap = leapProgress.value
    val leapYDp = when {
        leap <= 0f -> 0f
        leap < 0.45f -> mix(0f, -36f, leap / 0.45f)
        leap < 0.78f -> mix(-36f, 3f, (leap - 0.45f) / 0.33f)
        else -> mix(3f, 0f, (leap - 0.78f) / 0.22f)
    }
    val leapScaleX = when {
        leap <= 0f -> 1f
        leap < 0.45f -> mix(1.02f, 0.92f, leap / 0.45f)
        leap < 0.78f -> mix(0.92f, 1.02f, (leap - 0.45f) / 0.33f)
        else -> mix(1.02f, 1f, (leap - 0.78f) / 0.22f)
    }
    val leapScaleY = when {
        leap <= 0f -> 1f
        leap < 0.45f -> mix(0.85f, 1.12f, leap / 0.45f)
        leap < 0.78f -> mix(1.12f, 0.90f, (leap - 0.45f) / 0.33f)
        else -> mix(0.90f, 1f, (leap - 0.78f) / 0.22f)
    }

    val tierLift = when (spec.tier) {
        NewYearCharTier.BACK -> (-6).dp
        NewYearCharTier.MID -> 0.dp
        NewYearCharTier.CENTER -> 0.dp
    }
    val charMatrix = remember(squadBright) {
        ColorMatrix(
            floatArrayOf(
                squadBright, 0f, 0f, 0f, 0f,
                0f, squadBright, 0f, 0f, 0f,
                0f, 0f, squadBright, 0f, 0f,
                0f, 0f, 0f, 1f, 0f,
            ),
        )
    }

    Column(
        modifier = modifier
            .offset(y = tierLift)
            .alpha(if (assembled) 1f else 0f)
            .clickable(
                enabled = assembled,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
                onClickLabel = "${spec.name}，点击互动放烟花",
            ) {
                onTap(centerX)
                scope.launch {
                    leapProgress.snapTo(0.01f)
                    leapProgress.animateTo(1f, tween(540, easing = FastOutSlowInEasing))
                    leapProgress.snapTo(0f)
                }
            },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // 头顶喊话气泡
        Box(
            modifier = Modifier
                .padding(bottom = 4.dp)
                .graphicsLayer {
                    val s = shoutProgress.value
                    alpha = s
                    val scale = mix(0.65f, 1f, s)
                    scaleX = scale
                    scaleY = scale
                    translationY = mix(8.dp.toPx(), 0f, s)
                }
                .clip(CircleShape)
                .background(Brush.verticalGradient(listOf(Color(0xFFFFF8E2), Color(0xFFFFE7B0))))
                .border(0.75.dp, Color(0xA6FFD676), CircleShape)
                .padding(horizontal = 5.dp, vertical = 2.dp),
        ) {
            Text(
                text = spec.shout,
                color = Color(0xFF6B2208),
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
            )
        }

        // 角色立绘 + 烟花反光辉光
        Box(
            modifier = Modifier
                .fillMaxWidth(0.94f)
                .graphicsLayer {
                    translationY = (cheerLiftDp + leapYDp).dp.toPx()
                    rotationZ = if (assembled) spec.tiltDeg * 0.6f * sin(cheerPhase * PI.toFloat() * 2f) else 0f
                    scaleX = leapScaleX
                    scaleY = leapScaleY
                    transformOrigin = TransformOrigin(0.5f, 1f)
                },
            contentAlignment = Alignment.BottomCenter,
        ) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.radialGradient(
                            colorStops = arrayOf(
                                0.15f to Color(0xFFFFE0A0).copy(alpha = squadGlowAlpha * 0.48f),
                                0.72f to Color.Transparent,
                            ),
                        ),
                    ),
            )
            Image(
                painter = painterResource(spec.drawableRes),
                contentDescription = spec.name,
                contentScale = ContentScale.Fit,
                colorFilter = ColorFilter.colorMatrix(charMatrix),
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(0.84f)
                    .onGloballyPositioned { coords ->
                        val pos = coords.positionInRoot()
                        val w = coords.size.width.toFloat()
                        val h = coords.size.height.toFloat()
                        centerX = pos.x + w / 2f
                        onImagePositioned(
                            MeasuredActorBox(
                                centerX = centerX,
                                bottomY = pos.y + h,
                                width = w,
                                height = h,
                            ),
                        )
                    },
            )
        }

        // 脚底软影
        Box(
            modifier = Modifier
                .fillMaxWidth(0.62f)
                .height(8.dp)
                .offset(y = (-4).dp)
                .background(
                    Brush.radialGradient(
                        colors = listOf(Color(0xB8100818), Color.Transparent),
                    ),
                ),
        )

        // 角色名
        Text(
            text = spec.name,
            color = Color(0xE0FFF4E0),
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            style = TextStyle(
                shadow = Shadow(color = Color(0xF2000000), offset = Offset(0f, 1f), blurRadius = 6f),
            ),
        )
    }
}

@Composable
private fun NewYearGlassPillButton(
    label: String,
    badge: String? = null,
    contentDescription: String = label,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .height(36.dp)
            .clip(CircleShape)
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xE0261C34), Color(0xF0100E1E)),
                ),
            )
            .border(1.dp, Color(0x47FFE096), CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { this.contentDescription = contentDescription }
            .padding(horizontal = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Text(
            text = label,
            color = Color(0xF0FAF4E8),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
        if (badge != null) {
            Text(
                text = badge,
                color = Color(0xFFFFE08A),
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                style = TextStyle(fontFeatureSettings = "tnum"),
                maxLines = 1,
            )
        }
    }
}
