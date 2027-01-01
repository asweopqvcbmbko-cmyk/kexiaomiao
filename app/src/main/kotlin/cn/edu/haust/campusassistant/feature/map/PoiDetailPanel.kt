package cn.edu.haust.campusassistant.feature.map

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisPanelTransition
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.scraper.campusmap.CampusBuildingPoi
import cn.edu.haust.scraper.campusmap.CampusMapCatalog
import java.util.Locale
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

@Immutable
internal data class MapViewport(
    val top: Int = 64,
    val bottom: Int = 104,
    val right: Int = 64,
    val heading: Float? = null,
    val focusSeq: Int = 0,
    val labelTop: Int = 0,
    val labelBottom: Int = 0,
)

internal val LocalMapViewport = compositionLocalOf { MapViewport() }

internal fun straightDistance(poi: CampusBuildingPoi, location: Pair<Double, Double>): String {
    val lat = Math.toRadians(location.first)
    val dest = Math.toRadians(poi.lat)
    val x = sin((dest - lat) / 2)
    val y = sin(Math.toRadians(poi.lng - location.second) / 2)
    val metres = 12_742_000 * asin(sqrt((x*x + cos(lat)*cos(dest)*y*y).coerceIn(0.0, 1.0)))
    return if (metres < 1000) "${metres.roundToInt()} 米"
    else String.format(Locale.SIMPLIFIED_CHINESE, "%.1f 公里", metres / 1000)
}

@Composable
internal fun PoiDetailPanel(
    selected: CampusBuildingPoi?,
    onClose: () -> Unit,
    onClassrooms: (String, String) -> Unit,
    maxHeight: Dp,
    onHeight: (Int) -> Unit,
    modifier: Modifier = Modifier,
    location: Pair<Double, Double>? = null,
    onSchedule: (() -> Unit)? = null,
    origin: Offset? = null,
) {
    // Retain only through exit, never put GPS or the selected place in saved state.
    var previous by remember { mutableStateOf(selected) }
    SideEffect { if (selected != null) previous = selected }
    val density = LocalDensity.current.density
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val reduced = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val position = remember { arrayOfNulls<LayoutCoordinates>(1) }
    val open = remember { Animatable(1f) }
    LaunchedEffect(selected?.id, origin, reduced) {
        if (selected != null && origin != null && !reduced) {
            open.snapTo(0f)
            open.animateTo(1f, SleepDownMotionSpecs.spatialSpring)
        } else open.snapTo(1f)
    }
    IrisPanelTransition(selected != null, modifier) {
        val poi = selected ?: previous ?: return@IrisPanelTransition
        val tip = remember(poi) { poi.desc.ifBlank { CampusMapCatalog.getBuildingGuideTip(poi.name) } }
        val distance = remember(location, poi) { location?.let { straightDistance(poi, it) } }
        val canFindRoom = poi.category == "teaching" || poi.category == "lab" || poi.category == "library"
        IrisCard(
            Modifier.fillMaxWidth().heightIn(max = maxHeight.coerceAtLeast(122.dp))
                .onSizeChanged { onHeight((it.height / density).roundToInt()) }
                .onGloballyPositioned { position[0] = it }
                .graphicsLayer {
                    val start = origin
                    val coords = position[0]
                    if (start != null && coords?.isAttached == true) {
                        var root: LayoutCoordinates = coords
                        while (root.parentLayoutCoordinates != null) root = checkNotNull(root.parentLayoutCoordinates)
                        val rest = 1f - open.value.coerceIn(0f, 1f)
                        val center = coords.positionInRoot() + Offset(size.width / 2, size.height / 2)
                        translationX = (root.size.width * start.x - center.x) * rest
                        translationY = (root.size.height * start.y - center.y) * rest
                        scaleX = 1f - rest * 0.82f
                        scaleY = scaleX
                    }
                },
        ) {
            key(poi.id) {
                Column(
                    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text(
                                "${poi.campusId.shortLabel}校区 · ${CampusMapCatalog.categoryLabels[poi.category] ?: "校园设施"}",
                                Modifier.background(iris.irisTint, CircleShape).padding(horizontal = 9.dp, vertical = 3.dp),
                                color = iris.iris, style = MaterialTheme.typography.labelMedium,
                            )
                            Text(poi.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        }
                        IrisIconAction(onClose, Modifier.background(iris.irisTint, CircleShape)) {
                            Icon(Icons.Outlined.Close, "关闭地点详情", Modifier.size(18.dp), tint = iris.ink)
                        }
                    }
                    if (distance != null) Text("直线距离约 $distance", color = iris.grey, style = MaterialTheme.typography.labelMedium)
                    if (tip.isNotBlank()) Text(tip, style = MaterialTheme.typography.bodyMedium, color = iris.body)
                    val inset = PaddingValues(horizontal = 5.dp)
                    if (canFindRoom || onSchedule != null) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (canFindRoom) {
                                LiquidButton(
                                    "查空教室", { onClassrooms("${poi.campusId.shortLabel}校区", poi.name) },
                                    Modifier.weight(1f), contentPadding = inset,
                                )
                            }
                            if (onSchedule != null) {
                                LiquidButton("打开课表", onSchedule, Modifier.weight(1f), primary = !canFindRoom, contentPadding = inset)
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiquidButton(
                            "高德步行", { openWalkingNavigation(context, poi, false) }, Modifier.weight(1f),
                            primary = !canFindRoom && onSchedule == null, contentPadding = inset, height = 42.dp,
                        )
                        LiquidButton(
                            "百度步行", { openWalkingNavigation(context, poi, true) }, Modifier.weight(1f),
                            primary = false, contentPadding = inset, height = 42.dp,
                        )
                    }
                }
            }
        }
    }
}
