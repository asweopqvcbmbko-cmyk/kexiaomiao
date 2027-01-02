package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.runtime.staticCompositionLocalOf

enum class UiStyle(val key: String, val title: String, val description: String) {
    CLASSIC("classic", "经典 UI", "官方原版 3D 地图抽屉首页与紫靛配色"),
    WINTER("winter", "冬夜 UI", "五栏首页、资料与信息合并、冬夜星蓝");

    companion object {
        fun fromKey(key: String?): UiStyle = entries.firstOrNull { it.key == key } ?: CLASSIC
    }
}

val LocalUiStyle = staticCompositionLocalOf { UiStyle.CLASSIC }

enum class AccentPaletteMode(val key: String, val title: String) {
    WINTER_NIGHT("winter_night", "冬夜星蓝"),
    IRIS("iris", "官方紫靛"),
    APPLE_BLUE("apple_blue", "晴空蓝");

    companion object {
        fun fromKey(key: String?) = entries.firstOrNull { it.key == key } ?: WINTER_NIGHT
    }
}

val LocalAccentPalette = staticCompositionLocalOf { AccentPaletteMode.WINTER_NIGHT }

fun resolveUiPalette(
    dark: Boolean,
    style: UiStyle,
    accent: AccentPaletteMode = AccentPaletteMode.WINTER_NIGHT,
): IrisPalette = when (style) {
    UiStyle.CLASSIC -> if (dark) DarkIrisPalette else LightIrisPalette
    UiStyle.WINTER -> when (accent) {
        AccentPaletteMode.WINTER_NIGHT -> if (dark) DarkWinterNightPalette else LightWinterNightPalette
        AccentPaletteMode.IRIS -> if (dark) DarkIrisPalette else LightIrisPalette
        AccentPaletteMode.APPLE_BLUE -> if (dark) DarkAppleBluePalette else LightAppleBluePalette
    }
}
