package cn.edu.haust.campusassistant.feature.home

import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.draw.drawBehind
import android.os.Build
import android.Manifest
import android.content.pm.PackageManager
import android.widget.Toast
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.animation.core.Animatable
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.PredictiveBackEasing
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import kotlinx.coroutines.CancellationException
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.QrCode2
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidExpandableSearchBar
import cn.edu.haust.campusassistant.core.designsystem.LiquidPill
import cn.edu.haust.campusassistant.core.designsystem.LocalAdaptiveLayout
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.SideRailPosition
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.academics.examOccurrences
import cn.edu.haust.campusassistant.feature.map.Campus3DMapView
import cn.edu.haust.campusassistant.feature.map.CampusMapRepository
import cn.edu.haust.campusassistant.feature.map.LoadedCampusGeoData
import cn.edu.haust.campusassistant.feature.map.LocalMapViewport
import cn.edu.haust.campusassistant.feature.map.MapCameraMode
import cn.edu.haust.campusassistant.feature.map.MapViewport
import cn.edu.haust.campusassistant.feature.map.PoiDetailPanel
import cn.edu.haust.campusassistant.feature.map.campusForRoom
import cn.edu.haust.campusassistant.feature.map.resolveRoom
import cn.edu.haust.campusassistant.feature.schedule.cleanCourseName
import cn.edu.haust.scraper.campusmap.CampusBuildingPoi
import cn.edu.haust.scraper.campusmap.CampusMapCatalog
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.eams.LiveSessionBuilder
import java.time.LocalDate
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class PoiDockCategory(val label: String) {
    EXPRESS("快递"),
    BATH("澡堂"),
    CHARGER("充电桩"),
}

internal enum class HomePowerTab(val label: String) {
    AIRCON("空调电费"),
    DORM("宿舍照明"),
}

@Composable
fun HomeScreen(
    data: CampusSnapshot,
    selectedCampus: MapCampusId = MapCampusId.KAIYUAN,
    onSelectCampus: (MapCampusId) -> Unit = {},
    chaoxingSummary: ChaoxingSummary = ChaoxingSummary(),
    chargerSnapshot: ChargerSnapshot = ChargerSnapshot(),
    today: LocalDate,
    termStart: LocalDate?,
    week: Int?,
    busy: Boolean,
    refreshing: Boolean,
    bottomPadding: Dp,
    campusMapRepository: CampusMapRepository,
    mapPaused: Boolean = false,
    backHandlerEnabled: Boolean = true,
    onRefresh: () -> Unit,
    onLogin: () -> Unit,
    onOpenMap: () -> Unit = {},
    onOpenClassrooms: () -> Unit = {},
    onOpenClassroomsForBuilding: (campus: String, building: String) -> Unit = { _, _ -> onOpenClassrooms() },
    onOpenNotices: () -> Unit = {},
    onOpenElectricity: () -> Unit = {},
    onOpenSchedule: () -> Unit = {},
    onOpenExams: () -> Unit = onOpenSchedule,
    onOpenFitness: () -> Unit = {},
    onOpenFood: () -> Unit = {},
    onOpenParcels: () -> Unit = {},
    onOpenUjing: () -> Unit = {},
    onOpenMentors: () -> Unit = {},
    onOpenAssistant: () -> Unit = {},
    onOpenGrades: () -> Unit = onOpenExams,
    onOpenElectives: () -> Unit = {},
    onOpenEvaluation: () -> Unit = {},
    onOpenHekehui: () -> Unit = {},
    onOpenGuide: () -> Unit = {},
    onOpenFocus: () -> Unit = {},
    onOpenChargers: () -> Unit = {},
    onOpenChaoxing: () -> Unit = {},
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val adaptive = LocalAdaptiveLayout.current
    val focus = LocalFocusManager.current
    val haptics = rememberNativeHaptics()
    val reduceMotion = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER

    val now by produceState(System.currentTimeMillis(), mapPaused) {
        value = System.currentTimeMillis()
        while (!mapPaused) {
            delay(60_000 - value % 60_000)
            value = System.currentTimeMillis()
        }
    }
    val signedIn = data.username.isNotBlank()
    val canRefresh = signedIn && !busy && !refreshing
    val todayClasses = remember(data.courses.items, today, week) {
        data.courses.items.filter { it.dayOfWeek == today.dayOfWeek.value && week in it.weeks }
            .sortedBy { it.startPeriod }
    }
    val slots = remember(data.courses.items, termStart, today) {
        termStart?.let {
            LiveSessionBuilder.build(
                data.courses.items,
                it,
                today.atStartOfDay(CampusZone).toInstant().toEpochMilli(),
                remindLeadMinutes = 0,
                daysAhead = 28,
            )
        }.orEmpty()
    }
    val nextSlot = slots.firstOrNull { it.startAtMs <= now && now < it.endAtMs }
        ?: slots.firstOrNull { it.startAtMs > now }
    val exams = remember(data.exams.items) { examOccurrences(data.exams.items) }
    val nextExam = exams.firstOrNull { it.isUpcoming(now) }

    // 1:1 Legacy Home state: map-first by default, sheet slides up full-screen on swipe or tap
    var campusId by rememberSaveable { mutableStateOf(selectedCampus) }
    var resetSeq by remember { mutableIntStateOf(0) }
    var focusCoord by remember { mutableStateOf<Pair<Double, Double>?>(null) }
    var focusCoordSeq by remember { mutableIntStateOf(0) }
    var fastCodeOpen by rememberSaveable { mutableStateOf(false) }
    var loadedMap by remember(campusId) { mutableStateOf<LoadedCampusGeoData?>(null) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var searchExpanded by rememberSaveable { mutableStateOf(false) }
    var selectedPoi by remember { mutableStateOf<CampusBuildingPoi?>(null) }
    var poiDockExpanded by rememberSaveable { mutableStateOf(false) }
    var expandedPoiCategory by rememberSaveable { mutableStateOf<PoiDockCategory?>(null) }
    var sheetOpen by rememberSaveable { mutableStateOf(false) }
    val drawerState = rememberSaveableStateHolder()
    var powerTab by rememberSaveable { mutableStateOf(HomePowerTab.AIRCON) }

    var heading by remember { mutableStateOf<Float?>(null) }
    var focusSeq by remember { mutableIntStateOf(0) }
    var locateJob by remember { mutableStateOf<Job?>(null) }
    var roomJob by remember { mutableStateOf<Job?>(null) }
    var locating by remember { mutableStateOf(false) }
    fun stopLocate() {
        locateJob?.cancel()
        locating = false
    }
    fun closeTools() {
        searchExpanded = false
        searchQuery = ""
        expandedPoiCategory = null
        poiDockExpanded = false
        focus.clearFocus()
    }
    fun showPlace(poi: CampusBuildingPoi?) {
        stopLocate()
        roomJob?.cancel()
        closeTools()
        selectedPoi = poi
        if (poi != null) focusSeq++
    }
    fun changeCampus(next: MapCampusId) {
        if (next == campusId) return
        focusCoord = null
        heading = null
        selectedPoi = null
        campusId = next
    }
    LaunchedEffect(selectedCampus) {
        if (selectedCampus != campusId) {
            stopLocate()
            roomJob?.cancel()
            changeCampus(selectedCampus)
        }
    }
    fun showRoom(room: String, fallback: () -> Unit) {
        stopLocate()
        roomJob?.cancel()
        val campus = campusForRoom(room, campusId)
        roomJob = scope.launch {
            val places = campusMapRepository.loadCampus(campus).pois
            val matched = resolveRoom(room, places)
            if (matched == null) {
                fallback()
            } else {
                changeCampus(campus)
                closeTools()
                selectedPoi = matched
                focusSeq++
            }
        }
    }
    LaunchedEffect(mapPaused, sheetOpen, data.username) {
        if (mapPaused || sheetOpen) {
            stopLocate()
            roomJob?.cancel()
        }
    }
    LaunchedEffect(data.username) {
        stopLocate()
        roomJob?.cancel()
        focusCoord = null
        heading = null
        selectedPoi = null
    }
    fun applyUserLocation() {
        stopLocate()
        roomJob?.cancel()
        locating = true
        locateJob = scope.launch {
            val loc = locateCampus(context)
            locating = false
            if (loc == null) {
                focusCoord = null
                heading = null
                Toast.makeText(context, "暂时无法定位，请检查定位服务后重试", Toast.LENGTH_SHORT).show()
                return@launch
            }
            val lat = loc.latitude
            val lng = loc.longitude
            val detected = when {
                lng in 112.398..112.435 && lat in 34.590..34.620 -> MapCampusId.KAIYUAN
                lng in 112.355..112.380 && lat in 34.652..34.675 -> MapCampusId.XIYUAN
                else -> null
            }
            closeTools()
            selectedPoi = null
            if (detected != null) {
                changeCampus(detected)
                focusCoord = lat to lng
                heading = loc.bearing.takeIf { loc.hasBearing() && it.isFinite() }
                focusCoordSeq++
            } else {
                focusCoord = null
                heading = null
                Toast.makeText(context, "当前不在校区内，已回到校园全景", Toast.LENGTH_SHORT).show()
                resetSeq++
            }
        }
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { granted ->
        if (granted.values.any { it }) {
            applyUserLocation()
        } else {
            focusCoord = null
            heading = null
            Toast.makeText(context, "未授予定位权限，仍可手动查找楼栋", Toast.LENGTH_SHORT).show()
        }
    }

    fun triggerLocateUser() {
        val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (hasFine || hasCoarse) {
            applyUserLocation()
        } else {
            locationPermissionLauncher.launch(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            )
        }
    }

    val chargerAreaPois = remember(campusId) {
        if (campusId == MapCampusId.KAIYUAN) {
            listOf(
                CampusBuildingPoi(id = "poi-chg-jiayuan", name = "嘉园充电桩区", category = "charger", height = 8.0, lng = 112.4104, lat = 34.6054, campusId = MapCampusId.KAIYUAN, desc = "嘉园各宿舍楼下电动自行车充电点", isPoi = true),
                CampusBuildingPoi(id = "poi-chg-jingyuan", name = "菁园充电桩区", category = "charger", height = 8.0, lng = 112.4133, lat = 34.5974, campusId = MapCampusId.KAIYUAN, desc = "菁园各宿舍楼下电动自行车充电点", isPoi = true),
                CampusBuildingPoi(id = "poi-chg-qianyuan", name = "乾园充电桩区", category = "charger", height = 8.0, lng = 112.4218, lat = 34.6024, campusId = MapCampusId.KAIYUAN, desc = "乾园宿舍楼周边电动自行车充电点", isPoi = true),
            )
        } else {
            emptyList()
        }
    }

    val searchMatches = remember(loadedMap, searchQuery) {
        val q = searchQuery.trim()
        if (q.isEmpty()) emptyList()
        else loadedMap?.pois.orEmpty()
            .filter { it.name.contains(q, ignoreCase = true) || it.desc.contains(q, ignoreCase = true) }
            .take(6)
    }
    val expressPois = remember(loadedMap) {
        loadedMap?.pois.orEmpty().filter { it.category == "express" || it.name.contains("快递") || it.name.contains("菜鸟") }
    }
    val bathPois = remember(loadedMap) {
        loadedMap?.pois.orEmpty().filter { it.category == "bath" || it.name.contains("浴") || it.name.contains("澡堂") }
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val totalHeightPx = with(density) { maxHeight.toPx() }.coerceAtLeast(1f)
        val stretchLimit = if (adaptive.isTablet || reduceMotion) 0f else with(density) { 26.dp.toPx() }
        val sheet = remember(totalHeightPx, scope, stretchLimit) {
            HomeSheetMotion(totalHeightPx, scope, sheetOpen, stretchLimit)
        }
        val showSheet by remember(sheet) { derivedStateOf { sheet.offset < totalHeightPx } }
        fun settleSheet(open: Boolean, initialVelocity: Float = 0f, feedback: Boolean = true) {
            if (open != sheetOpen) {
                if (feedback) haptics.perform(HapticKind.TICK)
                if (open) closeTools()
            }
            sheetOpen = open
            sheet.settle(open, initialVelocity)
        }
        fun finishDrag(velocity: Float) {
            settleSheet(shouldOpenDrawer(sheetOpen, sheet.offset, totalHeightPx, velocity, density.density), velocity)
        }
        val poiBackProgress = remember { Animatable(0f) }
        val sheetBackProgress = remember { Animatable(0f) }
        PredictiveBackHandler(enabled = backHandlerEnabled && (sheetOpen || selectedPoi != null || poiDockExpanded)) { progressFlow ->
            val closingSheet = sheetOpen
            var ticked = false
            if (closingSheet && !adaptive.isTablet) sheet.stop()
            try {
                progressFlow.collect { event ->
                    val p = event.progress.coerceIn(0f, 1f)
                    if (closingSheet) {
                        sheetBackProgress.snapTo(p)
                    } else {
                        poiBackProgress.snapTo(p)
                    }
                    if (!ticked && p >= 0.25f) {
                        ticked = true
                        haptics.perform(HapticKind.GESTURE_THRESHOLD)
                    } else if (ticked && p < 0.16f) {
                        ticked = false
                    }
                }
                when {
                    closingSheet -> {
                        if (!adaptive.isTablet) {
                            val offset = drawerPreviewOffset(
                                sheet.offset, totalHeightPx, PredictiveBackEasing.transform(sheetBackProgress.value),
                            )
                            sheet.adoptPreview(offset)
                            sheetBackProgress.snapTo(0f)
                        }
                        settleSheet(false, feedback = !ticked)
                    }
                    selectedPoi != null -> showPlace(null)
                    expandedPoiCategory != null -> expandedPoiCategory = null
                    else -> closeTools()
                }
                scope.launch {
                    sheetBackProgress.snapTo(0f)
                    poiBackProgress.snapTo(0f)
                }
            } catch (_: CancellationException) {
                scope.launch {
                    if (closingSheet) {
                        sheetBackProgress.animateTo(0f, SleepDownMotionSpecs.pageSettle)
                        if (!adaptive.isTablet) settleSheet(true, feedback = false)
                    } else {
                        poiBackProgress.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 560f))
                    }
                }
            }
        }
        val drawerPullDownConnection = remember(sheet, density) {
            object : NestedScrollConnection {
                override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset =
                    if (source == NestedScrollSource.UserInput && available.y < 0f && sheet.offset > 0f) {
                        Offset(0f, sheet.drag(available.y))
                    } else Offset.Zero

                override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset =
                    if (source == NestedScrollSource.UserInput && available.y > 0f) {
                        Offset(0f, sheet.drag(available.y))
                    } else Offset.Zero

                override suspend fun onPreFling(available: Velocity): Velocity {
                    if (sheet.offset <= 0f) return Velocity.Zero
                    finishDrag(available.y)
                    return Velocity(0f, available.y)
                }
            }
        }
        val statusHeight = WindowInsets.statusBars.getTop(density) / density.density
        var panelHeight by remember { mutableIntStateOf(0) }
        var dockHeight by remember { mutableIntStateOf(0) }
        var searchHeight by remember { mutableIntStateOf(0) }
        val panelLimit = (maxHeight - bottomPadding) * 0.52f
        val regularDock = if (selectedPoi == null) 50 else panelHeight
        val viewport = MapViewport(
            top = (statusHeight + 68).roundToInt(),
            bottom = (bottomPadding.value + 8).roundToInt() + regularDock,
            right = 68,
            labelTop = if (searchExpanded) searchHeight + 12 else 0,
            labelBottom = if (poiDockExpanded) dockHeight + bottomPadding.value.roundToInt() + 18 else 0,
            heading = heading,
            focusSeq = focusSeq,
        )
        val railSpace = (maxHeight - viewport.top.dp - viewport.bottom.dp - 16.dp).coerceAtLeast(44.dp)
        fun coveredFraction(): Float {
            val preview = PredictiveBackEasing.transform(sheetBackProgress.value.coerceIn(0f, 1f))
            return (1f - drawerPreviewOffset(sheet.offset, totalHeightPx, preview) / totalHeightPx).coerceIn(0f, 1f)
        }
        val blurSteps = remember(density, reduceMotion, adaptive.isTablet) {
            if (adaptive.isTablet || reduceMotion || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) emptyList()
            else (1..4).map { step ->
                val radius = with(density) { (2 * step).dp.toPx() }
                BlurEffect(radius, radius, TileMode.Clamp)
            }
        }
        val mapMotion = if (adaptive.isTablet || reduceMotion) Modifier else Modifier.graphicsLayer {
            val coverage = coveredFraction()
            scaleX = 1f - 0.055f * coverage
            scaleY = scaleX
            translationY = -size.height * 0.025f * coverage
            val blurIndex = (coverage * blurSteps.size).roundToInt() - 1
            renderEffect = blurSteps.getOrNull(blurIndex)
        }
        CompositionLocalProvider(LocalMapViewport provides viewport) {
            Campus3DMapView(
                repository = campusMapRepository,
                campusId = campusId,
                viewTilt = MapCameraMode.TILT_3D.tilt,
                viewBearing = MapCameraMode.TILT_3D.bearing,
                resetSeq = resetSeq,
                focusPoi = selectedPoi,
                focusCoord = focusCoord,
                focusCoordSeq = focusCoordSeq,
                paused = mapPaused || sheetOpen,
                modifier = Modifier.fillMaxSize().then(mapMotion),
                onLoaded = { loadedMap = it },
                onSelectPoi = ::showPlace,
                onTapEmpty = { showPlace(null) },
            )
        }

        // 2. Map-mode Top Floating Controls + Bottom POI Dock (legacy Home.tsx)
        CompositionLocalProvider(LocalLiquidBackdrop provides null) {
            // 平板模式下左侧/右侧悬浮抽屉展开时，地图依然保留在另一侧，仅手机全屏抽屉时隐藏顶部地图栏
            val showMapChrome = !sheetOpen || adaptive.isTablet
            val railOnRight = adaptive.sideRailPosition == SideRailPosition.RIGHT
            val targetStartPad = when {
                !adaptive.isTablet -> 14.dp
                !railOnRight && sheetOpen -> adaptive.contentStartInset + 408.dp
                !railOnRight -> adaptive.contentStartInset.coerceAtLeast(14.dp)
                else -> 14.dp
            }
            val targetEndPad = when {
                !adaptive.isTablet -> 14.dp
                railOnRight && sheetOpen -> adaptive.contentEndInset + 408.dp
                railOnRight -> adaptive.contentEndInset.coerceAtLeast(14.dp)
                else -> 14.dp
            }
            val topStartPad by animateDpAsState(
                targetValue = targetStartPad,
                animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
                label = "homeStartPad",
            )
            val topEndPad by animateDpAsState(
                targetValue = targetEndPad,
                animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
                label = "homeEndPad",
            )
            val safeTopStartPad = topStartPad.coerceAtLeast(0.dp)
            val safeTopEndPad = topEndPad.coerceAtLeast(0.dp)
            AnimatedVisibility(
                visible = showMapChrome,
                enter = fadeIn(),
                exit = fadeOut(),
                modifier = Modifier.fillMaxSize(),
            ) {
                Box(Modifier.fillMaxSize()) {
                    // Top floating bar（平板平滑动画避让左/右手沉浸侧边栏与侧浮窗）
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .onSizeChanged { searchHeight = (it.height / density.density).roundToInt() }
                            .statusBarsPadding()
                            .padding(start = safeTopStartPad, end = safeTopEndPad, top = 10.dp, bottom = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        val isSearching = searchExpanded || searchQuery.isNotEmpty()
                        val dateAlpha by animateFloatAsState(
                            targetValue = if (isSearching) 0f else 1f,
                            animationSpec = androidx.compose.animation.core.tween(180),
                            label = "homeDatePillAlpha",
                        )
                        BoxWithConstraints(
                            modifier = Modifier.fillMaxWidth().height(44.dp),
                        ) {
                            if (dateAlpha > 0.01f) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.CenterStart)
                                        .graphicsLayer {
                                            alpha = dateAlpha
                                            val s = 0.94f + 0.06f * dateAlpha
                                            scaleX = s
                                            scaleY = s
                                        },
                                ) {
                                    LiquidPill(
                                        onClick = {
                                            showPlace(null)
                                            resetSeq += 1
                                        },
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                                        ) {
                                            val shortDay = when (today.dayOfWeek.value) {
                                                1 -> "周一"; 2 -> "周二"; 3 -> "周三"; 4 -> "周四"
                                                5 -> "周五"; 6 -> "周六"; else -> "周日"
                                            }
                                            Text(
                                                text = shortDay,
                                                style = MaterialTheme.typography.titleSmall,
                                                fontSize = 15.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = iris.ink,
                                            )
                                            Text(
                                                text = "${today.format(shortDateFormatter)} · ${week?.let { "第 ${it} 周" } ?: "校历"}",
                                                style = MaterialTheme.typography.labelMedium,
                                                fontSize = 13.sp,
                                                color = iris.grey,
                                            )
                                        }
                                    }
                                }
                            }
                            Box(Modifier.fillMaxWidth().align(Alignment.CenterEnd)) {
                                LiquidExpandableSearchBar(
                                    expandAlignment = Alignment.CenterEnd,
                                    query = searchQuery,
                                    onQueryChange = { searchQuery = it },
                                    placeholder = "查找教学楼、快递点、澡堂…",
                                    expanded = searchExpanded,
                                    onExpandedChange = { next ->
                                        searchExpanded = next
                                        if (!next) searchQuery = "" else {
                                            stopLocate()
                                            roomJob?.cancel()
                                            selectedPoi = null
                                            poiDockExpanded = false
                                            expandedPoiCategory = null
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }

                        if (searchMatches.isNotEmpty()) {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Column(Modifier.heightIn(max = railSpace).verticalScroll(rememberScrollState()).padding(vertical = 6.dp)) {
                                    searchMatches.forEach { poi ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .irisPress({ showPlace(poi) })
                                                .padding(horizontal = 14.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .clip(CircleShape)
                                                    .background(iris.irisTint)
                                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                                            ) {
                                                Text(
                                                    text = CampusMapCatalog.categoryLabels[poi.category] ?: "地点",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = iris.iris,
                                                    fontWeight = FontWeight.SemiBold,
                                                )
                                            }
                                            Text(
                                                text = poi.name,
                                                style = MaterialTheme.typography.bodyMedium,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.weight(1f),
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Icon(Icons.Rounded.ChevronRight, null, tint = iris.faint, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                        } else if (isSearching) {
                            if (searchQuery.isNotBlank() && loadedMap != null) {
                                IrisCard { Text("当前校区没有匹配的地点", Modifier.padding(14.dp), color = iris.body) }
                            }
                        } else if (!poiDockExpanded) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f).padding(end = 12.dp).heightIn(max = railSpace)
                                        .verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    nextSlot?.takeIf { selectedPoi == null }?.let { slot ->
                                        val ongoing = slot.startAtMs <= now
                                        LiquidPill(
                                            onClick = { showRoom(slot.room, onOpenSchedule) },
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(22.dp)
                                                        .clip(CircleShape)
                                                        .background(if (ongoing) iris.hueTeal.copy(alpha = 0.20f) else iris.irisTint),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        Icons.Outlined.LocationOn,
                                                        contentDescription = null,
                                                        tint = if (ongoing) iris.hueTeal else iris.iris,
                                                        modifier = Modifier.size(14.dp),
                                                    )
                                                }
                                                Column(Modifier.widthIn(max = 176.dp)) {
                                                    Text(
                                                        text = cleanCourseName(slot.name),
                                                        style = MaterialTheme.typography.labelMedium,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = iris.ink,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Text(
                                                        text = listOfNotNull(
                                                            if (ongoing) "上课中" else slot.timeText.substringBefore("–"),
                                                            slot.room.takeIf(String::isNotBlank),
                                                        ).joinToString(" · "),
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = iris.grey,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                        }
                                    }

                                    nextExam?.takeIf { selectedPoi == null }?.let { exam ->
                                        LiquidPill(onClick = { showRoom(exam.exam.room, onOpenExams) }) {
                                            Row(
                                                modifier = Modifier.padding(start = 8.dp, top = 6.dp, end = 8.dp, bottom = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(22.dp)
                                                        .clip(CircleShape)
                                                        .background(iris.hueRose.copy(alpha = 0.14f)),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        Icons.AutoMirrored.Outlined.EventNote,
                                                        contentDescription = null,
                                                        tint = iris.hueRose,
                                                        modifier = Modifier.size(13.dp),
                                                    )
                                                }
                                                Text(
                                                    text = exam.exam.courseName,
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = iris.ink,
                                                    fontWeight = FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f, fill = false),
                                                )
                                                Box(
                                                    modifier = Modifier
                                                        .clip(CircleShape)
                                                        .background(iris.hueRose)
                                                        .padding(horizontal = 7.dp, vertical = 2.dp),
                                                ) {
                                                    Text(
                                                        text = compactExamCountdown(exam.countdown(now)),
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = Color.White,
                                                        fontWeight = FontWeight.Bold,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                Column(
                                    modifier = Modifier.heightIn(max = railSpace).verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    LiquidCircleButton(
                                        onClick = onOpenNotices,
                                        size = 44.dp,
                                        contentDescription = "校园通知",
                                    ) {
                                        Icon(Icons.Outlined.Notifications, null, tint = iris.ink, modifier = Modifier.align(Alignment.Center).size(19.dp))
                                    }
                                    LiquidCircleButton(
                                        onClick = { if (canRefresh) onRefresh() else if (!signedIn) onLogin() },
                                        size = 44.dp,
                                        contentDescription = "刷新校园数据",
                                        modifier = if (refreshing) Modifier.alpha(0.55f) else Modifier,
                                    ) {
                                        Icon(Icons.Outlined.Refresh, null, tint = iris.ink, modifier = Modifier.align(Alignment.Center).size(19.dp))
                                    }
                                    LiquidCircleButton(
                                        onClick = {
                                            showPlace(null)
                                            val next = if (campusId == MapCampusId.KAIYUAN) MapCampusId.XIYUAN else MapCampusId.KAIYUAN
                                            changeCampus(next)
                                            onSelectCampus(next)
                                        },
                                        size = 44.dp,
                                        contentDescription = "切换校区",
                                    ) {
                                        Text(
                                            text = campusId.shortLabel,
                                            style = MaterialTheme.typography.labelSmall,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = iris.ink,
                                            modifier = Modifier.align(Alignment.Center),
                                        )
                                    }
                                    LiquidCircleButton(
                                        onClick = { triggerLocateUser() },
                                        size = 44.dp,
                                        contentDescription = "定位我在校园中的位置",
                                    ) {
                                        if (locating) CircularProgressIndicator(
                                            modifier = Modifier.align(Alignment.Center).size(19.dp), strokeWidth = 2.dp, color = iris.iris,
                                        ) else Icon(Icons.Outlined.LocationOn, null, tint = iris.ink, modifier = Modifier.align(Alignment.Center).size(19.dp))
                                    }
                                }
                            }
                        }
                    }

                    if (!searchExpanded) Column(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .padding(start = safeTopStartPad, end = safeTopEndPad, bottom = bottomPadding + 6.dp)
                            .graphicsLayer {
                                val p = PredictiveBackEasing.transform(poiBackProgress.value.coerceIn(0f, 1f))
                                if (p > 0.001f) {
                                    val s = 1f - p * 0.10f
                                    scaleX = s
                                    scaleY = s
                                    translationY = p * 20.dp.toPx()
                                    alpha = 1f - p * 0.28f
                                }
                            },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        PoiDetailPanel(
                            selected = selectedPoi,
                            onClose = { showPlace(null) },
                            onClassrooms = onOpenClassroomsForBuilding,
                            onSchedule = onOpenSchedule,
                            location = focusCoord,
                            maxHeight = panelLimit,
                            onHeight = { panelHeight = it },
                        )
                        if (selectedPoi == null) {
                            val activeCategory = expandedPoiCategory
                            val dockExpandProgress by animateFloatAsState(
                                targetValue = if (poiDockExpanded) 1f else 0f,
                                animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMediumLow),
                                label = "poiDockExpand",
                            )
                            val toggleRotation by animateFloatAsState(
                                targetValue = if (poiDockExpanded) 180f else 0f,
                                animationSpec = spring(dampingRatio = 0.74f, stiffness = Spring.StiffnessMedium),
                                label = "poiDockToggleRot",
                            )
                            // 底部同基线布局：^ 卡片居中贴底，快捷入口胶囊与展开列表靠右下角贴齐，视觉更稳重和谐
                            Box(modifier = Modifier.fillMaxWidth()) {
                                // 平板抽屉已展开时隐藏底部“卡片”胶囊，避免与左侧悬浮抽屉冗余重叠
                                if (!sheetOpen) Surface(
                                    onClick = { settleSheet(true) },
                                    shape = CircleShape,
                                    color = if (dark) Color(0xCC1E1E24) else Color(0xE8FFFFFF),
                                    contentColor = iris.ink,
                                    shadowElevation = 2.dp,
                                    border = androidx.compose.foundation.BorderStroke(
                                        0.5.dp,
                                        if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.06f),
                                    ),
                                    modifier = Modifier
                                        .align(Alignment.BottomCenter)
                                        .semantics { contentDescription = "上滑查看卡片" }
                                        .pointerInput(sheet) {
                                            val velocity = VelocityTracker()
                                            detectVerticalDragGestures(
                                                onDragStart = { velocity.resetTracking() },
                                                onVerticalDrag = { change, delta ->
                                                    velocity.addPosition(change.uptimeMillis, change.position)
                                                    change.consume()
                                                    sheet.drag(delta)
                                                },
                                                onDragEnd = { finishDrag(velocity.calculateVelocity().y) },
                                                onDragCancel = { settleSheet(sheetOpen) },
                                            )
                                        },
                                ) {
                                    Row(
                                        modifier = Modifier.height(44.dp).padding(horizontal = 18.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Icon(Icons.Rounded.KeyboardArrowUp, null, tint = iris.ink.copy(alpha = 0.78f), modifier = Modifier.size(16.dp))
                                        Text(
                                            text = "卡片",
                                            style = MaterialTheme.typography.labelMedium,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = iris.ink.copy(alpha = 0.88f),
                                        )
                                    }
                                }

                                Column(
                                    modifier = Modifier.align(Alignment.BottomEnd)
                                        .onSizeChanged { dockHeight = (it.height / density.density).roundToInt() },
                                    horizontalAlignment = Alignment.End,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    if (poiDockExpanded || dockExpandProgress > 0.01f) {
                                        AnimatedContent(
                                            targetState = activeCategory,
                                            transitionSpec = {
                                                (fadeIn(spring(stiffness = Spring.StiffnessMedium)) +
                                                    scaleIn(
                                                        initialScale = 0.92f,
                                                        transformOrigin = TransformOrigin(1f, 1f),
                                                        animationSpec = spring(dampingRatio = 0.80f, stiffness = Spring.StiffnessMedium),
                                                    )) togetherWith
                                                    (fadeOut(spring(stiffness = Spring.StiffnessMedium)) +
                                                        scaleOut(
                                                            targetScale = 0.92f,
                                                            transformOrigin = TransformOrigin(1f, 1f),
                                                            animationSpec = spring(dampingRatio = 0.85f, stiffness = Spring.StiffnessMedium),
                                                        )) using SizeTransform(clip = false)
                                            },
                                            contentAlignment = Alignment.BottomEnd,
                                            label = "poiCategorySwitch",
                                        ) { cat ->
                                            when (cat) {
                                                PoiDockCategory.EXPRESS -> {
                                                    Box(
                                                        modifier = Modifier.graphicsLayer {
                                                            clip = false
                                                            val p = dockExpandProgress.coerceIn(0f, 1f)
                                                            alpha = p
                                                            translationY = (1f - p) * 18.dp.toPx()
                                                            val s = 0.90f + 0.10f * p
                                                            scaleX = s
                                                            scaleY = s
                                                            transformOrigin = TransformOrigin(1f, 1f)
                                                        },
                                                    ) {
                                                        HomeExpandedPoiCapsule(
                                                            items = expressPois,
                                                            onBack = { expandedPoiCategory = null },
                                                            onSelect = ::showPlace,
                                                        )
                                                    }
                                                }
                                                PoiDockCategory.BATH -> {
                                                    Box(
                                                        modifier = Modifier.graphicsLayer {
                                                            clip = false
                                                            val p = dockExpandProgress.coerceIn(0f, 1f)
                                                            alpha = p
                                                            translationY = (1f - p) * 18.dp.toPx()
                                                            val s = 0.90f + 0.10f * p
                                                            scaleX = s
                                                            scaleY = s
                                                            transformOrigin = TransformOrigin(1f, 1f)
                                                        },
                                                    ) {
                                                        HomeExpandedPoiCapsule(
                                                            items = bathPois,
                                                            onBack = { expandedPoiCategory = null },
                                                            onSelect = ::showPlace,
                                                        )
                                                    }
                                                }
                                                PoiDockCategory.CHARGER -> {
                                                    Box(
                                                        modifier = Modifier.graphicsLayer {
                                                            clip = false
                                                            val p = dockExpandProgress.coerceIn(0f, 1f)
                                                            alpha = p
                                                            translationY = (1f - p) * 18.dp.toPx()
                                                            val s = 0.90f + 0.10f * p
                                                            scaleX = s
                                                            scaleY = s
                                                            transformOrigin = TransformOrigin(1f, 1f)
                                                        },
                                                    ) {
                                                        HomeExpandedPoiCapsule(
                                                            items = chargerAreaPois,
                                                            onBack = { expandedPoiCategory = null },
                                                            onSelect = ::showPlace,
                                                            moreLabel = "全部 ›",
                                                            onMore = {
                                                                expandedPoiCategory = null
                                                                onOpenChargers()
                                                            },
                                                        )
                                                    }
                                                }
                                                null -> {
                                                    // Bottom-to-top staggered spring pop-up (index 0 = bottommost nearest toggle)
                                                    @Composable
                                                    fun StaggeredPoiItem(
                                                        staggerFromBottom: Int,
                                                        content: @Composable () -> Unit,
                                                    ) {
                                                        val delayFrac = staggerFromBottom * 0.08f
                                                        val p = ((dockExpandProgress - delayFrac) / (1f - delayFrac).coerceAtLeast(0.2f))
                                                            .coerceIn(0f, 1f)
                                                        Box(
                                                            modifier = Modifier.graphicsLayer {
                                                                clip = false
                                                                alpha = p
                                                                translationY = (1f - p) * (16.dp.toPx() + staggerFromBottom * 6.dp.toPx())
                                                                val s = 0.84f + 0.16f * p
                                                                scaleX = s
                                                                scaleY = s
                                                                transformOrigin = TransformOrigin(1f, 0.85f)
                                                            },
                                                        ) {
                                                            content()
                                                        }
                                                    }

                                                    Column(
                                                        modifier = Modifier.heightIn(max = railSpace).verticalScroll(rememberScrollState()),
                                                        horizontalAlignment = Alignment.End,
                                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                                    ) {
                                                        StaggeredPoiItem(staggerFromBottom = 4) {
                                                            HomePoiCapsule(
                                                                label = "取件",
                                                                icon = Icons.Outlined.QrCode2,
                                                                accent = iris.hueApricot,
                                                                onClick = { fastCodeOpen = true },
                                                            )
                                                        }
                                                        if (expressPois.isNotEmpty()) {
                                                            StaggeredPoiItem(staggerFromBottom = 3) {
                                                                HomePoiCapsule(
                                                                    label = "快递",
                                                                    icon = Icons.Outlined.LocationOn,
                                                                    accent = iris.hueApricot,
                                                                    onClick = { expandedPoiCategory = PoiDockCategory.EXPRESS },
                                                                )
                                                            }
                                                        }
                                                        if (bathPois.isNotEmpty()) {
                                                            StaggeredPoiItem(staggerFromBottom = 2) {
                                                                HomePoiCapsule(
                                                                    label = "澡堂",
                                                                    icon = Icons.Outlined.WbSunny,
                                                                    accent = iris.hueBlue,
                                                                    onClick = { expandedPoiCategory = PoiDockCategory.BATH },
                                                                )
                                                            }
                                                        }
                                                        StaggeredPoiItem(staggerFromBottom = 1) {
                                                            HomePoiCapsule(
                                                                label = "空教室",
                                                                icon = Icons.Outlined.GridView,
                                                                accent = iris.hueBlue,
                                                                onClick = onOpenClassrooms,
                                                            )
                                                        }
                                                        StaggeredPoiItem(staggerFromBottom = 0) {
                                                            HomePoiCapsule(
                                                                label = "充电桩",
                                                                icon = Icons.Outlined.Bolt,
                                                                accent = iris.hueTeal,
                                                                onClick = {
                                                                    if (chargerAreaPois.isNotEmpty()) {
                                                                        expandedPoiCategory = PoiDockCategory.CHARGER
                                                                    } else {
                                                                        onOpenChargers()
                                                                    }
                                                                },
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    LiquidCircleButton(
                                        onClick = {
                                            if (poiDockExpanded) expandedPoiCategory = null
                                            poiDockExpanded = !poiDockExpanded
                                        },
                                        size = 44.dp,
                                        contentDescription = if (poiDockExpanded) "收起地图快捷入口" else "展开地图快捷入口",
                                    ) {
                                        Icon(
                                            imageVector = if (poiDockExpanded) Icons.Outlined.Close else Icons.Rounded.KeyboardArrowUp,
                                            contentDescription = null,
                                            tint = iris.ink,
                                            modifier = Modifier
                                                .align(Alignment.Center)
                                                .size(20.dp)
                                                .graphicsLayer { rotationZ = if (poiDockExpanded) 0f else toggleRotation },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        val tabletPanel = adaptive.isTablet
        if (!tabletPanel && showSheet) {
            Box(Modifier.fillMaxSize().drawBehind {
                drawRect(Color.Black, alpha = 0.24f * coveredFraction())
            })
        }
        val railOnRight = adaptive.sideRailPosition == SideRailPosition.RIGHT
        val drawerStartPad by animateDpAsState(
            targetValue = if (tabletPanel && !railOnRight) adaptive.contentStartInset.coerceAtLeast(12.dp) else 0.dp,
            animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
            label = "tabletDrawerStartPad",
        )
        val drawerEndPad by animateDpAsState(
            targetValue = if (tabletPanel && railOnRight) adaptive.contentEndInset.coerceAtLeast(12.dp) else 0.dp,
            animationSpec = spring(dampingRatio = 1f, stiffness = 420f),
            label = "tabletDrawerEndPad",
        )

        AnimatedVisibility(
            visible = if (tabletPanel) sheetOpen else (sheetOpen || showSheet),
            enter = if (tabletPanel) {
                fadeIn(spring(stiffness = Spring.StiffnessMedium)) +
                    slideInHorizontally(spring(dampingRatio = 0.84f, stiffness = 420f)) { w -> if (railOnRight) w / 4 else -w / 4 } +
                    scaleIn(initialScale = 0.96f, animationSpec = SleepDownMotionSpecs.spatialSpring)
            } else {
                fadeIn(spring(stiffness = Spring.StiffnessHigh))
            },
            exit = if (tabletPanel) {
                fadeOut(spring(stiffness = Spring.StiffnessMedium)) +
                    slideOutHorizontally(spring(dampingRatio = 0.84f, stiffness = 420f)) { w -> if (railOnRight) w / 4 else -w / 4 } +
                    scaleOut(targetScale = 0.96f, animationSpec = SleepDownMotionSpecs.spatialSpring)
            } else {
                fadeOut(spring(stiffness = Spring.StiffnessHigh))
            },
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(Modifier.fillMaxSize()) {
            val sheetShape = if (tabletPanel) {
                RoundedCornerShape(28.dp)
            } else {
                RoundedCornerShape(topStart = IrisDimens.RadiusSheet, topEnd = IrisDimens.RadiusSheet)
            }
            val panelModifier = if (tabletPanel) {
                Modifier
                    .align(if (railOnRight) Alignment.CenterEnd else Alignment.CenterStart)
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .padding(
                        start = drawerStartPad.coerceAtLeast(0.dp),
                        end = drawerEndPad.coerceAtLeast(0.dp),
                        top = 10.dp,
                        bottom = 10.dp,
                    )
                    .width(396.dp)
                    .fillMaxHeight()
                    .graphicsLayer {
                        val p = PredictiveBackEasing.transform(sheetBackProgress.value.coerceIn(0f, 1f))
                        if (p > 0.001f) {
                            val s = 1f - p * 0.08f
                            scaleX = s
                            scaleY = s
                            translationX = (if (railOnRight) 1f else -1f) * p * 36.dp.toPx()
                            alpha = 1f - p * 0.2f
                        }
                    }
            } else {
                Modifier
                    .fillMaxSize()
                    .offset {
                        val p = PredictiveBackEasing.transform(sheetBackProgress.value.coerceIn(0f, 1f))
                        IntOffset(0, drawerPreviewOffset(sheet.offset, totalHeightPx, p).coerceAtLeast(0f).roundToInt())
                    }
                    .graphicsLayer {
                        val stretchPx = -sheet.offset.coerceAtMost(0f)
                        scaleY = 1f + stretchPx / size.height.coerceAtLeast(1f)
                        transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)
                    }
            }
            Surface(
                modifier = panelModifier
                    .shadow(
                        elevation = if (tabletPanel) 14.dp else 5.dp,
                        shape = sheetShape,
                        clip = false,
                        ambientColor = if (dark) Color.Black.copy(alpha = 0.55f) else Color(0xFF5A3E8C).copy(alpha = 0.16f),
                    ),
                shape = sheetShape,
                color = iris.ground,
                contentColor = iris.ink,
            ) {
                Column(
                    Modifier
                        .fillMaxSize()
                        .then(if (tabletPanel) Modifier else Modifier.statusBarsPadding())
                        .nestedScroll(drawerPullDownConnection),
                ) {
                    // Drag handle to pull down back to 3D map (supports both tap and velocity drag)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                        .semantics { contentDescription = "收起卡片" }
                        .pointerInput(sheet) {
                                val velocityTracker = VelocityTracker()
                                detectVerticalDragGestures(
                                    onDragStart = { velocityTracker.resetTracking() },
                                    onVerticalDrag = { change, dragAmount ->
                                        velocityTracker.addPosition(change.uptimeMillis, change.position)
                                        change.consume()
                                    sheet.drag(dragAmount)
                                    },
                                    onDragEnd = {
                                    finishDrag(velocityTracker.calculateVelocity().y)
                                    },
                                    onDragCancel = {
                                        settleSheet(open = sheetOpen)
                                    },
                                )
                            }
                            .clickable { settleSheet(open = false) }
                        .padding(top = 12.dp, bottom = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(width = 38.dp, height = 4.dp)
                                .clip(CircleShape)
                                .background(iris.faint.copy(alpha = 0.7f)),
                        )
                    }

                    drawerState.SaveableStateProvider("home-drawer") {
                        HomeDrawerContent(
                            data = data,
                            chaoxingSummary = chaoxingSummary,
                            chargerSnapshot = chargerSnapshot,
                            today = today,
                            now = now,
                            week = week,
                            signedIn = signedIn,
                            busy = busy,
                            refreshing = refreshing,
                            canRefresh = canRefresh,
                            todayClasses = todayClasses,
                            nextSlot = nextSlot,
                            nextExam = nextExam,
                            powerTab = powerTab,
                            onPowerTabChange = { powerTab = it },
                            bottomPadding = bottomPadding,
                            onCloseSheet = { settleSheet(false) },
                            onRefresh = onRefresh,
                            onLogin = onLogin,
                            onOpenSchedule = onOpenSchedule,
                            onOpenExams = onOpenExams,
                            onOpenFitness = onOpenFitness,
                            onOpenFood = onOpenFood,
                            onOpenParcels = onOpenParcels,
                            onOpenUjing = onOpenUjing,
                            onOpenMentors = onOpenMentors,
                            onOpenAssistant = onOpenAssistant,
                            onOpenNotices = onOpenNotices,
                            onOpenElectricity = onOpenElectricity,
                            onOpenClassrooms = onOpenClassrooms,
                            onOpenClassroomsForBuilding = onOpenClassroomsForBuilding,
                            onOpenChargers = onOpenChargers,
                            onOpenChaoxing = onOpenChaoxing,
                            onOpenGrades = onOpenGrades,
                            onOpenElectives = onOpenElectives,
                            onOpenEvaluation = onOpenEvaluation,
                            onOpenHekehui = onOpenHekehui,
                            onOpenGuide = onOpenGuide,
                            onOpenFocus = onOpenFocus,
                            onOpenQuickCode = { fastCodeOpen = true },
                            campusShortLabel = campusId.shortLabel,
                            loadSchoolServices = true,
                        )
                    }
                }
            }
            }
        }

        if (fastCodeOpen) {
            FastCodeDialog(onDismiss = { fastCodeOpen = false })
        }
    }
}

@Composable
private fun HomeExpandedPoiCapsule(
    items: List<CampusBuildingPoi>,
    onBack: () -> Unit,
    onSelect: (CampusBuildingPoi) -> Unit,
    moreLabel: String? = null,
    onMore: (() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    LiquidPill(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            LiquidCircleButton(
                onClick = onBack,
                size = 32.dp,
                contentDescription = "返回",
            ) {
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, null, Modifier.align(Alignment.Center), tint = iris.ink)
            }
            Row(
                modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                items.forEach { item ->
                    LiquidChip(
                        text = item.name.replace("快递点", "").replace("充电桩区", ""),
                        selected = false,
                        onClick = { onSelect(item) },
                    )
                }
                if (moreLabel != null && onMore != null) {
                    LiquidChip(
                        text = moreLabel,
                        selected = false,
                        onClick = onMore,
                        accentColor = iris.iris,
                    )
                }
            }
        }
    }
}

private val spacesPattern = Regex("""\s+""")
private val htmlTagPattern = Regex("<[^>]+>")
internal fun stripHtmlTags(raw: String): String = raw.replace(htmlTagPattern, " ").replace(spacesPattern, " ").trim()

@Composable
private fun HomePoiCapsule(
    label: String,
    icon: ImageVector,
    accent: Color,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    LiquidPill(onClick = onClick) {
        Row(
            modifier = Modifier.padding(start = 8.dp, top = 7.dp, end = 12.dp, bottom = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(13.dp))
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
            )
        }
    }
}

