package cn.edu.haust.campusassistant.feature.profile

import cn.edu.haust.campusassistant.core.designsystem.LiquidSwitch
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateDp
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.automirrored.outlined.Launch
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.campusassistant.core.analytics.AnonymousDauTracker
import cn.edu.haust.campusassistant.R
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LocalIsDarkTheme
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.network.RouteMode
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.scraper.updater.UpdateManifest
import com.itos.coui.shape.CouiShape
import java.io.ByteArrayInputStream
import java.io.IOException
import java.time.Instant
import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.widthIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException

private const val RepositoryUrl = "https://github.com/asweopqvcbmbko-cmyk/kexiaomiao"
private const val GuideUrl = "https://docs.qq.com/doc/DZlNsbmhTSXRuUURa"
private const val FeedbackGroup = "1091433495"

internal data class ProfileUpdateState(
    val stable: UpdateManifest? = null,
    val available: UpdateManifest? = null,
    val beta: Boolean = false,
    val checking: Boolean = false,
    val preloading: Boolean = false,
    val readyToInstall: Boolean = false,
    val installing: Boolean = false,
    val downloadProgress: Int? = null,
    val promptVisible: Boolean = false,
    val message: String? = null,
)

internal class ProfileDiagnosticLog {
    enum class Event(val label: String) {
        AUTH_EXPIRED("教务认证过期"),
        SYNC_COMPLETE("课表与考试同步完成"),
        SYNC_INCOMPLETE("课表或考试同步未完成"),
    }

    private val entries = ArrayDeque<Pair<Instant, String>>()

    @Synchronized
    fun record(event: Event) {
        recordNote("sync", event.label)
    }

    @Synchronized
    fun recordNote(tag: String, message: String) {
        if (entries.size >= 80) entries.removeFirst()
        entries.addLast(Instant.now() to safeEntry(tag, message))
    }

    @Synchronized
    fun clear() = entries.clear()

    @Synchronized
    fun report(): String = buildString {
        appendLine("### 科小喵脱敏诊断报告")
        appendLine("- 应用版本：v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        appendLine("- 运行平台：Android API ${Build.VERSION.SDK_INT}")
        appendLine("- 生成时间：${Instant.now()}")
        appendLine("- 隐私声明：仅保留固定事件、状态码和计数，不自动上传")
        appendLine()
        if (entries.isEmpty()) {
            appendLine("本次运行暂无异常诊断记录")
        } else {
            appendLine("#### 最近关键日志（共 ${entries.size} 条，展示最近 40 条）")
            appendLine("```text")
            entries.takeLast(40).forEach { (time, text) ->
                appendLine("$time  $text")
            }
            appendLine("```")
        }
    }

    // Free-form failure text, URLs and response headers must never enter the in-memory log.
    private companion object {
        val authMessages = setOf(
            "startup silent relogin switching to webview",
            "startup refresh authExpired (no pending webview)",
            "silent relogin ok (okHttp)",
            "silent webview skipped: no saved creds",
            "silent relogin invalid credentials",
            "silent relogin blocked by lockout fuse",
            "silent relogin transient network error",
            "silent relogin skipped (no creds or cooldown)",
            "silent webview relogin ok",
            "refresh silent relogin switching to webview",
            "silent webview finish failed",
            "silent webview failed (cookies preserved)",
        )
        val fitnessMessages = listOf(
            Regex("""sync (?:start|skipped: owner=null)"""),
            Regex("""http (?:skip no-cookie|status=[1-5][0-9]{2}|redirected-auth|error)"""),
            Regex("""http parsed records=[0-9]{1,4} tables=[0-9]{1,2}"""),
            Regex("""portal (?:start|finish|cas auto-redeem|auto-captured records=[0-9]{1,4})"""),
            Regex("""portal (?:switch-route direct|blocked main)=(?:true|false)"""),
            Regex("""portal (?:(?:ssl-)?err code=-?[0-9]{1,3}|http=[1-5][0-9]{2})"""),
        )

        fun safeEntry(tag: String, message: String): String {
            val allowed = when (tag) {
                "sync" -> Event.entries.any { it.label == message }
                "auth" -> message in authMessages
                "fitness" -> fitnessMessages.any { it.matches(message) }
                else -> false
            }
            return if (allowed) "[$tag] $message" else "[REDACTED]"
        }
    }
}

// Keeps the two public entry points source-compatible for previews and existing callers.
internal data class ProfileServices(
    val onClearCache: (() -> Unit)? = null,
    val onLogoutChaoxing: (() -> Unit)? = null,
    val onClearAllCredentials: (() -> Unit)? = null,
    val maintenanceBusy: Boolean = false,
    val refreshing: Boolean = false,
    val termWeek: Int? = null,
    val diagnostics: ProfileDiagnosticLog = ProfileDiagnosticLog(),
    val update: ProfileUpdateState = ProfileUpdateState(),
    val autoCheckUpdates: Boolean = true,
    val includeBetaUpdates: Boolean = false,
    val onAutoCheckChange: (Boolean) -> Unit = {},
    val onIncludeBetaChange: (Boolean) -> Unit = {},
    val onInstallUpdate: (UpdateManifest) -> Unit = {},
    val onManageSchoolAccount: (() -> Unit)? = null,
)

internal val LocalProfileServices = staticCompositionLocalOf { ProfileServices() }

@Composable
internal fun StorageSecurityPage(
    data: CampusSnapshot,
    hideFromRecents: Boolean,
    onHideChange: (Boolean) -> Unit,
    routeMode: RouteMode,
    onRouteChange: (RouteMode) -> Unit,
    onClearCache: () -> Unit,
    onLogoutChaoxing: () -> Unit,
    onClearAllCredentials: () -> Unit,
    onBack: () -> Unit,
) {
    val services = LocalProfileServices.current
    val enabled = !services.maintenanceBusy
    val error = MaterialTheme.colorScheme.error
    var confirm by rememberSaveable { mutableStateOf(false) }
    ProfileDetailPage("存储与安全", onBack) {
        ProfileSection {
            ProfileSectionTitle("本地业务缓存")
            ProfileDescription("清除课表、成绩、考试、空教室、电费余额与学习通列表缓存。保留已保存登录凭据与宿舍绑定。")
            LiquidButton("清除本地业务缓存", onClearCache, Modifier.fillMaxWidth(), enabled = enabled, primary = false)
        }
        ProfileSection {
            ProfileSectionTitle("登录凭据与会话")
            ProfileDescription(when {
                data.authExpired -> "教务会话已过期"
                data.username.isNotBlank() -> "教务已登录"
                else -> "教务未登录"
            })
            services.onManageSchoolAccount?.let { manageAccount ->
                LiquidButton("管理教务账号", manageAccount, Modifier.fillMaxWidth(), enabled = enabled, primary = false)
            }
            LiquidButton("退出学习通会话", onLogoutChaoxing, Modifier.fillMaxWidth(), enabled = enabled, primary = false)
            LiquidButton(
                "清除所有登录凭据与会话", { confirm = true }, Modifier.fillMaxWidth(),
                enabled = enabled, primary = false, accentColor = error,
            )
        }
        ProfileSection {
            ProfileSectionTitle("连接线路")
            ProfileDescription("选择教务与校园服务使用的连接线路。")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RouteMode.entries.forEach { mode ->
                    val label = when (mode) {
                        RouteMode.AUTO -> "自动"
                        RouteMode.DIRECT -> "直连"
                        RouteMode.WEBVPN -> "WebVPN"
                    }
                    LiquidChip(label, selected = routeMode == mode, onClick = { if (enabled) onRouteChange(mode) })
                }
            }
        }
        ProfileSection {
            ProfileToggle("隐藏最近任务卡片", hideFromRecents, onHideChange, "将应用切到后台时保护屏幕内容。")
        }
    }
    if (confirm) {
        Dialog(onDismissRequest = { confirm = false }) {
            CompositionLocalProvider(LocalLiquidBackdrop provides null) {
                ProfileSection {
                    ProfileSectionTitle("清除所有登录凭据与会话？")
                    ProfileDescription("将退出教务与学习通，删除本机保存的登录凭据，并清除相应的账号缓存。下次使用时需要重新登录。")
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiquidButton("取消", { confirm = false }, Modifier.weight(1f), primary = false)
                        LiquidButton(
                            "确认清除",
                            { confirm = false; onClearAllCredentials() },
                            Modifier.weight(1f), enabled = enabled, accentColor = error,
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        )
                    }
                }
            }
        }
    }
}

private val FullOriginalPrivacySections: List<Pair<String, String>> = listOf(
    "1. 本地优先与零教务中转服务器" to "科小喵是一款纯本地运行的开源校园助手。你的教务课表、考试安排、成绩与绩点、体测成绩、通知缓存、电费读数、校园卡余额与学习通待办均由本机直接与河南科技大学官方系统或超星官方接口通信，不经过开发者或任何第三方中转服务器，开发者在物理上无法接触、查看或存储你的任何校园账号与个人业务数据。",
    "2. 账号凭据本机硬件加密存储" to "当你主动勾选「保存密码」时，统一身份认证账号密码与学习通凭据仅保存在本机 Android Keystore（AES-256-GCM）硬件加密存储区中，且应用已禁用系统云备份（allowBackup=false），仅用于断网重连、应用升级后静默续登与电费认证换票。未勾选保存密码时，凭据仅用于当次登录流程，不落盘留存。",
    "3. 联网访问范围说明" to "应用仅在必要时访问以下合法域名：学校官方教务/通知/统一认证/统一支付/体测平台（*.haust.edu.cn）、校园电控平台（17wanxiao.com）、超星学习通官方接口（*.chaoxing.com）、充电桩聚合接口（charge.qianze.top，仅使用独立匿名设备凭证，与校园账号完全隔离）、河科汇公开资料库与投稿服务（files.luoyangcampus.cn / ugc.luoyangcampus.cn，仅主动投稿时发送投稿内容）、用户确认的 AI 服务接口，以及 GitHub / jsDelivr 公开版本更新清单。匿名日活统计默认开启，可在下方关闭。统计请求仅发送固定启动事件和应用版本到 Umami（gateway.umami.is），服务端可见网络连接的来源 IP。应用不发送校园账号、页面访问记录、搜索词或诊断日志。",
    "4. AI 对话与密钥" to "应用不收集 AI 提问和回复，不做 AI 行为统计。自定义模型密钥仅在本机加密保存，可在 AI 对话页随时删除。连接测试与对话须先确认，内容直接发送给所选服务商，对方可能计费并留存。对话不写入磁盘，离开页面后清空。",
    "5. 顺路取件码与权限最小化原则" to "应用不申请通讯录、短信、通话记录、相机或麦克风等敏感权限。顺路取件码仅在本机离线解析用户粘贴的短信或授权读取的菜鸟/淘宝取件通知，自动剔除验证码与聊天记录，绝不上传云端。定位权限仅在你主动点击地图定位或充电桩步行测距时按需请求，且绝不上传位置坐标；相册写入、通知提醒与未知来源安装权限仅在使用对应功能时按系统规范申请。",
    "6. 零错误日志自动上报" to "应用不在后台静默收集或自动上传崩溃日志与诊断信息。诊断报告已自动脱敏剔除学号、密码、Cookie、Token 与 URL 参数，仅在你主动点击复制或分享时由你决定是否发送。",
    "7. 随时可控与彻底清除" to "你可以随时在「设置 → 存储与安全」单独退出学习通会话与清理业务缓存，或一键彻底销毁本机所有已保存凭据、Cookie、诊断日志、桌面小组件数据与账号缓存。项目全部源代码以 MIT 协议公开，欢迎随时审计。",
    "8. 非官方开源声明与校方沟通渠道" to "科小喵为河科大学生自发维护的非官方开源第三方工具，免费无广告，与河南科技大学官方及超星官方无隶属关系。如学校信息中心、相关部门或任何权益方对接口访问方式、数据展示或合规事宜有建议或调整要求，欢迎通过 GitHub 仓库（asweopqvcbmbko-cmyk/kexiaomiao）提交 Issue 联系，我们将第一时间积极响应并配合整改或下架。",
)

@Composable
internal fun AboutAppPage(
    versionTag: String,
    termWeek: Int?,
    onReplayOnboarding: () -> Unit,
    onPreviewNewYearSplash: (() -> Unit)? = null,
    onOpenUpdate: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val services = LocalProfileServices.current
    var showPrivacyPage by rememberSaveable { mutableStateOf(false) }
    var showSplash by rememberSaveable { mutableStateOf(false) }
    val hasNewUpdate = services.update.available != null

    Box(Modifier.fillMaxSize()) {
        ProfileDetailPage("关于应用", onBack) {
            // 1:1 SleepDown 风格顶部沉浸式渐变光球 Hero 卡片
            val heroShape = CouiShape(28.dp, 2.5f)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(236.dp)
                    .clip(heroShape)
                    .background(
                        Brush.linearGradient(
                            colors = listOf(Color(0xFF2E2A72), Color(0xFF4743A6), Color(0xFF20386E)),
                        ),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(Modifier.fillMaxSize()) {
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x888EA8FF), Color(0x004743A6)),
                            center = Offset(size.width * 0.78f, size.height * 0.24f),
                            radius = size.width * 0.52f,
                        ),
                        radius = size.width * 0.52f,
                        center = Offset(size.width * 0.78f, size.height * 0.24f),
                    )
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x777CC7FF), Color(0x001D2B5B)),
                            center = Offset(size.width * 0.18f, size.height * 0.88f),
                            radius = size.width * 0.56f,
                        ),
                        radius = size.width * 0.56f,
                        center = Offset(size.width * 0.18f, size.height * 0.88f),
                    )
                }
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(horizontal = 24.dp),
                ) {
                    ProfileCatIcon(Modifier.size(56.dp))
                    Text(
                        text = "科小喵校园助手",
                        color = Color.White,
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = buildString {
                            append(versionTag)
                            termWeek?.let { append(" · 第 $it 教学周") }
                        },
                        color = Color.White.copy(alpha = 0.82f),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Spacer(Modifier.height(4.dp))
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.20f))
                            .border(0.75.dp, Color.White.copy(alpha = 0.36f), CircleShape)
                            .clickable(onClick = onOpenUpdate)
                            .padding(horizontal = 18.dp, vertical = 9.dp),
                    ) {
                        Text(
                            text = if (hasNewUpdate) "发现新版本 ↗" else "检查更新 ↗",
                            color = Color.White,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            // Group 1: 开发者与仓库（对齐 SleepDown 分组卡片）
            IrisCard(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth()) {
                    AboutActionRow(
                        title = "关于开发者",
                        subtitle = "河科大开源共建团队",
                        onClick = { context.openProfileLink(RepositoryUrl) },
                    )
                    HorizontalDivider(
                        modifier = Modifier.padding(start = 16.dp),
                        thickness = 0.5.dp,
                        color = iris.hairline,
                    )
                    AboutActionRow(
                        title = "项目仓库",
                        subtitle = "asweopqvcbmbko-cmyk/kexiaomiao",
                        onClick = { context.openProfileLink(RepositoryUrl) },
                    )
                }
            }

            // Group 2: 完整隐私政策、许可、引导与彩蛋
            IrisCard(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth()) {
                    AboutActionRow(
                        title = "隐私政策与数据安全声明",
                        subtitle = "完整 8 项本地直连与加密说明",
                        onClick = { showPrivacyPage = true },
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "使用许可",
                        subtitle = "MIT License · 非官方免费开源项目",
                        onClick = { context.openProfileLink(RepositoryUrl) },
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "重新体验新手引导",
                        onClick = onReplayOnboarding,
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "跨年开屏预览",
                        onClick = {
                            val external = onPreviewNewYearSplash
                            if (external != null) external() else showSplash = true
                        },
                    )
                }
            }

            // Group 3: 项目致谢（对齐 SleepDown 底部致谢区）
            Text(
                text = "项目致谢",
                style = MaterialTheme.typography.labelLarge,
                color = iris.grey,
                modifier = Modifier.padding(start = 4.dp, top = 2.dp),
            )
            IrisCard(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth()) {
                    AboutActionRow(
                        title = "AndroidLiquidGlass",
                        subtitle = "Kyant0 · 液态玻璃折射引擎（Apache-2.0）",
                        onClick = { context.openProfileLink("https://github.com/Kyant0/AndroidLiquidGlass") },
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "SleepDown-Schedule",
                        subtitle = "xiaomanjun233 · 流体交互与视觉参考",
                        onClick = { context.openProfileLink("https://github.com/xiaomanjun233/SleepDown-Schedule") },
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "MapLibre GL & Three.js",
                        subtitle = "离线 3D 校园地图与建筑模型渲染",
                        onClick = { context.openProfileLink("https://maplibre.org/") },
                    )
                    HorizontalDivider(Modifier.padding(start = 16.dp), thickness = 0.5.dp, color = iris.hairline)
                    AboutActionRow(
                        title = "河科汇 & 校园充电桩共建同学",
                        subtitle = "感谢所有资料投稿者与后台维护同学",
                        onClick = { context.openProfileLink(RepositoryUrl) },
                    )
                }
            }
        }

        cn.edu.haust.campusassistant.core.designsystem.FluidSubpageOverlay(
            visible = showPrivacyPage,
            onDismiss = { showPrivacyPage = false },
        ) {
            cn.edu.haust.campusassistant.core.designsystem.AmbientGlassBackground {
                ProfileDetailPage("隐私政策与数据安全说明", onBack = { showPrivacyPage = false }) {
                    IrisCard(Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "本地优先 · 开源透明",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.iris,
                            )
                            Text(
                                text = "科小喵隐私与数据安全许可",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = iris.ink,
                            )
                            Text(
                                text = "我们尊重每一位河科大同学的隐私权。科小喵以「最小权限、本机存储、直连学校接口」为核心原则设计，以下是完整的数据处理与安全说明。",
                                style = MaterialTheme.typography.bodySmall,
                                color = iris.body,
                                lineHeight = 20.sp,
                            )
                        }
                    }
                    var dauEnabled by remember { mutableStateOf(AnonymousDauTracker.isEnabled(context)) }
                    IrisCard(Modifier.fillMaxWidth()) {
                        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                            ProfileToggle(
                                title = "匿名日活统计",
                                checked = dauEnabled,
                                onChange = { checked ->
                                    dauEnabled = checked
                                    AnonymousDauTracker.setEnabled(context, checked)
                                },
                                description = "每天首次打开时向 Umami 发送启动事件和应用版本，不含校园账号、页面记录或设备编号。关闭后停止发送。",
                            )
                        }
                    }
                    IrisCard(Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            FullOriginalPrivacySections.forEachIndexed { idx, (secTitle, secBody) ->
                                if (idx > 0) {
                                    HorizontalDivider(thickness = 0.5.dp, color = iris.hairline)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text(
                                        text = secTitle,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                    )
                                    Text(
                                        text = secBody,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = iris.body,
                                        lineHeight = 20.sp,
                                    )
                                }
                            }
                        }
                    }
                    Text(
                        text = "本项目遵循 MIT 开源许可协议 · 代码托管于 GitHub（asweopqvcbmbko-cmyk/kexiaomiao）",
                        style = MaterialTheme.typography.labelSmall,
                        color = iris.grey,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
    if (showSplash) NewYearSplashOverlay(autoTriggered = false, previewMode = true) { showSplash = false }
}

@Composable
private fun AboutActionRow(
    title: String,
    subtitle: String? = null,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
                color = iris.ink,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                )
            }
        }
        Text("›", color = iris.grey, style = MaterialTheme.typography.titleMedium)
    }
}

@Composable
internal fun ProfileBrandCard(versionTag: String, onClick: (() -> Unit)? = null) {
    val iris = IrisKeepsake.palette
    val services = LocalProfileServices.current
    val shape = CouiShape(22.dp, 2.5f)
    IrisCard(Modifier.fillMaxWidth(), shape = shape, onClick = onClick) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            ProfileCatIcon(Modifier.size(48.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("科小喵", color = iris.ink, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(
                    text = if (services.update.available != null) "版本 $versionTag · 发现新版本" else "本地版本 $versionTag",
                    color = if (services.update.available != null) iris.iris else iris.grey,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            if (onClick != null) {
                Text(
                    text = "关于应用 ›",
                    color = iris.grey,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
        }
    }
}

@Composable
private fun ProfileCatIcon(modifier: Modifier) {
    Image(
        painterResource(R.drawable.ic_kexiaomiao_brand), null,
        modifier.clip(CouiShape(20.dp, 2.5f)), contentScale = ContentScale.Crop,
    )
}

@Composable
internal fun SoftwareUpdatePage(versionName: String, versionCode: Int, onCheckUpdate: () -> Unit, onBack: () -> Unit) {
    val iris = IrisKeepsake.palette
    val runtime = LocalProfileServices.current
    val update = runtime.update
    val dark = LocalIsDarkTheme.current
    var showMenu by rememberSaveable { mutableStateOf(false) }
    var showHistory by rememberSaveable { mutableStateOf(false) }
    val historyBackScope = rememberCoroutineScope()
    val historyBackProgress = remember { Animatable(0f) }
    PredictiveBackHandler(enabled = showHistory) { progressFlow ->
        try {
            progressFlow.collect { event ->
                historyBackProgress.snapTo(event.progress.coerceIn(0f, 1f))
            }
            showHistory = false
            historyBackScope.launch { historyBackProgress.snapTo(0f) }
        } catch (_: CancellationException) {
            historyBackScope.launch {
                historyBackProgress.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 560f))
            }
        }
    }
    AnimatedContent(
        targetState = showHistory,
        transitionSpec = { fadeIn(tween(230)) togetherWith fadeOut(tween(120)) },
        label = "发布日志切换",
        modifier = Modifier.graphicsLayer {
            val p = historyBackProgress.value.coerceIn(0f, 1f)
            if (p > 0.001f) {
                val s = 1f - p * 0.10f
                scaleX = s
                scaleY = s
                translationX = p * size.width * 0.10f
            }
        },
    ) { history ->
        if (history) {
            ChangelogHistoryPage(runtime.includeBetaUpdates) { showHistory = false }
        } else {
            LiquidDetailScaffold(
                "软件更新", onBack = onBack, modifier = Modifier.background(iris.ground),
                actions = {
                    Box {
                        ProfileIconButton(Icons.Outlined.MoreVert, "更多选项", { showMenu = true })
                        DropdownMenu(
                            expanded = showMenu, onDismissRequest = { showMenu = false },
                            shape = CouiShape(18.dp, 2.5f), containerColor = iris.card,
                        ) {
                            Column(Modifier.padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                ProfileToggle("自动检查更新", runtime.autoCheckUpdates, runtime.onAutoCheckChange)
                                ProfileToggle("包含 Beta 渠道", runtime.includeBetaUpdates, runtime.onIncludeBetaChange)
                                LiquidButton("历史发布日志", { showMenu = false; showHistory = true }, primary = false)
                            }
                        }
                    }
                },
            ) { insets ->
                val glow = if (dark) Color(0xFF25216B) else Color(0xFFD7D9FF)
                Canvas(Modifier.fillMaxSize()) {
                    val origin = Offset(size.width * 0.5f, size.height * 0.31f)
                    drawRect(Brush.radialGradient(listOf(glow, Color.Transparent), origin, size.maxDimension * 0.49f))
                    for (radius in listOf(71.dp, 94.dp, 118.dp, 144.dp)) {
                        drawCircle(
                            Color(0xFF8582FB).copy(alpha = if (dark) 0.18f else 0.24f),
                            radius.toPx(), origin, style = Stroke(0.75.dp.toPx()),
                        )
                    }
                }
                val floating = rememberInfiniteTransition(label = "科小喵浮动")
                val bob by floating.animateFloat(
                    initialValue = -5f, targetValue = 5f,
                    animationSpec = infiniteRepeatable(tween(2200), RepeatMode.Reverse), label = "浮动高度",
                )
                Column(
                    Modifier.fillMaxSize().padding(top = insets.calculateTopPadding()).navigationBarsPadding()
                        .verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(Modifier.fillMaxWidth().height(212.dp), contentAlignment = Alignment.Center) {
                        ProfileCatIcon(Modifier.offset(y = bob.dp).size(92.dp))
                    }
                    Text("科小喵", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = iris.ink)
                    UpdateChannelBadge(if (runtime.includeBetaUpdates) "正式发布渠道 · 含 Beta" else "正式发布渠道")
                    Text("本地版本 v$versionName ($versionCode)", color = iris.ink, style = MaterialTheme.typography.titleMedium)
                    update.stable?.let {
                        Text("远端正式版 v${it.versionName}", color = iris.body, style = MaterialTheme.typography.bodyMedium)
                    }
                    if (update.message != null) {
                        Text(
                            update.message, Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            color = iris.body, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    val release = update.available?.takeIf { !update.beta || runtime.includeBetaUpdates }
                    if (release != null) {
                        ProfileSection {
                            ProfileSectionTitle("发现${if (update.beta) " Beta " else ""}新版 v${release.versionName}")
                            if (update.readyToInstall) {
                                ProfileDescription("安装包已在 Wi-Fi 下预下载并完成 SHA-256 校验，点击即可 0 秒拉起安装。")
                            } else if (update.preloading && !update.installing) {
                                ProfileDescription("正在 Wi-Fi 下后台预下载安装包，也可直接点击立即安装。")
                            }
                            if (release.releaseNotes.isNotBlank()) ProfileDescription(release.releaseNotes)
                            if (update.installing) {
                                val pct = update.downloadProgress
                                if (pct != null && pct in 0..100) {
                                    LinearProgressIndicator(
                                        progress = { pct / 100f },
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                } else {
                                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                }
                            }
                            LiquidButton(
                                text = when {
                                    update.installing && update.readyToInstall -> "正在校验并打开安装器…"
                                    update.installing -> "正在下载更新…"
                                    update.readyToInstall -> "已就绪，立即安装"
                                    else -> "下载并安装"
                                },
                                onClick = { runtime.onInstallUpdate(release) },
                                modifier = Modifier.fillMaxWidth(),
                                loading = update.installing,
                                enabled = !update.checking && !update.installing,
                            )
                        }
                    }
                    LiquidButton(
                        if (update.checking) "正在检查更新…" else "检查更新",
                        onCheckUpdate, Modifier.fillMaxWidth(),
                        enabled = !update.installing, loading = update.checking,
                        primary = release == null, leadingIcon = Icons.Outlined.Refresh,
                    )
                }
            }
        }
    }
}

@Composable
private fun UpdateChannelBadge(text: String) {
    val iris = IrisKeepsake.palette
    Row(
        Modifier.background(iris.irisTint, CircleShape).border(0.75.dp, iris.outline, CircleShape)
            .padding(horizontal = 11.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.Verified, null, Modifier.size(15.dp), tint = iris.iris)
        Text(text, color = iris.iris, style = MaterialTheme.typography.labelMedium)
    }
}

private data class ChangelogEntry(val name: String, val notes: String, val beta: Boolean)

@Composable
internal fun ChangelogHistoryPage(includeBeta: Boolean, onBack: () -> Unit) {
    val context = LocalContext.current
    var entries by remember { mutableStateOf<List<ChangelogEntry>?>(null) }
    LaunchedEffect(context) {
        entries = withContext(Dispatchers.IO) {
            try {
                val file = context.assets.open("profile_changelog.json").bufferedReader().use { it.readText() }
                val array = JSONArray(file)
                List(array.length()) { index ->
                    val entry = array.getJSONObject(index)
                    ChangelogEntry(entry.getString("versionName"), entry.getString("notes"), entry.optString("channel") == "beta")
                }
            } catch (_: IOException) {
                emptyList()
            } catch (_: JSONException) {
                emptyList()
            }
        }
    }
    ProfileDetailPage("历史发布日志", onBack) {
        LiquidButton(
            "查看 GitHub Releases", { context.openProfileLink("$RepositoryUrl/releases") }, Modifier.fillMaxWidth(),
            primary = false, trailingIcon = Icons.AutoMirrored.Outlined.Launch,
        )
        val history = entries
        when {
            history == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
            history.isEmpty() -> ProfileDescription("无法读取内置发布日志")
            else -> history.filter { includeBeta || !it.beta }.forEach { entry ->
                ProfileSection {
                    ProfileSectionTitle("v${entry.name}${if (entry.beta) " · Beta" else ""}")
                    ProfileDescription(entry.notes)
                }
            }
        }
    }
}

@Composable
internal fun FeedbackExchangePage(onOpenDiagnostics: () -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val logs = LocalProfileServices.current.diagnostics
    var savingQqQr by remember { mutableStateOf(false) }
    ProfileDetailPage("反馈交流", onBack) {
        ProfileSection {
            ProfileSectionTitle("问题诊断")
            ProfileDescription("报告包含本地版本、Android API 与本次运行的同步结果。可复制后自行分享到群聊或 Issue。")
            LiquidButton("复制脱敏诊断报告", {
                context.copyProfileText("脱敏诊断报告", logs.report(), "已复制脱敏诊断报告")
            }, Modifier.fillMaxWidth())
            LiquidButton("底层诊断与自检", onOpenDiagnostics, Modifier.fillMaxWidth(), primary = false)
            LiquidButton("清除本地日志", {
                logs.clear()
                context.profileToast("已清空本地诊断日志")
            }, Modifier.fillMaxWidth(), primary = false)
        }
        ProfileSection {
            ProfileSectionTitle("科小喵交流 QQ 群")
            ProfileDescription("群号：$FeedbackGroup · 反馈 Bug、新功能建议与资料共建交流")
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Image(
                    painter = painterResource(R.drawable.qr_feedback_qq),
                    contentDescription = "科小喵交流 QQ 群二维码",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .widthIn(max = 220.dp)
                        .fillMaxWidth()
                        .clip(CouiShape(18.dp, 2.5f)),
                )
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiquidButton(
                    text = "复制群号",
                    onClick = {
                        context.copyProfileText("科小喵交流群", FeedbackGroup, "已复制科小喵交流群号：$FeedbackGroup")
                    },
                    modifier = Modifier.weight(1f),
                    primary = false,
                )
                LiquidButton(
                    text = if (savingQqQr) "保存中…" else "保存群二维码",
                    onClick = {
                        savingQqQr = true
                        scope.launch {
                            val ok = saveSponsorDrawableToGallery(context, R.drawable.qr_feedback_qq, "科小喵交流群二维码")
                            savingQqQr = false
                            context.profileToast(if (ok) "群二维码已保存到相册（Pictures/科小喵）" else "保存失败，请重试")
                        }
                    },
                    modifier = Modifier.weight(1f),
                    loading = savingQqQr,
                    enabled = !savingQqQr,
                    leadingIcon = Icons.Outlined.Download,
                    contentPadding = PaddingValues(horizontal = 8.dp),
                )
            }
        }
        LiquidButton("打开 GitHub Issues", { context.openProfileLink("$RepositoryUrl/issues") }, Modifier.fillMaxWidth(), primary = false, trailingIcon = Icons.AutoMirrored.Outlined.Launch)
    }
}

@Composable
internal fun SupportDeveloperPage(onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val iris = IrisKeepsake.palette
    var recipient by rememberSaveable { mutableStateOf(SponsorRecipient.SHIYUN) }
    var refreshNonce by remember { mutableIntStateOf(0) }
    var sponsors by remember { mutableStateOf<List<CloudSponsorEntry>>(emptyList()) }
    var sponsorsLoading by remember { mutableStateOf(false) }
    var sponsorsCached by remember { mutableStateOf(false) }
    var savingQr by remember { mutableStateOf(false) }
    var savedGuideTarget by remember { mutableStateOf<SponsorRecipient?>(null) }

    LaunchedEffect(recipient, refreshNonce) {
        sponsorsLoading = true
        val (entries, fromCache) = fetchCloudSponsors(context, recipient)
        sponsors = entries
        sponsorsCached = fromCache
        sponsorsLoading = false
    }

    ProfileDetailPage("支持开发者", onBack) {
        // 1:1 对标 SleepDown DonateSettingsScreen：顶部单行切换维护者，同页依次呈现说明、28dp 圆角赞赏码、使用指引与领奖台榜单
        LiquidSegmentedControl(
            items = SponsorRecipient.entries.map { "${it.shortName} · ${it.moduleName.take(3)}" },
            selectedIndex = recipient.ordinal,
            onSelect = { recipient = SponsorRecipient.entries[it] },
            modifier = Modifier.fillMaxWidth(),
        )

        ProfileSection {
            ProfileSectionTitle("支持 ${recipient.label}")
            ProfileDescription("${recipient.subtitle}。科小喵坚持免费无广告、本地直连，你的每一份鼓励都会用于持续迭代与维护。")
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
                        .widthIn(max = 260.dp)
                        .fillMaxWidth()
                        .clip(CouiShape(28.dp, 2.5f)),
                )
                LiquidButton(
                    text = if (savingQr) "正在保存赞赏码…" else "保存 ${recipient.shortName} 赞赏码到相册",
                    onClick = {
                        savingQr = true
                        val target = recipient
                        scope.launch {
                            val ok = saveSponsorDrawableToGallery(context, target.qrDrawable, "科小喵赞赏码_${target.shortName}")
                            savingQr = false
                            if (ok) savedGuideTarget = target else context.profileToast("保存赞赏码失败，请重试")
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    loading = savingQr,
                    enabled = !savingQr,
                    leadingIcon = Icons.Outlined.Download,
                )
            }
        }

        ProfileSection {
            ProfileSectionTitle("如何使用赞赏码")
            ProfileDescription("点击上方保存至系统相册（Pictures/科小喵），打开微信或支付宝「扫一扫」→ 右下角选择相册图片即可完成赞赏。")
        }

        // 1:1 SleepDown DonationThanksPanel（金银铜 2-1-3 领奖台 + 18 片彩带爆发 + ID / 赞赏金额排行表）
        DonationThanksPanel(
            recipient = recipient,
            entries = sponsors,
            loading = sponsorsLoading,
            fromCache = sponsorsCached,
            onRefresh = { refreshNonce++ },
        )

        ProfileSection {
            ProfileSectionTitle("开源与社区致谢")
            ProfileDescription("感谢 COUI-Kit (MPL-2.0)、Kyant Backdrop (Apache-2.0)、SleepDown-Schedule 视觉启发、HAUST-guide 以及每一位提交适配反馈与资料的河科大同学。")
            LiquidButton("前往 GitHub 开源仓库", { context.openProfileLink(RepositoryUrl) }, Modifier.fillMaxWidth(), primary = false, trailingIcon = Icons.AutoMirrored.Outlined.Launch)
        }
    }

    savedGuideTarget?.let { target ->
        Dialog(onDismissRequest = { savedGuideTarget = null }) {
            CompositionLocalProvider(LocalLiquidBackdrop provides null) {
                ProfileSection {
                    ProfileSectionTitle("已保存 ${target.shortName} 的赞赏码")
                    ProfileDescription("图片已存入系统相册（Pictures/科小喵）。打开微信或支付宝「扫一扫」→ 右下角相册选取刚才保存的图片即可。")
                    LiquidButton(
                        text = "知道了",
                        onClick = { savedGuideTarget = null },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun InAppWebGuidePage(onBack: () -> Unit) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val progressState = remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    // 不经过 LiquidDetailScaffold 的 layerBackdrop 包裹 WebView，避免 RenderNode 每帧回读导致腾讯文档闪烁
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(iris.ground)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            LiquidCircleButton(onClick = onBack, size = 40.dp, contentDescription = "返回") {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = null,
                    modifier = Modifier.align(Alignment.Center).size(20.dp),
                    tint = iris.ink,
                )
            }
            Text(
                text = "河科大生存指北",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = iris.ink,
                modifier = Modifier.weight(1f),
            )
        }
        if (failed) {
            Text(
                "文档加载失败，可在浏览器中打开。",
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                color = iris.body,
            )
        }
        Box(Modifier.fillMaxWidth().weight(1f).background(Color.White)) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { viewContext ->
                    WebView(viewContext).apply {
                        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
                            WebViewCompat.setProfile(this, "PublicGuide")
                            WebViewCompat.getProfile(this).cookieManager.setAcceptThirdPartyCookies(this, true)
                        } else {
                            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                        }
                        setBackgroundColor(android.graphics.Color.WHITE)
                        settings.apply {
                            javaScriptEnabled = true
                            domStorageEnabled = true
                            useWideViewPort = true
                            loadWithOverviewMode = true
                            allowFileAccess = false
                            allowContentAccess = false
                            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                if (newProgress > progressState.intValue || newProgress == 100) {
                                    progressState.intValue = newProgress
                                }
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                val url = request.url
                                if (url.scheme != "https" && url.scheme != "http") return true
                                val allowed = url.isGuideMainFrameUrl()
                                return !allowed
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                if (request.isForMainFrame) failed = true
                            }

                            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                                if (request.isForMainFrame && errorResponse.statusCode >= 400) failed = true
                            }
                        }
                        loadUrl(GuideUrl)
                    }
                },
                onRelease = { view -> view.stopLoading(); view.destroy() },
            )
            GuideProgressBar(progressState = progressState, failed = failed, modifier = Modifier.align(Alignment.TopCenter))
        }
        LiquidButton(
            "在浏览器中打开",
            { context.openProfileLink(GuideUrl) },
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
            primary = false,
            trailingIcon = Icons.AutoMirrored.Outlined.Launch,
        )
    }
}

@Composable
private fun GuideProgressBar(
    progressState: androidx.compose.runtime.State<Int>,
    failed: Boolean,
    modifier: Modifier = Modifier,
) {
    val progress = progressState.value
    if (progress < 100 && !failed) {
        LinearProgressIndicator(
            progress = { progress / 100f },
            modifier = modifier.fillMaxWidth(),
            color = IrisKeepsake.palette.iris,
        )
    }
}

private fun Uri.isGuideMainFrameUrl(): Boolean {
    val domain = host?.lowercase() ?: return false
    if (scheme != "https" || userInfo != null) return false
    return domain == "docs.qq.com" || domain.endsWith(".docs.qq.com")
}

@Composable
internal fun ProfileDetailPage(title: String, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    LiquidDetailScaffold(title, onBack = onBack, modifier = Modifier.background(IrisKeepsake.palette.ground)) { insets ->
        Column(
            Modifier.fillMaxSize().padding(top = insets.calculateTopPadding()).navigationBarsPadding()
                .verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            content = content,
        )
    }
}

@Composable
internal fun ProfileSection(content: @Composable ColumnScope.() -> Unit) {
    IrisCard(Modifier.fillMaxWidth()) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

@Composable
internal fun ProfileSectionTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = IrisKeepsake.palette.ink)
}

@Composable
internal fun ProfileDescription(text: String) {
    Text(text, color = IrisKeepsake.palette.body, style = MaterialTheme.typography.bodyMedium)
}

@Composable
internal fun ProfileToggle(title: String, checked: Boolean, onChange: (Boolean) -> Unit, description: String? = null) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f, fill = description != null)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = IrisKeepsake.palette.ink)
            if (description != null) ProfileDescription(description)
        }
        LiquidSwitch(checked, onChange)
    }
}

@Composable
internal fun ProfileIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LiquidCircleButton(onClick, modifier, contentDescription = label) {
        Icon(icon, null, Modifier.align(Alignment.Center), tint = IrisKeepsake.palette.ink)
    }
}

internal fun Context.profileToast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

private fun Context.openProfileLink(url: String) {
    try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: android.content.ActivityNotFoundException) {
        profileToast("没有可打开链接的应用")
    }
}

private fun Context.copyProfileText(label: String, text: String, message: String) {
    val clipboard = getSystemService(ClipboardManager::class.java) ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
    profileToast(message)
}
