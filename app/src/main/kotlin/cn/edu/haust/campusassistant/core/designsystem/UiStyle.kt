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

fun resolveUiPalette(dark: Boolean, style: UiStyle): IrisPalette = when (style) {
    UiStyle.CLASSIC -> if (dark) DarkIrisPalette else LightIrisPalette
    UiStyle.WINTER -> if (dark) DarkWinterNightPalette else LightWinterNightPalette
}