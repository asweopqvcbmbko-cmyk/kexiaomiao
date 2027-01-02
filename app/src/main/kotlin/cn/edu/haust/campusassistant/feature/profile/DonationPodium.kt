package cn.edu.haust.campusassistant.feature.profile

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.DrawableRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.R
import cn.edu.haust.campusassistant.core.designsystem.IosDivider
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import com.itos.coui.shape.CouiShape
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class CloudSponsorEntry(
    val name: String,
    val amountText: String,
    val date: String,
    val note: String,
)

enum class SponsorRecipient(
    val key: String,
    val label: String,
    val shortName: String,
    val moduleName: String,
    val subtitle: String,
    @DrawableRes val qrDrawable: Int,
) {
    SHIYUN(
        key = "shiyun",
        label = "诗云 · 科小喵",
        shortName = "诗云",
        moduleName = "科小喵主应用",
        subtitle = "客户端架构、教务适配与 3D 校园地图维护",
        qrDrawable = R.drawable.qr_reward_shiyun,
    ),
    WEIMING(
        key = "weiming",
        label = "未名 · 河科汇",
        shortName = "未名",
        moduleName = "河科汇资料库",
        subtitle = "资料库整理维护与西苑校区 3D 建模",
        qrDrawable = R.drawable.qr_reward_weiming,
    ),
    QIANZE(
        key = "qianze",
        label = "谴责 · 充电桩",
        shortName = "谴责",
        moduleName = "充电桩聚合服务",
        subtitle = "四平台充电桩聚合与实时空口提醒服务",
        qrDrawable = R.drawable.qr_reward_qianze,
    ),
}

private const val SPONSOR_CACHE_PREFS = "kxm_sponsors_cache_v1"

private fun parseCloudSponsorRoster(raw: String, recipientKey: String): List<CloudSponsorEntry>? =
    runCatching<List<CloudSponsorEntry>?> {
        val root = JSONObject(raw)
        if (root.optString("recipient") != recipientKey) return@runCatching null
        val arr = root.optJSONArray("entries") ?: return@runCatching null
        buildList(arr.length()) {
            for (i in 0 until arr.length()) {
                val row = arr.optJSONObject(i) ?: continue
                val name = row.optString("displayName", "").trim()
                val amount = row.optString("amountText", "").trim()
                if (name.isEmpty() || amount.isEmpty()) continue
                add(
                    CloudSponsorEntry(
                        name = name,
                        amountText = amount,
                        date = row.optString("paidAt", "").trim(),
                        note = row.optString("note", "").trim(),
                    ),
                )
            }
        }
    }.getOrNull()

suspend fun fetchCloudSponsors(
    context: Context,
    recipient: SponsorRecipient,
): Pair<List<CloudSponsorEntry>, Boolean> = withContext(Dispatchers.IO) {
    val prefs = context.applicationContext.getSharedPreferences(SPONSOR_CACHE_PREFS, Context.MODE_PRIVATE)
    val cacheKey = "roster_${recipient.key}"
    val remote = runCatching {
        val url = URL("https://charge.qianze.top/api/public/sponsors?recipient=${recipient.key}")
        val conn = (url.openConnection() as HttpsURLConnection).apply {
            requestMethod = "GET"
            instanceFollowRedirects = false
            connectTimeout = 6_000
            readTimeout = 6_000
            useCaches = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "KeXiaoMiao/1.0.0 (Android)")
        }
        try {
            if (conn.responseCode != 200) return@runCatching null
            val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            val parsed = parseCloudSponsorRoster(body, recipient.key) ?: return@runCatching null
            prefs.edit().putString(cacheKey, body).apply()
            parsed
        } finally {
            conn.disconnect()
        }
    }.getOrNull()
    if (remote != null) return@withContext remote to false
    val cached = prefs.getString(cacheKey, null)?.let { parseCloudSponsorRoster(it, recipient.key) }.orEmpty()
    cached to true
}

suspend fun saveSponsorDrawableToGallery(
    context: Context,
    @DrawableRes resId: Int,
    rawPrefix: String,
): Boolean = withContext(Dispatchers.IO) {
    runCatching {
        val bmp = BitmapFactory.decodeResource(context.resources, resId) ?: return@runCatching false
        val safeName = rawPrefix.replace(Regex("""[^\p{L}\p{N}_-]+"""), "_").take(36).ifBlank { "kexiaomiao" }
        val fileName = "${safeName}_${System.currentTimeMillis()}.jpg"
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
            put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/科小喵")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@runCatching false
        resolver.openOutputStream(uri)?.use { out ->
            bmp.compress(Bitmap.CompressFormat.JPEG, 95, out)
            out.flush()
        } ?: return@runCatching false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        }
        true
    }.getOrDefault(false)
}

/**
 * 1:1 复刻 SleepDown-Schedule `DonationPodiumUi.kt`：
 * - 金 `#D89924` / 银 `#7795BB` / 铜 `#C77F59` 奖杯圆徽与 2-1-3 错落领奖台
 * - 1500ms FastOutSlowInEasing 分层上浮揭示（rank * 0.09f 错峰）
 * - 92dp / 70dp / 54dp 竖向渐变立柱与 18 片零重组旋转彩带爆发
 */
@Composable
fun DonationPodium(
    entries: List<CloudSponsorEntry>,
    burstKey: Any = entries.firstOrNull()?.name ?: entries.size,
) {
    val iris = IrisKeepsake.palette
    val reveal = remember(burstKey) { Animatable(0f) }
    LaunchedEffect(burstKey) {
        reveal.snapTo(0f)
        reveal.animateTo(1f, tween(1500, easing = FastOutSlowInEasing))
    }
    val gold = Color(0xFFD89924)
    val silver = Color(0xFF7795BB)
    val bronze = Color(0xFFC77F59)
    val colors = remember { listOf(gold, silver, bronze) }
    val order = if (entries.size >= 2) listOf(1, 0, 2) else listOf(0)

    Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(top = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            order.filter { it < entries.size }.forEach { rank ->
                val supporter = entries[rank]
                val color = colors[rank]
                Column(
                    Modifier.weight(1f).graphicsLayer {
                        val progress = (reveal.value * 2f - rank * 0.09f).coerceIn(0f, 1f)
                        alpha = progress
                        translationY = (1f - progress) * 18.dp.toPx()
                    },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Box(
                        Modifier.size(if (rank == 0) 58.dp else 48.dp)
                            .background(color.copy(alpha = 0.12f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Rounded.EmojiEvents,
                            contentDescription = null,
                            tint = color,
                            modifier = Modifier.size(if (rank == 0) 34.dp else 28.dp),
                        )
                    }
                    Text(
                        text = supporter.name,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                        color = iris.ink,
                        textAlign = TextAlign.Center,
                        minLines = 2,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = formatSponsorAmount(supporter.amountText),
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = iris.grey,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                    )
                    if (supporter.note.isNotBlank()) {
                        Text(
                            text = "“${supporter.note}”",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Box(
                        Modifier.fillMaxWidth()
                            .height(when (rank) { 0 -> 92.dp; 1 -> 70.dp; else -> 54.dp })
                            .background(
                                Brush.verticalGradient(listOf(color.copy(alpha = 0.25f), color.copy(alpha = 0.05f))),
                                RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp, bottomStart = 5.dp, bottomEnd = 5.dp),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "${rank + 1}",
                            style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
                            color = color,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
        // Single brief burst; draw-time reads avoid recomposing the podium.
        Canvas(Modifier.matchParentSize()) {
            val progress = reveal.value
            if (progress <= 0f || progress >= 1f) return@Canvas
            val alpha = (sin(progress * Math.PI).toFloat() * 0.65f).coerceIn(0f, 1f)
            repeat(18) { index ->
                val lane = ((index * 37) % 101) / 100f
                val x = size.width * lane
                val y = size.height * (progress * 0.48f - (index % 4) * 0.05f)
                val center = Offset(x, y)
                rotate(index * 29f + progress * 120f, center) {
                    drawRoundRect(
                        color = colors[index % colors.size].copy(alpha = alpha),
                        topLeft = center,
                        size = Size(3.dp.toPx(), 6.dp.toPx()),
                        cornerRadius = CornerRadius(1.dp.toPx()),
                    )
                }
            }
        }
    }
}

/**
 * 1:1 复刻 SleepDown-Schedule `DonationThanksPanel`：
 * iOS 分组卡片内呈现标题、领奖台前 3 名、以及第 4 名起 `ID / 赞赏金额` 简洁排行表。
 */
@Composable
fun DonationThanksPanel(
    recipient: SponsorRecipient,
    entries: List<CloudSponsorEntry>,
    loading: Boolean,
    fromCache: Boolean,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier = modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = "感谢你的投喂喵～",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.ink,
                    )
                    Text(
                        text = if (fromCache) "离线缓存 · ${recipient.subtitle}" else "实时公示 · 未来也会持续更新优化！",
                        style = MaterialTheme.typography.bodySmall,
                        color = iris.grey,
                    )
                }
                LiquidCircleButton(
                    onClick = { if (!loading) onRefresh() },
                    size = 34.dp,
                    contentDescription = "刷新致谢榜单",
                ) {
                    Icon(Icons.Outlined.Refresh, null, Modifier.align(Alignment.Center).size(17.dp), tint = iris.ink)
                }
            }

            if (loading && entries.isEmpty()) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp),
                    color = iris.iris,
                    trackColor = iris.irisTint,
                )
            } else if (entries.isEmpty()) {
                IosDivider(startIndent = 20.dp, endIndent = 20.dp)
                Text(
                    text = if (fromCache) "暂时无法读取贡献名单，请稍后点击右上角刷新重试。" else "暂无已公示的赞赏记录，感谢所有同学的反馈与共建。",
                    modifier = Modifier.fillMaxWidth().padding(20.dp),
                    style = MaterialTheme.typography.bodyMedium,
                    color = iris.grey,
                )
            } else {
                DonationPodium(
                    entries = entries.take(3),
                    burstKey = "${recipient.key}:${entries.size}:${entries.firstOrNull()?.name.orEmpty()}",
                )
                if (entries.size > 3) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("ID", modifier = Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = iris.grey)
                        Text("赞赏金额", modifier = Modifier.weight(1f), textAlign = TextAlign.End, style = MaterialTheme.typography.labelMedium, color = iris.grey)
                    }
                    entries.drop(3).forEach { item ->
                        IosDivider(startIndent = 20.dp, endIndent = 20.dp)
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = item.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                val meta = listOfNotNull(
                                    item.note.takeIf(String::isNotBlank)?.let { "“$it”" },
                                    item.date.takeIf(String::isNotBlank),
                                ).joinToString(" · ")
                                if (meta.isNotBlank()) {
                                    Text(meta, style = MaterialTheme.typography.labelSmall, color = iris.grey, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                            Text(
                                text = formatSponsorAmount(item.amountText),
                                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                                fontWeight = FontWeight.SemiBold,
                                color = iris.iris,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * 顶栏右侧轻量「支持作者」胶囊（复刻 v0.4.3 河科汇/充电桩模块入口），
 * 点击呼出 iOS 风格弹窗：直接呈现该维护者的 1:1 SleepDown 领奖台榜单 + 赞赏码保存。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContributorSupportHeaderPill(
    recipient: SponsorRecipient,
    onToast: (String) -> Unit,
    modifier: Modifier = Modifier,
    slim: Boolean = false,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val iris = IrisKeepsake.palette
    var open by remember { mutableStateOf(false) }
    var refreshNonce by remember { mutableIntStateOf(0) }
    var entries by remember { mutableStateOf<List<CloudSponsorEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var fromCache by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }

    LaunchedEffect(open, recipient, refreshNonce) {
        if (!open) return@LaunchedEffect
        loading = true
        val (list, cached) = fetchCloudSponsors(context, recipient)
        entries = list
        fromCache = cached
        loading = false
    }

    val compact = LocalConfiguration.current.screenWidthDp < 388 * LocalDensity.current.fontScale
    if (slim) {
        Surface(
            shape = CircleShape,
            color = iris.chip,
            border = BorderStroke(0.6.dp, iris.hairline),
            modifier = modifier
                .clip(CircleShape)
                .clickable { open = true },
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.FavoriteBorder,
                    contentDescription = null,
                    tint = iris.slate,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = "支持作者",
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                    fontWeight = FontWeight.Medium,
                    color = iris.slate,
                    maxLines = 1,
                )
            }
        }
    } else if (compact) {
        LiquidCircleButton({ open = true }, modifier, size = 42.dp, contentDescription = "支持作者") {
            Icon(Icons.Outlined.FavoriteBorder, null, Modifier.align(Alignment.Center).size(19.dp), tint = iris.ink)
        }
    } else {
        LiquidButton(
            text = "支持作者",
            onClick = { open = true },
            primary = false,
            height = 36.dp,
            leadingIcon = Icons.Outlined.FavoriteBorder,
            contentPadding = PaddingValues(horizontal = 11.dp),
            modifier = modifier,
        )
    }
    if (open) {
        ModalBottomSheet(
            onDismissRequest = { open = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            shape = CouiShape(30.dp, 2.5f),
            containerColor = iris.ground,
            contentColor = iris.ink,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("支持 · ${recipient.moduleName}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = iris.ink)
                        Text("${recipient.label} · ${recipient.subtitle}", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                    }
                    LiquidCircleButton(onClick = { open = false }, size = 36.dp, contentDescription = "关闭支持窗口") {
                        Icon(Icons.Rounded.Close, null, Modifier.align(Alignment.Center).size(18.dp), tint = iris.ink)
                    }
                }

                IrisCard(Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Image(
                            painter = painterResource(recipient.qrDrawable),
                            contentDescription = "${recipient.label}赞赏码",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .widthIn(max = 240.dp)
                                .fillMaxWidth()
                                .clip(CouiShape(28.dp, 2.5f)),
                        )
                        LiquidButton(
                            text = if (saving) "正在保存到相册…" else "保存 ${recipient.shortName} 赞赏码到相册",
                            onClick = {
                                saving = true
                                scope.launch {
                                    val ok = saveSponsorDrawableToGallery(context, recipient.qrDrawable, "科小喵赞赏码_${recipient.shortName}")
                                    saving = false
                                    onToast(if (ok) "赞赏码已保存到相册，打开微信/支付宝扫一扫即可" else "保存失败，请直接截屏识别")
                                }
                            },
                            enabled = !saving,
                            loading = saving,
                            leadingIcon = Icons.Outlined.Download,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Text(
                            "赞赏完全自愿，科小喵始终保持免费无广告。",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                DonationThanksPanel(
                    recipient = recipient,
                    entries = entries,
                    loading = loading,
                    fromCache = fromCache,
                    onRefresh = { refreshNonce++ },
                )
            }
        }
    }
}

private fun formatSponsorAmount(raw: String): String {
    val clean = raw.trim()
    return if (clean.startsWith("¥") || clean.startsWith("$") || clean.startsWith("€")) clean else "¥$clean"
}
