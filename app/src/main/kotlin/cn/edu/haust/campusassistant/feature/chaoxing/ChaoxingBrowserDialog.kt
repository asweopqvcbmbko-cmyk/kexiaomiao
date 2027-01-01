package cn.edu.haust.campusassistant.feature.chaoxing

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.os.Build
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import cn.edu.haust.campusassistant.core.designsystem.MotionDialog
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.edu.haust.campusassistant.core.designsystem.DownloadIconState
import cn.edu.haust.campusassistant.core.designsystem.DownloadVisualState
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.MorphingDownloadIcon
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisRetryCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import kotlinx.coroutines.launch

private data class ActiveDownloadBanner(
    val fileName: String,
    val progress: Float?,
    val completedRecord: ChaoxingDownloadRecord? = null,
    val error: String? = null,
)

@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun ChaoxingBrowserDialog(
    url: String,
    title: String,
    courseName: String,
    onDownloadSaved: (ChaoxingDownloadRecord) -> Unit,
    onOpenDownload: (ChaoxingDownloadRecord) -> Unit,
    onOpenExternal: (String) -> Unit,
    onDismiss: () -> Unit,
    source: Rect? = null,
) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val scope = rememberCoroutineScope()
    var pageTitle by remember(url) { mutableStateOf(title.ifBlank { "学习通" }) }
    val initial = remember(url) { upgradeChaoxingHttpIfAllowed(url) }
    var loadProgress by remember(url) { mutableIntStateOf(0) }
    var failed by remember(url) { mutableStateOf(initial == null) }
    var webViewRef by remember(url) { mutableStateOf<WebView?>(null) }
    var banner by remember(url) { mutableStateOf<ActiveDownloadBanner?>(null) }
    val downloads = remember(url) { mutableSetOf<String>() }
    val visibleTransfer = remember(url) { mutableStateOf<Any?>(null) }
    MotionDialog(
        source = source,
        onDismiss = onDismiss,
        canClose = { webViewRef?.canGoBack() != true },
        onBackLayer = { webViewRef?.goBack() },
    ) { close, _ ->
        val goBack = {
            val webView = webViewRef
            if (webView?.canGoBack() == true) webView.goBack() else close()
        }
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = iris.ground,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 6.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    IrisIconAction(goBack) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, "返回", tint = iris.ink)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = pageTitle,
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = iris.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = if (courseName.isNotBlank()) sanitizeDirName(courseName) else "双指缩放 · 点按下载",
                            style = MaterialTheme.typography.labelSmall,
                            color = iris.grey,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IrisIconAction({ onOpenExternal(webViewRef?.url ?: url) }) {
                        Icon(Icons.Outlined.OpenInBrowser, "外部浏览器打开", tint = iris.ink)
                    }
                    IrisIconAction(close) {
                        Icon(Icons.Outlined.Close, "关闭页面", tint = iris.ink)
                    }
                }

                Box(Modifier.fillMaxWidth().height(2.dp)) {
                    if (loadProgress in 1..99 && !failed) {
                        LinearProgressIndicator(
                            progress = { loadProgress / 100f },
                            modifier = Modifier.fillMaxSize(),
                            color = iris.iris,
                            trackColor = iris.chip,
                        )
                    }
                }

                Box(Modifier.weight(1f).fillMaxWidth()) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx ->
                            WebView(ctx).apply {
                                settings.javaScriptEnabled = true
                                settings.domStorageEnabled = true
                                settings.allowFileAccess = false
                                settings.allowContentAccess = false
                                settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
                                settings.builtInZoomControls = true
                                settings.displayZoomControls = false
                                settings.useWideViewPort = true
                                settings.loadWithOverviewMode = true
                                settings.setSupportMultipleWindows(false)
                                CookieManager.getInstance().setAcceptCookie(true)
                                CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
                                webChromeClient = object : WebChromeClient() {
                                    override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                        loadProgress = newProgress
                                    }

                                    override fun onReceivedTitle(view: WebView?, receivedTitle: String?) {
                                        if (!failed && !receivedTitle.isNullOrBlank() && "://" !in receivedTitle) {
                                            pageTitle = receivedTitle
                                        }
                                    }
                                }
                                webViewClient = object : WebViewClient() {
                                    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                                        failed = false
                                        loadProgress = 1
                                    }

                                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                        if (request.isForMainFrame) {
                                            pageTitle = title.ifBlank { "学习通" }
                                            failed = true
                                        }
                                    }

                                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                        val target = request?.url?.toString() ?: return true
                                        val upgraded = upgradeChaoxingHttpIfAllowed(target) ?: return true
                                        if (upgraded != target && request.isForMainFrame) {
                                            view?.loadUrl(upgraded)
                                            return true
                                        }
                                        return false
                                    }
                                }
                                setDownloadListener { downloadUrl, userAgent, contentDisposition, mimeType, _ ->
                                    if (!downloads.add(downloadUrl)) return@setDownloadListener
                                    val token = Any()
                                    visibleTransfer.value = token
                                    val guessedName = resolveDownloadFileName(downloadUrl, contentDisposition, mimeType)
                                    val referer = this.url ?: url
                                    fun show(value: ActiveDownloadBanner) {
                                        if (visibleTransfer.value === token) banner = value
                                    }
                                    show(ActiveDownloadBanner(guessedName, 0f))
                                    scope.launch {
                                        try {
                                            val res = downloadCoursewareFile(
                                                context = context,
                                                downloadUrl = downloadUrl,
                                                referer = referer,
                                                userAgent = userAgent,
                                                fileName = guessedName,
                                                mimeType = mimeType.orEmpty(),
                                                courseName = courseName,
                                                onProgress = { ratio ->
                                                    show(ActiveDownloadBanner(guessedName, ratio))
                                                },
                                            )
                                            res.onSuccess { record ->
                                                onDownloadSaved(record)
                                                show(ActiveDownloadBanner(record.fileName, 1f, completedRecord = record))
                                            }.onFailure {
                                                show(ActiveDownloadBanner(guessedName, null, error = "课件未保存，请检查网络与存储空间后重试"))
                                            }
                                        } finally {
                                            downloads.remove(downloadUrl)
                                        }
                                    }
                                }
                                initial?.let { loadUrl(it) }
                                webViewRef = this
                            }
                        },
                        onRelease = { browser ->
                            if (webViewRef === browser) webViewRef = null
                            browser.stopLoading()
                            browser.setDownloadListener(null)
                            browser.webChromeClient = null
                            browser.webViewClient = WebViewClient()
                            browser.destroy()
                        },
                    )
                    if (failed) {
                        Box(
                            Modifier.fillMaxSize().background(iris.ground).padding(16.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (initial == null) {
                                IrisRetryCard("此课件链接暂不可用", onDismiss, action = "返回")
                            } else {
                                IrisRetryCard("学习通页面加载失败", {
                                    failed = false
                                    webViewRef?.reload()
                                }, detail = "请检查网络后重试")
                            }
                        }
                    }

                    banner?.let { state ->
                        IrisCard(
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .fillMaxWidth()
                                .padding(12.dp),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    val iconState = when {
                                        state.error != null -> DownloadIconState(DownloadVisualState.FAILED)
                                        state.completedRecord != null -> DownloadIconState(DownloadVisualState.SUCCESS, 1f)
                                        state.progress != null && state.progress >= 0f -> DownloadIconState(DownloadVisualState.PROGRESS, state.progress)
                                        else -> DownloadIconState(DownloadVisualState.INDETERMINATE)
                                    }
                                    MorphingDownloadIcon(
                                        itemId = state.fileName,
                                        state = iconState,
                                        size = 19.dp,
                                    )
                                    Text(
                                        text = state.fileName,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                IrisIconAction({ visibleTransfer.value = null; banner = null }) {
                                    Icon(Icons.Outlined.Close, "关闭下载条", Modifier.size(18.dp), tint = iris.grey)
                                }
                                }
                                when {
                                    state.error != null -> {
                                        Text(state.error, style = MaterialTheme.typography.bodySmall, color = iris.hueRose)
                                    }
                                    state.completedRecord != null -> {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(
                                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                            "已保存至 Download/科小喵/${state.completedRecord.courseName}"
                                        } else "已保存到应用下载目录",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = iris.hueTeal,
                                                modifier = Modifier.weight(1f),
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            LiquidButton(
                                                text = "立即打开",
                                                onClick = { onOpenDownload(state.completedRecord) },
                                                height = 34.dp,
                                            )
                                        }
                                    }
                                    else -> {
                                        val pct = state.progress
                                        if (pct != null && pct >= 0f) {
                                            LinearProgressIndicator(
                                                progress = { pct.coerceIn(0f, 1f) },
                                                modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(99.dp)),
                                                color = iris.iris,
                                                trackColor = iris.chip,
                                            )
                                            Text(
                                                "正在下载 ${(pct * 100).toInt()}%…",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = iris.grey,
                                            )
                                        } else {
                                            LinearProgressIndicator(
                                                modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(99.dp)),
                                                color = iris.iris,
                                                trackColor = iris.chip,
                                            )
                                            Text("正在下载课件…", style = MaterialTheme.typography.labelSmall, color = iris.grey)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
