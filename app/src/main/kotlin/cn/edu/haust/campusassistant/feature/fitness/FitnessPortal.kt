package cn.edu.haust.campusassistant.feature.fitness

import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.text.Html
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.CancellationException
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import cn.edu.haust.campusassistant.KeXiaoMiaoApp
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.fitness.FitnessRecord
import cn.edu.haust.campusassistant.core.fitness.FitnessRecordParser
import cn.edu.haust.campusassistant.core.network.CampusCookieUnavailable
import cn.edu.haust.campusassistant.core.network.CampusDownloads
import cn.edu.haust.campusassistant.core.network.SchoolAuthService
import cn.edu.haust.campusassistant.core.network.campusHttpsUrl
import cn.edu.haust.campusassistant.core.network.isFitnessCasLogin
import cn.edu.haust.campusassistant.core.network.readBounded
import cn.edu.haust.campusassistant.core.network.recoverable
import cn.edu.haust.campusassistant.core.network.SchoolHttpClient
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.ProfileDiagnosticLog
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

@EntryPoint
@InstallIn(SingletonComponent::class)
internal interface FitnessAuthEntryPoint {
    fun schoolAuthService(): SchoolAuthService
}

private const val fitnessVpnHost = "tzcs-haust-edu-cn-s.haust.edu.cn"
private const val fitnessDirectHost = "tzcs.haust.edu.cn"
internal const val fitnessHome = "https://$fitnessVpnHost/Home/Index"
internal const val fitnessQuery = "https://$fitnessVpnHost/Home/QueryScore"
internal const val fitnessDirectHome = "https://$fitnessDirectHost/Home/Index"

private fun extractHtmlTables(html: String): List<List<List<String>>> {
    val tableRegex = Regex("<table\\b[^>]*>([\\s\\S]*?)</table>", RegexOption.IGNORE_CASE)
    val rowRegex = Regex("<tr\\b[^>]*>([\\s\\S]*?)</tr>", RegexOption.IGNORE_CASE)
    val cellRegex = Regex("<t[hd]\\b[^>]*>([\\s\\S]*?)</t[hd]>", RegexOption.IGNORE_CASE)
    return tableRegex.findAll(html).take(32).map { tableMatch ->
        rowRegex.findAll(tableMatch.groupValues[1]).take(200).map { rowMatch ->
            cellRegex.findAll(rowMatch.groupValues[1]).take(40).map { cellMatch ->
                Html.fromHtml(cellMatch.groupValues[1], Html.FROM_HTML_MODE_LEGACY)
                    .toString().replace(Regex("\\s+"), " ").trim().take(240)
            }.toList()
        }.filter { it.isNotEmpty() }.toList()
    }.filter { it.isNotEmpty() }.toList()
}

private fun Uri.isFitnessPage(): Boolean {
    val url = campusHttpsUrl(toString()) ?: return false
    return scheme == "https" && (url.host == fitnessVpnHost || url.host == fitnessDirectHost) &&
        !path.orEmpty().contains("/Account/Login", ignoreCase = true)
}

/**
 * 1:1 对齐旧版 api.ts syncFitness 的原生 HTTP 快速同步：
 * 先使用当前 WebVPN Cookie 依次直连 /Home/QueryScore 与 /Home/Index，解析表格与正文；
 * 若会话未打通或返回登录页，则返回 null 由调用方自动降级打开体测 WebView。
 */
internal suspend fun trySyncFitnessHttp(onLog: (String) -> Unit = {}): List<FitnessRecord>? = withContext(Dispatchers.IO) {
    val candidates = listOf(fitnessQuery, fitnessHome, "https://$fitnessDirectHost/Home/QueryScore", fitnessDirectHome)
    for (target in candidates) {
        val parsed = recoverable {
            CampusDownloads.shared.read(
                target = target,
                referer = if (target.contains(fitnessDirectHost)) fitnessDirectHome else fitnessHome,
                connectMs = 6_000, readMs = 8_000, requireCookie = true,
            ) { response ->
                val finalUrl = response.request.url.toString()
                if (!response.isSuccessful) {
                    onLog("http status=${response.code}")
                    return@read emptyList()
                }
                if (finalUrl.contains("/Account/Login", ignoreCase = true) ||
                    finalUrl.contains("/cas/login", ignoreCase = true) ||
                    finalUrl.contains("vpn.haust.edu.cn", ignoreCase = true)
                ) {
                    onLog("http redirected-auth")
                    return@read emptyList()
                }
                val html = response.body?.byteStream()?.readBounded(4 * 1024 * 1024)?.toString(Charsets.UTF_8).orEmpty()
                if (html.isBlank()) return@read emptyList()
                val tables = extractHtmlTables(html)
                val lines = Html.fromHtml(html, Html.FROM_HTML_MODE_LEGACY).toString()
                    .take(15_000)
                    .split(Regex("\\r?\\n"))
                    .map(String::trim)
                    .filter(String::isNotEmpty)
                val recs = FitnessRecordParser.parse(tables, lines)
                onLog("http parsed records=${recs.size} tables=${tables.size}")
                recs
            }
        }.onFailure {
            onLog(if (it is CampusCookieUnavailable) "http skip no-cookie" else "http error")
        }.getOrDefault(emptyList())
        if (parsed.isNotEmpty()) return@withContext parsed
    }
    null
}

/**
 * 体测门户页：直接以 Activity 内全屏覆盖层承载 WebView（避免 Dialog 窗口在 Android 17 / HyperOS 下
 * 出现标题栏白屏与 WebView 合成卡死），并在命中 CAS 登录页时自动使用已记住凭据换取 X-Id-Token 免密跳转。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun FitnessPortal(
    startUrl: String,
    diagnostics: ProfileDiagnosticLog? = null,
    onCapture: (List<FitnessRecord>) -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val scope = rememberCoroutineScope()
    val capture by rememberUpdatedState(onCapture)
    val diag = diagnostics ?: LocalProfileServices.current.diagnostics
    val authService = remember(context) {
        if (context.applicationContext is KeXiaoMiaoApp) {
            EntryPointAccessors.fromApplication(context.applicationContext, FitnessAuthEntryPoint::class.java)
                .schoolAuthService()
        } else null
    }

    var capturedCount by remember(startUrl) { mutableIntStateOf(0) }
    val progressState = remember(startUrl) { mutableIntStateOf(0) }
    var statusNote by remember(startUrl) { mutableStateOf("正在连接体测系统…") }
    var usingDirect by remember(startUrl) { mutableStateOf(false) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var canGoBack by remember(startUrl) { mutableStateOf(false) }
    val webBackProgress = remember { Animatable(0f) }
    val casTokenRedeemed = remember(startUrl) { mutableSetOf<String>() }

    PredictiveBackHandler(enabled = canGoBack) { progressFlow ->
        try {
            progressFlow.collect { event ->
                webBackProgress.snapTo(event.progress.coerceIn(0f, 1f))
            }
            val wv = webViewRef
            if (wv != null && wv.canGoBack()) {
                wv.goBack()
                canGoBack = wv.canGoBack()
            } else {
                onClose()
            }
            scope.launch { webBackProgress.snapTo(0f) }
        } catch (_: CancellationException) {
            scope.launch {
                webBackProgress.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = 560f))
            }
        }
    }

    LaunchedEffect(webViewRef) {
        val web = webViewRef ?: return@LaunchedEffect
        var previousSnapshot: String? = null
        while (true) {
            delay(1_200)
            val cur = web.url ?: continue
            if (Uri.parse(cur).isFitnessPage().not()) continue
            val response = web.snapshot() ?: continue
            if (response == previousSnapshot) continue
            previousSnapshot = response
            val records = withContext(Dispatchers.Default) { parseSnapshot(response) }
            if (records.isNotEmpty()) {
                capturedCount = records.size
                statusNote = "已自动读取 $capturedCount 条体测记录"
                diag.recordNote("fitness", "portal auto-captured records=${records.size}")
                capture(records)
            }
        }
    }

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
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LiquidCircleButton(
                onClick = {
                    val wv = webViewRef
                    if (wv != null && wv.canGoBack()) wv.goBack() else onClose()
                },
                size = 38.dp,
                contentDescription = "返回",
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = null,
                    modifier = Modifier.align(Alignment.Center).size(18.dp),
                    tint = iris.ink,
                )
            }
            Column(Modifier.weight(1f)) {
                Text(
                    text = "河南科技大学体质测试系统",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = statusNote,
                    style = MaterialTheme.typography.labelSmall,
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            LiquidButton(primary = false, height = 38.dp, onClick = {
                val nextDirect = !usingDirect
                usingDirect = nextDirect
                val target = if (nextDirect) fitnessDirectHome else fitnessHome
                statusNote = if (nextDirect) "正在切换校内直连…" else "正在切换 WebVPN…"
                diag.recordNote("fitness", "portal switch-route direct=$nextDirect")
                webViewRef?.loadUrl(target)
            }) {
                Text(
                    text = if (usingDirect) "切WebVPN" else "校内直连",
                    color = iris.iris,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            LiquidCircleButton(onClick = onClose, size = 38.dp, contentDescription = "关闭") {
                Icon(
                    Icons.Rounded.Close,
                    contentDescription = null,
                    modifier = Modifier.align(Alignment.Center).size(18.dp),
                    tint = iris.ink,
                )
            }
        }
        Box(
            Modifier
                .fillMaxWidth()
                .weight(1f)
                .background(Color.White)
                .graphicsLayer {
                    val p = webBackProgress.value.coerceIn(0f, 1f)
                    if (p > 0.001f) {
                        translationX = p * size.width * 0.14f
                        val s = 1f - p * 0.06f
                        scaleX = s
                        scaleY = s
                    }
                },
        ) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        setBackgroundColor(android.graphics.Color.WHITE)
                        settings.apply {
                            javaScriptEnabled = true
                            domStorageEnabled = true
                            @Suppress("DEPRECATION")
                            databaseEnabled = true
                            javaScriptCanOpenWindowsAutomatically = false
                            useWideViewPort = true
                            loadWithOverviewMode = true
                            builtInZoomControls = true
                            displayZoomControls = false
                            allowFileAccess = false
                            allowContentAccess = false
                            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            userAgentString = SchoolHttpClient.USER_AGENT
                        }
                        CookieManager.getInstance().setAcceptCookie(true)
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                progressState.intValue = newProgress
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                val upgraded = campusHttpsUrl(request.url.toString())?.toString()
                                if (upgraded == null) {
                                    diag.recordNote("fitness", "portal blocked main=${request.isForMainFrame}")
                                    return true
                                }
                                if (upgraded != request.url.toString() && request.isForMainFrame) {
                                    view.loadUrl(upgraded)
                                    return true
                                }
                                return false
                            }

                            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                                canGoBack = view.canGoBack()
                                val host = Uri.parse(url).host.orEmpty()
                                statusNote = when {
                                    host.contains("vpn.haust.edu.cn") -> "正在通过 WebVPN 安全验证…"
                                    host.contains("cas") -> "正在连接统一身份认证…"
                                    url.contains("/Account/Login", ignoreCase = true) -> "请登录体测网查看成绩"
                                    else -> "打开成绩页后自动保存到本机"
                                }
                                diag.recordNote("fitness", "portal start")
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                if (request.isForMainFrame) {
                                    statusNote = "加载失败（${error.errorCode}），可点右上角切换通道"
                                    diag.recordNote("fitness", "portal err code=${error.errorCode}")
                                }
                            }

                            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                                if (request.isForMainFrame && errorResponse.statusCode >= 400) {
                                    statusNote = "服务器返回 HTTP ${errorResponse.statusCode}，可切换通道"
                                    diag.recordNote("fitness", "portal http=${errorResponse.statusCode}")
                                }
                            }

                            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                                statusNote = "证书校验异常（${error.primaryError}）"
                                diag.recordNote("fitness", "portal ssl-err code=${error.primaryError}")
                                handler.cancel()
                            }

                            override fun onPageFinished(view: WebView, url: String) {
                                canGoBack = view.canGoBack()
                                CookieManager.getInstance().flush()
                                diag.recordNote("fitness", "portal finish")
                                // 若跳转至 CAS 登录页且本机有记住凭据，自动带 X-Id-Token 尝试一次免密通过
                                val parsed = Uri.parse(url)
                                val host = parsed.host?.lowercase().orEmpty()
                                val isCas = isFitnessCasLogin(url)
                                val casKey = if (isCas) "$host|${parsed.getQueryParameter("service").orEmpty()}" else ""
                                if (isCas && authService != null && casTokenRedeemed.add(casKey)) {
                                    scope.launch {
                                        val token = authService.obtainCasIdToken(false)
                                        if (!token.isNullOrBlank() && view.url == url && webViewRef === view) {
                                            diag.recordNote("fitness", "portal cas auto-redeem")
                                            view.loadUrl(url, mapOf("X-Id-Token" to token))
                                        }
                                    }
                                }
                            }
                        }
                        webViewRef = this
                        val initial = if (startUrl == fitnessQuery) fitnessQuery else fitnessHome
                        if (initial == fitnessQuery) loadUrl(initial, mapOf("Referer" to fitnessHome))
                        else loadUrl(initial)
                    }
                },
                onRelease = {
                    webViewRef = null
                    it.stopLoading()
                    it.destroy()
                },
            )
            FitnessProgressBar(progressState = progressState, modifier = Modifier.align(Alignment.TopCenter))
        }
    }
}

@Composable
private fun FitnessProgressBar(
    progressState: androidx.compose.runtime.State<Int>,
    modifier: Modifier = Modifier,
) {
    val p = progressState.value
    if (p in 1..99) {
        LinearProgressIndicator(
            progress = { p / 100f },
            modifier = modifier.fillMaxWidth(),
            color = IrisKeepsake.palette.iris,
        )
    }
}

private suspend fun WebView.snapshot(): String? = suspendCancellableCoroutine { continuation ->
    evaluateJavascript(captureDom) { result ->
        if (continuation.isActive) continuation.resume(result?.takeUnless { it == "null" })
    }
}

private fun parseSnapshot(raw: String): List<FitnessRecord> = runCatching {
    val snapshot = JSONObject(JSONTokener(raw).nextValue() as String)
    if (!Uri.parse(snapshot.getString("url")).isFitnessPage()) return emptyList()
    val tables = snapshot.getJSONArray("tables").mapValues { table: JSONArray ->
        table.mapValues { row: JSONArray -> row.mapValues { cell: String -> cell } }
    }
    val lines = snapshot.getJSONArray("lines").mapValues { line: String -> line }
    FitnessRecordParser.parse(tables, lines)
}.getOrDefault(emptyList())

private inline fun <reified T, R> JSONArray.mapValues(map: (T) -> R): List<R> =
    List(length()) { map(get(it) as T) }

private val captureDom = """
    (() => {
        const tables = [], lines = [];
        const h = location.hostname.toLowerCase();
        if (h !== '$fitnessVpnHost' && h !== '$fitnessDirectHost') return null;
        function walk(doc, depth) {
            if (!doc || depth > 5) return;
            const dh = doc.location.hostname.toLowerCase();
            if (dh !== '$fitnessVpnHost' && dh !== '$fitnessDirectHost') return;
            for (const table of Array.from(doc.querySelectorAll('table')).slice(0, 32)) {
                tables.push(Array.from(table.rows).slice(0, 200).map(row =>
                    Array.from(row.cells).slice(0, 40).map(cell => cell.innerText.trim().slice(0, 240))));
            }
            if (doc.body) lines.push(...doc.body.innerText.slice(0, 15000).split(/\r?\n/).map(s => s.trim()).filter(Boolean));
            for (const frame of Array.from(doc.querySelectorAll('iframe,frame')).slice(0, 12)) {
                try { walk(frame.contentDocument, depth + 1); } catch (_) {}
            }
        }
        walk(document, 0);
        return JSON.stringify({url: location.href, tables, lines});
    })()
""".trimIndent()
