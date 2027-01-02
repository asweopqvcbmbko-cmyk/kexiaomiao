package cn.edu.haust.campusassistant.core.designsystem

import android.os.Build
import androidx.compose.foundation.LocalOverscrollFactory
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import com.itos.coui.scroll.rememberCouiOverscrollFactory
import com.itos.coui.theme.CouiColorScheme
import com.itos.coui.theme.CouiTheme
import com.itos.coui.theme.LocalCouiMaterialEnabled
import com.kyant.backdrop.backdrops.LayerBackdrop

val LocalLiquidBackdrop = staticCompositionLocalOf<LayerBackdrop?> { null }
val LocalIsDarkTheme = staticCompositionLocalOf { false }

fun resolveDarkTheme(themeMode: String, systemDark: Boolean): Boolean = when (themeMode) {
    "light" -> false
    "dark" -> true
    else -> systemDark
}

private val LightColors = lightColorScheme(
    primary = LightIrisPalette.iris,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE9E7FC),
    onPrimaryContainer = Color(0xFF1F1670),
    secondary = LightIrisPalette.hueTeal,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD9F3F5),
    onSecondaryContainer = Color(0xFF0E4449),
    background = LightIrisPalette.ground,
    onBackground = LightIrisPalette.ink,
    surface = LightIrisPalette.card,
    onSurface = LightIrisPalette.ink,
    surfaceContainerLow = LightIrisPalette.card,
    surfaceContainer = LightIrisPalette.groundTop,
    surfaceTint = LightIrisPalette.iris,
    surfaceVariant = LightIrisPalette.chip,
    onSurfaceVariant = LightIrisPalette.grey,
    outline = LightIrisPalette.outline,
    outlineVariant = LightIrisPalette.hairline,
    error = LightIrisPalette.hueRose,
    onError = Color.White,
)

private val DarkColors = darkColorScheme(
    primary = DarkIrisPalette.iris,
    onPrimary = Color(0xFF0F1018),
    primaryContainer = Color(0xFF2B2866),
    onPrimaryContainer = Color(0xFFEAE7FF),
    secondary = DarkIrisPalette.hueTeal,
    onSecondary = Color(0xFF062529),
    secondaryContainer = Color(0xFF173D42),
    onSecondaryContainer = Color(0xFFC5F2F5),
    background = DarkIrisPalette.ground,
    onBackground = DarkIrisPalette.ink,
    surface = DarkIrisPalette.card,
    onSurface = DarkIrisPalette.ink,
    surfaceContainerLow = DarkIrisPalette.card,
    surfaceContainer = DarkIrisPalette.chipGround,
    surfaceTint = DarkIrisPalette.iris,
    surfaceVariant = DarkIrisPalette.chip,
    onSurfaceVariant = DarkIrisPalette.grey,
    outline = DarkIrisPalette.outline,
    outlineVariant = DarkIrisPalette.hairline,
    error = DarkIrisPalette.hueRose,
    onError = Color.Black,
)

private fun lightColorsFor(p: IrisPalette) = lightColorScheme(
    primary = p.iris,
    onPrimary = Color.White,
    primaryContainer = p.irisTint.copy(alpha = 0.16f),
    onPrimaryContainer = p.iris,
    secondary = p.hueTeal,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD9F3F5),
    onSecondaryContainer = Color(0xFF0E4449),
    background = p.ground,
    onBackground = p.ink,
    surface = p.card,
    onSurface = p.ink,
    surfaceContainerLow = p.card,
    surfaceContainer = p.groundTop,
    surfaceTint = p.iris,
    surfaceVariant = p.chip,
    onSurfaceVariant = p.grey,
    outline = p.outline,
    outlineVariant = p.hairline,
    error = p.hueRose,
)

private fun darkColorsFor(p: IrisPalette) = darkColorScheme(
    primary = p.iris,
    onPrimary = Color(0xFF0F1018),
    primaryContainer = p.washTop,
    onPrimaryContainer = Color(0xFFEAEFFF),
    secondary = p.hueTeal,
    onSecondary = Color(0xFF062529),
    secondaryContainer = Color(0xFF173D42),
    onSecondaryContainer = Color(0xFFC5F2F5),
    background = p.ground,
    onBackground = p.ink,
    surface = p.card,
    onSurface = p.ink,
    surfaceContainerLow = p.card,
    surfaceContainer = p.chipGround,
    surfaceTint = p.iris,
    surfaceVariant = p.chip,
    onSurfaceVariant = p.grey,
    outline = p.outline,
    outlineVariant = p.hairline,
    error = p.hueRose,
)

@Composable
fun KeXiaoMiaoTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    visualEffectMode: VisualEffectMode = VisualEffectMode.LIQUID_GLASS,
    dynamicColor: Boolean = false,
    uiStyle: UiStyle = UiStyle.CLASSIC,
    accent: AccentPaletteMode = AccentPaletteMode.WINTER_NIGHT,
    content: @Composable () -> Unit,
) {
    val irisPalette = resolveUiPalette(darkTheme, uiStyle, accent)
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        uiStyle == UiStyle.WINTER -> if (darkTheme) darkColorsFor(irisPalette) else lightColorsFor(irisPalette)
        darkTheme -> DarkColors
        else -> LightColors
    }
    val couiColors = CouiColorScheme(
        accent = irisPalette.iris,
        onAccent = irisPalette.iris.readableInk(),
        surface = irisPalette.card,
        container = irisPalette.card,
        onSurface = irisPalette.ink,
        onSurfaceVariant = irisPalette.grey,
        outlineVariant = irisPalette.hairline,
        accentOnSurface = irisPalette.iris,
        background = irisPalette.ground,
        card = irisPalette.card,
    )
    val couiOverscrollFactory = rememberCouiOverscrollFactory(hapticFeedbackEnabled = true)
    val enableCouiMaterial = visualEffectMode != VisualEffectMode.LOW_POWER && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

    CouiTheme(
        darkTheme = darkTheme,
        colorScheme = couiColors,
    ) {
        CompositionLocalProvider(
            LocalIsDarkTheme provides darkTheme,
            LocalIrisPalette provides irisPalette,
            LocalUiStyle provides uiStyle,
            LocalAccentPalette provides accent,
            LocalVisualEffectMode provides visualEffectMode,
            LocalCouiMaterialEnabled provides enableCouiMaterial,
            LocalOverscrollFactory provides couiOverscrollFactory,
        ) {
            MaterialTheme(colorScheme = colorScheme, typography = IrisTypography, content = content)
        }
    }
}
