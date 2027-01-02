package cn.edu.haust.campusassistant.ui

import cn.edu.haust.campusassistant.core.designsystem.AppTab
import cn.edu.haust.campusassistant.core.designsystem.DarkIrisPalette
import cn.edu.haust.campusassistant.core.designsystem.DarkWinterNightPalette
import cn.edu.haust.campusassistant.core.designsystem.LightIrisPalette
import cn.edu.haust.campusassistant.core.designsystem.LightWinterNightPalette
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.resolveUiPalette
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Test

class UiStyleTest {
    @Test
    fun persistedKeysAndDefaultClassicFallback() {
        assertEquals(UiStyle.CLASSIC, UiStyle.fromKey(null))
        assertEquals(UiStyle.CLASSIC, UiStyle.fromKey("invalid"))
        UiStyle.entries.forEach { assertEquals(it, UiStyle.fromKey(it.key)) }
        assertEquals(UiStyle.CLASSIC, UiStyle.entries.first())
    }

    @Test
    fun winterTitleHasNoBetaSuffixAndTabLabelsDifferentiate() {
        assertEquals("冬夜 UI", UiStyle.WINTER.title)
        assertFalse(UiStyle.WINTER.title.contains("测试版"))
        assertFalse(UiStyle.WINTER.description.startsWith("默认"))
        assertEquals("资料&信息", AppTab.RESOURCES.displayLabel(UiStyle.WINTER))
        assertEquals("资料", AppTab.RESOURCES.displayLabel(UiStyle.CLASSIC))
    }

    @Test
    fun independentLightAndDarkPalettesKeepClassicUnchanged() {
        assertEquals(LightIrisPalette, resolveUiPalette(false, UiStyle.CLASSIC))
        assertEquals(DarkIrisPalette, resolveUiPalette(true, UiStyle.CLASSIC))
        assertEquals(LightWinterNightPalette, resolveUiPalette(false, UiStyle.WINTER))
        assertEquals(DarkWinterNightPalette, resolveUiPalette(true, UiStyle.WINTER))
        assertNotEquals(resolveUiPalette(false, UiStyle.CLASSIC), resolveUiPalette(false, UiStyle.WINTER))
    }
}