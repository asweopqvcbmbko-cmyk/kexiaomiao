package cn.edu.haust.campusassistant.feature.chargers

import cn.edu.haust.campusassistant.core.designsystem.WinterCampusChip
import cn.edu.haust.campusassistant.core.designsystem.WinterCircleIconButton
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.MorphingFavoriteIcon
import cn.edu.haust.campusassistant.core.designsystem.MotionDurations
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatusBar
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatus
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackBus
import cn.edu.haust.campusassistant.feature.assistant.KxmCatFeedbackEvent
import cn.edu.haust.campusassistant.feature.assistant.KxmCatReaction
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.draw.drawBehind
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.animateColorAsState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.rememberUpdatedState
import cn.edu.haust.campusassistant.core.designsystem.LocalDetailMotion
import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.os.Looper
import android.util.LruCache
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.imeNestedScroll
import cn.edu.haust.campusassistant.core.designsystem.MiuixNavSpecs
import cn.edu.haust.campusassistant.core.designsystem.SharedDetailLayout
import cn.edu.haust.campusassistant.core.designsystem.RollingCounterText
import cn.edu.haust.campusassistant.core.designsystem.bouncyPress
import cn.edu.haust.campusassistant.core.designsystem.sharedDetailBounds
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.SnackbarHostState
import cn.edu.haust.campusassistant.core.designsystem.rememberFavoriteToggleWithUndo
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.MotionImage
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import cn.edu.haust.campusassistant.core.designsystem.MotionImageViewer
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.WinterCatHeroBanner
import cn.edu.haust.campusassistant.core.designsystem.WinterCatScene
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.data.ChargeAdStage
import cn.edu.haust.campusassistant.data.ChargeTrackEventName
import cn.edu.haust.campusassistant.data.ChargerAnnouncement
import cn.edu.haust.campusassistant.feature.profile.ContributorSupportHeaderPill
import cn.edu.haust.campusassistant.feature.profile.SponsorRecipient
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.chargers.ChargerConnector
import cn.edu.haust.scraper.chargers.ChargerCore
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.chargers.ChargerSortMode
import cn.edu.haust.scraper.chargers.ChargerStationItem
import com.itos.coui.shape.CouiShape
import java.net.HttpURLConnection
import java.net.URL
import java.text.Normalizer
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

private enum class ChargerCampus(val label: String, val mapCampus: MapCampusId?) {
    KAIYUAN("开元校区", MapCampusId.KAIYUAN),
    XIYUAN("西苑校区", MapCampusId.XIYUAN),
    ALL("全校", null),
}

private val westCampusName = Regex("西苑|南院|北院|北苑|南苑")
private val eastCampusName = Regex("开元|嘉园|菁园|乾园|乾元|德园|公教|博园|致远|农医|小北门|工科[1-6一二三四五六]|文科[1-6一二三四五六]")
private val campusWhitespace = Regex("\\s+")

internal fun ChargerSiteRow.campus(): MapCampusId = classifyChargerCampus(rawName, name, lat)

internal fun classifyChargerCampus(rawName: String, name: String, lat: Double?): MapCampusId {
    val station = Normalizer.normalize(rawName.ifBlank { name }, Normalizer.Form.NFKC)
        .replace(campusWhitespace, "")
    return when {
        westCampusName.containsMatchIn(station) -> MapCampusId.XIYUAN
        eastCampusName.containsMatchIn(station) -> MapCampusId.KAIYUAN
        lat?.let { it.isFinite() && it > 34.64 } == true -> MapCampusId.XIYUAN
        else -> MapCampusId.KAIYUAN
    }
}

private fun bestLastKnownChargerLocation(lm: LocationManager): Location? {
    val candidates = buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
        add(LocationManager.PASSIVE_PROVIDER)
    }.distinct()
    val nowMs = System.currentTimeMillis()
    return candidates.mapNotNull { provider ->
        runCatching {
            @Suppress("MissingPermission")
            lm.getLastKnownLocation(provider)
        }.getOrNull()
    }.filter { ChargerCore.validCoordinates(it.latitude, it.longitude) }
        .minByOrNull { loc ->
            val ageSec = ((nowMs - loc.time).coerceAtLeast(0L)) / 1000.0
            val accuracy = if (loc.hasAccuracy() && loc.accuracy > 0f) loc.accuracy.toDouble() else 100.0
            accuracy + ageSec * 0.5
        }
}

private fun pickMoreAccurateLocation(current: Location?, candidate: Location): Location {
    if (current == null) return candidate
    val curAcc = if (current.hasAccuracy() && current.accuracy > 0f) current.accuracy else Float.MAX_VALUE
    val nextAcc = if (candidate.hasAccuracy() && candidate.accuracy > 0f) candidate.accuracy else Float.MAX_VALUE
    return if (nextAcc < curAcc || (nextAcc == curAcc && candidate.time > current.time)) candidate else current
}

@Suppress("MissingPermission")
private suspend fun requestChargerLocation(context: Context, forceFresh: Boolean): Location? {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
    val fallback = bestLastKnownChargerLocation(lm)
    if (!forceFresh && fallback != null) {
        val ageMs = (System.currentTimeMillis() - fallback.time).coerceAtLeast(0L)
        if (ageMs <= 20_000L && (!fallback.hasAccuracy() || fallback.accuracy <= 60f)) {
            return fallback
        }
    }
    val allProviders = runCatching { lm.allProviders.toSet() }.getOrDefault(emptySet())
    val providers = buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
    }.filter { p ->
        p in allProviders && runCatching { lm.isProviderEnabled(p) }.getOrDefault(false)
    }.distinct()
    if (providers.isEmpty()) return fallback

    val fresh = withTimeoutOrNull(5_000L) {
        suspendCancellableCoroutine<Location?> { cont ->
            val resumed = AtomicBoolean(false)
            val remaining = AtomicInteger(providers.size)
            val lock = Any()
            var bestFresh: Location? = null
            val executor = ContextCompat.getMainExecutor(context)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val signals = providers.map { CancellationSignal() }
                fun finish(result: Location?) {
                    if (resumed.compareAndSet(false, true)) {
                        signals.forEach { runCatching { it.cancel() } }
                        if (cont.isActive) cont.resume(result)
                    }
                }
                cont.invokeOnCancellation {
                    signals.forEach { runCatching { it.cancel() } }
                }
                providers.forEachIndexed { index, provider ->
                    runCatching {
                        lm.getCurrentLocation(provider, signals[index], executor) { loc ->
                            val valid = loc?.takeIf { ChargerCore.validCoordinates(it.latitude, it.longitude) }
                            val chosen = synchronized(lock) {
                                if (valid != null) bestFresh = pickMoreAccurateLocation(bestFresh, valid)
                                bestFresh
                            }
                            if (valid != null && valid.hasAccuracy() && valid.accuracy <= 50f) {
                                finish(chosen)
                            } else if (remaining.decrementAndGet() == 0) {
                                finish(chosen)
                            }
                        }
                    }.onFailure {
                        if (remaining.decrementAndGet() == 0) {
                            val chosen = synchronized(lock) { bestFresh }
                            finish(chosen)
                        }
                    }
                }
            } else {
                val listeners = mutableListOf<LocationListener>()
                fun cleanup() {
                    listeners.forEach { listener -> runCatching { lm.removeUpdates(listener) } }
                }
                fun finish(result: Location?) {
                    if (resumed.compareAndSet(false, true)) {
                        cleanup()
                        if (cont.isActive) cont.resume(result)
                    }
                }
                cont.invokeOnCancellation { cleanup() }
                providers.forEach { provider ->
                    val listener = LocationListener { loc ->
                        val valid = loc.takeIf { ChargerCore.validCoordinates(it.latitude, it.longitude) }
                        val chosen = synchronized(lock) {
                            if (valid != null) bestFresh = pickMoreAccurateLocation(bestFresh, valid)
                            bestFresh
                        }
                        if (valid != null && valid.hasAccuracy() && valid.accuracy <= 50f) {
                            finish(chosen)
                        } else if (remaining.decrementAndGet() == 0) {
                            finish(chosen)
                        }
                    }
                    listeners += listener
                    @Suppress("DEPRECATION")
                    runCatching {
                        lm.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                    }.onFailure {
                        if (remaining.decrementAndGet() == 0) {
                            val chosen = synchronized(lock) { bestFresh }
                            finish(chosen)
                        }
                    }
                }
            }
        }
    }
    return fresh ?: fallback
}

@Composable
fun ChargersScreen(
    selectedCampus: MapCampusId? = null,
    onSelectCampus: ((MapCampusId) -> Unit)? = null,
    bottomPadding: Dp,
    onOpenMap: (MapCampusId) -> Unit,
    onLocateStation: (campus: MapCampusId, buildingName: String) -> Unit = { campus, _ -> onOpenMap(campus) },
    viewModel: ChargersViewModel = hiltViewModel(),
    onDetailVisibilityChange: (Boolean) -> Unit = {},
    detailBackEnabled: Boolean = true,
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun applyLocationDistance(forceFresh: Boolean, silent: Boolean = false) {
        if (state.locating && !silent) return
        scope.launch {
            if (!silent) viewModel.setLocating(true)
            try {
                val loc = requestChargerLocation(context, forceFresh = forceFresh)
                if (loc != null) {
                    viewModel.recomputeDistances(loc.latitude, loc.longitude)
                    if (!silent) Toast.makeText(context, "已按当前位置更新距离", Toast.LENGTH_SHORT).show()
                } else if (!silent) {
                    Toast.makeText(context, "暂未获取到定位，请检查系统定位开关后重试", Toast.LENGTH_SHORT).show()
                }
            } finally {
                if (!silent) viewModel.setLocating(false)
            }
        }
    }

    val locPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { granted ->
        if (granted.values.any { it }) applyLocationDistance(forceFresh = true, silent = false)
        else Toast.makeText(context, "未授予定位权限，无法测距", Toast.LENGTH_SHORT).show()
    }

    fun requestLocateDistance() {
        if (hasLocationPermission()) applyLocationDistance(forceFresh = true, silent = false)
        else locPermissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }

    LaunchedEffect(Unit) {
        if (hasLocationPermission() && !state.hasUserLocation) {
            applyLocationDistance(forceFresh = false, silent = true)
        }
    }

    LaunchedEffect(lifecycle, viewModel) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            viewModel.pollWatches()
            while (true) {
                delay(60_000L)
                viewModel.refresh(poll = true)
                viewModel.pollWatches()
            }
        }
    }
    LaunchedEffect(state.message, context, viewModel) {
        state.message?.let {
            Toast.makeText(context, it, Toast.LENGTH_LONG).show()
            viewModel.clearMessage()
        }
    }
    val adVisits = remember { mutableMapOf<String, String>() }
    val adSentStages = remember { mutableSetOf<String>() }
    val viewJobs = remember { mutableMapOf<String, kotlinx.coroutines.Job>() }
    fun adVisitId(item: ChargerAnnouncement): String {
        val key = "${item.campaignId}:${item.adSlot}"
        return adVisits.getOrPut(key) { UUID.randomUUID().toString() }
    }
    fun openExternal(url: String) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure {
            Toast.makeText(context, "无法打开链接", Toast.LENGTH_SHORT).show()
        }
    }

    ChargersPage(
        onDetailVisibilityChange = onDetailVisibilityChange,
        detailBackEnabled = detailBackEnabled,
        selectedCampus = selectedCampus,
        onSelectCampus = onSelectCampus,
        state = state,
        bottomPadding = bottomPadding,
        onRefresh = {
            viewModel.refresh(userInitiated = true)
            scope.launch { viewModel.pollWatches() }
        },
        onRefreshSite = viewModel::refreshSiteDetail,
        onLocateDistance = ::requestLocateDistance,
        onToggleFavorite = viewModel::toggleFavorite,
        onToggleWatch = viewModel::toggleWatch,
        onTogglePortWatch = viewModel::togglePortWatch,
        onSettleWatchRemoval = viewModel::settleWatchRemoval,
        onOpenSite = { row ->
            viewModel.track(
                name = ChargeTrackEventName.STATION_VIEW,
                page = "app/station",
                campus = if (row.campus() == MapCampusId.XIYUAN) "xiyuan" else "kaiyuan",
                provider = row.provider,
                stationId = row.stationIds.firstOrNull(),
            )
            viewModel.openSiteDetail(row)
        },
        onCloseSite = viewModel::closeSiteDetail,
        onLocateStation = { row -> onLocateStation(row.campus(), row.name) },
        onOpenMap = onOpenMap,
        onShowGuide = viewModel::showGuide,
        onClearGuide = viewModel::clearGuide,
        onTrackCampusSwitch = { campusKey ->
            viewModel.track(
                name = ChargeTrackEventName.CAMPUS_SWITCH,
                page = "app/chargers",
                campus = campusKey,
            )
        },
        onTrackSearch = { count ->
            viewModel.track(
                name = ChargeTrackEventName.SEARCH,
                page = "app/chargers",
                resultCount = count,
            )
        },
        onTrackPortView = { row, device, connector ->
            viewModel.track(
                name = ChargeTrackEventName.PILE_VIEW,
                page = "app/port",
                campus = if (row.campus() == MapCampusId.XIYUAN) "xiyuan" else "kaiyuan",
                provider = row.provider,
                stationId = device.stationId,
                status = connector.status.uppercase(Locale.ROOT),
            )
        },
        onTrackProviderJump = { row, stationId ->
            viewModel.track(
                name = ChargeTrackEventName.PROVIDER_JUMP,
                page = "app/station",
                campus = if (row.campus() == MapCampusId.XIYUAN) "xiyuan" else "kaiyuan",
                provider = row.provider,
                stationId = stationId,
            )
        },
        onAnnouncementExposed = { item, _ ->
            if (item.campaignId != null && item.adSlot != null) {
                val vid = adVisitId(item)
                val servedKey = "$vid:served"
                val viewedKey = "$vid:viewed"
                if (adSentStages.add(servedKey)) {
                    scope.launch { viewModel.recordAdVisit(item, ChargeAdStage.SERVED, vid) }
                }
                if (viewedKey !in adSentStages && viewJobs[viewedKey]?.isActive != true) {
                    viewJobs[viewedKey] = scope.launch {
                        delay(1_000L)
                        if (adSentStages.add(viewedKey)) {
                            viewModel.recordAdVisit(item, ChargeAdStage.VIEWED, vid)
                        }
                    }
                }
            }
        },
        onAnnouncementClick = { item, _ ->
            if (item.campaignId != null && item.adSlot != null && item.linkUrl.isNotBlank()) {
                val vid = adVisitId(item)
                scope.launch {
                    val resolved = viewModel.recordAdVisit(item, ChargeAdStage.CLICKED, vid)
                    openExternal(resolved?.takeIf(String::isNotBlank) ?: item.linkUrl)
                }
            } else if (item.linkUrl.isNotBlank()) {
                openExternal(item.linkUrl)
            }
        },
    )
}

@Composable
fun ChargersContent(
    selectedCampus: MapCampusId? = null,
    onSelectCampus: ((MapCampusId) -> Unit)? = null,
    state: ChargersUiState,
    bottomPadding: Dp = 96.dp,
    initialFilter: String = "all",
    initialPort: Pair<ChargerStationItem, ChargerConnector>? = null,
    siteNoticeText: String? = null,
    modifier: Modifier = Modifier,
    onRefresh: () -> Unit = {},
    onToggleFavorite: (String) -> Unit = {},
    onOpenSite: (ChargerSiteRow) -> Unit = {},
    onCloseSite: () -> Unit = {},
    onLocateStation: (ChargerSiteRow) -> Unit = {},
    onOpenMap: () -> Unit = {},
    onAnnouncementExposed: ((ChargerAnnouncement, Int) -> Unit)? = null,
    onAnnouncementClick: ((ChargerAnnouncement, Int) -> Unit)? = null,
    onDetailVisibilityChange: (Boolean) -> Unit = {},
    detailBackEnabled: Boolean = true,
) {
    ChargersPage(
        onDetailVisibilityChange = onDetailVisibilityChange,
        detailBackEnabled = detailBackEnabled,
        selectedCampus = selectedCampus,
        onSelectCampus = onSelectCampus,
        state = state,
        bottomPadding = bottomPadding,
        initialFilter = initialFilter,
        initialPort = initialPort,
        siteNoticeText = siteNoticeText,
        modifier = modifier,
        onRefresh = onRefresh,
        onRefreshSite = onRefresh,
        onLocateDistance = {},
        onToggleFavorite = onToggleFavorite,
        onToggleWatch = {},
        onTogglePortWatch = { _, _, _ -> },
        onOpenSite = onOpenSite,
        onCloseSite = onCloseSite,
        onLocateStation = onLocateStation,
        onOpenMap = { onOpenMap() },
        onAnnouncementExposed = onAnnouncementExposed,
        onAnnouncementClick = onAnnouncementClick,
    )
}

// Owned by the AnimatedContent entry. A closing entry keeps its last committed data,
// and Compose releases it when the exit finishes, even after a rapid station switch.
@Composable
private fun <T : Any> retainDetail(key: ChargerNavKey, matching: T?): T? {
    var previous by remember(key) { mutableStateOf(matching) }
    if (matching != null) SideEffect { previous = matching }
    return matching ?: previous
}

private sealed interface ChargerNavKey {
    val key: String
    data object List : ChargerNavKey { override val key = "list" }
    data class Site(val siteKey: String) : ChargerNavKey { override val key = "site:$siteKey" }
    data class Port(val siteKey: String, val stationId: String, val connectorId: String) : ChargerNavKey {
        override val key = "port:$siteKey:$stationId:$connectorId"
    }
}

@OptIn(ExperimentalSharedTransitionApi::class, ExperimentalLayoutApi::class)
@Composable
private fun ChargersPage(
    selectedCampus: MapCampusId? = null,
    onSelectCampus: ((MapCampusId) -> Unit)? = null,
    state: ChargersUiState,
    bottomPadding: Dp,
    initialFilter: String = "all",
    initialPort: Pair<ChargerStationItem, ChargerConnector>? = null,
    siteNoticeText: String? = null,
    modifier: Modifier = Modifier,
    onRefresh: () -> Unit,
    onRefreshSite: () -> Unit,
    onLocateDistance: () -> Unit,
    onToggleFavorite: (String) -> Unit,
    onToggleWatch: (ChargerSiteRow) -> Unit,
    onSettleWatchRemoval: (ChargeWatchRemoval, Boolean) -> Unit = { _, _ -> },
    onTogglePortWatch: ((ChargerSiteRow, String, String) -> Unit)? = null,
    onOpenSite: (ChargerSiteRow) -> Unit,
    onCloseSite: () -> Unit,
    onLocateStation: (ChargerSiteRow) -> Unit,
    onOpenMap: (MapCampusId) -> Unit,
    onShowGuide: ((ChargeGuideModal) -> Unit)? = null,
    onClearGuide: (() -> Unit)? = null,
    onTrackCampusSwitch: ((String) -> Unit)? = null,
    onTrackSearch: ((Int) -> Unit)? = null,
    onTrackPortView: ((ChargerSiteRow, ChargerStationItem, ChargerConnector) -> Unit)? = null,
    onTrackProviderJump: ((ChargerSiteRow, String?) -> Unit)? = null,
    onAnnouncementExposed: ((ChargerAnnouncement, Int) -> Unit)? = null,
    onAnnouncementClick: ((ChargerAnnouncement, Int) -> Unit)? = null,
    onDetailVisibilityChange: (Boolean) -> Unit = {},
    detailBackEnabled: Boolean = true,
) {
    val iris = IrisKeepsake.palette
    val idle = chargerIdleInk()
    val busy = chargerBusyInk()
    val context = LocalContext.current
    val haptics = rememberNativeHaptics()
    val listState = rememberLazyListState()
    val preferences = remember(context) { context.getSharedPreferences("haust_charger_ui", Context.MODE_PRIVATE) }
    var campus by rememberSaveable(selectedCampus) {
        val saved = preferences.getString("campus", null)
        mutableStateOf(
            if (selectedCampus != null) ChargerCampus.entries.first { it.mapCampus == selectedCampus }
            else ChargerCampus.entries.firstOrNull { it.name == saved } ?: ChargerCampus.KAIYUAN,
        )
    }
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable(campus) { mutableStateOf(initialFilter) }
    var sortMode by rememberSaveable { mutableStateOf(ChargerSortMode.DISTANCE) }
    var selectedPort by remember(state.selectedSite?.key) { mutableStateOf(initialPort) }
    var bgPollEnabled by remember { mutableStateOf(ChargePollScheduler.isPeriodicEnabled(context)) }
    var localGuide by remember { mutableStateOf<ChargeGuideModal?>(null) }

    val snap = state.snapshot
    val campusRows = remember(snap.rows, campus) {
        val selectedCampus = campus.mapCampus
        if (selectedCampus == null) snap.rows else snap.rows.filter { it.campus() == selectedCampus }
    }
    val wholeSchool = campus == ChargerCampus.ALL
    val stationCount = if (wholeSchool && snap.totalStations > 0) snap.totalStations else campusRows.size
    val deviceCount = if (wholeSchool && snap.totalDevices > 0) snap.totalDevices else campusRows.sumOf { it.deviceCount }
    val totalPorts = if (wholeSchool && snap.totalPorts > 0) snap.totalPorts else campusRows.sumOf { it.totalPorts }
    val freePorts = if (wholeSchool && snap.totalPorts > 0) snap.freePorts else campusRows.sumOf { it.freePorts }
    val chargingPorts = if (wholeSchool && snap.totalPorts > 0) snap.chargingPorts else campusRows.sumOf { it.chargingPorts }
    val freeStationCount = remember(campusRows) { campusRows.count { it.freePorts > 0 } }
    val favKeys = state.favorites
    val favoriteSnackbar = remember { SnackbarHostState() }
    val toggleFavorite = rememberFavoriteToggleWithUndo(favKeys, onToggleFavorite, favoriteSnackbar, "已取消收藏站点")
    LaunchedEffect(state.watchRemoval) {
        val removal = state.watchRemoval ?: return@LaunchedEffect
        favoriteSnackbar.currentSnackbarData?.dismiss()
        val message = if (removal.connectorId == null) "已关闭站点提醒" else "已关闭插口提醒"
        val choice = favoriteSnackbar.showSnackbar(message, "撤销", duration = SnackbarDuration.Short)
        onSettleWatchRemoval(removal, choice == SnackbarResult.ActionPerformed)
    }
    val favFreeRows = remember(campusRows, favKeys) {
        campusRows.filter { it.key in favKeys && it.freePorts > 0 }
    }
    val favFreePorts = remember(favFreeRows) { favFreeRows.sumOf { it.freePorts } }

    val filteredRows = remember(campusRows, query, filter, sortMode, favKeys) {
        val kw = query.trim().lowercase(Locale.ROOT)
        val matched = campusRows.filter { row ->
            when (filter) {
                "free" -> if (row.freePorts <= 0) return@filter false
                "fav" -> if (row.key !in favKeys) return@filter false
                "all" -> Unit
                else -> if (row.provider != filter) return@filter false
            }
            if (kw.isNotEmpty() && !("${row.name} ${row.rawName} ${row.providerName}".lowercase(Locale.ROOT).contains(kw))) {
                return@filter false
            }
            true
        }
        val sorted = ChargerCore.sortRows(matched, sortMode)
        if (sortMode == ChargerSortMode.DISTANCE && filter == "all" && favKeys.isNotEmpty()) {
            val pinned = sorted.filter { it.key in favKeys }
            val others = sorted.filterNot { it.key in favKeys }
            pinned + others
        } else sorted
    }

    LaunchedEffect(query, filteredRows.size) {
        if (query.trim().isNotEmpty() && onTrackSearch != null) {
            delay(700L)
            onTrackSearch(filteredRows.size)
        }
    }

    val updatedClock = remember(snap.syncedAt) { formatChargerClock(snap.syncedAt) }
    val activeSite = state.selectedSite
    // AnimatedContent disposes the site once a port opens. Restore its zone and
    // LazyColumn offset on the first preview frame so sharedBounds can find the port.
    val siteStates = rememberSaveableStateHolder()
    if (activeSite != null) DisposableEffect(activeSite.key) {
        onDispose { siteStates.removeState(activeSite.key) }
    }
    val activePortSnapshot = remember(selectedPort, state.siteDetail) {
        val cur = selectedPort ?: return@remember null
        val freshDevice = state.siteDetail?.devices?.firstOrNull { it.stationId == cur.first.stationId }
        val freshConnector = freshDevice?.connectors?.firstOrNull { it.connectorId == cur.second.connectorId }
        if (freshDevice != null && freshConnector != null) freshDevice to freshConnector else cur
    }
    val navKey: ChargerNavKey = when {
        activeSite != null && activePortSnapshot != null -> ChargerNavKey.Port(
            activeSite.key,
            activePortSnapshot.first.stationId,
            activePortSnapshot.second.connectorId.trim(),
        )
        activeSite != null -> ChargerNavKey.Site(activeSite.key)
        else -> ChargerNavKey.List
    }

    val reportVisibility by rememberUpdatedState(onDetailVisibilityChange)
    if (activeSite != null) DisposableEffect(Unit) {
        reportVisibility(true)
        onDispose { reportVisibility(false) }
    }
    val backTarget = if (navKey is ChargerNavKey.Port) ChargerNavKey.Site(navKey.siteKey) else ChargerNavKey.List
    SharedDetailLayout(
        target = navKey,
        backEnabled = detailBackEnabled,
        backTarget = backTarget,
        depth = { key ->
            when (key) {
                ChargerNavKey.List -> 0
                is ChargerNavKey.Site -> 1
                is ChargerNavKey.Port -> 2
            }
        },
        onBack = {
            selectedPort = null
            if (navKey is ChargerNavKey.Site) onCloseSite()
        },
    ) { navTransition ->
        val motion = LocalDetailMotion.current
        navTransition.AnimatedContent(
            contentKey = { it.key },
            transitionSpec = {
                motion.pageEnter togetherWith motion.pageExit
            },
        ) { currentKey ->
            when (currentKey) {
                is ChargerNavKey.Port -> {
                    val site = retainDetail(currentKey, activeSite?.takeIf { it.key == currentKey.siteKey })
                    val port = retainDetail(currentKey, activePortSnapshot?.takeIf { currentKey == navKey })
                    if (site != null && port != null) {
                        val portKey = ChargerCore.notifyPortKeyOf(
                            site.provider,
                            port.first.stationId,
                            port.second.connectorId,
                        )
                        ChargerPortDetailScreen(
                            row = site,
                            device = port.first,
                            connector = port.second,
                            portWatched = portKey in state.watched,
                            watchBusy = state.watchBusyKey == portKey,
                            bottomPadding = bottomPadding,
                            sharedTransitionScope = this@SharedDetailLayout,
                            animatedVisibilityScope = this@AnimatedContent,
                            predictiveBackEnabled = false,
                            onRefresh = {
                                haptics.perform(HapticKind.TICK)
                                onRefreshSite()
                            },
                            onTogglePortWatch = onTogglePortWatch?.let { toggle ->
                                {
                                    haptics.perform(HapticKind.CONFIRM)
                                    toggle(site, port.first.stationId, port.second.connectorId)
                                }
                            },
                            onJumpMiniProgram = { onTrackProviderJump?.invoke(site, port.first.stationId) },
                            onBack = { selectedPort = null },
                        )
                    }
                }
                is ChargerNavKey.Site -> siteStates.SaveableStateProvider(currentKey.siteKey) {
                    val snapshot = retainDetail(currentKey, state.takeIf { activeSite?.key == currentKey.siteKey })
                    val site = snapshot?.selectedSite
                    if (site != null) {
                        ChargerSiteDetailScreen(
                            row = site,
                            detail = snapshot.siteDetail,
                            loading = snapshot.siteDetailLoading,
                            error = snapshot.siteDetailError,
                            favorited = site.key in favKeys,
                            watched = site.key in snapshot.watched,
                            watchBusy = snapshot.watchBusyKey != null,
                            watchLoading = snapshot.watchBusyKey == site.key,
                            siteNoticeText = siteNoticeText,
                            siteContent = snapshot.appConfig?.siteContentFor(site.provider),
                            bottomPadding = bottomPadding,
                            sharedTransitionScope = this@SharedDetailLayout,
                            animatedVisibilityScope = this@AnimatedContent,
                            predictiveBackEnabled = false,
                            onToggleFavorite = {
                                haptics.perform(HapticKind.CONFIRM)
                                toggleFavorite(site.key)
                            },
                            onToggleWatch = {
                                haptics.perform(HapticKind.CONFIRM)
                                onToggleWatch(site)
                            },
                            onLocateMap = {
                                selectedPort = null
                                onCloseSite()
                                onLocateStation(site)
                            },
                            onShare = { shareStation(context, site, snap.localCache || snap.stale) },
                            onRetry = {
                                haptics.perform(HapticKind.TICK)
                                onRefreshSite()
                            },
                            onOpenPort = { device, connector ->
                                haptics.perform(HapticKind.CLICK)
                                onTrackPortView?.invoke(site, device, connector)
                                selectedPort = device to connector
                            },
                            onJumpMiniProgram = {
                                onTrackProviderJump?.invoke(site, snapshot.siteDetail?.devices?.firstOrNull()?.stationId)
                            },
                            onBack = {
                                selectedPort = null
                                onCloseSite()
                            },
                        )
                    }
                }
                ChargerNavKey.List -> {
    val winter = LocalUiStyle.current == UiStyle.WINTER
    val headerCollapse = rememberLazyListCollapseProgress(listState)
    var prevRefreshing by remember { mutableStateOf(state.refreshing) }
    var catOutcome by remember { mutableStateOf(CatRefreshOutcome.IDLE) }
    LaunchedEffect(state.refreshing, state.refreshSucceeded, snap.error, snap.stale) {
        if (state.refreshing && !prevRefreshing) {
            catOutcome = CatRefreshOutcome.REFRESHING
        } else if (!state.refreshing && prevRefreshing) {
            catOutcome = when {
                state.refreshSucceeded -> CatRefreshOutcome.SUCCESS
                snap.error != null -> CatRefreshOutcome.FAILURE
                else -> CatRefreshOutcome.NEUTRAL_DONE
            }
            if (state.refreshSucceeded) {
                KxmCatFeedbackBus.emit(KxmCatFeedbackEvent("chargers_ok:${System.currentTimeMillis()}", KxmCatReaction.SUCCESS_NOD))
            } else if (snap.error != null) {
                KxmCatFeedbackBus.emit(KxmCatFeedbackEvent("chargers_err:${System.currentTimeMillis()}", KxmCatReaction.FAILURE_DROOP))
            }
        }
        prevRefreshing = state.refreshing
    }
    fun switchCampus(next: ChargerCampus) {
        campus = next
        next.mapCampus?.let { onSelectCampus?.invoke(it) }
        preferences.edit().putString("campus", next.name).apply()
        onTrackCampusSwitch?.invoke(next.name.lowercase(Locale.ROOT))
    }

    LiquidDetailScaffold(
        title = "充电桩",
        winterHeader = winter,
        subtitle = if (snap.error != null && snap.rows.isEmpty()) "暂未取得站点数据 · 由 谴责 维护"
        else "空闲 $freePorts / $totalPorts · 由 谴责 维护",
        scrollCollapseProgress = { headerCollapse.value },
        modifier = modifier.background(iris.ground),
        actions = {
            if (winter) {
                WinterCampusChip(
                    campusId = campus.mapCampus ?: (selectedCampus ?: MapCampusId.XIYUAN),
                    allCampusesLabel = if (campus == ChargerCampus.ALL) "全校站点" else null,
                    onToggle = {
                        val next = when (campus) {
                            ChargerCampus.XIYUAN -> ChargerCampus.KAIYUAN
                            ChargerCampus.KAIYUAN -> ChargerCampus.ALL
                            ChargerCampus.ALL -> ChargerCampus.XIYUAN
                        }
                        haptics.perform(HapticKind.TICK)
                        switchCampus(next)
                    },
                )
                WinterCircleIconButton(
                    icon = Icons.Outlined.Map,
                    contentDescription = "在 3D 地图查看充电桩",
                    onClick = { onOpenMap(campus.mapCampus ?: (selectedCampus ?: MapCampusId.KAIYUAN)) },
                )
                WinterCircleIconButton(
                    icon = Icons.Outlined.Refresh,
                    contentDescription = "刷新充电桩",
                    active = state.refreshing,
                    onClick = { if (!state.refreshing) onRefresh() },
                )
            } else {
                ContributorSupportHeaderPill(
                    recipient = SponsorRecipient.QIANZE,
                    onToast = { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() },
                )
                LiquidCircleButton(
                    onClick = { onOpenMap(campus.mapCampus ?: MapCampusId.KAIYUAN) },
                    contentDescription = "在 3D 地图查看充电桩",
                    size = 38.dp,
                ) {
                    Icon(Icons.Outlined.Map, null, Modifier.align(Alignment.Center).size(18.dp), tint = iris.iris)
                }
                LiquidCircleButton(
                    onClick = {
                        if (!state.refreshing) {
                            haptics.perform(HapticKind.TICK)
                            onRefresh()
                        }
                    },
                    contentDescription = "刷新充电桩",
                    size = 38.dp,
                ) {
                    if (state.refreshing) {
                        CircularProgressIndicator(
                            modifier = Modifier.align(Alignment.Center).size(17.dp),
                            color = iris.iris,
                            strokeWidth = 2.dp,
                        )
                    } else {
                        Icon(
                            Icons.Outlined.Refresh, null,
                            modifier = Modifier.align(Alignment.Center).size(18.dp),
                            tint = iris.ink,
                        )
                    }
                }
            }
        },
    ) { insets ->
        CatPullToRefreshContainer(
            refreshing = state.refreshing,
            enabled = !state.refreshing,
            outcome = catOutcome,
            indicatorTopPadding = insets.calculateTopPadding() + 4.dp,
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().imePadding().imeNestedScroll(),
            contentPadding = PaddingValues(
                start = IrisDimens.SidePadding,
                end = IrisDimens.SidePadding,
                top = insets.calculateTopPadding() + 8.dp,
                bottom = bottomPadding + 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            if (winter) item(key = "winter_charge_hero") {
                val unavailable = snap.error != null && snap.rows.isEmpty()
                WinterCatHeroBanner(
                    scene = WinterCatScene.CHARGE,
                    eyebrow = "${campus.label} · 空闲接口",
                    headline = if (unavailable) "暂未取得站点数据" else null,
                    bigValue = if (unavailable) null else freePorts.toString(),
                    bigUnit = if (unavailable) null else "/ $totalPorts",
                    subtitle = if (unavailable) "请刷新重试" else if (snap.stale) "服务端缓存 · 点击查看地图" else "点击查看地图 · 实际使用以现场为准",
                    onClick = { onOpenMap(campus.mapCampus ?: MapCampusId.KAIYUAN) },
                )
            }
            item(key = "service_announcement") {
                ChargerAnnouncementCarousel(
                    announcements = state.announcements,
                    onOpenLink = { url ->
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        }.onFailure {
                            Toast.makeText(context, "无法打开链接", Toast.LENGTH_SHORT).show()
                        }
                    },
                    onExposed = onAnnouncementExposed,
                    onItemClick = onAnnouncementClick,
                )
            }

            item(key = "campus_filter") {
                Column {
                    if (!winter) LiquidSegmentedControl(
                        items = ChargerCampus.entries.map { it.label },
                        selectedIndex = campus.ordinal,
                        onSelect = { switchCampus(ChargerCampus.entries[it]) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    val unavailable = snap.error
                    val status = when {
                        state.refreshing -> IrisRefreshStatus.Syncing
                        unavailable != null || snap.stale -> IrisRefreshStatus.Notice(
                            when {
                                snap.localCache && snap.rows.isNotEmpty() ->
                                    "${unavailable ?: "刷新失败"}，当前显示本机离线缓存。"
                                unavailable != null -> unavailable
                                else -> "部分平台采集延迟，当前显示服务端上次同步数据。"
                            },
                        )
                        state.refreshSucceeded -> IrisRefreshStatus.Success("充电桩数据已更新")
                        else -> IrisRefreshStatus.Hidden
                    }
                    IrisRefreshStatusBar(status, noticeColor = busy, topPadding = 11.dp)
                }
            }

            if (favFreeRows.isNotEmpty()) {
                item(key = "fav_free_banner") {
                    Surface(
                        shape = CouiShape(18.dp, 2.5f),
                        color = idle.copy(alpha = 0.10f),
                        border = BorderStroke(0.8.dp, idle.copy(alpha = 0.25f)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(CouiShape(18.dp, 2.5f))
                            .clickable { filter = "fav" },
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(idle),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Outlined.Bolt, null, tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(
                                    text = "你收藏的站点现在有空闲",
                                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                    fontWeight = FontWeight.Bold,
                                    color = iris.ink,
                                )
                                val names = favFreeRows.take(2).joinToString("、") { it.name } +
                                    if (favFreeRows.size > 2) " 等 ${favFreeRows.size} 处" else ""
                                Text(
                                    text = "$names · 共 $favFreePorts 个空闲口",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                    color = idle,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(Icons.Rounded.ChevronRight, null, tint = idle, modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }

            if (state.watched.isNotEmpty() && !bgPollEnabled) {
                item(key = "bg_poll_banner") {
                    Surface(
                        shape = CouiShape(16.dp, 2.5f),
                        color = iris.irisTint,
                        border = BorderStroke(0.75.dp, iris.iris.copy(alpha = 0.28f)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(CouiShape(16.dp, 2.5f))
                            .clickable {
                                if (onShowGuide != null) onShowGuide(ChargeGuideModal.SubscribeBg)
                                else localGuide = ChargeGuideModal.SubscribeBg
                            },
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 13.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                        ) {
                            Icon(Icons.Outlined.Notifications, null, tint = iris.iris, modifier = Modifier.size(17.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(
                                    text = "已订阅 ${state.watched.size} 个空闲提醒 · 后台轮询未开启",
                                    style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                                    fontWeight = FontWeight.Bold,
                                    color = iris.ink,
                                )
                                Text(
                                    text = "点此开启 15 分钟后台检查与通知权限",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                    color = iris.iris,
                                )
                            }
                            Icon(Icons.Rounded.ChevronRight, null, tint = iris.iris, modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }

            if (winter) item(key = "charge_support") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    ContributorSupportHeaderPill(
                        recipient = SponsorRecipient.QIANZE,
                        onToast = { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() },
                    )
                }
            }
            item(key = "kpi_grid") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiCard(stationCount.toString(), "充电站", iris.ink, iris.grey, Modifier.weight(1f))
                    KpiCard(totalPorts.toString(), "总接口", iris.ink, iris.grey, Modifier.weight(1f))
                    KpiCard(freePorts.toString(), "空闲中", idle, idle, Modifier.weight(1f))
                    KpiCard(chargingPorts.toString(), "充电中", busy, busy, Modifier.weight(1f))
                }
            }

            item(key = "telemetry") {
                val dotColor = when {
                    snap.error != null -> chargerFaultInk()
                    snap.stale -> busy
                    snap.rows.isEmpty() && snap.syncedAt.isNullOrBlank() -> iris.grey
                    else -> idle
                }
                val label = when {
                    snap.localCache && snap.rows.isNotEmpty() -> "本地离线缓存"
                    snap.error != null -> "同步失败"
                    snap.stale -> "服务端缓存延迟"
                    snap.rows.isEmpty() && snap.syncedAt.isNullOrBlank() -> "等待站点同步"
                    else -> "电桩遥测在线"
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(
                            modifier = Modifier.size(14.dp).clip(CircleShape).background(dotColor.copy(alpha = 0.22f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(Modifier.size(8.dp).clip(CircleShape).background(dotColor))
                        }
                        Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp), fontWeight = FontWeight.Medium, color = iris.slate)
                        if (!updatedClock.isNullOrBlank()) {
                            Text("· 更新于 $updatedClock", style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, fontFeatureSettings = "tnum"), color = iris.grey)
                        }
                        if (!snap.localCache && snap.ageSec != null) {
                            Text("· ${snap.ageSec}s 前采集", style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, fontFeatureSettings = "tnum"), color = iris.grey)
                        }
                    }
                    Text("$deviceCount 台设备", style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, fontFeatureSettings = "tnum"), color = iris.grey)
                }
            }

            item(key = "search_bar") {
                if (winter) WinterSearchBar(
                    query = query,
                    onQueryChange = { query = it },
                    placeholder = if (campus == ChargerCampus.XIYUAN) "搜索楼栋、站点或运营商（如 西苑3号楼）"
                    else "搜索楼栋、站点或运营商（如 乾园8 / 菁园）",
                ) else ChargerSearch(
                    query = query,
                    onQueryChange = { query = it },
                    placeholder = if (campus == ChargerCampus.XIYUAN) "搜索楼栋，如 西苑3号楼 / 9号公寓"
                    else "搜索楼栋，如 乾园8 / 菁园",
                )
            }

            item(key = "filters_and_sort") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val favSelected = filter == "fav"
                        ChargerFilterChip(
                            label = "常用收藏",
                            selected = favSelected,
                            leadingIcon = if (favSelected) Icons.Rounded.Favorite else Icons.Outlined.FavoriteBorder,
                            badgeCount = campusRows.count { it.key in favKeys }.takeIf { it > 0 },
                            isFavStyle = true,
                            onClick = {
                            haptics.perform(HapticKind.CLICK)
                            filter = "fav"
                        },
                    )
                        ChargerFilterChip(
                            label = "全部",
                            selected = filter == "all",
                            onClick = {
                                haptics.perform(HapticKind.CLICK)
                                filter = "all"
                            },
                        )
                        ChargerFilterChip(
                            label = "有空闲",
                            selected = filter == "free",
                            badgeCount = freeStationCount.takeIf { it > 0 },
                            onClick = {
                                haptics.perform(HapticKind.CLICK)
                                filter = "free"
                            },
                        )
                        val providers = remember(campusRows) {
                            val present = campusRows.mapTo(hashSetOf()) { it.provider }
                            ChargerCore.PROVIDER_ORDER.filter { present.isEmpty() || it in present }
                        }
                        providers.forEach { provider ->
                            ChargerFilterChip(
                                label = ChargerCore.providerLabel(provider),
                                selected = filter == provider,
                                dotColor = chargerProviderColor(provider),
                                onClick = {
                                    haptics.perform(HapticKind.CLICK)
                                    filter = provider
                                },
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "排序",
                            style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                            color = iris.grey,
                        )
                        LiquidSegmentedControl(
                            items = ChargerSortMode.entries.map { it.label },
                            selectedIndex = sortMode.ordinal,
                            onSelect = { sortMode = ChargerSortMode.entries[it] },
                            modifier = Modifier.weight(1f),
                        )
                        Surface(
                            shape = CircleShape,
                            color = if (state.hasUserLocation) iris.irisTint else iris.chip,
                            border = BorderStroke(
                                0.75.dp,
                                if (state.hasUserLocation) iris.iris.copy(alpha = 0.45f) else iris.hairline,
                            ),
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable(enabled = !state.locating) { onLocateDistance() },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    Icons.Outlined.LocationOn,
                                    null,
                                    tint = if (state.hasUserLocation) iris.iris else iris.slate,
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = when {
                                        state.locating -> "定位中…"
                                        state.hasUserLocation -> "已定位"
                                        else -> "定位测距"
                                    },
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (state.hasUserLocation) iris.iris else iris.ink,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }
            }

            if (filteredRows.isEmpty()) {
                item(key = "empty") {
                    IrisCard(Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 28.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = when {
                                filter == "fav" -> "暂无收藏充电站"
                                winter && campus != ChargerCampus.ALL -> "当前${campus.label}暂无符合条件的充电站"
                                else -> "暂无符合条件的充电站"
                            },
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                            )
                            Text(
                                text = if (snap.rows.isEmpty()) "点击右上角刷新充电站数据。"
                                else "可切换校区或运营商筛选，或清空关键词。",
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.grey,
                            )
                            if (winter && campus != ChargerCampus.ALL && snap.rows.isNotEmpty()) {
                                LiquidButton(
                                    text = "切换查看全校站点",
                                    onClick = { switchCampus(ChargerCampus.ALL) },
                                    primary = false,
                                )
                            }
                        }
                    }
                }
            } else {
                items(filteredRows, key = { it.key }) { row ->
                    StationCard(
                        row = row,
                        favorited = row.key in favKeys,
                        watched = row.key in state.watched,
                        watchBusyKey = state.watchBusyKey,
                        sharedTransitionScope = this@SharedDetailLayout,
                        animatedVisibilityScope = this@AnimatedContent,
                        modifier = Modifier.animateItem(
                            fadeInSpec = tween(260),
                            placementSpec = MiuixNavSpecs.listPlacementSpring,
                            fadeOutSpec = tween(220),
                        ),
                        onClick = {
                            haptics.perform(HapticKind.CLICK)
                            selectedPort = null
                            onOpenSite(row)
                        },
                        onToggleFavorite = {
                            haptics.perform(HapticKind.CONFIRM)
                            toggleFavorite(row.key)
                        },
                        onToggleWatch = {
                            haptics.perform(HapticKind.CONFIRM)
                            onToggleWatch(row)
                        },
                    )
                }
            }

            item(key = "footer_note") {
                Text(
                    text = "数据来自自建充电后端" + (if (!snap.localCache && snap.ageSec != null) " · ${snap.ageSec}s 前采集" else ""),
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, fontFeatureSettings = "tnum"),
                    color = iris.grey,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 4.dp),
                )
            }
        }
        }
    }
                }
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        SnackbarHost(favoriteSnackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPadding))
    }
    val activeGuide = state.guideModal ?: localGuide
    activeGuide?.let { guide ->
        val dismiss = {
            localGuide = null
            onClearGuide?.invoke()
            Unit
        }
        when (guide) {
            ChargeGuideModal.SubscribeBg -> {
                AlertDialog(
                    onDismissRequest = dismiss,
                    containerColor = iris.card,
                    title = { Text("开启后台空位检查", fontWeight = FontWeight.Bold, color = iris.ink) },
                    text = {
                        Text(
                            text = "已订阅空闲提醒。开启 15 分钟后台轮询后，即使关闭「科小喵」也能在有空位时收到系统通知提醒。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.body,
                            lineHeight = 19.sp,
                        )
                    },
                    dismissButton = {
                        LiquidButton("暂不开启", dismiss, primary = false, height = 38.dp)
                    },
                    confirmButton = {
                        LiquidButton(
                            text = "立即开启",
                            onClick = {
                                ChargePollScheduler.setPeriodicEnabled(context, true)
                                bgPollEnabled = true
                                dismiss()
                                Toast.makeText(context, "已开启后台 15 分钟空闲检查", Toast.LENGTH_SHORT).show()
                            },
                            height = 38.dp,
                        )
                    },
                )
            }
            is ChargeGuideModal.SubscribePort -> {
                AlertDialog(
                    onDismissRequest = dismiss,
                    containerColor = iris.card,
                    title = { Text("单口提醒已订阅", fontWeight = FontWeight.Bold, color = iris.ink) },
                    text = {
                        Text(
                            text = "已盯住 ${guide.row.name} ${guide.connectorId} 号口。你还可以直接开启顶部灵动岛实况跟踪，随时查看 12 小时充电进度并在释放时自动提醒。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.body,
                            lineHeight = 19.sp,
                        )
                    },
                    dismissButton = {
                        LiquidButton("知道了", dismiss, primary = false, height = 38.dp)
                    },
                    confirmButton = {
                        LiquidButton(
                            text = "开启灵动岛实况（推荐）",
                            onClick = {
                                val nowMs = System.currentTimeMillis()
                                val conn = state.siteDetail?.devices
                                    ?.firstOrNull { it.stationId == guide.stationId }
                                    ?.connectors?.firstOrNull { it.connectorId == guide.connectorId }
                                val target = ChargeLiveIslandController.LiveTarget(
                                    provider = guide.row.provider,
                                    stationName = guide.row.rawName,
                                    displayName = guide.row.name,
                                    stationId = guide.stationId,
                                    connectorId = guide.connectorId,
                                    status = conn?.status?.uppercase(Locale.ROOT) ?: "CHARGING",
                                    baseElapsedMinutes = conn?.elapsedMinutes?.toInt() ?: -1,
                                    anchorAtMs = nowMs,
                                    startedWatchAtMs = nowMs,
                                    powerW = conn?.power?.toInt() ?: -1,
                                    lastSyncAtMs = nowMs,
                                )
                                val ok = ChargeLiveIslandController.startOrUpdate(context, target)
                                dismiss()
                                if (!ok) openAppNotificationSettings(context)
                                else Toast.makeText(context, "已开启灵动岛实况", Toast.LENGTH_SHORT).show()
                            },
                            height = 38.dp,
                        )
                    },
                )
            }
            ChargeGuideModal.LivePermission -> {
                AlertDialog(
                    onDismissRequest = dismiss,
                    containerColor = iris.card,
                    title = { Text("需要开启通知权限", fontWeight = FontWeight.Bold, color = iris.ink) },
                    text = {
                        Text(
                            text = "提醒已同步至后端，但系统通知权限未开启。请打开通知设置允许「科小喵」推送空闲提醒。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.body,
                            lineHeight = 19.sp,
                        )
                    },
                    dismissButton = { LiquidButton("稍后设置", dismiss, primary = false, height = 38.dp) },
                    confirmButton = {
                        LiquidButton(
                            text = "去开启通知",
                            onClick = {
                                dismiss()
                                openAppNotificationSettings(context)
                            },
                            height = 38.dp,
                        )
                    },
                )
            }
            ChargeGuideModal.LivePromoted -> {
                AlertDialog(
                    onDismissRequest = dismiss,
                    containerColor = iris.card,
                    title = { Text("开启实况胶囊权限", fontWeight = FontWeight.Bold, color = iris.ink) },
                    text = {
                        Text(
                            text = "Android 16 需在系统设置中开启「推广/实况通知」，才能在状态栏显示充电进度胶囊。",
                            style = MaterialTheme.typography.bodySmall,
                            color = iris.body,
                            lineHeight = 19.sp,
                        )
                    },
                    dismissButton = { LiquidButton("知道了", dismiss, primary = false, height = 38.dp) },
                    confirmButton = {
                        LiquidButton(
                            text = "前往设置",
                            onClick = {
                                dismiss()
                                openPromotedNotificationSettings(context)
                            },
                            height = 38.dp,
                        )
                    },
                )
            }
        }
    }
}

@Composable
private fun KpiCard(
    value: String,
    label: String,
    valueColor: Color,
    labelColor: Color,
    modifier: Modifier = Modifier,
) {
    val valueFontSize = when {
        value.length >= 5 -> 15.sp
        value.length == 4 -> 18.sp
        else -> 21.sp
    }
    IrisCard(modifier, shape = CouiShape(16.dp, 2.5f)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            RollingCounterText(
                text = value,
                style = MaterialTheme.typography.titleLarge.copy(
                    fontSize = valueFontSize,
                    lineHeight = 24.sp,
                ),
                fontWeight = FontWeight.Bold,
                color = valueColor,
                maxLines = 1,
            )
            Text(label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp), color = labelColor, maxLines = 1, softWrap = false)
        }
    }
}

@Composable
private fun ChargerFilterChip(
    label: String,
    selected: Boolean,
    leadingIcon: androidx.compose.ui.graphics.vector.ImageVector? = null,
    dotColor: Color? = null,
    badgeCount: Int? = null,
    isFavStyle: Boolean = false,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val orange = Color(0xFFFF9500)
    val bg = when {
        isFavStyle && selected -> orange
        selected -> iris.iris
        else -> iris.card
    }
    val fg = when {
        selected -> Color.White
        isFavStyle -> orange
        else -> iris.ink
    }
    val border = when {
        selected -> Color.Transparent
        isFavStyle -> orange.copy(alpha = 0.32f)
        else -> iris.hairline
    }
    Surface(
        shape = CircleShape,
        color = bg,
        border = BorderStroke(0.8.dp, border),
        modifier = Modifier
            .clip(CircleShape)
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (leadingIcon != null) {
                Icon(leadingIcon, null, tint = fg, modifier = Modifier.size(13.dp))
            }
            if (dotColor != null) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(if (selected) Color.White else dotColor))
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                fontWeight = FontWeight.SemiBold,
                color = fg,
                maxLines = 1,
            )
            if (badgeCount != null) {
                Box(
                    modifier = Modifier
                        .height(16.dp)
                        .widthIn(min = 16.dp)
                        .clip(CircleShape)
                        .background(if (selected) iris.card else orange.copy(alpha = 0.18f))
                        .padding(horizontal = 4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = badgeCount.toString(),
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        fontWeight = FontWeight.Bold,
                        color = if (selected) iris.ink else orange,
                    )
                }
            }
        }
    }
}

@Composable
private fun ChargerSearch(query: String, onQueryChange: (String) -> Unit, placeholder: String) {
    WinterSearchBar(query, onQueryChange, placeholder, accessibilityLabel = "搜索充电楼栋")
}

@Composable
internal fun chargerIdleInk(): Color = if (LocalIsDarkTheme.current) Color(0xFF4ADE80) else Color(0xFF34C759)

@Composable
internal fun chargerBusyInk(): Color = if (LocalIsDarkTheme.current) Color(0xFFFFB340) else Color(0xFFFF9500)

@Composable
internal fun chargerFaultInk(): Color = if (LocalIsDarkTheme.current) Color(0xFFFF6961) else Color(0xFFFF3B30)

@Composable
internal fun chargerProviderColor(provider: String): Color {
    val iris = IrisKeepsake.palette
    return when (provider) {
        "zzsx" -> chargerIdleInk()
        "cdz" -> Color(0xFF8E8E93)
        "leyaoyao" -> iris.iris
        "isfdz" -> chargerBusyInk()
        else -> iris.grey
    }
}

@Composable
internal fun ProviderTag(
    provider: String,
    providerName: String,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val (bg, fg) = when (provider) {
        "zzsx" -> chargerIdleInk().copy(alpha = 0.14f) to chargerIdleInk()
        "cdz" -> iris.chip to iris.slate
        "leyaoyao" -> iris.irisTint to iris.iris
        "isfdz" -> chargerBusyInk().copy(alpha = 0.15f) to chargerBusyInk()
        else -> iris.chip to iris.slate
    }
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(bg)
            .padding(horizontal = 8.dp, vertical = 2.dp),
    ) {
        Text(
            text = providerName,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            fontWeight = FontWeight.SemiBold,
            color = fg,
            maxLines = 1,
        )
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun StationCard(
    row: ChargerSiteRow,
    favorited: Boolean,
    watched: Boolean,
    watchBusyKey: String?,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    onToggleFavorite: () -> Unit,
    onToggleWatch: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val idle = chargerIdleInk()
    val busy = chargerBusyInk()
    val fault = chargerFaultInk()
    val muted = Color(0xFF8E8E93)
    val occupancy = ChargerCore.occupancyPercent(row.totalPorts, row.freePorts)
    val occupancyColor = when {
        row.totalPorts <= 0 -> muted
        row.freePorts <= 0 -> fault
        occupancy >= 90 -> busy
        else -> idle
    }
    val reduceMotion = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val occupancyFill = animateFloatAsState(
        occupancy / 100f, if (reduceMotion) snap() else tween(MotionDurations.Data), label = "Station occupancy",
    )
    val meterColor = animateColorAsState(
        occupancyColor, if (reduceMotion) snap() else tween(MotionDurations.Color), label = "Station meter color",
    )
    val orange = Color(0xFFFF9500)
    val shape = CouiShape(20.dp, 2.5f)
    val watchLoading = watchBusyKey == row.key
    val pressInteraction = remember { MutableInteractionSource() }
    val sharedMod = Modifier.sharedDetailBounds(
        sharedTransitionScope, animatedVisibilityScope, "charger_site_card_${row.key}",
    )
    val providerSharedMod = Modifier.sharedDetailBounds(
        sharedTransitionScope, animatedVisibilityScope, "charger_provider_${row.key}", badge = true,
    )

    IrisCard(modifier = modifier.fillMaxWidth().then(sharedMod).bouncyPress(pressInteraction, pressedScale = 0.968f), shape = shape) {
        Column(Modifier.fillMaxWidth().clip(shape)) {
            // Main clickable area
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(
                        interactionSource = pressInteraction,
                        indication = null,
                        role = Role.Button,
                        onClick = onClick,
                    )
                    .padding(start = 16.dp, end = 16.dp, top = 15.dp, bottom = 13.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Top row: [provider tag] + bold name + [pin distance]
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ProviderTag(row.provider, row.providerName, modifier = providerSharedMod)
                    Text(
                        text = row.name,
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Icon(Icons.Outlined.LocationOn, null, tint = iris.grey, modifier = Modifier.size(12.dp))
                        Text(
                            text = ChargerCore.shortDistanceLabel(row.distanceMeters),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 12.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            color = iris.grey,
                        )
                    }
                }

                // Middle row: GIANT free number + "空闲 / N 总数" + [zone] [N 台设备]
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Row(
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RollingCounterText(
                            text = row.freePorts.toString(),
                            style = MaterialTheme.typography.headlineMedium.copy(
                                fontSize = 26.sp,
                                lineHeight = 27.sp,
                            ),
                            fontWeight = FontWeight.Bold,
                            color = if (row.freePorts > 0) idle else muted,
                        )
                        Text(
                            text = when {
                                row.totalPorts <= 0 -> "暂无端口"
                                row.freePorts <= 0 -> "已满"
                                else -> "空闲 / ${row.totalPorts} 总数"
                            },
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 12.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            color = iris.grey,
                            modifier = Modifier.padding(bottom = 2.dp),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.zoneLabel?.let { z ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(iris.chip)
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Text(z, style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp), color = iris.slate)
                            }
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(iris.chip)
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            Text(
                                "${row.deviceCount} 台设备",
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 11.sp,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = iris.slate,
                            )
                        }
                    }
                }

                // Occupancy progress bar + meta row
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Box(
                        Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(iris.chip)
                            .drawBehind {
                                val width = size.width * occupancyFill.value.coerceIn(0f, 1f)
                                if (width > 0f) drawRoundRect(
                                    color = meterColor.value,
                                    size = Size(width, size.height),
                                    cornerRadius = CornerRadius(size.height / 2f),
                                )
                            },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "充电中 ${row.chargingPorts}",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 11.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            color = iris.grey,
                        )
                        Text(
                            text = ChargerCore.occupancyHint(row),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 11.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            fontWeight = FontWeight.SemiBold,
                            color = occupancyColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            // Bottom full-bleed 2-button action strip
            HorizontalDivider(color = iris.hairline, thickness = 0.75.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .background(iris.chip.copy(alpha = 0.36f)),
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .background(if (favorited) orange.copy(alpha = 0.11f) else Color.Transparent)
                        .clickable(role = Role.Button, onClick = onToggleFavorite)
                        .padding(horizontal = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MorphingFavoriteIcon(
                        itemId = row.key,
                        selected = favorited,
                        onToggle = null,
                        activeTint = orange,
                        inactiveTint = iris.slate,
                        iconSize = 14.dp,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = if (favorited) "已收藏" else "收藏站点",
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                        fontWeight = FontWeight.Medium,
                        color = if (favorited) orange else iris.slate,
                        maxLines = 1,
                        modifier = Modifier.padding(start = 6.dp),
                    )
                }
                VerticalDivider(color = iris.hairline, thickness = 0.75.dp)
                val watchEnabled = watchBusyKey == null
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .background(if (watched) iris.irisTint else Color.Transparent)
                        .clickable(enabled = watchEnabled, role = Role.Button, onClick = onToggleWatch)
                        .padding(horizontal = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Notifications,
                        contentDescription = null,
                        tint = when {
                            watched -> iris.iris
                            watchEnabled -> iris.slate
                            else -> iris.grey
                        },
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = when {
                            watchLoading -> "同步中…"
                            watched -> "已订阅提醒"
                            else -> "空闲了提醒我一次"
                        },
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                        fontWeight = FontWeight.Medium,
                        color = when {
                            watched -> iris.iris
                            watchEnabled -> iris.slate
                            else -> iris.grey
                        },
                        maxLines = 1,
                        modifier = Modifier.padding(start = 6.dp),
                    )
                }
            }
        }
    }
}

@Composable
internal fun SocketBadge(label: String, dot: Color, ink: Color = dot) {
    Row(
        modifier = Modifier.background(dot.copy(alpha = 0.13f), CircleShape)
            .padding(horizontal = 9.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(6.dp).background(dot, CircleShape))
        Text(
            label,
            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
            color = ink,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

internal data class StationNavigationPoint(val latitude: String, val longitude: String)

// Charger coordinates are GCJ-02 (or calibrated WGS-84). Resolve to WGS-84 before opening routes.
internal fun stationNavigationPoint(lat: Double?, lng: Double?, displayName: String = ""): StationNavigationPoint? {
    val (wgsLat, wgsLng) = ChargerCore.resolveStationWgs84(displayName, lat, lng) ?: return null
    return StationNavigationPoint(
        String.format(Locale.US, "%.6f", wgsLat),
        String.format(Locale.US, "%.6f", wgsLng),
    )
}

internal fun openStationMap(context: Context, appUrl: String, webUrl: String, onOpened: () -> Unit) {
    fun tryOpen(url: String): Boolean = runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess
    if (tryOpen(appUrl) || tryOpen(webUrl)) {
        onOpened()
    } else {
        Toast.makeText(context, "无法打开地图，请搜索楼栋名", Toast.LENGTH_SHORT).show()
    }
}

internal fun shareStation(context: Context, row: ChargerSiteRow, cached: Boolean) {
    val summary = buildString {
        append("${row.campus().fullName} · ${row.name}（${row.providerName}）")
        append("\n空闲 ${row.freePorts} / ${row.totalPorts} 口 · 充电中 ${row.chargingPorts} 口")
        if (cached) append("\n数据来自缓存，请以现场为准。")
    }
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, summary)
    }
    val chooser = Intent.createChooser(send, "分享状态").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(chooser) }.onFailure {
        Toast.makeText(context, "无法打开分享面板", Toast.LENGTH_SHORT).show()
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
internal fun DevicePortCard(
    siteKey: String,
    device: ChargerStationItem,
    activeLive: ChargeLiveIslandController.LiveTarget? = null,
    modifier: Modifier = Modifier,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    onToggleSocketLive: (ChargerConnector) -> Unit = {},
) {
    val iris = IrisKeepsake.palette
    val idle = chargerIdleInk()
    val busy = chargerBusyInk()
    val fault = chargerFaultInk()
    val muted = Color(0xFF8E8E93)
    val connectors = device.connectors.orEmpty()
    val reduceMotion = LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER
    val free = device.freePorts ?: connectors.count { it.status == "AVAILABLE" }
    val total = device.totalPorts ?: connectors.size
    val rec = remember(connectors) { ChargerCore.recommendPort(connectors) }
    val longest = remember(connectors) { ChargerCore.deviceLongestCharging(connectors) }
    val zoneDetail = ChargerCore.zoneDetailLabel(device.zone)

    IrisCard(shape = CouiShape(18.dp, 2.5f), modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 14.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Header: QY8-01 + [北侧区] + [4/10 空闲]
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = device.stationId,
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp),
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (zoneDetail != null) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(iris.chip)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = zoneDetail,
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                color = iris.slate,
                            )
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(if (free > 0) idle.copy(alpha = 0.14f) else iris.chip)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                ) {
                    Text(
                        text = if (total > 0 && free > 0) "$free/$total 空闲" else if (total > 0) "已满" else "暂无端口",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 11.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        fontWeight = FontWeight.SemiBold,
                        color = if (free > 0) idle else muted,
                    )
                }
            }

            if (connectors.isEmpty()) {
                Text("该设备未返回单口明细，请以现场指示灯为准。", style = MaterialTheme.typography.bodySmall, color = iris.grey)
            } else {
                val perRow = if (connectors.size <= 5) connectors.size.coerceAtLeast(1) else 10
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = iris.ground,
                    border = BorderStroke(0.8.dp, iris.hairline),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        connectors.chunked(perRow).forEach { rowItems ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                rowItems.forEach { c ->
                                    val statusUpper = c.status.uppercase(Locale.ROOT)
                                    val isFree = statusUpper == "AVAILABLE"
                                    val isCharging = statusUpper == "CHARGING"
                                    val isFault = statusUpper == "FAULT"
                                    val isOffline = statusUpper == "OFFLINE"
                                    val isPinned = activeLive?.stationId == device.stationId &&
                                        activeLive.connectorId == c.connectorId.trim()
                                    val barColor = when (statusUpper) {
                                        "AVAILABLE" -> idle
                                        "CHARGING" -> busy
                                        "FAULT" -> fault
                                        else -> muted
                                    }
                                    val fillRatio = if (isCharging) {
                                        (ChargerCore.capProgress(c.elapsedMinutes) / 100f).coerceIn(0.15f, 1f)
                                    } else 1f
                                    val paintedColor = animateColorAsState(
                                        barColor, if (reduceMotion) snap() else tween(MotionDurations.Color), label = "Connector state",
                                    )
                                    val paintedFill = animateFloatAsState(
                                        fillRatio, if (reduceMotion) snap() else tween(MotionDurations.Data), label = "Connector duration",
                                    )
                                    val releaseHalo = remember(siteKey, device.stationId, c.connectorId) { Animatable(0f) }
                                    var wasFree by remember(siteKey, device.stationId, c.connectorId) { mutableStateOf(isFree) }
                                    LaunchedEffect(isFree, reduceMotion) {
                                        val becameFree = isFree && !wasFree
                                        wasFree = isFree
                                        releaseHalo.snapTo(if (becameFree && !reduceMotion) 1f else 0f)
                                        if (becameFree && !reduceMotion) releaseHalo.animateTo(0f, tween(420))
                                    }
                                    val statusText = when (statusUpper) {
                                        "AVAILABLE" -> "空闲"
                                        "CHARGING" -> "充电中"
                                        "FAULT" -> "故障"
                                        "OFFLINE" -> "离线"
                                        else -> "状态未知"
                                    }
                                    val portSharedMod = Modifier.sharedDetailBounds(
                                        sharedTransitionScope, animatedVisibilityScope,
                                        "charger_port_${siteKey}_${device.stationId}_${c.connectorId.trim()}",
                                        clipShape = RoundedCornerShape(6.dp),
                                    )
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .then(portSharedMod)
                                            .clip(RoundedCornerShape(6.dp))
                                            .clickable(role = Role.Button) { onToggleSocketLive(c) }
                                            .padding(vertical = 2.dp)
                                            .semantics(mergeDescendants = true) {
                                                contentDescription = "${c.connectorId} 号口，$statusText${if (isPinned) "，已钉到实况岛" else ""}"
                                            },
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .widthIn(max = 18.dp)
                                                .fillMaxWidth()
                                                .height(44.dp)
                                                .clip(RoundedCornerShape(5.dp))
                                                .background(if (isPinned) iris.iris.copy(alpha = 0.22f) else iris.chip),
                                            contentAlignment = Alignment.BottomCenter,
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .fillMaxHeight()
                                                    .drawBehind {
                                                        val h = size.height * paintedFill.value.coerceIn(0f, 1f)
                                                        drawRoundRect(
                                                            color = paintedColor.value,
                                                            topLeft = Offset(0f, size.height - h),
                                                            size = Size(size.width, h),
                                                            cornerRadius = CornerRadius(4.dp.toPx()),
                                                        )
                                                        val halo = releaseHalo.value
                                                        if (halo > 0f) drawCircle(
                                                            color = Color.White.copy(alpha = 0.36f * halo),
                                                            radius = size.height * (0.12f + (1f - halo) * 0.6f),
                                                        )
                                                    },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (isFault || isOffline) {
                                                    Text(
                                                        text = if (isFault) "!" else "×",
                                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                                        fontWeight = FontWeight.Bold,
                                                        color = Color.White,
                                                    )
                                                }
                                            }
                                        }
                                        Text(
                                            text = if (isPinned) "●${c.connectorId}" else c.connectorId.ifBlank { "—" },
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontSize = 10.sp,
                                                lineHeight = 11.sp,
                                                fontFeatureSettings = "tnum",
                                            ),
                                            fontWeight = if (isFree || isPinned) FontWeight.Bold else FontWeight.Normal,
                                            color = when {
                                                isPinned -> iris.iris
                                                isFree -> idle
                                                else -> iris.grey
                                            },
                                            maxLines = 1,
                                        )
                                    }
                                }
                                repeat(perRow - rowItems.size) {
                                    Box(Modifier.weight(1f))
                                }
                            }
                        }
                    }
                }
            }

            if (longest != null || rec.isNotBlank()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (longest != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.weight(1f).padding(end = 8.dp),
                        ) {
                            Icon(Icons.Outlined.Schedule, null, tint = iris.grey, modifier = Modifier.size(12.dp))
                            Text(
                                text = "已充 ${longest.elapsed} · ${longest.sub}",
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 11.sp,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = iris.grey,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    } else {
                        Box(Modifier.weight(1f))
                    }
                    if (rec.isNotBlank()) {
                        Text(
                            text = "推荐 $rec 号",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 11.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            fontWeight = FontWeight.SemiBold,
                            color = idle,
                        )
                    }
                }
            }
        }
    }
}

private val chargerBannerCache = object : LruCache<String, ImageBitmap>(12) {}

internal suspend fun loadAnnouncementBitmap(url: String): ImageBitmap? = withContext(Dispatchers.IO) {
    val clean = url.trim()
    if (!clean.startsWith("https://", ignoreCase = true)) return@withContext null
    synchronized(chargerBannerCache) { chargerBannerCache.get(clean) }?.let { return@withContext it }
    runCatching {
        val conn = (URL(clean).openConnection() as HttpURLConnection).apply {
            connectTimeout = 5_000
            readTimeout = 5_000
            instanceFollowRedirects = true
        }
        try {
            if (conn.responseCode !in 200..299) return@runCatching null
            conn.inputStream.use { stream ->
                BitmapFactory.decodeStream(stream)?.asImageBitmap()?.also { bmp ->
                    synchronized(chargerBannerCache) { chargerBannerCache.put(clean, bmp) }
                }
            }
        } finally {
            conn.disconnect()
        }
    }.getOrNull()
}

@Composable
private fun ChargerAnnouncementCarousel(
    announcements: List<ChargerAnnouncement>,
    onOpenLink: (String) -> Unit,
    onExposed: ((ChargerAnnouncement, Int) -> Unit)? = null,
    onItemClick: ((ChargerAnnouncement, Int) -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    var detailItem by remember { mutableStateOf<ChargerAnnouncement?>(null) }
    var announcementImage by remember { mutableStateOf<MotionImage?>(null) }
    val items = remember(announcements) {
        if (announcements.isNotEmpty()) announcements
        else listOf(ChargerAnnouncement(label = "公告", title = "空闲状态由各运营商同步，实际使用以现场为准。"))
    }
    val pagerState = rememberPagerState(pageCount = { items.size })

    LaunchedEffect(pagerState.currentPage, items, announcements.isNotEmpty()) {
        if (announcements.isNotEmpty() && pagerState.currentPage in items.indices) {
            onExposed?.invoke(items[pagerState.currentPage], pagerState.currentPage)
        }
    }

    LaunchedEffect(items.size) {
        if (items.size <= 1) return@LaunchedEffect
        while (true) {
            delay(5_000L)
            val next = (pagerState.currentPage + 1) % items.size
            pagerState.animateScrollToPage(next)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        HorizontalPager(state = pagerState, modifier = Modifier.fillMaxWidth()) { index ->
            val item = items[index]
            val isAd = item.label.contains("广告") || item.label.equals("ad", ignoreCase = true)
            val badgeText = when {
                isAd -> "广告"
                item.label.isNotBlank() -> item.label
                else -> "公告"
            }
            val imageCoordinates = remember(item.imageUrl) { arrayOfNulls<LayoutCoordinates>(1) }
            var coverBitmap by remember(item.imageUrl) {
                mutableStateOf(
                    item.imageUrl.trim().takeIf { it.startsWith("https://", ignoreCase = true) }?.let {
                        synchronized(chargerBannerCache) { chargerBannerCache.get(it) }
                    },
                )
            }
            LaunchedEffect(item.imageUrl) {
                if (coverBitmap == null && item.imageUrl.startsWith("https://", ignoreCase = true)) {
                    coverBitmap = loadAnnouncementBitmap(item.imageUrl)
                }
            }

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        if (announcements.isNotEmpty()) onItemClick?.invoke(item, index)
                        if (item.linkUrl.isNotBlank() && announcements.isNotEmpty()) onOpenLink(item.linkUrl)
                        else if (announcements.isNotEmpty()) {
                            val image = coverBitmap
                            if (image != null) announcementImage = MotionImage(image, imageCoordinates[0]?.motionBoundsOnScreen())
                            else detailItem = item
                        }
                    },
                shape = CouiShape(18.dp, 2.5f),
                color = iris.card,
                border = BorderStroke(0.75.dp, iris.hairline),
            ) {
                if (coverBitmap != null) {
                    Box(modifier = Modifier.fillMaxWidth().height(160.dp)) {
                        Image(
                            bitmap = checkNotNull(coverBitmap),
                            contentDescription = item.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize().onGloballyPositioned { imageCoordinates[0] = it },
                        )
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(10.dp)
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.65f))
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                        ) {
                            Text(
                                text = badgeText,
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                        }
                        if (item.title.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .fillMaxWidth()
                                    .background(Color.Black.copy(alpha = 0.56f))
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                            ) {
                                Text(
                                    text = item.title,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color.White,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (isAd) Color(0xFFFF9500) else iris.ink)
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text(
                                text = badgeText,
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp),
                                fontWeight = FontWeight.SemiBold,
                                color = if (isAd) Color.White else iris.card,
                            )
                        }
                        Text(
                            text = item.title.ifBlank { "点击查看公告详情" },
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (announcements.isNotEmpty()) {
                            Text(
                                text = if (item.linkUrl.isNotBlank()) "打开" else "全文",
                                style = MaterialTheme.typography.labelMedium.copy(fontSize = 13.sp),
                                color = iris.grey,
                            )
                        }
                    }
                }
            }
        }
        if (items.size > 1) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                repeat(items.size) { idx ->
                    val active = pagerState.currentPage == idx
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 3.dp)
                            .size(width = if (active) 18.dp else 6.dp, height = 6.dp)
                            .clip(CircleShape)
                            .background(if (active) iris.iris else iris.hairline),
                    )
                }
            }
        }
    }

    announcementImage?.let { MotionImageViewer(it, "充电公告图片", onDismiss = { announcementImage = null }) }
    detailItem?.let { current ->
        Dialog(onDismissRequest = { detailItem = null }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Surface(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).widthIn(max = 420.dp),
                shape = CouiShape(24.dp, 2.5f),
                color = iris.card,
                border = BorderStroke(0.75.dp, iris.hairline),
            ) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(current.label.ifBlank { "充电服务公告" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = iris.ink)
                    Text(current.title, style = MaterialTheme.typography.bodyMedium, color = iris.body)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (current.linkUrl.isNotBlank()) {
                            LiquidButton(
                                text = "打开链接",
                                onClick = {
                                    detailItem = null
                                    onOpenLink(current.linkUrl)
                                },
                                modifier = Modifier.weight(1f),
                            )
                        }
                        LiquidButton(
                            text = "知道了",
                            onClick = { detailItem = null },
                            primary = current.linkUrl.isBlank(),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}
