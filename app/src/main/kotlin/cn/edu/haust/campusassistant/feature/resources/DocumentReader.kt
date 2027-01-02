package cn.edu.haust.campusassistant.feature.resources

import androidx.compose.animation.core.animate
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import androidx.compose.ui.geometry.Rect
import cn.edu.haust.campusassistant.core.designsystem.MotionDialog
import cn.edu.haust.campusassistant.core.designsystem.MotionZoomableImage
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisEmptyState
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import cn.edu.haust.campusassistant.core.designsystem.IrisRetryCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidPill
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.irisPress
import cn.edu.haust.scraper.resources.HekehuiParser
import cn.edu.haust.scraper.resources.ResourceImageItem
import cn.edu.haust.scraper.resources.ResourceItem
import java.io.File
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import cn.edu.haust.campusassistant.core.designsystem.DownloadIconState
import cn.edu.haust.campusassistant.core.designsystem.DownloadVisualState
import cn.edu.haust.campusassistant.core.designsystem.MorphingDownloadIcon
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun NativeDocumentPreviewDialog(
    resource: ResourceItem,
    favorited: Boolean,
    onToggleFavorite: () -> Unit,
    onDownloadDocument: suspend (ResourceItem) -> Result<File>,
    onOpenFileWithSystem: (File, String) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
    onToast: (String) -> Unit,
    onReport: suspend (reason: String, detail: String) -> Boolean,
    onDismiss: () -> Unit,
    loadPdf: suspend (File, StateFlow<Int>, Int, (ReaderFrame) -> Unit) -> Unit = ::readPdf,
    source: Rect? = null,
    favoriteSnackbar: SnackbarHostState? = null,
) {
    val iris = IrisKeepsake.palette
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val galleryImages = remember(resource.id, resource.images, resource.r2Url, resource.fileType) {
        when {
            resource.images.isNotEmpty() -> resource.images.filter { HekehuiParser.isAllowedDocumentUrl(it.url) }
            resource.fileType.equals("image", ignoreCase = true) && HekehuiParser.isAllowedDocumentUrl(resource.r2Url) ->
                listOf(ResourceImageItem(url = resource.r2Url, caption = resource.title, sizeBytes = resource.fileSizeBytes))
            else -> emptyList()
        }
    }
    var fullImage by remember(resource.id) { mutableStateOf<MotionImage?>(null) }
    val imageCoordinates = remember(resource.id) { arrayOfNulls<LayoutCoordinates>(1) }
    val isImageGallery = galleryImages.isNotEmpty()
    val isPdf = !isImageGallery && resource.fileType.equals("pdf", ignoreCase = true)
    val isDocx = !isImageGallery && resource.fileType.equals("docx", ignoreCase = true)
    var file by remember(resource.id) { mutableStateOf<File?>(null) }
    var frame by remember(resource.id) { mutableStateOf<ReaderFrame?>(null) }
    var plain by remember(resource.id) { mutableStateOf<PlainDocument?>(null) }
    var pageCount by remember(resource.id) { mutableIntStateOf(galleryImages.size) }
    var failed by remember(resource.id) { mutableStateOf(false) }
    var attempt by remember(resource.id) { mutableIntStateOf(0) }
    var info by remember(resource.id) { mutableStateOf(false) }
    var report by remember(resource.id) { mutableStateOf(false) }
    var opening by remember(resource.id) { mutableStateOf(false) }
    var saving by remember(resource.id) { mutableStateOf(false) }
    var actionDownloadState by remember(resource.id) { mutableStateOf(DownloadIconState()) }
    val requests = remember(resource.id) { MutableStateFlow(0) }
    val requested by requests.collectAsState()
    val fetching = !failed && when {
        isPdf || isImageGallery -> frame?.page != requested
        isDocx -> pageCount == 0
        else -> false
    }
    val title = if (isImageGallery) "图片" else resource.fileType.uppercase()
    val external = galleryImages.getOrNull(requested)?.url ?: resource.r2Url

    var sending by remember(resource.id) { mutableStateOf(false) }
    val showPanel = info || report
    MotionDialog(
        source = source,
        onDismiss = onDismiss,
        canClose = { !sending && !report && !info },
        onBackLayer = {
            when {
                sending -> Unit
                report -> report = false
                info -> info = false
            }
        },
    ) { close, _ ->
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            BoxWithConstraints(
                Modifier.fillMaxSize().background(iris.ground).systemBarsPadding().padding(horizontal = 10.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                val width = constraints.maxWidth
                val compact = maxHeight < 500.dp
                LaunchedEffect(resource.id, attempt, width, if (isImageGallery) requested else 0) {
                    if (!isPdf && !isDocx && !isImageGallery) return@LaunchedEffect
                    failed = false
                    try {
                        if (isImageGallery) {
                            frame = fetchGalleryFrame(external, requested, galleryImages.size)
                        } else {
                            val cached = file ?: onDownloadDocument(resource).getOrThrow().also { file = it }
                            if (isDocx) {
                                plain = readDocx(cached)
                            } else {
                                loadPdf(cached, requests, (width * 1.45f).roundToInt()) { result ->
                                    pageCount = result.count
                                    frame = result
                                }
                            }
                        }
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        failed = true
                    } catch (_: OutOfMemoryError) {
                        failed = true
                    }
                }
                Column(
                    Modifier.widthIn(max = 920.dp).fillMaxSize()
                    .then(if (showPanel) Modifier.clearAndSetSemantics {} else Modifier),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 9.dp),
                ) {
                    IrisCard(Modifier.widthIn(max = 660.dp).fillMaxWidth()) {
                        Row(
                            Modifier.fillMaxWidth().padding(start = 14.dp, end = 4.dp, top = 5.dp, bottom = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                Modifier.weight(1f).irisPress({ info = true }).padding(vertical = 4.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Text(
                                    resource.title, color = iris.ink, style = MaterialTheme.typography.titleSmall,
                                    maxLines = if (compact) 1 else 2, overflow = TextOverflow.Ellipsis,
                                )
                                if (!compact) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(title, style = MaterialTheme.typography.labelSmall, color = iris.iris)
                                        val hint = when {
                                            isDocx -> if (plain?.truncated == true) "正文节选 · 系统应用可看全文" else "纯文本分页"
                                            isImageGallery -> galleryImages[requested].caption.ifBlank { "双击或双指缩放" }
                                            isPdf -> "双击或双指缩放"
                                            else -> resource.course
                                        }
                                        Text(hint, color = iris.grey, style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                            FavoriteAction(favorited, onToggleFavorite, itemId = resource.id)
                            IrisIconAction({ report = true }) {
                                Icon(Icons.Outlined.Flag, "举报异常资料", tint = iris.grey, modifier = Modifier.size(19.dp))
                            }
                            IrisIconAction(close) {
                                Icon(Icons.Outlined.Close, "关闭预览", tint = iris.ink, modifier = Modifier.size(21.dp))
                            }
                        }
                    }
                    // The document owns all remaining height. Loading, page aspect ratio and zoom never move either bar.
                    Box(
                        Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(15.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        when {
                            failed && file != null && frame == null -> IrisEmptyState(
                                "暂时无法预览", "本机无法读取此文件，请用下方的系统应用打开或下载原文件。",
                                icon = Icons.Outlined.Description,
                            )
                            failed -> IrisRetryCard(
                                "暂时无法预览", { attempt++ }, detail = when {
                                    isImageGallery -> "请检查网络或下载原图。"
                                    file != null -> "本页加载失败，可重试或切换到其他页面。"
                                    else -> "文件未下载完成，请检查网络后重试。"
                                },
                            )
                            isDocx && plain != null -> PlainPages(plain!!, requested) { count ->
                                pageCount = count
                                if (requested >= count) requests.value = (count - 1).coerceAtLeast(0)
                            }
                            frame != null -> key(frame!!.page) {
                                val image = checkNotNull(frame)
                                val label = "${resource.title} 第 ${image.page + 1} 页"
                                if (isImageGallery) {
                                    MotionZoomableImage(
                                        image.bitmap,
                                        label,
                                        modifier = Modifier.onGloballyPositioned { imageCoordinates[0] = it },
                                        onOpen = {
                                            val bounds = imageCoordinates[0]?.motionBoundsOnScreen()
                                            fullImage = MotionImage(image.bitmap, bounds?.let { fitMotionImage(it, image.bitmap) })
                                        },
                                    )
                                } else ZoomablePage(image.bitmap, label)
                            }
                            fetching -> IrisLoadingState(if (isImageGallery) "正在加载图片…" else "正在打开 $title…")
                            else -> IrisEmptyState("$title 资料", "请用系统应用打开或下载原文件。", icon = Icons.Outlined.Description)
                        }
                        if (fetching && frame != null) {
                            LinearProgressIndicator(
                                modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth().height(2.dp),
                                color = iris.iris, trackColor = iris.chip,
                            )
                        }
                        if (!showPanel && favoriteSnackbar != null) {
                            SnackbarHost(favoriteSnackbar, Modifier.align(Alignment.BottomCenter))
                        }
                    }
                    IrisCard(Modifier.widthIn(max = 540.dp).fillMaxWidth()) {
                        Column(
                            Modifier.fillMaxWidth().padding(if (compact) 4.dp else 8.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            if (isPdf || isDocx || isImageGallery) {
                                PageBar(requested, pageCount) { direction ->
                                    if (pageCount > 0) {
                                        requests.value = (requests.value + direction).coerceIn(0, pageCount - 1)
                                        if (failed && !isImageGallery) attempt++
                                    }
                                }
                            }
                            Row(
                                Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                IrisIconAction({ info = true }) {
                                    Icon(Icons.Outlined.Info, "资料详情", tint = iris.grey, modifier = Modifier.size(21.dp))
                                }
                                if (isImageGallery) {
                                    LiquidButton(
                                        if (saving) "正在保存" else "保存原图",
                                        {
                                            if (saving) return@LiquidButton
                                            val raw = frame?.takeIf { it.page == requested }?.original ?: return@LiquidButton
                                            saving = true
                                            actionDownloadState = DownloadIconState(DownloadVisualState.INDETERMINATE)
                                            scope.launch {
                                                try {
                                                    val name = "${resource.course.ifBlank { resource.title }}_${requested + 1}"
                                                    val ok = saveImageBytesToGallery(context, raw, name)
                                                    actionDownloadState = DownloadIconState(
                                                        if (ok) DownloadVisualState.SUCCESS else DownloadVisualState.FAILED,
                                                    )
                                                    onToast(if (ok) "原图已保存到相册" else "保存失败，请检查相册权限")
                                                } finally { saving = false }
                                            }
                                        },
                                        Modifier.weight(1f), enabled = !fetching && !failed && !saving, primary = false,
                                        height = 41.dp, contentPadding = PaddingValues(horizontal = 4.dp),
                                    )
                                } else {
                                    LiquidButton(
                                        "系统应用打开",
                                        {
                                            if (opening) return@LiquidButton
                                            opening = true
                                            actionDownloadState = DownloadIconState(DownloadVisualState.INDETERMINATE)
                                            scope.launch {
                                                try {
                                                    val cached = file ?: onDownloadDocument(resource).getOrThrow().also { file = it }
                                                    actionDownloadState = DownloadIconState(DownloadVisualState.SUCCESS)
                                                    onOpenFileWithSystem(cached, resource.documentMimeType())
                                                } catch (cancelled: CancellationException) {
                                                    actionDownloadState = DownloadIconState(DownloadVisualState.IDLE)
                                                    throw cancelled
                                                } catch (_: Exception) {
                                                    actionDownloadState = DownloadIconState(DownloadVisualState.FAILED)
                                                    onOpenExternalUrl(external)
                                                } finally { opening = false }
                                            }
                                        },
                                        Modifier.weight(1f), primary = false, height = 41.dp,
                                        enabled = !opening && (!fetching || file != null),
                                        contentPadding = PaddingValues(horizontal = 4.dp),
                                    )
                                }
                                if (actionDownloadState.status != DownloadVisualState.IDLE) {
                                    MorphingDownloadIcon(
                                        itemId = resource.id,
                                        state = actionDownloadState,
                                        size = 18.dp,
                                    )
                                }
                                LiquidButton(
                                    "下载", { onOpenExternalUrl(external) }, primary = true, height = 41.dp,
                                    leadingIcon = Icons.Outlined.Download, contentPadding = PaddingValues(horizontal = 12.dp),
                                )
                            }
                        }
                    }
                }
            }
            if (showPanel) {
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.46f)).pointerInput(Unit) {
                    detectTapGestures { if (!sending) { if (report) report = false else if (info) info = false else close() } }
                })
                Box(
                    Modifier.systemBarsPadding().imePadding().widthIn(max = 452.dp).padding(18.dp)
                        .semantics { paneTitle = if (report) "举报异常资料" else "资料详情" },
                ) {
                    if (info) ReaderDetails(resource, onDismiss = { info = false })
                    if (report) ReaderReport(onReport, sending, { sending = it }, onDismiss = { report = false })
                }
            }
        }
    }
    fullImage?.let { image ->
        MotionImageViewer(image, resource.title, onDismiss = { fullImage = null })
    }
}

@Composable
private fun PageBar(index: Int, count: Int, step: (Int) -> Unit) {
    val iris = IrisKeepsake.palette
    Row(
        Modifier.fillMaxWidth().testTag("reader-page-controls"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        LiquidButton(
            "上一页", { step(-1) }, Modifier.weight(1f), enabled = index > 0, primary = false, height = 40.dp,
            contentPadding = PaddingValues(horizontal = 2.dp),
        )
        Text(
            if (count == 0) "—" else "${index + 1} / $count",
            modifier = Modifier.weight(1.15f), color = iris.ink, textAlign = TextAlign.Center,
            style = MaterialTheme.typography.labelLarge, maxLines = 1,
        )
        LiquidButton(
            "下一页", { step(1) }, Modifier.weight(1f), enabled = index + 1 < count, primary = false, height = 40.dp,
            contentPadding = PaddingValues(horizontal = 2.dp),
        )
    }
}
@Composable
private fun PlainPages(document: PlainDocument, index: Int, onPageCount: (Int) -> Unit) {
    val iris = IrisKeepsake.palette
    val type = MaterialTheme.typography.bodyLarge
    val density = LocalDensity.current
    val font = with(density) { type.fontSize.toPx() }
    val line = with(density) { type.lineHeight.toPx() }
    BoxWithConstraints(Modifier.fillMaxSize().background(iris.card).padding(17.dp)) {
        val w = constraints.maxWidth
        val h = constraints.maxHeight
        var pages by remember(document) { mutableStateOf(emptyList<String>()) }
        LaunchedEffect(document, w, h, font, line) {
            pages = withContext(Dispatchers.Default) { document.pages(w, h, font, line) }
            onPageCount(pages.size)
        }
        key(index) {
            SelectionContainer {
                Text(
                    pages.getOrNull(index).orEmpty(),
                    modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                    style = type,
                    color = iris.ink,
                )
            }
        }
    }
}

internal data class ReaderTransform(val scale: Float = 1f, val offset: Offset = Offset.Zero) {
    fun move(pivot: Offset, delta: Offset, zoom: Float, viewport: IntSize, ratio: Float): ReaderTransform {
        val target = (scale * zoom).coerceIn(1f, 4f)
        if (target <= 1.001f) return ReaderTransform()
        val width = viewport.width.toFloat()
        val height = viewport.height.toFloat()
        val fitWidth = minOf(width, height * ratio)
        val fitHeight = minOf(height, width / ratio)
        val maxX = ((fitWidth * target - width) / 2).coerceAtLeast(0f)
        val maxY = ((fitHeight * target - height) / 2).coerceAtLeast(0f)
        val focus = pivot - Offset(width / 2, height / 2)
        val next = focus + (offset - focus) * (target / scale) + delta
        return ReaderTransform(target, Offset(next.x.coerceIn(-maxX, maxX), next.y.coerceIn(-maxY, maxY)))
    }
}

@Composable
private fun ZoomablePage(bitmap: ImageBitmap, description: String) {
    val ratio = bitmap.width.toFloat() / bitmap.height
    val scope = rememberCoroutineScope()
    var motion by remember(bitmap) { mutableStateOf(ReaderTransform()) }
    var job by remember(bitmap) { mutableStateOf<Job?>(null) }
    Box(
        Modifier.fillMaxSize()
            .pointerInput(bitmap) {
                detectTransformGestures { centroid, pan, zoom, _ ->
                    job?.cancel()
                    motion = motion.move(centroid, pan, zoom, size, ratio)
                }
            }
            .pointerInput(bitmap) {
                detectTapGestures(onDoubleTap = { focus ->
                    job?.cancel()
                    val before = motion
                    val target = if (before.scale > 1.2f) ReaderTransform()
                        else before.move(focus, Offset.Zero, 2.2f, size, ratio)
                    job = scope.launch {
                        animate(0f, 1f, animationSpec = SleepDownMotionSpecs.spatialSpring) { value, _ ->
                            val t = value.coerceIn(0f, 1f)
                            motion = ReaderTransform(
                                before.scale + (target.scale - before.scale) * t,
                                before.offset + (target.offset - before.offset) * t,
                            )
                        }
                    }
                })
            },
    ) {
        Image(
            bitmap, description, contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize().graphicsLayer {
                scaleX = motion.scale
                scaleY = motion.scale
                translationX = motion.offset.x
                translationY = motion.offset.y
            },
        )
        val zoomed by remember(bitmap) { derivedStateOf { motion.scale > 1.05f } }
        if (zoomed) {
            LiquidPill(
                Modifier.align(Alignment.BottomEnd).padding(10.dp), shadowElevation = 0.dp,
                onClick = { job?.cancel(); motion = ReaderTransform() },
            ) {
                Text(
                    "重置", Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                    style = MaterialTheme.typography.labelLarge, color = IrisKeepsake.palette.ink,
                )
            }
        }
    }
}

@Composable
private fun ReaderDetails(resource: ResourceItem, onDismiss: () -> Unit) {
    val iris = IrisKeepsake.palette
    IrisCard {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(resource.title, style = MaterialTheme.typography.titleMedium)
            Text(
                remember(resource) {
                    listOf(resource.course, resource.discipline, resource.year, resource.materialType,
                        resource.contributor, HekehuiParser.formatBytes(resource.fileSizeBytes))
                        .filter(String::isNotBlank).joinToString(" · ")
                },
                style = MaterialTheme.typography.bodySmall, color = iris.grey,
            )
            if (resource.summary.isNotBlank()) Text(resource.summary, style = MaterialTheme.typography.bodyMedium)
            LiquidButton("返回阅读", onDismiss, Modifier.fillMaxWidth(), primary = false)
        }
    }
}

private val reportReasons = listOf("内容失效或损坏", "侵权/整本扫描", "广告或无关内容", "涉密/违规内容")

@Composable
private fun ReaderReport(
    onReport: suspend (String, String) -> Boolean,
    sending: Boolean,
    onSending: (Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val scope = rememberCoroutineScope()
    var reason by rememberSaveable { mutableStateOf(reportReasons.first()) }
    var detail by rememberSaveable { mutableStateOf("") }
    var failed by remember { mutableStateOf(false) }
    IrisCard {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("举报异常资料", style = MaterialTheme.typography.titleMedium, color = iris.ink)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                reportReasons.forEach { label ->
                    LiquidChip(label, label == reason, { if (!sending) reason = label })
                }
            }
            OutlinedTextField(
                detail, { detail = it.take(200) }, enabled = !sending, modifier = Modifier.fillMaxWidth(),
                label = { Text("补充说明（选填）") }, maxLines = 4,
            )
            if (failed) Text("举报未送达，说明已保留，请重试。", color = iris.hueRose, style = MaterialTheme.typography.bodySmall)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiquidButton("取消", onDismiss, Modifier.weight(1f), enabled = !sending, primary = false)
                LiquidButton("提交举报", {
                    failed = false
                    onSending(true)
                    scope.launch {
                        try {
                            if (onReport(reason, detail)) onDismiss() else failed = true
                        } finally { onSending(false) }
                    }
                }, Modifier.weight(1f), enabled = !sending, loading = sending, accentColor = iris.hueRose,
                    contentPadding = PaddingValues(horizontal = 4.dp))
            }
        }
    }
}
