package cn.edu.haust.campusassistant.feature.home

import android.content.Context
import android.widget.Toast
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import cn.edu.haust.campusassistant.core.designsystem.MotionBottomPanel
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.database.ElectricityBalanceCache
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LiquidSelectionTrack
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.campusassistant.core.designsystem.pressScale
import cn.edu.haust.campusassistant.core.designsystem.readableInk
import cn.edu.haust.campusassistant.core.fitness.FitnessRecords
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.readLegacyCampusCardBalance
import cn.edu.haust.campusassistant.feature.schedule.SchoolLocalStorage
import cn.edu.haust.campusassistant.feature.schedule.cleanCourseName
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.PeriodSchedule
import com.itos.coui.shape.CouiShape
import java.time.LocalDate
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

internal data class HomePowerSummary(
    val headline: String,
    val detail: String,
    val isLow: Boolean = false,
    val amount: String? = null,
    val unit: String = "",
    val roomLabel: String = "",
    val statusLabel: String = "",
    val progress: Float? = null,
)

internal data class HomeCardSummary(
    val headline: String,
    val detail: String,
)

internal data class HomeSchoolSnapshot(
    val aircon: HomePowerSummary,
    val dorm: HomePowerSummary,
    val card: HomeCardSummary,
    val fitness: String?,
) {
    fun power(tab: HomePowerTab): HomePowerSummary = when (tab) {
        HomePowerTab.AIRCON -> aircon
        HomePowerTab.DORM -> dorm
    }
}

internal data class HomeParcelsSummary(
    val count: Int,
    val stations: String,
)

internal val homeFoodChoices: List<Pair<String, String>> = listOf(
    "嘉园一楼 · 麻辣香锅" to "开元校区 · 嘉园餐厅",
    "嘉园二楼 · 铁板炒饭" to "开元校区 · 嘉园餐厅",
    "菁园一楼 · 牛肉拉面" to "开元校区 · 菁园餐厅",
    "菁园二楼 · 脆皮鸡拌饭" to "开元校区 · 菁园餐厅",
    "乾园一楼 · 刀削面" to "开元校区 · 乾园餐厅",
    "西苑一楼 · 瓦罐煨汤" to "西苑校区 · 一食堂",
    "西苑二楼 · 黄焖鸡米饭" to "西苑校区 · 二食堂",
    "校外小吃街 · 烤冷面" to "周边美食 · 人气宵夜",
)

@Composable
internal fun rememberHomeSchoolData(
    username: String,
    enabled: Boolean,
    loadCard: Boolean,
): HomeSchoolSnapshot {
    val context = LocalContext.current
    val store = remember(context, enabled) { if (enabled) SchoolLocalStorage.from(context) else null }
    val settings = store?.settings?.collectAsState(initial = AppSettings())?.value
        ?.takeIf { username.isNotBlank() && it.activeUsername == username }
    val owner = store?.owner?.collectAsState()?.value?.takeIf { it.username == username }

    val fitness = key(store, owner) {
        val records = remember(store, owner) { FitnessRecords.observe(store, owner) }
        records?.collectAsState(initial = null)?.value?.records?.firstOrNull()?.total
            ?.toDoubleOrNull()?.takeIf(Double::isFinite)?.let { "体测最新 ${formatHomeAmount(it)} 分" }
    }
    val cardBalance = key(owner, loadCard) {
        produceState<Double?>(null, context, owner, loadCard) {
            if (loadCard && owner != null) {
                value = readLegacyCampusCardBalance(context, owner.username)
            }
        }.value
    }

    return HomeSchoolSnapshot(
        aircon = powerSummary(username, HomePowerTab.AIRCON, settings?.airconRoomJson, settings?.airconBalance),
        dorm = powerSummary(username, HomePowerTab.DORM, settings?.dormRoomJson, settings?.dormBalance),
        card = when {
            username.isBlank() -> HomeCardSummary("登录查看余额", "登录教务后查看")
            cardBalance != null -> HomeCardSummary("余额 ${String.format(Locale.SIMPLIFIED_CHINESE, "%.2f", cardBalance)} 元", "旧版校园卡缓存")
            else -> HomeCardSummary("余额未同步", "暂无本地校园卡读数")
        },
        fitness = fitness,
    )
}

private fun extractPowerRoomLabel(roomJson: String?): String {
    val raw = roomJson?.trim().orEmpty()
    if (raw.isEmpty()) return ""
    return runCatching {
        val obj = JSONObject(raw)
        listOf(
            obj.optString("buildingName"),
            obj.optString("building"),
            obj.optString("roomName"),
            obj.optString("room"),
            obj.optString("label"),
        ).map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(2).joinToString(" ")
    }.getOrDefault("")
}

private fun powerSummary(
    username: String,
    tab: HomePowerTab,
    roomJson: String?,
    balance: ElectricityBalanceCache?,
): HomePowerSummary {
    val label = if (tab == HomePowerTab.AIRCON) "空调电费" else "照明电费"
    val yuan = balance?.yuan
    val kwh = balance?.kwh
    val roomLabel = extractPowerRoomLabel(roomJson)
    val isLow = (kwh != null && kwh <= 30.0) || (kwh == null && yuan != null && yuan <= 20.0)
    val headline = when {
        yuan != null -> "$label ${formatHomeAmount(yuan)} 元"
        kwh != null -> "${label}余量 ${formatHomeAmount(kwh)} kWh"
        username.isBlank() -> "登录后查询"
        roomJson == null -> "待读取 $label"
        roomJson.isBlank() -> "尚未绑定宿舍"
        else -> "${label}未同步"
    }
    val amount = when {
        yuan != null -> formatHomeAmount(yuan)
        kwh != null -> formatHomeAmount(kwh)
        else -> null
    }
    val unit = when {
        yuan != null -> "元"
        kwh != null -> "kWh"
        else -> ""
    }
    val statusLabel = when {
        amount == null -> ""
        isLow -> "余量偏低"
        (kwh != null && kwh >= 60.0) || (yuan != null && yuan >= 50.0) -> "余量充裕"
        else -> "余量正常"
    }
    val progress = when {
        kwh != null -> (kwh / 100.0).toFloat().coerceIn(0.06f, 1f)
        yuan != null -> (yuan / 100.0).toFloat().coerceIn(0.06f, 1f)
        else -> null
    }
    val detail = when {
        yuan != null && kwh != null -> "上次读数 · 剩余 ${formatHomeAmount(kwh)} kWh"
        yuan != null || kwh != null -> "上次读数 · 点击查看明细或充值"
        username.isBlank() -> "登录教务后自动同步宿舍电费"
        else -> "点击绑定宿舍并查询电费"
    }
    return HomePowerSummary(
        headline = headline,
        detail = detail,
        isLow = isLow,
        amount = amount,
        unit = unit,
        roomLabel = roomLabel,
        statusLabel = statusLabel,
        progress = progress,
    )
}

private fun formatHomeAmount(value: Double): String = String.format(Locale.SIMPLIFIED_CHINESE, "%.1f", value)

@Composable
internal fun homeParcels(): HomeParcelsSummary {
    val context = LocalContext.current
    return remember {
        runCatching {
            val prefs = context.getSharedPreferences("haust_native_parcels_v1", Context.MODE_PRIVATE)
            val arr = JSONArray(prefs.getString("items", "[]"))
            var pending = 0
            val stations = LinkedHashSet<String>()
            for (i in 0 until arr.length()) {
                val row = arr.optJSONObject(i) ?: continue
                if (!row.optBoolean("picked", false)) {
                    pending++
                    val st = row.optString("station").trim()
                    if (st.isNotBlank()) stations.add(st)
                }
            }
            HomeParcelsSummary(
                count = pending,
                stations = stations.take(2).joinToString(" · "),
            )
        }.getOrDefault(HomeParcelsSummary(0, ""))
    }
}

internal data class HomeNoticePreview(
    val title: String,
    val sourceName: String,
    val date: String,
)

@Composable
internal fun homeRecentNotices(): List<HomeNoticePreview> {
    val context = LocalContext.current
    return remember {
        runCatching {
            val prefs = context.getSharedPreferences(
                cn.edu.haust.campusassistant.core.push.PushContract.PREFS_NAME,
                Context.MODE_PRIVATE,
            )
            val arr = JSONArray(prefs.getString("notice_digest_fallback_json", "[]") ?: "[]")
            buildList {
                for (i in 0 until minOf(arr.length(), 3)) {
                    val row = arr.optJSONObject(i) ?: continue
                    val title = row.optString("title").trim()
                    if (title.isNotEmpty()) {
                        add(
                            HomeNoticePreview(
                                title = title,
                                sourceName = row.optString("sourceName").trim().ifBlank { "校园通知" },
                                date = row.optString("date").trim(),
                            ),
                        )
                    }
                }
            }
        }.getOrDefault(emptyList())
    }
}

@Composable
internal fun HomeDropletSwitcher(
    selectedPage: Int,
    pagePosition: Float = selectedPage.toFloat(),
    onSelect: (Int) -> Unit,
) {
    val labels = remember { listOf("常用", "工具") }
    val iris = IrisKeepsake.palette
    LiquidSelectionTrack(
        labels = labels,
        selectedIndex = selectedPage,
        onSelect = onSelect,
        modifier = Modifier.width(168.dp),
        itemHeight = 38.dp,
        pagerPosition = pagePosition,
    ) { index ->
        Text(
            labels[index],
            style = MaterialTheme.typography.labelLarge,
            color = if (selectedPage == index) iris.ink else iris.grey,
            fontWeight = if (selectedPage == index) FontWeight.SemiBold else FontWeight.Medium,
        )
    }
}

@Composable
internal fun Modifier.homeModuleGesture(
    open: () -> Unit,
    longLabel: String,
    customize: () -> Unit,
): Modifier {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val feedback = LocalHapticFeedback.current
    val scale = animateFloatAsState(if (pressed) 1f else 0f, SleepDownMotionSpecs.press, label = "Home card press")
    return graphicsLayer { pressScale(scale.value, 0.024f) }.combinedClickable(
        interactionSource = source,
        indication = null,
        role = Role.Button,
        onClick = open,
        onLongClickLabel = longLabel,
        onLongClick = {
            feedback.performHapticFeedback(HapticFeedbackType.LongPress)
            customize()
        },
    )
}

@Composable
internal fun HomeNoticesPreviewCard(
    notices: List<HomeNoticePreview>,
    onOpenNotices: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier = modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    HomeToolBadge(HomeModule.NOTICES, 32.dp)
                    Text("校园通知", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                    Surface(
                        shape = CircleShape,
                        color = if (notices.isNotEmpty()) iris.irisTint else iris.chip,
                    ) {
                        Text(
                            text = if (notices.isNotEmpty()) "${notices.size} 条最新" else "查看公告",
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (notices.isNotEmpty()) iris.iris else iris.grey,
                        )
                    }
                }
                Text("全部 ›", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = iris.iris)
            }
            if (notices.isEmpty()) {
                Text(
                    "点击查看教务处、全校与已订阅学院最新公告",
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                )
            } else {
                notices.forEachIndexed { idx, n ->
                    if (idx > 0) HorizontalDivider(color = iris.hairline, thickness = 0.6.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onOpenNotices)
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(Modifier.size(6.dp).clip(CircleShape).background(iris.iris))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = n.title,
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = listOf(n.sourceName, n.date).filter(String::isNotBlank).joinToString(" · "),
                                style = MaterialTheme.typography.labelSmall,
                                color = iris.grey,
                                maxLines = 1,
                            )
                        }
                        Icon(Icons.Rounded.ChevronRight, null, tint = iris.faint, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HomeBentoTileCard(
    module: HomeModule,
    entry: HomeCardData,
    modifier: Modifier = Modifier,
    chargerRatio: Float? = null,
    quickBuildings: List<String> = emptyList(),
    onQuickBuilding: ((String) -> Unit)? = null,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    IrisCard(modifier = modifier.heightIn(min = 152.dp), shape = CouiShape(20.dp, 2.5f)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(15.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HomeToolBadge(module, 36.dp)
                when {
                    actionLabel != null && onAction != null -> {
                        LiquidChip(text = actionLabel, selected = false, onClick = onAction)
                    }
                    entry.accessory.isNotBlank() -> {
                        val badgeTint = iris.card.readableInk(if (dark) lerp(module.color, Color.White, 0.34f) else module.color)
                        Surface(shape = CircleShape, color = module.color.copy(alpha = if (dark) 0.18f else 0.11f)) {
                            Text(
                                text = entry.accessory,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.5.dp),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = badgeTint,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
            Text(
                text = module.title,
                style = MaterialTheme.typography.labelMedium,
                color = iris.grey,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
            Text(
                text = entry.primary,
                style = MaterialTheme.typography.titleMedium.copy(
                    fontFeatureSettings = "tnum",
                    letterSpacing = (-0.2).sp,
                ),
                fontWeight = FontWeight.SemiBold,
                color = iris.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (chargerRatio != null) {
                LinearProgressIndicator(
                    progress = { chargerRatio.coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(5.dp).clip(CircleShape),
                    color = iris.hueTeal,
                    trackColor = iris.chip,
                )
            }
            if (quickBuildings.isNotEmpty() && onQuickBuilding != null) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    quickBuildings.forEach { b ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = iris.chip,
                            modifier = Modifier.irisPress({ onQuickBuilding(b) }),
                        ) {
                            Text(
                                text = b,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Medium,
                                color = iris.ink,
                            )
                        }
                    }
                }
            } else if (module == HomeModule.MENTORS) {
                Surface(
                    shape = CircleShape,
                    color = iris.chip,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Outlined.Search, null, tint = iris.grey, modifier = Modifier.size(13.dp))
                        Text("搜姓名 / 方向", style = MaterialTheme.typography.labelSmall, color = iris.grey)
                    }
                }
            } else if (entry.secondary.isNotBlank()) {
                Text(
                    text = entry.secondary,
                    style = MaterialTheme.typography.labelSmall,
                    color = iris.grey,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * 与「我的」页统一的无框纯净实心圆角图标风格：
 * 去除厚重小方框边框，直接以高饱和圆角实心图标呈现，深色模式下自动提亮保证通透感。
 */
@Composable
internal fun HomeToolBadge(
    module: HomeModule,
    size: Dp = 44.dp,
) {
    val dark = LocalIsDarkTheme.current
    val iconTint = if (dark) lerp(module.color, Color.White, 0.24f) else module.color
    Box(
        modifier = Modifier.size(size),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = module.icon,
            contentDescription = null,
            tint = iconTint,
            modifier = Modifier.size((size * 0.54f).coerceIn(18.dp, 24.dp)),
        )
    }
}

/**
 * 分组聚合大白卡 + 组内 4 列清爽实心图标矩阵：
 * 对齐「我的」页分组质感，告别平铺小卡片套娃与视觉割裂，一眼直达学业/生活/资讯工具。
 */
@Composable
internal fun HomeToolGroupCard(
    title: String,
    modules: List<HomeModule>,
    columns: Int,
    entryOf: (HomeModule) -> HomeCardData,
    pinnedModules: List<HomeModule>,
    onLongClick: (HomeModule) -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val rows = remember(modules, columns) { modules.chunked(columns.coerceAtLeast(1)) }
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
            color = iris.grey,
            modifier = Modifier.padding(start = 6.dp),
        )
        IrisCard(modifier = Modifier.fillMaxWidth(), shape = CouiShape(22.dp, 2.5f)) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                rows.forEach { row ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        row.forEach { module ->
                            val entry = entryOf(module)
                            val isPinned = module in pinnedModules
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .homeModuleGesture(entry.onOpen, if (isPinned) "移出常用" else "添加到常用") {
                                        onLongClick(module)
                                    }
                                    .padding(vertical = 6.dp, horizontal = 2.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                HomeToolBadge(module, 38.dp)
                                Text(
                                    text = module.title,
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontSize = 11.5.sp,
                                        lineHeight = 14.sp,
                                    ),
                                    fontWeight = FontWeight.Medium,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    textAlign = TextAlign.Center,
                                )
                                if (module == HomeModule.EXAM && entry.accessory.isNotBlank()) {
                                    Text(
                                        text = entry.accessory,
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                        color = iris.iris,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            }
                        }
                        repeat(columns - row.size) {
                            Box(Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun HomeToolTile(
    module: HomeModule,
    entry: HomeCardData,
    modifier: Modifier = Modifier,
    onLongClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    IrisCard(
        modifier = modifier.heightIn(min = 104.dp).homeModuleGesture(entry.onOpen, "自定义常用", onLongClick),
        shape = CouiShape(20.dp, 2.5f),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(vertical = 12.dp, horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        ) {
            HomeToolBadge(module, 38.dp)
            Text(
                text = module.title,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Medium,
                color = iris.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
            if (entry.accessory.isNotBlank()) {
                Text(
                    text = entry.accessory,
                    style = MaterialTheme.typography.labelSmall,
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
internal fun HomeInfoCard(
    module: HomeModule,
    entry: HomeCardData,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(15.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            HomeToolBadge(module, 44.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = module.title,
                        style = MaterialTheme.typography.labelMedium,
                        color = iris.grey,
                        fontWeight = FontWeight.Medium,
                    )
                    if (entry.accessory.isNotBlank()) {
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(module.color.copy(alpha = 0.14f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = entry.accessory,
                                style = MaterialTheme.typography.labelSmall,
                                color = module.color,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
                Text(
                    text = entry.primary,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (entry.secondary.isNotBlank()) {
                    Text(
                        text = entry.secondary,
                        style = MaterialTheme.typography.bodySmall,
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (actionLabel != null && onAction != null) {
                LiquidButton(
                    text = actionLabel,
                    onClick = onAction,
                    primary = false,
                    height = 36.dp,
                    contentPadding = PaddingValues(horizontal = 10.dp),
                )
            } else {
                Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = iris.faint, modifier = Modifier.size(20.dp))
            }
        }
    }
}

@Composable
internal fun HomePowerCard(
    tab: HomePowerTab,
    summary: HomePowerSummary,
    onTabChange: (HomePowerTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    val dark = LocalIsDarkTheme.current
    val accent = if (summary.isLow) iris.hueRose else Color(0xFF00B894)
    val accentText = iris.card.readableInk(if (dark) lerp(accent, Color.White, 0.28f) else accent)
    val haptic = LocalHapticFeedback.current
    val change by rememberUpdatedState(onTabChange)
    val subLabel = if (tab == HomePowerTab.AIRCON) "空调电费" else "照明电费"

    IrisCard(
        modifier = modifier
            .fillMaxWidth()
            .pointerInput(tab) {
                var distance = 0f
                val threshold = 42.dp.toPx()
                detectHorizontalDragGestures(
                    onDragStart = { distance = 0f },
                    onHorizontalDrag = { _, delta -> distance += delta },
                    onDragEnd = {
                        val next = when {
                            distance <= -threshold -> HomePowerTab.DORM
                            distance >= threshold -> HomePowerTab.AIRCON
                            else -> tab
                        }
                        if (next != tab) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            change(next)
                        }
                    },
                )
            },
        shape = CouiShape(22.dp, 2.5f),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 顶行：纯净图标 + 标题/宿舍名 + 右侧紧凑小胶囊切换
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HomeToolBadge(HomeModule.POWER, 28.dp)
                Column(Modifier.weight(1f)) {
                    Text(
                        "宿舍电费",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        maxLines = 1,
                    )
                    if (summary.roomLabel.isNotBlank()) {
                        Text(
                            summary.roomLabel,
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(iris.chip)
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    HomePowerTab.entries.forEach { item ->
                        val active = item == tab
                        val itemLabel = if (item == HomePowerTab.AIRCON) "空调" else "照明"
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(if (active) iris.card else Color.Transparent)
                                .clickable {
                                    if (!active) {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onTabChange(item)
                                    }
                                }
                                .padding(horizontal = 11.dp, vertical = 5.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = itemLabel,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                color = if (active) iris.iris else iris.grey,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }

            // 中段：超大等宽数字焦点 + 轻盈单位 + 状态胶囊 + 极简余量条
            if (summary.amount != null) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        Row(
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Text(
                                text = summary.amount,
                                style = MaterialTheme.typography.headlineLarge.copy(
                                    fontSize = 32.sp,
                                    lineHeight = 36.sp,
                                    fontFeatureSettings = "tnum",
                                    letterSpacing = (-0.8).sp,
                                ),
                                fontWeight = FontWeight.Bold,
                                color = if (summary.isLow) accentText else iris.ink,
                                maxLines = 1,
                            )
                            Text(
                                text = summary.unit,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Medium,
                                color = iris.grey,
                                modifier = Modifier.padding(bottom = 4.dp),
                            )
                        }
                        if (summary.statusLabel.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(accent.copy(alpha = if (dark) 0.20f else 0.12f))
                                    .padding(horizontal = 9.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    text = "$subLabel · ${summary.statusLabel}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = accentText,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                    summary.progress?.let { p ->
                        LinearProgressIndicator(
                            progress = { p },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(4.dp)
                                .clip(CircleShape),
                            color = accent,
                            trackColor = iris.chip,
                        )
                    }
                }
            } else {
                Text(
                    text = summary.headline,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontFeatureSettings = "tnum",
                        letterSpacing = (-0.3).sp,
                    ),
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // 底行：读数说明 + 滑动切换指示点
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = summary.detail,
                    color = iris.grey,
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                    HomePowerTab.entries.forEach { item ->
                        val active = item == tab
                        val dotWidth by animateDpAsState(
                            targetValue = if (active) 14.dp else 5.dp,
                            animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMedium),
                            label = "powerDotW",
                        )
                        Box(
                            modifier = Modifier
                                .size(width = dotWidth, height = 5.dp)
                                .clip(CircleShape)
                                .background(if (active) accentText else iris.faint.copy(alpha = 0.55f)),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun HomeScheduleCard(
    todayClasses: List<CourseItem>,
    today: LocalDate,
    week: Int?,
    data: CampusSnapshot,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier = modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    HomeToolBadge(HomeModule.SCHEDULE, 32.dp)
                    Text("今日课表", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                }
                Text(
                    text = week?.let { "第 $it 周 · ${todayClasses.size} 节" } ?: "${todayClasses.size} 节",
                    style = MaterialTheme.typography.labelMedium,
                    color = iris.grey,
                )
            }
            if (todayClasses.isEmpty()) {
                Text(
                    text = if (data.username.isBlank()) "登录教务后自动展示今日课程" else "今天没有安排课程，好好休息～",
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                )
            } else {
                todayClasses.take(3).forEach { course ->
                    val time = PeriodSchedule.timesFor(course.startPeriod, today)?.first?.toString()?.take(5).orEmpty()
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(3.dp)
                                .height(26.dp)
                                .clip(CircleShape)
                                .background(iris.courseColorFor(course.name)),
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = cleanCourseName(course.name),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = listOfNotNull(
                                    "第${course.startPeriod}-${course.endPeriod}节",
                                    time.takeIf(String::isNotBlank),
                                    course.room.takeIf(String::isNotBlank),
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.labelSmall,
                                color = iris.grey,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                if (todayClasses.size > 3) {
                    Text("还有 ${todayClasses.size - 3} 门课程，点击查看全部", style = MaterialTheme.typography.labelSmall, color = iris.iris)
                }
            }
        }
    }
}

@Composable
internal fun HomeCampusCardDialog(
    summary: HomeCardSummary,
    onDismiss: () -> Unit,
    source: Rect? = null,
) {
    val iris = IrisKeepsake.palette
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    MotionBottomPanel(source, onDismiss, fraction = 0.48f) { close ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            HomeToolBadge(HomeModule.CARD, 46.dp)
            Text("校园卡", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(summary.headline, style = MaterialTheme.typography.titleMedium, color = iris.ink)
            Text(summary.detail, style = MaterialTheme.typography.bodySmall, color = iris.grey, lineHeight = 20.sp)
            LiquidButton(
                text = "打开我i科大",
                onClick = {
                    runCatching { uriHandler.openUri("https://i.haust.edu.cn") }
                        .onFailure { Toast.makeText(context, "无法打开我i科大，请检查浏览器", Toast.LENGTH_SHORT).show() }
                },
                modifier = Modifier.fillMaxWidth(),
            )
            LiquidButton(text = "关闭", onClick = close, primary = false, modifier = Modifier.fillMaxWidth())
        }
    }
}
