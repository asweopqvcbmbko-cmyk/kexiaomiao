package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.runtime.staticCompositionLocalOf

enum class UiStyle(val key: String, val title: String, val description: String) {
    WINTER("winter", "冬夜 UI", "默认五栏卡片首页、资料&信息合并与冬夜星蓝主题"),
    CLASSIC("classic", "经典 UI", "官方原版 3D 地图抽屉首页与紫靛配色");

    companion object {
        fun fromKey(key: String?): UiStyle = entries.firstOrNull { it.key == key } ?: WINTER
    }
}

val LocalUiStyle = staticCompositionLocalOf { UiStyle.WINTER }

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