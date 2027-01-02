package cn.edu.haust.campusassistant.ui

import cn.edu.haust.campusassistant.feature.home.offsetAfterDrawerDrag
import cn.edu.haust.campusassistant.feature.home.drawerPreviewOffset
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.feature.home.shouldOpenDrawer
import cn.edu.haust.campusassistant.feature.map.MapViewport
import cn.edu.haust.campusassistant.feature.map.PoiDetailPanel
import cn.edu.haust.campusassistant.feature.map.buildMapBridgeStateJson
import cn.edu.haust.campusassistant.feature.map.campusForRoom
import cn.edu.haust.campusassistant.feature.map.resolveRoom
import cn.edu.haust.campusassistant.feature.map.straightDistance
import cn.edu.haust.scraper.campusmap.CampusBuildingPoi
import cn.edu.haust.scraper.campusmap.MapCampusId
import com.github.takahirom.roborazzi.captureRoboImage
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h780dp-xhdpi")
class CampusMapTest {
    @get:Rule val rule = createComposeRule()
    private val poi = CampusBuildingPoi("gongjiao-4", "公教4教学楼", "teaching", 24.0, 112.414, 34.602, MapCampusId.KAIYUAN)

    @Test fun bridgeCoordinatesAndInsets() {
        val viewport = MapViewport(90, 320, 68, 72f, 3)
        val json = JSONObject(buildMapBridgeStateJson(
            poi.campusId, 28.0, true, poi, poi.lat to poi.lng, 2, 0, viewport, false,
        ))
        assertEquals(320, json.getInt("bottomPaddingPx"))
        assertEquals(90, json.getInt("topPaddingPx"))
        assertEquals(72, json.getInt("heading"))
        assertEquals(poi.lng, json.getJSONArray("focusCoord").getDouble(0), 0.0)
        assertEquals(poi.id, json.getString("focusPoiId"))
        assertEquals("3d", json.getString("viewMode"))
        assertEquals("0 米", straightDistance(poi, poi.lat to poi.lng))
        assertEquals("111 米", straightDistance(poi, poi.lat + 0.001 to poi.lng))
        val reset = JSONObject(buildMapBridgeStateJson(poi.campusId, 0.0, false, null, null, 2, 1, MapViewport(), true))
        assertTrue(reset.isNull("heading") && reset.isNull("focusCoord") && reset.isNull("focusPoi"))
        assertTrue(reset.getBoolean("paused"))
    }

    @Test fun campusRoomAndSwipeThresholds() {
        val west = MapCampusId.XIYUAN
        assertEquals(poi.campusId, campusForRoom("公教4-305", west))
        assertEquals(west, campusForRoom("西苑校区11号楼-302", poi.campusId))
        assertEquals(poi, resolveRoom("开元公教4-305", listOf(poi)))
        assertNull(resolveRoom("景华公教4-305", listOf(poi)))
        assertNull(resolveRoom("待定", listOf(poi)))
        val buildings = listOf(11, 10, 1).map { poi.copy(id = it.toString(), name = it.toString() + "号楼", campusId = west) }
        assertEquals("1", resolveRoom("西苑1-302", buildings)?.id)
        assertEquals("11", resolveRoom("西苑校区11号楼-302", buildings)?.id)
        assertNull(resolveRoom("西苑12号楼-302", buildings))
        assertNull(resolveRoom("公教", listOf(poi)))
        for (scale in listOf(1f, 2f, 3f)) {
            assertTrue(shouldOpenDrawer(false, 700*scale, 800*scale, 0f, scale))
            assertFalse(shouldOpenDrawer(false, 766*scale, 800*scale, 0f, scale))
            assertFalse(shouldOpenDrawer(true, 30*scale, 800*scale, 590*scale, scale))
            assertTrue(shouldOpenDrawer(true, 180*scale, 800*scale, -600*scale, scale))
        }
    }

    @Test fun drawerOvershootCompressesAndReversesImmediately() {
        val first = offsetAfterDrawerDrag(4f, -14f, 800f, 24f)
        val deeper = offsetAfterDrawerDrag(first, -35f, 800f, 24f)
        assertTrue(first in -10f..0f)
        assertTrue(deeper > -24f && deeper < first)
        assertTrue(offsetAfterDrawerDrag(deeper, 5f, 800f, 24f) > deeper)
        assertEquals(0f, offsetAfterDrawerDrag(4f, -14f, 800f, 0f), 0f)
        assertEquals(800f, offsetAfterDrawerDrag(790f, 35f, 800f, 24f), 0f)
        assertEquals(112f, drawerPreviewOffset(0f, 800f, .5f), .001f)
    }

    @Test fun largeTextDetailAndNavigation() {
        var height = 0
        var classroom = ""
        var schedule = false
        var dark by mutableStateOf(false)
        rule.setContent {
            KeXiaoMiaoTheme(darkTheme = dark) {
                var selected by remember { mutableStateOf<CampusBuildingPoi?>(poi) }
                CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1.3f)) {
                    Box(Modifier.fillMaxWidth().background(IrisKeepsake.palette.ground).padding(14.dp)) {
                        PoiDetailPanel(
                            selected, { selected = null }, { campus, building -> classroom = campus + building },
                            398.dp, { height = it }, location = (poi.lat + 0.001) to poi.lng,
                            onSchedule = { schedule = true },
                        )
                    }
                }
            }
        }
        rule.onNodeWithText("直线距离约 111 米").assertIsDisplayed()
        rule.onNodeWithText("考研自习室", substring = true).assertIsDisplayed()
        rule.onNodeWithText("百度步行").assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/map_detail_light.png")
        rule.runOnIdle { dark = true }
        rule.onNodeWithText("高德步行").assertIsDisplayed()
        rule.onRoot().captureRoboImage("src/test/snapshots/images/map_detail_dark.png")
        rule.onNodeWithText("查空教室").performClick()
        rule.onNodeWithText("打开课表").performClick()
        rule.runOnIdle {
            assertEquals("开元校区公教4教学楼", classroom)
            assertTrue(schedule)
            assertTrue(height in 180..398)
        }
        rule.onNodeWithContentDescription("关闭地点详情").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("查空教室").assertDoesNotExist()
    }
}
