package cn.edu.haust.campusassistant.feature.map

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidExpandableSearchBar
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.scraper.campusmap.CampusBuildingPoi
import cn.edu.haust.scraper.campusmap.CampusMapCatalog
import cn.edu.haust.scraper.campusmap.MapCampusId
import java.io.ByteArrayInputStream
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

private const val MAP_WEB_HOST = "kxm-map.local"
private const val MAP_WEB_ENTRY_URL = "https://$MAP_WEB_HOST/index.html"
private const val MAP_WEB_ASSET_ROOT = "map-web"

internal enum class MapCameraMode(val label: String, val tilt: Double, val bearing: Double) {
    TILT_25D("2.5D", 28.0, 0.0),
    TILT_3D("3D", 56.0, -14.0),
    FLAT_2D("2D", 0.0, 0.0),
}

private fun viewModeFromTilt(tilt: Double): String = when {
    tilt >= 45.0 -> "3d"
    tilt >= 15.0 -> "2.5d"
    else -> "2d"
}

private fun campusIdToJs(campusId: MapCampusId): String = when (campusId) {
    MapCampusId.KAIYUAN -> "kaiyuan"
    MapCampusId.XIYUAN -> "xiyuan"
}

internal fun buildMapBridgeStateJson(
    campusId: MapCampusId,
    viewTilt: Double,
    dark: Boolean,
    focusPoi: CampusBuildingPoi?,
    focusCoord: Pair<Double, Double>?,
    focusCoordSeq: Int,
    resetSeq: Int,
    viewport: MapViewport,
    paused: Boolean,
): String {
    return JSONObject().apply {
        put("campusId", campusIdToJs(campusId))
        put("viewMode", viewModeFromTilt(viewTilt))
        put("dark", dark)
        put("focusPoiId", focusPoi?.id ?: JSONObject.NULL)
        if (focusPoi != null) {
            put(
                "focusPoi",
                JSONObject().apply {
                    put("id", focusPoi.id)
                    put("name", focusPoi.name)
                    put("category", focusPoi.category)
                    put("height", focusPoi.height)
                    put("lng", focusPoi.lng)
                    put("lat", focusPoi.lat)
                    put("desc", focusPoi.desc)
                    put("badge", focusPoi.badge)
                },
            )
        } else {
            put("focusPoi", JSONObject.NULL)
        }
        if (focusCoord != null) {
            // Kotlin focusCoord is (lat, lng); MapLibre expects [lng, lat]
            put("focusCoord", JSONArray().put(focusCoord.second).put(focusCoord.first))
        } else {
            put("focusCoord", JSONObject.NULL)
        }
        put("focusCoordSeq", focusCoordSeq)
        put("resetSeq", resetSeq)
        put("topPaddingPx", viewport.top)
        put("bottomPaddingPx", viewport.bottom)
        put("rightPaddingPx", viewport.right)
        put("heading", viewport.heading?.takeIf { it.isFinite() } ?: JSONObject.NULL)
        put("focusSeq", viewport.focusSeq)
        put("labelTop", viewport.labelTop)
        put("labelBottom", viewport.labelBottom)
        put("paused", paused)
    }.toString()
}

private fun mimeTypeAndEncodingForPath(relPath: String): Pair<String, String?> {
    val ext = relPath.substringAfterLast('.', "").lowercase()
    return when (ext) {
        "html", "htm" -> "text/html" to "utf-8"
        "js", "mjs" -> "application/javascript" to "utf-8"
        "css" -> "text/css" to "utf-8"
        "json" -> "application/json" to "utf-8"
        "glb" -> "model/gltf-binary" to null
        "png" -> "image/png" to null
        "svg" -> "image/svg+xml" to "utf-8"
        "wasm" -> "application/wasm" to null
        else -> "application/octet-stream" to null
    }
}

private fun offlineErrorResponse(statusCode: Int, reason: String): WebResourceResponse =
    WebResourceResponse(
        "text/plain",
        "utf-8",
        statusCode,
        reason,
        mapOf("Access-Control-Allow-Origin" to "*"),
        ByteArrayInputStream(ByteArray(0)),
    )

private class OfflineMapAssetWebViewClient(
    private val appContext: Context,
) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        val uri = request?.url ?: return true
        return !(uri.scheme == "https" && uri.host == MAP_WEB_HOST)
    }

    override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse {
        val uri = request?.url ?: return offlineErrorResponse(403, "Offline Blocked")
        if (uri.scheme != "https" || uri.host != MAP_WEB_HOST) {
            return offlineErrorResponse(403, "Offline Blocked")
        }
        val relPath = (uri.path ?: "/").trimStart('/').ifEmpty { "index.html" }
        if (relPath.contains("..")) {
            return offlineErrorResponse(403, "Invalid Path")
        }
        return runCatching {
            val asset = when (relPath) {
                MapCampusId.KAIYUAN.assetFile, MapCampusId.XIYUAN.assetFile -> relPath
                else -> "$MAP_WEB_ASSET_ROOT/$relPath"
            }
            val stream = appContext.assets.open(asset)
            val (mimeType, encoding) = mimeTypeAndEncodingForPath(relPath)
            WebResourceResponse(
                mimeType,
                encoding,
                200,
                "OK",
                mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Cache-Control" to "public, max-age=31536000, immutable",
                ),
                stream,
            )
        }.getOrElse {
            offlineErrorResponse(404, "Not Found")
        }
    }
}

private class AndroidMapJsBridge(
    private val mainHandler: Handler,
    private val onReadyCallback: () -> Unit,
    private val onMapLoadedCallback: () -> Unit,
    private val onSelectPoiJson: (String) -> Unit,
    private val onTapEmptyCallback: () -> Unit,
) {
    @Volatile private var released = false

    fun release() {
        released = true
        mainHandler.removeCallbacksAndMessages(null)
    }

    private fun dispatch(action: () -> Unit) {
        if (!released) mainHandler.post { if (!released) action() }
    }

    @JavascriptInterface
    fun onMapLoaded() = dispatch(onMapLoadedCallback)

    @JavascriptInterface
    fun extraPlaces(campus: String): String {
        val extras = when (campus) {
            "kaiyuan" -> CampusMapCatalog.kaiyuanExtraPois
            "xiyuan" -> CampusMapCatalog.xiyuanExtraPois
            else -> emptyList()
        }
        val result = JSONArray()
        extras.forEach { poi ->
            result.put(JSONObject().apply {
                put("id", poi.id)
                put("name", poi.name)
                put("height", poi.height)
                put("category", poi.category)
                put("isPoi", true)
                put("center", JSONArray().put(poi.lng).put(poi.lat))
            })
        }
        return result.toString()
    }

    @JavascriptInterface
    fun onReady() {
        dispatch { onReadyCallback() }
    }

    @JavascriptInterface
    fun onSelectPoi(jsonString: String) {
        dispatch { onSelectPoiJson(jsonString) }
    }

    @JavascriptInterface
    fun onTapEmpty() {
        dispatch { onTapEmptyCallback() }
    }
}

/** One offline MapLibre scene. Native controls never capture the WebGL surface as a backdrop. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun Campus3DMapView(
    repository: CampusMapRepository,
    campusId: MapCampusId,
    viewTilt: Double = 28.0,
    viewBearing: Double = 0.0,
    resetSeq: Int = 0,
    focusPoi: CampusBuildingPoi? = null,
    focusCoord: Pair<Double, Double>? = null,
    focusCoordSeq: Int = 0,
    paused: Boolean = false,
    modifier: Modifier = Modifier,
    onLoaded: (LoadedCampusGeoData) -> Unit = {},
    onSelectPoi: (CampusBuildingPoi) -> Unit = {},
    onTapEmpty: () -> Unit = {},
    onSelectPoiAt: ((CampusBuildingPoi, Offset?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val isDark = LocalIsDarkTheme.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }

    var loaded by remember { mutableStateOf<LoadedCampusGeoData?>(null) }
    var webReady by remember { mutableStateOf(false) }
    var mapLoaded by remember { mutableStateOf(false) }
    val viewport = LocalMapViewport.current
    val latestOnLoaded by rememberUpdatedState(onLoaded)

    val latestLoaded by rememberUpdatedState(loaded)
    val latestCampusId by rememberUpdatedState(campusId)
    val latestOnSelectPoi by rememberUpdatedState(onSelectPoi)
    val latestOnSelectPoiAt by rememberUpdatedState(onSelectPoiAt)
    val latestOnTapEmpty by rememberUpdatedState(onTapEmpty)
    val latestPaused by rememberUpdatedState(paused)

    LaunchedEffect(campusId, repository) {
        loaded = null
        val data = repository.loadCampus(campusId)
        loaded = data
        latestOnLoaded(data)
    }

    val bridgeStateJson = remember(campusId, viewTilt, viewBearing, isDark, focusPoi, focusCoord, focusCoordSeq, resetSeq, viewport, paused) {
        buildMapBridgeStateJson(
            campusId = campusId,
            viewTilt = viewTilt,
            dark = isDark,
            focusPoi = focusPoi,
            focusCoord = focusCoord,
            focusCoordSeq = focusCoordSeq,
            resetSeq = resetSeq,
            viewport = viewport,
            paused = paused,
        )
    }

    val bridge = remember {
        AndroidMapJsBridge(
            mainHandler = mainHandler,
            onReadyCallback = { webReady = true },
            onMapLoadedCallback = { mapLoaded = true },
            onSelectPoiJson = select@{ raw ->
                if (latestPaused) return@select
                val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return@select
                if (obj.optString("campusId") != latestCampusId.id) return@select
                val id = obj.optString("id")
                val poi = latestLoaded?.takeIf { it.campusId == latestCampusId }
                    ?.pois?.firstOrNull { it.id == id } ?: return@select
                val x = obj.optDouble("touchX")
                val y = obj.optDouble("touchY")
                val touch = if (x in 0.0..1.0 && y in 0.0..1.0) Offset(x.toFloat(), y.toFloat()) else null
                val handler = latestOnSelectPoiAt
                if (handler != null) handler(poi, touch) else latestOnSelectPoi(poi)
            },
            onTapEmptyCallback = { if (!latestPaused) latestOnTapEmpty() },
        )
    }
    val webView = remember {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            setBackgroundColor(AndroidColor.parseColor(if (isDark) "#101C2A" else "#F0EEE8"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
            }
            webChromeClient = WebChromeClient()
            webViewClient = OfflineMapAssetWebViewClient(context.applicationContext)
            addJavascriptInterface(bridge, "AndroidMapBridge")
            loadUrl(if (isDark) "$MAP_WEB_ENTRY_URL?night" else MAP_WEB_ENTRY_URL)
        }
    }

    LaunchedEffect(webReady, bridgeStateJson) {
        if (!webReady) return@LaunchedEffect
        val quoted = JSONObject.quote(bridgeStateJson)
        webView.evaluateJavascript("window.__kxmMap && window.__kxmMap.updateState($quoted);", null)
    }

    DisposableEffect(lifecycleOwner, webView, paused) {
        fun syncVisibility() {
            if (!paused && lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                webView.onResume()
            } else {
                webView.onPause()
            }
        }
        val observer = LifecycleEventObserver { _, _ -> syncVisibility() }
        lifecycleOwner.lifecycle.addObserver(observer)
        syncVisibility()
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Box(modifier) {
        AndroidView(
            factory = { webView },
            modifier = Modifier.fillMaxSize(),
            onRelease = { view ->
                bridge.release()
                view.removeJavascriptInterface("AndroidMapBridge")
                view.stopLoading()
                view.destroy()
            },
        )
        if (!mapLoaded) {
            CircularProgressIndicator(
                modifier = Modifier.align(Alignment.Center),
                color = IrisKeepsake.palette.iris,
            )
        }
    }
}

@Composable
fun CampusMapScreen(
    repository: CampusMapRepository,
    onSelectCampus: (MapCampusId) -> Unit = {},
    initialCampusHint: String? = null,
    initialBuildingHint: String? = null,
    onBack: () -> Unit,
    onOpenClassroomsForBuilding: (campus: String, building: String) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val density = LocalDensity.current
    val focusManager = LocalFocusManager.current
    var searchExpanded by rememberSaveable { mutableStateOf(false) }
    var panelHeight by remember { mutableIntStateOf(0) }
    var headerHeight by remember { mutableIntStateOf(104) }
    var focusSeq by remember { mutableIntStateOf(0) }
    var campusId by rememberSaveable(initialCampusHint) {
        mutableStateOf(
            if (initialCampusHint?.contains("西苑") == true) MapCampusId.XIYUAN else MapCampusId.KAIYUAN,
        )
    }
    var loaded by remember { mutableStateOf<LoadedCampusGeoData?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedPoi by remember { mutableStateOf<CampusBuildingPoi?>(null) }
    var cameraMode by rememberSaveable { mutableStateOf(MapCameraMode.TILT_25D) }
    var resetSequence by remember { mutableIntStateOf(0) }
    var initialBuildingPending by remember(initialBuildingHint) { mutableStateOf(!initialBuildingHint.isNullOrBlank()) }

    var poiOrigin by remember { mutableStateOf<Offset?>(null) }
    fun select(poi: CampusBuildingPoi?, origin: Offset? = null) {
        if (poi != null) poiOrigin = origin
        selectedPoi = poi
        searchQuery = ""
        searchExpanded = false
        focusManager.clearFocus()
        focusSeq++
    }
    val poiBackScope = rememberCoroutineScope()
    val poiBackProgress = remember { Animatable(0f) }
    PredictiveBackHandler(enabled = selectedPoi != null && !searchExpanded) { progressFlow ->
        try {
            progressFlow.collect { event ->
                poiBackProgress.snapTo(event.progress.coerceIn(0f, 1f))
            }
            select(null)
            poiBackScope.launch { poiBackProgress.snapTo(0f) }
        } catch (_: CancellationException) {
            poiBackScope.launch {
                poiBackProgress.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 560f))
            }
        }
    }
    val searchMatches = remember(loaded, searchQuery, campusId) {
        val pois = loaded?.pois.orEmpty()
        val q = searchQuery.trim()
        if (q.isEmpty()) return@remember emptyList()
        pois.filter { it.campusId == campusId && (it.name.contains(q, ignoreCase = true) || it.desc.contains(q, ignoreCase = true)) }
            .take(15)
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val insets = WindowInsets.navigationBars.getBottom(density) / density.density
        val bottom = if (selectedPoi == null) insets else insets + panelHeight + 14
        val viewport = MapViewport(headerHeight, bottom.roundToInt(), if (selectedPoi == null) 66 else 8, focusSeq = focusSeq)
        CompositionLocalProvider(LocalMapViewport provides viewport) {
            Campus3DMapView(
                repository = repository,
                campusId = campusId,
                viewTilt = cameraMode.tilt,
                viewBearing = cameraMode.bearing,
                resetSeq = resetSequence,
                focusPoi = selectedPoi,
                modifier = Modifier.fillMaxSize(),
                onLoaded = { data ->
                    loaded = data
                    if (initialBuildingPending && !initialBuildingHint.isNullOrBlank()) {
                        initialBuildingPending = false
                        selectedPoi = resolveMapHint(initialBuildingHint, data.pois)
                        if (selectedPoi == null) {
                            searchQuery = roomBuilding(initialBuildingHint)
                            searchExpanded = true
                        }
                    }
                },
                onSelectPoiAt = ::select,
                onTapEmpty = { select(null) },
            )
        }

        CompositionLocalProvider(LocalLiquidBackdrop provides null) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .onSizeChanged { headerHeight = (it.height / density.density).roundToInt() }
                    .statusBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    LiquidCircleButton(onClick = onBack, contentDescription = "返回") {
                        Icon(
                            Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = null,
                            modifier = Modifier.align(Alignment.Center).size(19.dp),
                        )
                    }
                    Text(
                        "校园地图",
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = IrisKeepsake.palette.ink,
                    )
                    MapCampusId.entries.forEach { item ->
                        LiquidChip(
                            text = item.shortLabel,
                            selected = campusId == item,
                            onClick = {
                                if (campusId != item) {
                                    select(null)
                                    loaded = null
                                    campusId = item
                                    onSelectCampus(item)
                                }
                            },
                        )
                    }
                }

                LiquidExpandableSearchBar(
                    query = searchQuery,
                    onQueryChange = { searchQuery = it },
                    placeholder = "搜索教学楼、图书馆、食堂、浴池…",
                    expanded = searchExpanded,
                    onExpandedChange = { expanded ->
                        searchExpanded = expanded
                        if (!expanded) searchQuery = "" else selectedPoi = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                )

                androidx.compose.animation.AnimatedVisibility(
                    visible = searchExpanded && searchQuery.isNotBlank() && (searchMatches.isNotEmpty() || loaded != null),
                    enter = androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(200)) +
                        androidx.compose.animation.expandVertically(androidx.compose.animation.core.tween(220)),
                    exit = androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(160)) +
                        androidx.compose.animation.shrinkVertically(androidx.compose.animation.core.tween(180)),
                ) {
                    if (searchMatches.isNotEmpty()) {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(searchMatches, key = { it.id }, contentType = { "place" }) { poi ->
                                LiquidChip(
                                    text = poi.name,
                                    selected = selectedPoi?.id == poi.id,
                                    onClick = { select(poi) },
                                )
                            }
                        }
                    } else if (loaded != null) {
                        IrisCard { Text("当前校区没有匹配的地点", Modifier.padding(12.dp), color = iris.body) }
                    }
                }
            }
            if (!searchExpanded && selectedPoi == null) Column(
                modifier = Modifier.align(Alignment.CenterEnd).padding(end = 14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                LiquidCircleButton(onClick = {
                    val modes = MapCameraMode.entries
                    cameraMode = modes[(cameraMode.ordinal + 1) % modes.size]
                }, size = 42.dp, contentDescription = "当前 ${cameraMode.label}，切换地图视角") {
                    Text(cameraMode.label, Modifier.align(Alignment.Center), style = MaterialTheme.typography.labelMedium)
                }
                LiquidCircleButton(onClick = {
                    selectedPoi = null
                    resetSequence++
                }, size = 42.dp, contentDescription = "回到校区中心") {
                    Icon(Icons.Outlined.MyLocation, null, Modifier.align(Alignment.Center).size(19.dp), tint = iris.ink)
                }
            }

            PoiDetailPanel(
                selected = selectedPoi,
                onClose = { select(null) },
                onClassrooms = onOpenClassroomsForBuilding,
                maxHeight = maxHeight * 0.5f,
                onHeight = { panelHeight = it },
                origin = poiOrigin,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(14.dp)
                    .graphicsLayer {
                        val p = poiBackProgress.value.coerceIn(0f, 1f)
                        if (p > 0.001f) {
                            val s = 1f - p * 0.10f
                            scaleX = s
                            scaleY = s
                            translationY = p * 20.dp.toPx()
                            alpha = 1f - p * 0.28f
                        }
                    },
            )
        }
    }
}

fun openWalkingNavigation(context: Context, poi: CampusBuildingPoi, preferBaidu: Boolean) {
    val encodedName = Uri.encode(poi.name)
    val uriString = if (preferBaidu) {
        "baidumap://map/direction?destination=name:$encodedName|latlng:${poi.lat},${poi.lng}&mode=walking&coord_type=wgs84&src=cn.edu.haust.campusassistant"
    } else {
        "amapuri://route/plan/?dlat=${poi.lat}&dlon=${poi.lng}&dname=$encodedName&dev=1&t=2"
    }
    val fallbackWeb = "https://uri.amap.com/navigation?to=${poi.lng},${poi.lat},$encodedName&mode=walk&coordinate=wgs84"
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriString)).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    val fallback = Intent(Intent.ACTION_VIEW, Uri.parse(fallbackWeb)).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(intent) }
        .onFailure { runCatching { context.startActivity(fallback) } }
}
