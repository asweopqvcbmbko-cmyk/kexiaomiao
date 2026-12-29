package cn.edu.haust.campusassistant.core.designsystem

import androidx.compose.runtime.staticCompositionLocalOf

enum class UiStyle(val key: String, val title: String, val description: String) {
    CLASSIC("classic", "经典 UI", "官方原版布局与紫靛配色"),
    WINTER("winter", "冬夜 UI（测试版）", "冬夜星蓝、校园卡片首页与小猫主题插画");

    companion object {
        fun fromKey(key: String?): UiStyle = entries.firstOrNull { it.key == key } ?: CLASSIC
    }
}

val LocalUiStyle = staticCompositionLocalOf { UiStyle.CLASSIC }

fun resolveUiPalette(dark: Boolean, style: UiStyle): IrisPalette = when (style) {
    UiStyle.CLASSIC -> if (dark) DarkIrisPalette else LightIrisPalette
    UiStyle.WINTER -> if (dark) DarkWinterNightPalette else LightWinterNightPalette
}