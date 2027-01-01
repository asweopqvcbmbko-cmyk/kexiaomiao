package cn.edu.haust.campusassistant.feature.chargers

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.QrCodeScanner
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.MotionImage
import cn.edu.haust.campusassistant.core.designsystem.MotionImageViewer
import cn.edu.haust.campusassistant.core.designsystem.fitMotionImage
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import cn.edu.haust.campusassistant.core.designsystem.RollingCounterText
import cn.edu.haust.campusassistant.core.designsystem.MorphingFavoriteIcon
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.PredictiveBackContainer
import cn.edu.haust.campusassistant.core.designsystem.sharedDetailBounds
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.scraper.chargers.ChargerConnector
import cn.edu.haust.scraper.chargers.ChargerCore
import cn.edu.haust.scraper.chargers.ChargerSiteContentItem
import cn.edu.haust.scraper.chargers.ChargerSiteDetailResponse
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.chargers.ChargerStationItem
import com.itos.coui.shape.CouiShape

@OptIn(ExperimentalLayoutApi::class, ExperimentalSharedTransitionApi::class)
@Composable
internal fun ChargerSiteDetailScreen(
    row: ChargerSiteRow,
    detail: ChargerSiteDetailResponse?,
    loading: Boolean,
    error: String?,
    favorited: Boolean,
    watched: Boolean,
    watchBusy: Boolean,
    watchLoading: Boolean,
    siteNoticeText: String? = null,
    siteContent: ChargerSiteContentItem? = null,
    bottomPadding: Dp = 16.dp,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    predictiveBackEnabled: Boolean = true,
    onToggleFavorite: () -> Unit,
    onToggleWatch: () -> Unit,
    onLocateMap: () -> Unit,
    onShare: () -> Unit,
    onRetry: () -> Unit,
    onOpenPort: (ChargerStationItem, ChargerConnector) -> Unit,
    onJumpMiniProgram: (() -> Unit)? = null,
    onBack: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val idle = chargerIdleInk()
    val busy = chargerBusyInk()
    val muted = Color(0xFF8E8E93)
    val context = LocalContext.current
    val haptics = rememberNativeHaptics()
    var zone by rememberSaveable(row.key) { mutableStateOf("all") }
    var zoomedNoticeImage by remember { mutableStateOf<MotionImage?>(null) }
    val activeLive by ChargeLiveIslandController.activeTarget.collectAsStateWithLifecycle()
    LaunchedEffect(context) { ChargeLiveIslandController.loadTarget(context) }

    val allConnectors = remember(detail) { detail?.devices?.flatMap { it.connectors.orEmpty() }.orEmpty() }
    val totalCount = detail?.totalPorts ?: row.totalPorts
    val freeCount = detail?.freePorts ?: row.freePorts
    val chargingCount = detail?.chargingPorts ?: row.chargingPorts
    val faultOnlyCount = remember(allConnectors) { allConnectors.count { it.status.equals("FAULT", ignoreCase = true) } }
    val offlineOnlyCount = remember(allConnectors) { allConnectors.count { it.status.equals("OFFLINE", ignoreCase = true) } }
    val faultCount = if (allConnectors.isNotEmpty()) {
        faultOnlyCount + offlineOnlyCount
    } else {
        (totalCount - freeCount - chargingCount).coerceAtLeast(0)
    }
    val deviceCount = detail?.devices?.size?.takeIf { it > 0 } ?: row.deviceCount
    val updatedClock = remember(detail) {
        formatChargerClock(detail?.generatedAt ?: detail?.devices?.firstOrNull { !it.syncedAt.isNullOrBlank() }?.syncedAt)
    }
    val jump = remember(detail, row) {
        detail?.devices?.firstNotNullOfOrNull { it.jump?.takeIf { j -> !j.appId.isNullOrBlank() } }
            ?: row.jump?.takeIf { !it.appId.isNullOrBlank() }
    }
    val jumpAppId = jump?.appId?.takeIf(String::isNotBlank)
    val jumpName = jump?.name?.takeIf(String::isNotBlank) ?: row.providerName
    val deviceIds = remember(detail, row) {
        val ids = detail?.devices?.map { it.stationId }?.filter(String::isNotBlank).orEmpty()
        ids.ifEmpty { row.stationIds }
    }
    val navTarget = "${row.campus().fullName} ${row.name}"
    val navPoint = remember(row.name, row.lat, row.lng) { stationNavigationPoint(row.lat, row.lng, row.name) }

    val zones = listOf("all", "north", "south")
    val splitZones = remember(detail) {
        detail != null &&
            detail.devices.any { it.zone == "north" } &&
            detail.devices.any { it.zone == "south" }
    }
    val visibleDevices = remember(detail, splitZones, zone) {
        detail?.devices.orEmpty().filter {
            !splitZones || zone == "all" || it.zone == zone || (zone == "north" && it.zone.isNullOrBlank())
        }
    }
    val subtitleText = listOfNotNull(
        row.providerName,
        row.zoneLabel,
        row.distanceMeters?.let { ChargerCore.shortDistanceLabel(it) },
    ).joinToString(" · ")

    val siteCardSharedMod = Modifier.sharedDetailBounds(
        sharedTransitionScope, animatedVisibilityScope, "charger_site_card_${row.key}",
    )
    val providerSharedMod = Modifier.sharedDetailBounds(
        sharedTransitionScope, animatedVisibilityScope, "charger_provider_${row.key}", badge = true,
    )

    PredictiveBackContainer(
        enabled = predictiveBackEnabled && zoomedNoticeImage == null,
        onBack = onBack,
        modifier = Modifier.fillMaxSize().background(iris.ground),
    ) {
        LiquidDetailScaffold(
            title = row.name,
            subtitle = subtitleText,
            onBack = onBack,
            modifier = Modifier.background(iris.ground),
            actions = {
                LiquidCircleButton(
                    onClick = onRetry,
                    contentDescription = "刷新站点",
                    size = 38.dp,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Refresh,
                        contentDescription = null,
                        tint = iris.ink,
                        modifier = Modifier.align(Alignment.Center).size(18.dp),
                    )
                }
            },
        ) { insets ->
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = IrisDimens.SidePadding,
                    end = IrisDimens.SidePadding,
                    top = insets.calculateTopPadding() + 10.dp,
                    bottom = bottomPadding + 24.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item(key = "site_summary") {
                    IrisCard(Modifier.fillMaxWidth().then(siteCardSharedMod), shape = CouiShape(20.dp, 2.5f)) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 15.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    ProviderTag(row.provider, row.providerName, modifier = providerSharedMod)
                                    if (row.provider == "isfdz") {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(iris.chip)
                                                .padding(horizontal = 8.dp, vertical = 2.dp),
                                        ) {
                                            Text(
                                                text = "快充兼容",
                                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                                                color = iris.slate,
                                            )
                                        }
                                    }
                                }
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

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(iris.ground)
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "$deviceCount 台设备 · 共 $totalCount 个充电口",
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontSize = 12.sp,
                                        fontFeatureSettings = "tnum",
                                    ),
                                    color = iris.slate,
                                )
                                if (!updatedClock.isNullOrBlank()) {
                                    Text(
                                        text = "更新于 $updatedClock",
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = 11.sp,
                                            fontFeatureSettings = "tnum",
                                        ),
                                        color = iris.grey,
                                    )
                                }
                            }

                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TintedSiteKpi(
                                    label = "空闲可用",
                                    value = "$freeCount",
                                    valueColor = idle,
                                    containerColor = idle.copy(alpha = 0.11f),
                                    modifier = Modifier.weight(1f),
                                )
                                TintedSiteKpi(
                                    label = "正在充电",
                                    value = "$chargingCount",
                                    valueColor = busy,
                                    containerColor = busy.copy(alpha = 0.11f),
                                    modifier = Modifier.weight(1f),
                                )
                                TintedSiteKpi(
                                    label = "故障/离线",
                                    value = "$faultCount",
                                    valueColor = muted,
                                    containerColor = iris.chip,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }

                item(key = "site_actions_chips") {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SiteActionChip(
                            icon = null,
                            favorite = row.key to favorited,
                            label = if (favorited) "已收藏" else "收藏楼栋",
                            filledIris = favorited,
                            onClick = onToggleFavorite,
                        )
                        SiteActionChip(
                            icon = Icons.Outlined.Notifications,
                            label = when {
                                watchLoading -> "同步中…"
                                watched -> "已订阅提醒"
                                else -> "空了提醒我一次"
                            },
                            filledIris = watched,
                            enabled = !watchBusy,
                            onClick = onToggleWatch,
                        )
                        SiteActionChip(
                            icon = Icons.Outlined.ContentCopy,
                            label = "复制楼栋与设备号",
                            onClick = {
                                val text = buildString {
                                    append("${row.campus().fullName} ${row.name}")
                                    if (deviceIds.isNotEmpty()) append("\n设备号：${deviceIds.joinToString("、")}")
                                }
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("充电站信息", text))
                                haptics.perform(HapticKind.CONFIRM)
                                Toast.makeText(context, "已复制楼栋与设备号", Toast.LENGTH_SHORT).show()
                            },
                        )
                        SiteActionChip(
                            icon = null,
                            label = "高德步行导航",
                            onClick = {
                                val encoded = Uri.encode(navTarget)
                                val app = if (navPoint != null) {
                                    "androidamap://route/plan/?sourceApplication=kexiaomiao&dlat=${navPoint.latitude}&dlon=${navPoint.longitude}&dname=$encoded&dev=1&t=2"
                                } else {
                                    "androidamap://poi?sourceApplication=kexiaomiao&keywords=$encoded&dev=1"
                                }
                                val web = if (navPoint != null) {
                                    "https://uri.amap.com/marker?position=${navPoint.longitude},${navPoint.latitude}&name=$encoded&src=kexiaomiao&callnative=1"
                                } else {
                                    "https://uri.amap.com/search?keyword=$encoded&city=410300&callnative=1"
                                }
                                openStationMap(context, app, web) {}
                            },
                        )
                        SiteActionChip(
                            icon = null,
                            label = "百度步行导航",
                            onClick = {
                                val encoded = Uri.encode(navTarget)
                                val dest = navPoint?.let { Uri.encode("latlng:${it.latitude},${it.longitude}|name:$navTarget") }
                                val app = if (dest != null) {
                                    "baidumap://map/direction?destination=$dest&coord_type=wgs84&mode=walking&src=andr.haust.kexiaomiao"
                                } else {
                                    "baidumap://map/place/search?query=$encoded&region=${Uri.encode("洛阳市")}&src=andr.haust.kexiaomiao"
                                }
                                val web = if (dest != null) {
                                    "https://api.map.baidu.com/direction?destination=$dest&coord_type=wgs84&mode=walking&output=html&src=webapp.haust.kexiaomiao"
                                } else {
                                    "https://map.baidu.com/search/$encoded/"
                                }
                                openStationMap(context, app, web) {}
                            },
                        )
                        SiteActionChip(
                            icon = Icons.Outlined.Map,
                            label = "3D 地图",
                            onClick = onLocateMap,
                        )
                        SiteActionChip(
                            icon = Icons.Outlined.Share,
                            label = "分享",
                            onClick = onShare,
                        )
                    }
                }

                // Editorial site content (only rendered if backend config or explicit notice has real content)
                val hasBanner = siteContent != null && (
                    siteContent.bannerImage.isNotBlank() ||
                        siteContent.bannerTitle.isNotBlank() ||
                        siteContent.rate.isNotBlank()
                    )
                val rateLines = siteContent?.rateDetails?.filter(String::isNotBlank).orEmpty()
                val noticeLines = siteContent?.noticeLines?.filter(String::isNotBlank).orEmpty()
                val hasNoticeImg = siteContent?.noticeImage?.isNotBlank() == true
                val hasNoticeCard = noticeLines.isNotEmpty() || hasNoticeImg || !siteNoticeText.isNullOrBlank()

                if (hasBanner && siteContent != null) {
                    item(key = "site_banner") {
                        SiteBannerCard(content = siteContent)
                    }
                }
                if (rateLines.isNotEmpty()) {
                    item(key = "site_rate_details") {
                        SiteBulletCard(title = "充电资费", lines = rateLines)
                    }
                }
                if (hasNoticeCard) {
                    item(key = "site_notice") {
                        val lines = if (noticeLines.isNotEmpty()) noticeLines
                        else listOfNotNull(siteNoticeText?.takeIf(String::isNotBlank))
                        SiteNoticeCard(
                            title = siteContent?.noticeTitle?.takeIf(String::isNotBlank) ?: "充电须知",
                            lines = lines,
                            noticeImageUrl = siteContent?.noticeImage.orEmpty(),
                            onZoomImage = { zoomedNoticeImage = it },
                        )
                    }
                }

                when {
                    loading -> {
                        item(key = "site_loading") {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                repeat(2) { index ->
                                    IrisLoadingState(if (index == 0) "正在读取设备和充电口…" else "正在同步设备状态…")
                                }
                            }
                        }
                    }
                    error != null -> {
                        item(key = "site_error") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Text(
                                        text = "$error，当前显示列表统计。",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.error,
                                    )
                                    LiquidButton(text = "重试", onClick = onRetry, primary = false, height = 38.dp)
                                }
                            }
                        }
                    }
                    detail != null -> {
                        if (splitZones) {
                            item(key = "site_zone_switch") {
                                LiquidSegmentedControl(
                                    items = listOf("全部设备", "北区", "南区"),
                                    selectedIndex = zones.indexOf(zone).coerceAtLeast(0),
                                    onSelect = { zone = zones[it] },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }

                        if (detail.devices.any { !it.connectors.isNullOrEmpty() }) {
                            item(key = "site_legend") {
                                IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(14.dp, 2.5f)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        LegendDotLabel("空闲 (可扫码)", idle)
                                        LegendDotLabel("占用中 · 柱高=时长", busy)
                                        LegendDotLabel("故障/离线", muted)
                                    }
                                }
                            }
                        }

                        activeLive?.let { live ->
                            item(key = "site_live_banner") {
                                Surface(
                                    shape = CouiShape(14.dp, 2.5f),
                                    color = iris.irisTint,
                                    border = BorderStroke(0.75.dp, iris.iris.copy(alpha = 0.35f)),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                text = "充电实况岛运行中 · ${live.displayName} ${live.connectorId}号口",
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.SemiBold,
                                                color = iris.ink,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = "设备 ${live.stationId} · 每 5 分钟自动同步并盯口提醒",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = iris.grey,
                                            )
                                        }
                                        LiquidChip(
                                            text = "关闭",
                                            selected = false,
                                            onClick = {
                                                ChargeLiveIslandController.stop(context)
                                                Toast.makeText(context, "已关闭充电实况岛", Toast.LENGTH_SHORT).show()
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        if (visibleDevices.isEmpty()) {
                            item(key = "site_empty_devices") {
                                Text(
                                    text = "该站点未返回设备明细，请以现场指示灯为准。",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = iris.grey,
                                )
                            }
                        } else {
                            items(visibleDevices, key = { "${it.provider}|${it.stationId}" }) { device ->
                                DevicePortCard(
                                    siteKey = row.key,
                                    device = device,
                                    modifier = Modifier.animateItem(),
                                    activeLive = activeLive,
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    onToggleSocketLive = { connector ->
                                        onOpenPort(device, connector)
                                    },
                                )
                            }
                        }

                        // Inline scan card (cc-jump-card)
                        item(key = "site_jump_card") {
                            IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(18.dp, 2.5f)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            text = "去扫码充电",
                                            style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                                            fontWeight = FontWeight.Bold,
                                            color = iris.ink,
                                        )
                                        Text(
                                            text = if (jumpAppId != null) "在 $jumpName 小程序扫码"
                                            else "请到 ${row.providerName} 小程序扫码",
                                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp),
                                            color = iris.grey,
                                        )
                                    }
                                    if (jumpAppId != null) {
                                        LiquidButton(
                                            text = "打开小程序",
                                            leadingIcon = Icons.Outlined.QrCodeScanner,
                                            onClick = {
                                                onJumpMiniProgram?.invoke()
                                                openChargerMiniProgram(context, jumpAppId)
                                            },
                                            primary = true,
                                            height = 38.dp,
                                            contentPadding = PaddingValues(horizontal = 14.dp),
                                        )
                                    }
                                }
                            }
                        }

                        // Footer stats note
                        item(key = "site_footer_stats") {
                            Text(
                                text = "共 $totalCount 个插口 · 空闲 $freeCount · 充电中 $chargingCount · 故障 $faultOnlyCount · 离线 $offlineOnlyCount · 点击任意插口查看 12 小时进度与单口提醒",
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 11.sp,
                                    lineHeight = 16.sp,
                                    fontFeatureSettings = "tnum",
                                ),
                                color = iris.grey,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    zoomedNoticeImage?.let { image ->
        MotionImageViewer(image, "充电须知大图", onDismiss = { zoomedNoticeImage = null })
    }
}

@Composable
private fun TintedSiteKpi(
    label: String,
    value: String,
    valueColor: Color,
    containerColor: Color,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(containerColor)
            .padding(horizontal = 6.dp, vertical = 11.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        RollingCounterText(
            text = value,
            style = MaterialTheme.typography.headlineSmall.copy(
                fontSize = 24.sp,
                lineHeight = 26.sp,
                fontFeatureSettings = "tnum",
            ),
            fontWeight = FontWeight.Bold,
            color = valueColor,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = iris.slate,
            maxLines = 1,
        )
    }
}

@Composable
private fun SiteBannerCard(content: ChargerSiteContentItem) {
    val iris = IrisKeepsake.palette
    var bmp by remember(content.bannerImage) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(content.bannerImage) {
        if (content.bannerImage.startsWith("https://", ignoreCase = true)) {
            bmp = loadAnnouncementBitmap(content.bannerImage)
        }
    }
    IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(16.dp, 2.5f)) {
        if (bmp != null) {
            Box(Modifier.fillMaxWidth().height(96.dp)) {
                Image(
                    bitmap = checkNotNull(bmp),
                    contentDescription = content.bannerTitle,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                listOf(Color.Transparent, iris.card.copy(alpha = 0.92f), iris.card),
                            ),
                        )
                        .padding(start = 12.dp, end = 12.dp, top = 16.dp, bottom = 8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        Text(
                            text = content.bannerTitle,
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f).padding(end = 8.dp),
                        )
                        if (content.rate.isNotBlank()) {
                            Text(
                                text = content.rate,
                                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                                color = iris.slate,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = content.bannerTitle.ifBlank { "充电提示" },
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp),
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(end = 10.dp),
                )
                if (content.rate.isNotBlank()) {
                    Text(
                        text = content.rate,
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                        color = iris.slate,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun SiteBulletCard(title: String, lines: List<String>) {
    val iris = IrisKeepsake.palette
    IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(16.dp, 2.5f)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp),
                fontWeight = FontWeight.Bold,
                color = iris.ink,
            )
            lines.forEach { line ->
                Text(
                    text = "•  $line",
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, lineHeight = 20.sp),
                    color = iris.body,
                )
            }
        }
    }
}

@Composable
private fun SiteNoticeCard(
    title: String,
    lines: List<String>,
    noticeImageUrl: String,
    onZoomImage: (MotionImage) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val imageCoordinates = remember(noticeImageUrl) { arrayOfNulls<LayoutCoordinates>(1) }
    var thumb by remember(noticeImageUrl) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(noticeImageUrl) {
        if (noticeImageUrl.startsWith("https://", ignoreCase = true)) {
            thumb = loadAnnouncementBitmap(noticeImageUrl)
        }
    }
    IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(16.dp, 2.5f)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp),
                fontWeight = FontWeight.Bold,
                color = iris.ink,
            )
            lines.forEach { line ->
                Text(
                    text = "•  $line",
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, lineHeight = 20.sp),
                    color = iris.body,
                )
            }
            thumb?.let { bmp ->
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                        .height(124.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(iris.ground)
                        .onGloballyPositioned { imageCoordinates[0] = it }
                        .clickable {
                            onZoomImage(MotionImage(bmp, imageCoordinates[0]?.motionBoundsOnScreen()?.let { fitMotionImage(it, bmp) }))
                        },
                ) {
                    Image(
                        bitmap = bmp,
                        contentDescription = "充电须知配图（点击放大）",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun LegendDotLabel(label: String, color: Color) {
    val iris = IrisKeepsake.palette
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(color))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = iris.slate,
            maxLines = 1,
        )
    }
}

@Composable
private fun SiteActionChip(
    icon: ImageVector?,
    label: String,
    filledIris: Boolean = false,
    favorite: Pair<String, Boolean>? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val fg = when {
        !enabled -> iris.grey
        filledIris -> Color.White
        else -> iris.ink
    }
    Surface(
        shape = CircleShape,
        color = if (filledIris) iris.iris else iris.card,
        border = BorderStroke(0.75.dp, if (filledIris) iris.iris else iris.hairline),
        modifier = Modifier
            .clip(CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 13.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (favorite != null) {
                MorphingFavoriteIcon(
                    itemId = favorite.first,
                    selected = favorite.second,
                    onToggle = null,
                    activeTint = fg,
                    inactiveTint = fg,
                    iconSize = 15.dp,
                )
            } else if (icon != null) {
                Icon(icon, null, tint = fg, modifier = Modifier.size(15.dp))
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                fontWeight = FontWeight.SemiBold,
                color = fg,
                maxLines = 1,
            )
        }
    }
}

internal fun openChargerMiniProgram(context: Context, appId: String) {
    val clean = appId.trim()
    if (clean.isEmpty()) {
        Toast.makeText(context, "未配置小程序跳转信息", Toast.LENGTH_SHORT).show()
        return
    }
    val uri = Uri.parse("weixin://dl/business/?appid=${Uri.encode(clean)}")
    val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(intent) }.onFailure {
        Toast.makeText(context, "无法唤起微信扫码小程序，请打开微信扫描设备二维码", Toast.LENGTH_SHORT).show()
    }
}
