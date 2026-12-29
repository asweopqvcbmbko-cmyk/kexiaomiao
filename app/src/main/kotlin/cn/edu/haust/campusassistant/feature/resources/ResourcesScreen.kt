package cn.edu.haust.campusassistant.feature.resources

import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color as AndroidColor
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.WinterCatHeroBanner
import cn.edu.haust.campusassistant.core.designsystem.WinterCatScene
import cn.edu.haust.campusassistant.core.designsystem.WinterFileBadge
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import cn.edu.haust.campusassistant.core.designsystem.WinterPanel
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterColors
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.outlined.BookmarkBorder
import cn.edu.haust.campusassistant.core.designsystem.WinterUnderlineTabs
import cn.edu.haust.campusassistant.core.designsystem.WinterTabItem
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisFocusWashCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.HekehuiUgcReceipt
import cn.edu.haust.campusassistant.data.HekehuiUgcReportResult
import cn.edu.haust.campusassistant.data.HekehuiUgcSubmission
import cn.edu.haust.campusassistant.data.LocalUgcRecord
import cn.edu.haust.campusassistant.feature.academics.PublicElectiveBucketId
import cn.edu.haust.campusassistant.feature.academics.gradesPanelItems
import cn.edu.haust.campusassistant.feature.academics.rememberForecastDraft
import cn.edu.haust.campusassistant.feature.academics.rememberGradesPanelState
import cn.edu.haust.campusassistant.feature.electives.ElectiveSessionStore
import cn.edu.haust.campusassistant.feature.profile.ContributorSupportHeaderPill
import cn.edu.haust.campusassistant.feature.profile.SponsorRecipient
import cn.edu.haust.scraper.eams.GradeItem
import cn.edu.haust.scraper.model.DataTrustLevel
import cn.edu.haust.scraper.resources.AiNewsItem
import cn.edu.haust.scraper.resources.GpaCourseEntry
import cn.edu.haust.scraper.resources.GpaSummary
import cn.edu.haust.scraper.resources.HekehuiParser
import cn.edu.haust.scraper.resources.ResourceImageItem
import cn.edu.haust.scraper.resources.ResourceItem
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream
import kotlin.math.ceil
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class ResourcesHubTab(val label: String) {
    RESOURCES("资料"), AI("AI资讯"), GPA("成绩绩点"), CAMPUS("校园"),
}

private const val RESOURCE_PAGE_SIZE = 24

@Composable
fun ResourcesScreen(
    bottomPadding: Dp = 96.dp,
    modifier: Modifier = Modifier,
    viewModel: ResourcesViewModel = hiltViewModel(),
    campusData: CampusSnapshot = CampusSnapshot(),
    schoolSignedIn: Boolean = false,
    onLogin: () -> Unit = {},
    onRefreshGrades: () -> Unit = {},
    onOpenGrades: () -> Unit = {},
    onOpenElectives: () -> Unit = {},
    onOpenElectivesForBucket: ((PublicElectiveBucketId?) -> Unit)? = null,
    onOpenAssistant: () -> Unit = {},
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val roundElected by ElectiveSessionStore.roundElectedCourses.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    ResourcesContent(
        state = state,
        bottomPadding = bottomPadding,
        modifier = modifier,
        campusData = campusData,
        onRefresh = { viewModel.refresh(force = true) },
        onToggleFavorite = viewModel::toggleFavorite,
        onSubmitUgc = viewModel::submitUgc,
        onEditUgc = viewModel::editUgc,
        onReportResource = viewModel::reportResource,
        onAddGpaCourse = { name, credits, score ->
            viewModel.addGpaCourse(name, credits, score)
        },
        onRemoveGpaCourse = viewModel::removeGpaCourse,
        onDownloadDocument = { viewModel.downloadDocument(it) },
        onOpenFileWithSystem = { file, mime ->
            context.openCachedDocument(file, mime)
        },
        onOpenExternalUrl = { url ->
            context.openExternalUrl(url)
        },
        onToast = { msg ->
            scope.launch { Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() }
        },
        schoolSignedIn = schoolSignedIn,
        onLogin = onLogin,
        onRefreshGrades = onRefreshGrades,
        onOpenGrades = onOpenGrades,
        onOpenElectives = onOpenElectives,
        onOpenElectivesForBucket = onOpenElectivesForBucket,
        roundElectedCourses = roundElected,
        onOpenAssistant = onOpenAssistant,
    )
}

@Composable
fun ResourcesContent(
    state: ResourcesUiState,
    bottomPadding: Dp = 96.dp,
    initialTab: ResourcesHubTab = ResourcesHubTab.RESOURCES,
    initialPreviewResource: ResourceItem? = null,
    modifier: Modifier = Modifier,
    campusData: CampusSnapshot = CampusSnapshot(),
    onRefresh: () -> Unit = {},
    onToggleFavorite: (String) -> Unit = {},
    onAddGpaCourse: (String, Double, Double) -> Unit = { _, _, _ -> },
    onRemoveGpaCourse: (String) -> Unit = {},
    onDownloadDocument: suspend (ResourceItem) -> Result<File> = { Result.failure(UnsupportedOperationException("preview disabled")) },
    onOpenFileWithSystem: (File, String) -> Unit = { _, _ -> },
    onOpenExternalUrl: (String) -> Unit = {},
    onToast: (String) -> Unit = {},
    onSubmitUgc: suspend (HekehuiUgcSubmission) -> Result<HekehuiUgcReceipt> = {
        Result.failure(IllegalStateException("投稿服务暂不可用"))
    },
    onEditUgc: suspend (String, String, String, String, String, List<String>) -> Result<ResourceItem?> = { _, _, _, _, _, _ ->
        Result.failure(IllegalStateException("编辑服务暂不可用"))
    },
    onReportResource: suspend (String, String, String) -> Result<HekehuiUgcReportResult> = { _, _, _ ->
        Result.failure(IllegalStateException("举报服务暂不可用"))
    },
    schoolSignedIn: Boolean = false,
    onLogin: () -> Unit = {},
    onRefreshGrades: () -> Unit = {},
    onOpenGrades: () -> Unit = {},
    onOpenElectives: () -> Unit = {},
    onOpenElectivesForBucket: ((PublicElectiveBucketId?) -> Unit)? = null,
    roundElectedCourses: List<cn.edu.haust.campusassistant.feature.academics.RoundElectedCourseRef> = emptyList(),
    onOpenAssistant: () -> Unit = {},
) {
    val iris = IrisKeepsake.palette
    var hubTab by rememberSaveable { mutableStateOf(initialTab) }
    var query by rememberSaveable { mutableStateOf("") }
    var discipline by rememberSaveable { mutableStateOf("全部") }
    var visibleCount by rememberSaveable { mutableIntStateOf(RESOURCE_PAGE_SIZE) }
    var aiCategory by rememberSaveable { mutableStateOf("全部") }
    var previewResource by remember { mutableStateOf(initialPreviewResource) }
    var openAiItem by remember { mutableStateOf<AiNewsItem?>(null) }
    var openCampusItem by remember { mutableStateOf<HubArticle?>(null) }

    var newCourseName by rememberSaveable { mutableStateOf("") }
    var newCourseCredits by rememberSaveable { mutableStateOf("") }
    var newCourseScore by rememberSaveable { mutableStateOf("") }
    var targetGpa by rememberSaveable { mutableStateOf("") }
    var plannedCredits by rememberSaveable { mutableStateOf("") }

    var ugcOpen by rememberSaveable { mutableStateOf(false) }
    var requestedCourse by rememberSaveable { mutableStateOf<String?>(null) }
    var examsCollapsed by rememberSaveable { mutableStateOf(false) }
    var gpaSubTab by rememberSaveable { mutableIntStateOf(0) }
    val gradesPanelState = rememberGradesPanelState(campusData.username)
    var manualGpaExpanded by rememberSaveable { mutableStateOf(false) }
    val forecast = rememberForecastDraft(campusData)
    val allRealGrades = campusData.grades.items
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(state.exams) {
        while (state.exams.isNotEmpty()) {
            now = System.currentTimeMillis()
            delay(60_000L)
        }
    }

    val catalog = state.catalog
    val resources = remember(catalog.resources, state.ugcResources) {
        val official = catalog.resources.filterNot { it.sourceType == "ugc" }
        val officialIds = official.mapTo(mutableSetOf()) { it.id }
        state.ugcResources.filterNot { it.id in officialIds } + official
    }
    val examPins = remember(state.exams, state.examTrust, resources, now) {
        if (state.examTrust == DataTrustLevel.AUTH_EXPIRED) emptyList()
        else examResourcePins(state.exams, resources, now)
    }
    val disciplineCounts = remember(resources) {
        val counts = mutableMapOf<String, Int>()
        for (item in resources) {
            counts[item.discipline] = (counts[item.discipline] ?: 0) + 1
        }
        counts
    }
    val filteredResources = remember(resources, query, discipline, state.favorites) {
        val q = query.trim().lowercase()
        resources.filter { item ->
            if (discipline == "收藏" && item.id !in state.favorites) return@filter false
            if (discipline != "全部" && discipline != "收藏" && item.discipline != discipline) return@filter false
            if (q.isEmpty()) return@filter true
            item.title.lowercase().contains(q) ||
                item.course.lowercase().contains(q) ||
                item.discipline.lowercase().contains(q) ||
                item.summary.lowercase().contains(q) ||
                item.aliases.any { it.contains(q, ignoreCase = true) }
        }
    }
    val visibleResources = remember(filteredResources, visibleCount) {
        filteredResources.take(visibleCount)
    }
    val filteredAi = remember(catalog.aiNews, aiCategory) {
        if (aiCategory == "全部") catalog.aiNews else catalog.aiNews.filter { it.category == aiCategory }
    }
    val winter = LocalUiStyle.current == UiStyle.WINTER
    val gpaSummary = remember(state.gpaCourses) { HekehuiParser.summarizeGpa(state.gpaCourses) }

    LiquidDetailScaffold(
        title = "河科汇资料库",
        subtitle = state.syncNote + if (state.ugcCatalogOffline) " · 投稿目录离线" else "",
        modifier = modifier.background(iris.ground),
        actions = {
            ContributorSupportHeaderPill(
                recipient = SponsorRecipient.WEIMING,
                onToast = onToast,
            )
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = state.syncing,
                items = listOf(
                    LiquidMorphMenuItem(
                        label = "投稿复习资料",
                        icon = Icons.Outlined.Add,
                        onClick = {
                            requestedCourse = null
                            ugcOpen = true
                        },
                    ),
                    LiquidMorphMenuItem(
                        label = "刷新河科汇目录",
                        icon = Icons.Outlined.Refresh,
                        badge = if (state.syncing) "同步中" else null,
                        enabled = !state.syncing,
                        onClick = onRefresh,
                    ),
                    LiquidMorphMenuItem(
                        label = "科小喵 AI 助手",
                        icon = Icons.Outlined.AutoAwesome,
                        dividerBefore = true,
                        onClick = onOpenAssistant,
                    ),
                    LiquidMorphMenuItem(
                        label = "完整成绩与绩点",
                        icon = Icons.Outlined.School,
                        onClick = onOpenGrades,
                    ),
                ),
            )
        },
        headerExtra = {
            if (winter) WinterUnderlineTabs(
                tabs = ResourcesHubTab.entries.map { WinterTabItem(it.label) },
                selectedIndex = hubTab.ordinal,
                onSelect = { hubTab = ResourcesHubTab.entries[it] },
            ) else LiquidSegmentedControl(
                items = ResourcesHubTab.entries.map(ResourcesHubTab::label),
                selectedIndex = hubTab.ordinal,
                onSelect = { hubTab = ResourcesHubTab.entries[it] },
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) { insets ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().imePadding(),
            contentPadding = PaddingValues(
                start = IrisDimens.SidePadding,
                end = IrisDimens.SidePadding,
                top = insets.calculateTopPadding() + 8.dp,
                bottom = bottomPadding + 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.syncing) {
                item(key = "sync_bar") {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape),
                        color = iris.iris,
                        trackColor = iris.chip,
                    )
                }
            }

            when (hubTab) {
                ResourcesHubTab.RESOURCES -> {
                    if (winter) item(key = "winter_library_hero") {
                        WinterCatHeroBanner(
                            scene = WinterCatScene.LIBRARY,
                            eyebrow = "河科汇-资料专区",
                            headline = if (resources.isEmpty()) "学习资料共享" else "${resources.size} 份学习资料",
                            subtitle = "搜索课程、真题与讲义 · 点击投稿",
                            minHeight = 138.dp,
                            onClick = { requestedCourse = null; ugcOpen = true },
                        )
                    }
                    item(key = "res_ai_shortcut") {
                        AiChatShortcutCard(onOpenAssistant = onOpenAssistant)
                    }
                    item(key = "res_search_upload_row") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (winter) WinterSearchBar(
                                query = query,
                                onQueryChange = {
                                    query = it
                                    visibleCount = RESOURCE_PAGE_SIZE
                                },
                                placeholder = "搜索课程、讲义或刷题码",
                                modifier = Modifier.weight(1f),
                            ) else OutlinedTextField(
                                value = query,
                                onValueChange = {
                                    query = it
                                    visibleCount = RESOURCE_PAGE_SIZE
                                },
                                placeholder = { Text("搜索课程、讲义或刷题码", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, tint = iris.body) },
                                singleLine = true,
                                shape = CircleShape,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = iris.iris,
                                    unfocusedBorderColor = iris.hairline,
                                    focusedContainerColor = iris.card,
                                    unfocusedContainerColor = iris.card,
                                ),
                                modifier = Modifier.weight(1f),
                            )
                            LiquidButton(
                                text = "投稿",
                                onClick = {
                                    requestedCourse = null
                                    ugcOpen = true
                                },
                                height = 48.dp,
                                contentPadding = PaddingValues(horizontal = 14.dp),
                                leadingIcon = Icons.Outlined.Add,
                            )
                        }
                    }
                    if (examPins.isNotEmpty()) {
                        item(key = "exam_pins") {
                            IrisFocusWashCard(Modifier.fillMaxWidth()) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Text("考前推荐 · 置顶资料", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        val matched = examPins.count { it.matches.isNotEmpty() }
                                        val cache = if (state.examTrust == DataTrustLevel.STALE_CACHE) " · 缓存考表" else ""
                                        Text("${examPins.size} 门待考 · $matched 门有资料$cache", style = MaterialTheme.typography.labelMedium)
                                    }
                                    LiquidButton(
                                        text = if (examsCollapsed) "展开" else "收起",
                                        onClick = { examsCollapsed = !examsCollapsed },
                                        height = 32.dp,
                                        primary = false,
                                        contentPadding = PaddingValues(horizontal = 10.dp),
                                    )
                                }
                            }
                        }
                        if (!examsCollapsed) {
                            items(examPins, key = { "exam:${it.occurrence.exam.id}:${it.occurrence.exam.courseName}" }) { pin ->
                                ExamResourceCard(
                                    pin = pin,
                                    now = now,
                                    onPreview = { previewResource = it },
                                    onRequest = {
                                        requestedCourse = pin.occurrence.exam.courseName
                                        ugcOpen = true
                                    },
                                )
                            }
                        }
                    }

                    item(key = "res_chips") {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            LiquidChip(
                                text = "全部",
                                badge = resources.size.toString(),
                                selected = discipline == "全部",
                                onClick = {
                                    discipline = "全部"
                                    visibleCount = RESOURCE_PAGE_SIZE
                                },
                            )
                            LiquidChip(
                                text = "收藏",
                                badge = state.favorites.size.toString(),
                                selected = discipline == "收藏",
                                onClick = {
                                    discipline = "收藏"
                                    visibleCount = RESOURCE_PAGE_SIZE
                                },
                            )
                            HekehuiParser.STUDY_DISCIPLINES.forEach { d ->
                                val cnt = disciplineCounts[d] ?: 0
                                LiquidChip(
                                    text = d,
                                    badge = cnt.takeIf { it > 0 }?.toString(),
                                    selected = discipline == d,
                                    onClick = {
                                        discipline = d
                                        visibleCount = RESOURCE_PAGE_SIZE
                                    },
                                )
                            }
                        }
                    }

                    if (filteredResources.isEmpty()) {
                        item(key = "res_empty") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 28.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = if (discipline == "收藏") "暂无收藏资料" else "当前条件下暂无学习资料",
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = iris.ink,
                                    )
                                    Text(
                                        text = "可切换学科或清空关键词查看全部资料。",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = iris.grey,
                                    )
                                }
                            }
                        }
                    } else {
                        items(visibleResources, key = { it.id }) { item ->
                            ResourceCard(
                                item = item,
                                favorited = item.id in state.favorites,
                                onToggleFavorite = { onToggleFavorite(item.id) },
                                onClick = { previewResource = item },
                            )
                        }
                        if (visibleCount < filteredResources.size) {
                            item(key = "res_more") {
                                LiquidButton(
                                    text = "已显示 ${visibleResources.size} / ${filteredResources.size} 份 · 加载更多",
                                    onClick = { visibleCount = (visibleCount + RESOURCE_PAGE_SIZE).coerceAtMost(filteredResources.size) },
                                    modifier = Modifier.fillMaxWidth(),
                                    primary = false,
                                )
                            }
                        }
                    }
                }

                ResourcesHubTab.AI -> {
                    item(key = "assistant_entry") {
                        AiChatShortcutCard(onOpenAssistant = onOpenAssistant)
                    }
                    item(key = "ai_chips") {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            HekehuiParser.AI_CATEGORIES.forEach { cat ->
                                LiquidChip(
                                    text = cat,
                                    selected = aiCategory == cat,
                                    onClick = { aiCategory = cat },
                                )
                            }
                        }
                    }
                    if (filteredAi.isEmpty()) {
                        item(key = "ai_empty") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text("当前分类暂无文章", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                                    Text("稍后刷新同步最新 AI 学习与科研动态。", style = MaterialTheme.typography.bodySmall, color = iris.grey)
                                }
                            }
                        }
                    } else {
                        items(filteredAi, key = { it.id }) { item ->
                            IrisCard(onClick = { openAiItem = item }, modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        TypeBadge(item.category, iris.coursePolit)
                                        TagBadge(item.publishedAt)
                                    }
                                    Text(item.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                                    Text(item.summary, style = MaterialTheme.typography.bodySmall, color = iris.grey, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(item.sourceName, style = MaterialTheme.typography.labelSmall, color = iris.grey)
                                        Text("阅读全文 ›", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = iris.iris)
                                    }
                                }
                            }
                        }
                    }
                }

                ResourcesHubTab.GPA -> {
                    gradesPanelItems(
                        keyPrefix = "hub",
                        grades = allRealGrades,
                        enrolledCourses = campusData.courses.items,
                        currentTerm = campusData.account?.semesterName.orEmpty(),
                        loggedIn = schoolSignedIn || allRealGrades.isNotEmpty(),
                        refreshing = false,
                        fetchedAtMillis = campusData.grades.fetchedAt,
                        panelState = gradesPanelState,
                        forecast = forecast,
                        mode = gpaSubTab,
                        showModeSwitch = true,
                        onModeChange = { gpaSubTab = it },
                        onLogin = onLogin,
                        onRefresh = onRefreshGrades,
                        onOpenElectives = onOpenElectives,
                        onOpenElectivesForBucket = onOpenElectivesForBucket,
                        roundElectedCourses = roundElectedCourses,
                        coursesFetchedAtMillis = campusData.courses.fetchedAt,
                    )

                    item(key = "local_gpa_toggle") {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("离线手动 GPA 试算（非官方成绩）", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                            LiquidChip(
                                text = if (manualGpaExpanded) "收起" else "展开试算",
                                selected = manualGpaExpanded,
                                onClick = { manualGpaExpanded = !manualGpaExpanded },
                            )
                        }
                    }
                    if (manualGpaExpanded) {
                        if (gpaSummary.totalCredits > 0) {
                            item(key = "gpa_summary") {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    GpaStatCard("5.0 试算绩点", String.format("%.3f", gpaSummary.gpa5), iris.iris, Modifier.weight(1f))
                                    GpaStatCard("4.0 试算绩点", String.format("%.3f", gpaSummary.gpa4), iris.hueTeal, Modifier.weight(1f))
                                    GpaStatCard("均分 / 学分", "${String.format("%.1f", gpaSummary.avgScore)} / ${String.format("%.1f", gpaSummary.totalCredits)}", iris.ink, Modifier.weight(1f))
                                }
                            }
                        }

                        item(key = "gpa_form") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    OutlinedTextField(
                                        value = newCourseName,
                                        onValueChange = { newCourseName = it },
                                        placeholder = { Text("课程名称（如 线性代数）", style = MaterialTheme.typography.bodySmall) },
                                        singleLine = true,
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        OutlinedTextField(
                                            value = newCourseCredits,
                                            onValueChange = { newCourseCredits = it },
                                            label = { Text("学分") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedTextField(
                                            value = newCourseScore,
                                            onValueChange = { newCourseScore = it },
                                            label = { Text("成绩") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.weight(1f),
                                        )
                                        LiquidButton(
                                            text = "添加",
                                            onClick = add@{
                                                val credits = newCourseCredits.toDoubleOrNull()
                                                val score = newCourseScore.toDoubleOrNull()
                                                if (credits == null || credits !in 0.5..20.0) {
                                                    onToast("请输入有效学分（0.5 ~ 20）")
                                                    return@add
                                                }
                                                if (score == null || score !in 0.0..100.0) {
                                                    onToast("请输入有效百分制成绩（0 ~ 100）")
                                                    return@add
                                                }
                                                val name = newCourseName.trim().ifEmpty { "课程 ${state.gpaCourses.size + 1}" }
                                                onAddGpaCourse(name, credits, score)
                                                newCourseName = ""
                                                newCourseCredits = ""
                                                newCourseScore = ""
                                            },
                                            shape = RoundedCornerShape(12.dp),
                                            height = 50.dp,
                                        )
                                    }
                                }
                            }
                        }

                        items(state.gpaCourses, key = { it.id }) { entry ->
                            GpaCourseRow(entry, onDelete = { onRemoveGpaCourse(entry.id) })
                        }
                        item(key = "target_gpa") {
                            TargetGpaCard(gpaSummary, targetGpa, { targetGpa = it }, plannedCredits, { plannedCredits = it })
                        }
                    }
                }

                ResourcesHubTab.CAMPUS -> {
                    if (catalog.announcements.isEmpty() && catalog.jobs.isEmpty()) {
                        item(key = "campus_empty") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Text("目录暂无校园公告或招聘信息", Modifier.padding(16.dp), color = iris.body)
                            }
                        }
                    }
                    items(catalog.announcements) { notice ->
                        CampusCatalogCard(notice.title, notice.category, notice.department, notice.summary) {
                            openCampusItem = HubArticle(
                                notice.title, notice.category, notice.department, notice.publishedAt,
                                notice.content.ifBlank { notice.summary },
                                sourceUrl = notice.sourceUrl.takeIf { it.startsWith("https://", ignoreCase = true) }.orEmpty(),
                            )
                        }
                    }
                    items(catalog.jobs) { job ->
                        CampusCatalogCard(job.title, job.salaryText, job.company, job.summary) {
                            openCampusItem = HubArticle(
                                job.title, job.salaryText, job.company, job.publishedAt, job.summary,
                                keyPoints = listOfNotNull(
                                    job.location.takeIf(String::isNotBlank)?.let { "地点 · $it" },
                                    job.requirements.takeIf(String::isNotBlank)?.let { "要求 · $it" },
                                    job.workTime.takeIf(String::isNotBlank)?.let { "时间 · $it" },
                                    job.contact.takeIf(String::isNotBlank)?.let { "联系 · $it" },
                                ),
                            )
                        }
                    }
                }
            }
        }
    }

    if (ugcOpen) {
        HekehuiUgcSheet(
            requestCourse = requestedCourse,
            savedContributor = state.savedContributor,
            mySubmissions = state.mySubmissions,
            onSubmit = onSubmitUgc,
            onEditPublished = onEditUgc,
            onDismiss = { ugcOpen = false },
            onMessage = onToast,
        )
    }

    previewResource?.let { res ->
        NativeDocumentPreviewDialog(
            resource = res,
            favorited = res.id in state.favorites,
            onToggleFavorite = { onToggleFavorite(res.id) },
            onDownloadDocument = onDownloadDocument,
            onOpenFileWithSystem = onOpenFileWithSystem,
            onOpenExternalUrl = { onOpenExternalUrl(res.r2Url) },
            onToast = onToast,
            onReport = { reason, detail ->
                val result = onReportResource(res.id, reason, detail)
                result.onSuccess { rep ->
                    onToast(rep.message.ifBlank { if (rep.quarantined) "已触发隔离审核，感谢反馈" else "已提交举报，等待审核" })
                }.onFailure { err ->
                    onToast(err.message ?: "举报提交失败")
                }
            },
            onDismiss = { previewResource = null },
        )
    }

    openAiItem?.let { ai ->
        HubArticleDialog(
            item = HubArticle(ai.title, ai.category, ai.sourceName, ai.publishedAt, ai.content.ifBlank { ai.summary }, ai.keyPoints, ai.sourceUrl),
            onOpenSource = { onOpenExternalUrl(ai.sourceUrl) },
            onDismiss = { openAiItem = null },
        )
    }
    openCampusItem?.let { article ->
        HubArticleDialog(article, { onOpenExternalUrl(article.sourceUrl) }, { openCampusItem = null })
    }
}

@Composable
private fun AiChatShortcutCard(onOpenAssistant: () -> Unit) {
    val iris = IrisKeepsake.palette
    IrisCard(onClick = onOpenAssistant, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier.size(40.dp).background(iris.irisTint, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = iris.iris, modifier = Modifier.size(20.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("AI 助手对话", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                Text("自带密钥 · 离线问答 · 课表考试与学期报告", style = MaterialTheme.typography.bodySmall, color = iris.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = iris.body)
        }
    }
}

@Composable
private fun ExamResourceCard(
    pin: ExamResourcePin,
    now: Long,
    onPreview: (ResourceItem) -> Unit,
    onRequest: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    var expanded by rememberSaveable { mutableStateOf(false) }
    val occurrence = pin.occurrence
    IrisCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(occurrence.exam.courseName, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                TypeBadge(occurrence.countdown(now), iris.iris)
            }
            Text(occurrence.context, style = MaterialTheme.typography.bodySmall, color = iris.body)
            if (pin.matches.isEmpty()) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("暂未匹配到复习资料", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = iris.body)
                    LiquidButton("求资料", onRequest, primary = false, height = 32.dp)
                }
            } else {
                val shown = if (expanded) pin.matches else pin.matches.take(2)
                shown.forEach { resource ->
                    LiquidButton(
                        text = resource.title,
                        onClick = { onPreview(resource) },
                        modifier = Modifier.fillMaxWidth(),
                        primary = false,
                        height = 36.dp,
                        leadingIcon = Icons.Outlined.Description,
                    )
                }
                if (pin.matches.size > 2) {
                    LiquidButton(
                        text = if (expanded) "收起资料" else "查看全部 ${pin.matches.size} 份资料",
                        onClick = { expanded = !expanded },
                        primary = false,
                        height = 32.dp,
                    )
                }
            }
        }
    }
}

@Composable
private fun TypeBadge(text: String, color: Color) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(color.copy(alpha = 0.14f))
            .padding(horizontal = 7.dp, vertical = 2.dp),
    ) {
        Text(text, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = color)
    }
}

@Composable
private fun TagBadge(text: String) {
    val iris = IrisKeepsake.palette
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(iris.chip)
            .padding(horizontal = 7.dp, vertical = 2.dp),
    ) {
        Text(text, fontSize = 10.sp, fontWeight = FontWeight.Medium, color = iris.grey)
    }
}

@Composable
private fun ResourceCard(
    item: ResourceItem,
    favorited: Boolean,
    onToggleFavorite: () -> Unit,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    if (LocalUiStyle.current == UiStyle.WINTER) {
        WinterResourceCard(item, favorited, onToggleFavorite, onClick)
        return
    }
    val isPdf = item.fileType.equals("pdf", ignoreCase = true)
    val typeColor = if (isPdf) iris.hueRose else iris.hueBlue
    IrisCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    val hasImages = item.images.isNotEmpty() || item.fileType.equals("image", ignoreCase = true)
                    TypeBadge(
                        if (hasImages) "图片${if (item.images.size > 1) "×${item.images.size}" else ""}" else item.fileType.uppercase(),
                        if (hasImages) iris.hueTeal else typeColor,
                    )
                    TagBadge(item.discipline)
                    if (item.materialType.isNotBlank()) TagBadge(item.materialType)
                }
                LiquidCircleButton(onClick = onToggleFavorite, size = 32.dp, contentDescription = if (favorited) "取消收藏" else "收藏资料") {
                    Icon(
                        imageVector = if (favorited) Icons.Rounded.Favorite else Icons.Outlined.FavoriteBorder,
                        contentDescription = null,
                        tint = if (favorited) iris.hueRose else iris.grey,
                        modifier = Modifier.align(Alignment.Center).size(18.dp),
                    )
                }
            }
            Text(
                text = item.title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = iris.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (item.summary.isNotBlank()) {
                Text(
                    text = item.summary,
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    lineHeight = 18.sp,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val attribution = item.contributor.ifBlank { if (item.sourceType == "ugc") "同学投稿" else "" }
                Text(
                    text = listOf(item.course, item.year, attribution).filter { it.isNotBlank() }.joinToString(" · "),
                    style = MaterialTheme.typography.labelSmall,
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "${HekehuiParser.formatBytes(item.fileSizeBytes)} · 点击预览 ›",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = iris.iris,
                )
            }
        }
    }
}

@Composable
private fun WinterResourceCard(
    item: ResourceItem,
    favorited: Boolean,
    onToggleFavorite: () -> Unit,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val hasImages = item.images.isNotEmpty() || item.fileType.equals("image", ignoreCase = true)
    val badgeExt = if (hasImages) "IMG" else item.fileType.uppercase().ifBlank { "PDF" }
    val attribution = item.contributor.ifBlank { if (item.sourceType == "ugc") "同学投稿" else "" }
    val metaLine = listOf(
        item.course,
        item.discipline,
        item.year,
        attribution,
        HekehuiParser.formatBytes(item.fileSizeBytes),
    ).filter { it.isNotBlank() }.joinToString(" · ")

    WinterPanel {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(start = 15.dp, end = 8.dp, top = 14.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(13.dp),
        ) {
            WinterFileBadge(extension = badgeExt)
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = item.title,
                    style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.5.sp),
                    fontWeight = FontWeight.SemiBold,
                    color = iris.ink,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = metaLine,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp),
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .clickable(onClick = onToggleFavorite),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (favorited) Icons.Rounded.Bookmark else Icons.Outlined.BookmarkBorder,
                    contentDescription = if (favorited) "取消收藏" else "收藏资料",
                    tint = if (favorited) iris.iris else colors.dim,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun GpaStatCard(label: String, value: String, valueColor: Color, modifier: Modifier = Modifier) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = iris.grey, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = valueColor, maxLines = 1)
        }
    }
}

@Composable
private fun GpaCourseRow(entry: GpaCourseEntry, onDelete: () -> Unit) {
    val iris = IrisKeepsake.palette
    IrisCard(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(entry.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                Text(
                    text = "${entry.credits} 学分 · ${entry.score.toInt()} 分 · 5.0 绩点 ${String.format("%.2f", HekehuiParser.scoreToGpa5(entry.score))}",
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                )
            }
            LiquidCircleButton(onClick = onDelete, size = 32.dp, contentDescription = "删除课程") {
                Icon(Icons.Outlined.Close, null, tint = iris.body, modifier = Modifier.align(Alignment.Center).size(16.dp))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun NativeDocumentPreviewDialog(
    resource: ResourceItem,
    favorited: Boolean,
    onToggleFavorite: () -> Unit,
    onDownloadDocument: suspend (ResourceItem) -> Result<File>,
    onOpenFileWithSystem: (File, String) -> Unit,
    onOpenExternalUrl: () -> Unit,
    onToast: (String) -> Unit,
    onReport: suspend (reason: String, detail: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val galleryImages = remember(resource.id, resource.images, resource.r2Url, resource.fileType) {
        when {
            resource.images.isNotEmpty() -> resource.images.filter { it.url.startsWith("https://", ignoreCase = true) }
            resource.fileType.equals("image", ignoreCase = true) && resource.r2Url.startsWith("https://", ignoreCase = true) ->
                listOf(ResourceImageItem(url = resource.r2Url, caption = resource.title, sizeBytes = resource.fileSizeBytes))
            else -> emptyList()
        }
    }
    val isImageGallery = galleryImages.isNotEmpty()
    val isPdf = !isImageGallery && resource.fileType.equals("pdf", ignoreCase = true)
    val isDocx = !isImageGallery && resource.fileType.equals("docx", ignoreCase = true)
    var loading by remember(resource.id) { mutableStateOf(isPdf || isDocx) }
    var errorMsg by remember(resource.id) { mutableStateOf<String?>(null) }
    var cachedFile by remember(resource.id) { mutableStateOf<File?>(null) }
    var pageBitmap by remember(resource.id) { mutableStateOf<ImageBitmap?>(null) }
    var docxParagraphs by remember(resource.id) { mutableStateOf<List<String>>(emptyList()) }
    var pageIndex by remember(resource.id) { mutableIntStateOf(0) }
    var pageCount by remember(resource.id) { mutableIntStateOf(0) }
    var pdfScale by remember(resource.id, pageIndex) { mutableFloatStateOf(1f) }
    var pdfOffset by remember(resource.id, pageIndex) { mutableStateOf(Offset.Zero) }
    var reportOpen by remember(resource.id) { mutableStateOf(false) }
    var reportReason by remember(resource.id) { mutableStateOf("内容失效或损坏") }
    var reportDetail by remember(resource.id) { mutableStateOf("") }
    var reporting by remember(resource.id) { mutableStateOf(false) }

    LaunchedEffect(resource.id) {
        if (!isPdf && !isDocx) return@LaunchedEffect
        loading = true
        errorMsg = null
        val downloaded = onDownloadDocument(resource)
        downloaded.onSuccess { file ->
            cachedFile = file
            if (isPdf) {
                val rendered = renderPdfPageBitmap(file, 0)
                if (rendered != null) {
                    pageBitmap = rendered.first
                    pageCount = rendered.second
                    pageIndex = 0
                } else {
                    errorMsg = "PDF 原生渲染失败，可点击下方按钮使用系统应用打开"
                }
            } else if (isDocx) {
                val paragraphs = extractDocxParagraphs(file)
                if (paragraphs.isNotEmpty()) {
                    docxParagraphs = paragraphs
                } else {
                    errorMsg = "DOCX 正文未能解析，可点击下方按钮使用系统应用打开"
                }
            }
        }.onFailure { err ->
            errorMsg = err.message ?: "在线预览加载失败，可直接下载查看"
        }
        loading = false
    }

    DisposableEffect(resource.id) {
        onDispose { pageBitmap = null }
    }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).widthIn(max = 460.dp),
            shape = RoundedCornerShape(24.dp),
            color = iris.card,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = resource.title,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    LiquidCircleButton(onClick = onDismiss, contentDescription = "关闭预览") {
                        Icon(Icons.Outlined.Close, null, tint = iris.body, modifier = Modifier.align(Alignment.Center))
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    TypeBadge(resource.fileType.uppercase(), if (isPdf) iris.hueRose else iris.hueBlue)
                    Text(
                        text = listOf(resource.discipline, resource.course, HekehuiParser.formatBytes(resource.fileSizeBytes))
                            .filter { it.isNotBlank() }.joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                        color = iris.grey,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                if (resource.summary.isNotBlank()) {
                    Text(resource.summary, style = MaterialTheme.typography.bodySmall, color = iris.body, lineHeight = 18.sp)
                }

                // Preview Canvas Area
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = iris.ground,
                    border = BorderStroke(0.8.dp, iris.hairline),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp),
                ) {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        when {
                            isImageGallery -> {
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Text(
                                        "图片资料（共 ${galleryImages.size} 张 · 支持保存原图用于微信扫码刷题）",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = iris.iris,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    galleryImages.forEachIndexed { idx, img ->
                                        ResourceGalleryImageItem(
                                            image = img,
                                            filePrefix = "${resource.course.ifBlank { resource.title }}_${idx + 1}",
                                            onSaved = { ok ->
                                                onToast(if (ok) "原图已保存到系统相册（Pictures/科小喵）" else "保存原图失败，请重试")
                                            },
                                        )
                                    }
                                }
                            }
                            !isPdf && !isDocx -> {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                    modifier = Modifier.padding(vertical = 18.dp),
                                ) {
                                    Icon(Icons.Outlined.Description, null, tint = iris.hueBlue, modifier = Modifier.size(36.dp))
                                    Text("${resource.fileType.uppercase()} 资料", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                                    Text(
                                        "可使用系统应用打开，或下载原文件。",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = iris.grey,
                                    )
                                }
                            }
                            loading && pageBitmap == null && docxParagraphs.isEmpty() -> {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.padding(vertical = 28.dp),
                                ) {
                                    CircularProgressIndicator(color = iris.iris, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                                    Text(
                                        if (isDocx) "正在解析 DOCX 文档正文…" else "正在调用原生 PdfRenderer 渲染…",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = iris.grey,
                                    )
                                }
                            }
                            errorMsg != null -> {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.padding(vertical = 22.dp),
                                ) {
                                    Text("暂无法加载在线预览", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                                    Text(errorMsg!!, style = MaterialTheme.typography.bodySmall, color = iris.grey)
                                }
                            }
                            isDocx && docxParagraphs.isNotEmpty() -> {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 360.dp)
                                        .verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        "DOCX 纯文本安全预览（共 ${docxParagraphs.size} 段 · 离线已缓存）",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = iris.iris,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    docxParagraphs.forEach { para ->
                                        Text(
                                            text = para,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = iris.ink,
                                            lineHeight = 20.sp,
                                        )
                                    }
                                }
                            }
                            pageBitmap != null -> {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    // 固定高度预览视口 + 翻页时保留上一帧直到新页渲染完毕，彻底消除上下页按钮跳动
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(320.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(Color.White)
                                            .pointerInput(resource.id, pageIndex) {
                                                detectTransformGestures { _, pan, zoom, _ ->
                                                    val nextScale = (pdfScale * zoom).coerceIn(1f, 4f)
                                                    pdfScale = nextScale
                                                    pdfOffset = if (nextScale <= 1.02f) Offset.Zero else pdfOffset + pan
                                                }
                                            }
                                            .pointerInput(resource.id, pageIndex) {
                                                detectTapGestures(
                                                    onDoubleTap = {
                                                        if (pdfScale > 1.2f) {
                                                            pdfScale = 1f
                                                            pdfOffset = Offset.Zero
                                                        } else {
                                                            pdfScale = 2.2f
                                                        }
                                                    },
                                                )
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Image(
                                            bitmap = pageBitmap!!,
                                            contentDescription = "${resource.title} 第 ${pageIndex + 1} 页",
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .graphicsLayer {
                                                    scaleX = pdfScale
                                                    scaleY = pdfScale
                                                    translationX = pdfOffset.x
                                                    translationY = pdfOffset.y
                                                    alpha = if (loading) 0.55f else 1f
                                                },
                                        )
                                        if (loading) {
                                            CircularProgressIndicator(
                                                color = iris.iris,
                                                modifier = Modifier.size(24.dp),
                                                strokeWidth = 2.5.dp,
                                            )
                                        }
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            "双指捏合或双击缩放（${(pdfScale * 100).toInt()}%）· 离线已缓存",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = iris.grey,
                                        )
                                        if (pdfScale > 1.05f) {
                                            LiquidChip(text = "重置", selected = false, onClick = {
                                                pdfScale = 1f
                                                pdfOffset = Offset.Zero
                                            })
                                        }
                                    }
                                    if (pageCount > 1) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            LiquidButton(
                                                text = "上一页",
                                                onClick = changePage@{
                                                    val target = (pageIndex - 1).coerceAtLeast(0)
                                                    val f = cachedFile ?: return@changePage
                                                    scope.launch {
                                                        loading = true
                                                        renderPdfPageBitmap(f, target)?.let {
                                                            pageBitmap = it.first
                                                            pageIndex = target
                                                        }
                                                        loading = false
                                                    }
                                                },
                                                enabled = pageIndex > 0 && !loading,
                                                primary = false,
                                            )
                                            Text("第 ${pageIndex + 1} / $pageCount 页", style = MaterialTheme.typography.labelMedium, color = iris.grey)
                                            LiquidButton(
                                                text = "下一页",
                                                onClick = changePage@{
                                                    val target = (pageIndex + 1).coerceAtMost(pageCount - 1)
                                                    val f = cachedFile ?: return@changePage
                                                    scope.launch {
                                                        loading = true
                                                        renderPdfPageBitmap(f, target)?.let {
                                                            pageBitmap = it.first
                                                            pageIndex = target
                                                        }
                                                        loading = false
                                                    }
                                                },
                                                enabled = pageIndex < pageCount - 1 && !loading,
                                                primary = false,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    LiquidButton(
                        text = if (favorited) "已收藏" else "收藏",
                        onClick = onToggleFavorite,
                        leadingIcon = if (favorited) Icons.Rounded.Favorite else Icons.Outlined.FavoriteBorder,
                        primary = false,
                        contentPadding = PaddingValues(horizontal = 8.dp),
                    )
                    LiquidButton(
                        text = "系统应用打开",
                        onClick = {
                            scope.launch {
                                val file = cachedFile ?: onDownloadDocument(resource).getOrNull()
                                if (file != null) onOpenFileWithSystem(file, resource.documentMimeType())
                                else onOpenExternalUrl()
                            }
                        },
                        primary = false,
                        contentPadding = PaddingValues(horizontal = 8.dp),
                        modifier = Modifier.weight(1f),
                    )
                    LiquidButton(
                        text = "下载",
                        onClick = onOpenExternalUrl,
                        leadingIcon = Icons.Outlined.Download,
                        contentPadding = PaddingValues(horizontal = 8.dp),
                    )
                }

                if (!reportOpen) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        LiquidChip(
                            text = "举报异常资料",
                            selected = false,
                            onClick = { reportOpen = true },
                        )
                    }
                } else {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = iris.ground,
                        border = BorderStroke(0.8.dp, iris.hairline),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Outlined.Flag, null, tint = iris.hueRose, modifier = Modifier.size(16.dp))
                                Text("举报该资料", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = iris.ink)
                            }
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("内容失效或损坏", "侵权/整本扫描", "广告或无关内容", "涉密/违规内容").forEach { reason ->
                                    LiquidChip(
                                        text = reason,
                                        selected = reportReason == reason,
                                        onClick = { reportReason = reason },
                                    )
                                }
                            }
                            OutlinedTextField(
                                value = reportDetail,
                                onValueChange = { reportDetail = it.take(200) },
                                placeholder = { Text("补充说明（选填）") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                LiquidButton(
                                    text = "取消",
                                    onClick = { reportOpen = false },
                                    primary = false,
                                    height = 36.dp,
                                    modifier = Modifier.weight(1f),
                                )
                                LiquidButton(
                                    text = if (reporting) "提交中…" else "提交举报",
                                    enabled = !reporting,
                                    height = 36.dp,
                                    accentColor = iris.hueRose,
                                    modifier = Modifier.weight(1f),
                                    onClick = {
                                        reporting = true
                                        scope.launch {
                                            onReport(reportReason, reportDetail)
                                            reporting = false
                                            reportOpen = false
                                            reportDetail = ""
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TargetGpaCard(
    summary: GpaSummary,
    target: String,
    onTargetChange: (String) -> Unit,
    plannedCredits: String,
    onCreditsChange: (String) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val goal = target.toDoubleOrNull()?.takeIf { it > 0 && it <= 5 }
    val credits = plannedCredits.toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }
    val result = if (goal != null && credits != null) {
        val currentPoints = summary.gpa5 * summary.totalCredits
        val required = goal + (goal * summary.totalCredits - currentPoints) / credits
        when {
            required > 5.0 + 1e-9 -> "新增课程全部满分也无法达到该目标。"
            required <= 0 -> "已达到目标，新增课程的平均绩点可为 0。"
            else -> "新增课程等效均分需达到 ${String.format("%.1f", ceil((50 + required * 10).coerceIn(60.0, 100.0) * 10) / 10)} 分。"
        }
    } else if (target.isNotBlank() && goal == null) {
        "请输入大于 0 且不超过 5.0 的目标 GPA。"
    } else {
        "输入目标和新增学分，以已录入的试算课程为基准反推所需分数。"
    }
    IrisCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("目标 GPA 反推", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = target,
                    onValueChange = onTargetChange,
                    label = { Text("目标 GPA（5.0）") },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                )
                OutlinedTextField(
                    value = plannedCredits,
                    onValueChange = onCreditsChange,
                    label = { Text("新增学分") },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                )
            }
            Text(result, style = MaterialTheme.typography.bodySmall, color = iris.body)
        }
    }
}

@Composable
private fun CampusCatalogCard(title: String, category: String, organization: String, summary: String, onClick: () -> Unit) {
    val iris = IrisKeepsake.palette
    IrisCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                if (category.isNotBlank()) TypeBadge(category, iris.iris)
                if (organization.isNotBlank()) Text(organization, style = MaterialTheme.typography.labelSmall, color = iris.body)
            }
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
            if (summary.isNotBlank()) {
                Text(summary, style = MaterialTheme.typography.bodySmall, color = iris.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private data class HubArticle(
    val title: String,
    val category: String,
    val sourceName: String,
    val publishedAt: String,
    val content: String,
    val keyPoints: List<String> = emptyList(),
    val sourceUrl: String = "",
)

@Composable
private fun HubArticleDialog(
    item: HubArticle,
    onOpenSource: () -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).widthIn(max = 460.dp),
            shape = RoundedCornerShape(24.dp),
            color = iris.card,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(item.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = iris.ink, modifier = Modifier.weight(1f))
                    LiquidCircleButton(onClick = onDismiss, contentDescription = "关闭") {
                        Icon(Icons.Outlined.Close, null, tint = iris.body, modifier = Modifier.align(Alignment.Center))
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (item.category.isNotBlank()) TypeBadge(item.category, iris.coursePolit)
                    Text(listOf(item.sourceName, item.publishedAt).filter(String::isNotBlank).joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = iris.grey)
                }
                if (item.keyPoints.isNotEmpty()) {
                    Surface(shape = RoundedCornerShape(12.dp), color = iris.ground) {
                        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            item.keyPoints.forEach { pt ->
                                Text("• $pt", style = MaterialTheme.typography.bodySmall, color = iris.body)
                            }
                        }
                    }
                }
                if (item.content.isNotBlank()) {
                    Text(item.content, style = MaterialTheme.typography.bodyMedium, color = iris.body, lineHeight = 22.sp)
                }
                if (item.sourceUrl.isNotBlank()) {
                    HorizontalDivider(color = iris.hairline)
                    LiquidButton(
                        text = "查看原文链接",
                        onClick = onOpenSource,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

private suspend fun extractDocxParagraphs(file: File): List<String> = withContext(Dispatchers.IO) {
    runCatching {
        val paragraphs = mutableListOf<String>()
        var totalChars = 0
        ZipInputStream(file.inputStream().buffered()).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                if (entry.name.equals("word/document.xml", ignoreCase = true)) {
                    val factory = XmlPullParserFactory.newInstance().apply { isNamespaceAware = true }
                    val parser = factory.newPullParser()
                    parser.setInput(zip, "UTF-8")
                    val current = StringBuilder()
                    var event = parser.eventType
                    while (event != XmlPullParser.END_DOCUMENT && paragraphs.size < 260 && totalChars < 60_000) {
                        when (event) {
                            XmlPullParser.START_TAG -> {
                                when (parser.name) {
                                    "t" -> {
                                        val txt = parser.nextText()
                                        if (txt.isNotEmpty()) current.append(txt)
                                    }
                                    "tab" -> current.append("  ")
                                    "br" -> current.append('\n')
                                }
                            }
                            XmlPullParser.END_TAG -> {
                                if (parser.name == "p") {
                                    val line = current.toString().trim()
                                    if (line.isNotEmpty()) {
                                        paragraphs.add(line)
                                        totalChars += line.length
                                    }
                                    current.setLength(0)
                                }
                            }
                        }
                        event = parser.next()
                    }
                    break
                }
                zip.closeEntry()
                entry = zip.nextEntry
            }
        }
        paragraphs
    }.getOrDefault(emptyList())
}

private suspend fun renderPdfPageBitmap(file: File, pageIndex: Int): Pair<ImageBitmap, Int>? = withContext(Dispatchers.IO) {
    runCatching {
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            PdfRenderer(pfd).use { renderer ->
                val count = renderer.pageCount
                if (count <= 0) return@use null
                val safeIndex = pageIndex.coerceIn(0, count - 1)
                renderer.openPage(safeIndex).use { page ->
                    val targetWidth = 1080
                    val scale = targetWidth.toFloat() / page.width.coerceAtLeast(1)
                    val targetHeight = (page.height * scale).toInt().coerceIn(200, 2400)
                    val bmp = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888)
                    bmp.eraseColor(AndroidColor.WHITE)
                    page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    bmp.asImageBitmap() to count
                }
            }
        }
    }.getOrNull()
}

private fun ResourceItem.documentMimeType(): String = when (fileType.lowercase()) {
    "pdf" -> "application/pdf"
    "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    "zip" -> "application/zip"
    "image" -> "image/*"
    else -> "application/octet-stream"
}

private fun Context.openCachedDocument(file: File, mimeType: String) {
    val authority = "$packageName.fileprovider"
    runCatching {
        val uri = FileProvider.getUriForFile(this, authority, file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeType)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(intent)
    }.onFailure {
        Toast.makeText(this, "未找到可打开该文档的系统应用", Toast.LENGTH_SHORT).show()
    }
}

private fun Context.openExternalUrl(url: String) {
    if (!url.startsWith("https://", ignoreCase = true) && !url.startsWith("http://", ignoreCase = true)) {
        Toast.makeText(this, "无效链接", Toast.LENGTH_SHORT).show()
        return
    }
    try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "未找到可打开链接的浏览器", Toast.LENGTH_SHORT).show()
    }
}

@Composable
private fun ResourceGalleryImageItem(
    image: ResourceImageItem,
    filePrefix: String,
    onSaved: (Boolean) -> Unit,
) {
    val iris = IrisKeepsake.palette
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var bytes by remember(image.url) { mutableStateOf<ByteArray?>(null) }
    var bitmap by remember(image.url) { mutableStateOf<ImageBitmap?>(null) }
    var loading by remember(image.url) { mutableStateOf(true) }
    var saving by remember(image.url) { mutableStateOf(false) }

    LaunchedEffect(image.url) {
        loading = true
        val data = fetchHekehuiImageBytes(image.url)
        bytes = data
        bitmap = data?.let { raw ->
            withContext(Dispatchers.Default) {
                BitmapFactory.decodeByteArray(raw, 0, raw.size)?.asImageBitmap()
            }
        }
        loading = false
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        when {
            loading -> {
                Box(Modifier.fillMaxWidth().heightIn(min = 140.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = iris.iris, modifier = Modifier.size(26.dp), strokeWidth = 2.5.dp)
                }
            }
            bitmap != null -> {
                Image(
                    bitmap = bitmap!!,
                    contentDescription = image.caption.ifBlank { filePrefix },
                    contentScale = ContentScale.FillWidth,
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)),
                )
                if (image.caption.isNotBlank()) {
                    Text(image.caption, style = MaterialTheme.typography.labelSmall, color = iris.body)
                }
                LiquidButton(
                    text = if (saving) "正在保存原图…" else "保存原图到相册",
                    onClick = {
                        val raw = bytes ?: return@LiquidButton
                        saving = true
                        scope.launch {
                            val ok = saveImageBytesToGallery(context, raw, filePrefix)
                            saving = false
                            onSaved(ok)
                        }
                    },
                    enabled = !saving,
                    loading = saving,
                    primary = false,
                    height = 38.dp,
                    leadingIcon = Icons.Outlined.Download,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            else -> {
                Text("图片加载失败，可点击下方按钮在浏览器下载查看", style = MaterialTheme.typography.bodySmall, color = iris.grey)
            }
        }
    }
}

private suspend fun fetchHekehuiImageBytes(rawUrl: String): ByteArray? = withContext(Dispatchers.IO) {
    if (!HekehuiParser.isAllowedDocumentUrl(rawUrl)) return@withContext null
    runCatching {
        val conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8_000
            readTimeout = 12_000
            instanceFollowRedirects = false
            setRequestProperty("User-Agent", "KeXiaoMiao/1.0.0 (Android)")
        }
        try {
            if (conn.responseCode !in 200..299) return@runCatching null
            val bytes = conn.inputStream.use { it.readBytes() }
            bytes.takeIf { it.isNotEmpty() && it.size <= 15 * 1024 * 1024 }
        } finally {
            conn.disconnect()
        }
    }.getOrNull()
}

internal suspend fun saveImageBytesToGallery(context: Context, bytes: ByteArray, rawPrefix: String): Boolean =
    withContext(Dispatchers.IO) {
        runCatching {
            val isPng = bytes.size >= 4 && bytes[0] == 0x89.toByte() && bytes[1] == 0x50.toByte()
            val isWebp = bytes.size >= 12 && bytes[0] == 'R'.code.toByte() && bytes[8] == 'W'.code.toByte()
            val ext = when {
                isPng -> "png"
                isWebp -> "webp"
                else -> "jpg"
            }
            val mime = when (ext) {
                "png" -> "image/png"
                "webp" -> "image/webp"
                else -> "image/jpeg"
            }
            val safeName = rawPrefix.replace(Regex("""[^\p{L}\p{N}_-]+"""), "_").take(36).ifBlank { "kexiaomiao" }
            val fileName = "${safeName}_${System.currentTimeMillis()}.$ext"
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Images.Media.MIME_TYPE, mime)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/科小喵")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@runCatching false
            resolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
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
