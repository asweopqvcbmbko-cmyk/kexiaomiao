package cn.edu.haust.campusassistant.feature.resources

import cn.edu.haust.campusassistant.core.designsystem.WinterCampusChip
import cn.edu.haust.campusassistant.core.designsystem.WinterFilterPill
import cn.edu.haust.campusassistant.core.designsystem.WinterCircleIconButton
import cn.edu.haust.campusassistant.feature.mentors.MentorsEmbeddedContent
import cn.edu.haust.campusassistant.feature.notices.NoticesEmbeddedContent
import cn.edu.haust.campusassistant.feature.notices.NoticesViewModel
import cn.edu.haust.scraper.campusmap.MapCampusId
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.material.icons.outlined.FilterList
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.imeNestedScroll
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import cn.edu.haust.campusassistant.core.designsystem.rememberFavoriteToggleWithUndo
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.runtime.CompositionLocalProvider
import cn.edu.haust.campusassistant.core.designsystem.rememberSectionPager
import cn.edu.haust.campusassistant.core.designsystem.LocalMotionPageVisible
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.rounded.Bookmark
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.WinterCatHeroBanner
import cn.edu.haust.campusassistant.core.designsystem.WinterCatScene
import cn.edu.haust.campusassistant.core.designsystem.WinterFileBadge
import cn.edu.haust.campusassistant.core.designsystem.WinterPanel
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import cn.edu.haust.campusassistant.core.designsystem.WinterTabItem
import cn.edu.haust.campusassistant.core.designsystem.WinterUnderlineTabs
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterColors
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisEmptyState
import cn.edu.haust.campusassistant.core.designsystem.IrisFocusWashCard
import cn.edu.haust.campusassistant.core.designsystem.IrisIconAction
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import cn.edu.haust.campusassistant.core.designsystem.IrisRetryCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.FavoriteIconStyle
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatus
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatusBar
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.MorphingFavoriteIcon
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.SleepDownMotionSpecs
import cn.edu.haust.campusassistant.core.designsystem.itemKeys
import cn.edu.haust.campusassistant.core.designsystem.readableInk
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.HekehuiUgcReceipt
import cn.edu.haust.campusassistant.data.HekehuiUgcReportResult
import cn.edu.haust.campusassistant.data.HekehuiUgcSubmission
import cn.edu.haust.campusassistant.data.LocalUgcRecord
import cn.edu.haust.campusassistant.feature.academics.PublicElectiveBucketId
import cn.edu.haust.campusassistant.feature.academics.decimalEntry
import cn.edu.haust.campusassistant.feature.academics.examOccurrences
import cn.edu.haust.campusassistant.feature.academics.gradesPanelItems
import cn.edu.haust.campusassistant.feature.academics.metric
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
import cn.edu.haust.scraper.resources.ResourceItem
import java.io.File
import java.text.Normalizer
import kotlin.math.ceil
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class ResourcesHubTab(val label: String) {
    RESOURCES("资料"), AI("AI资讯"), GPA("成绩绩点"), CAMPUS("校园"), NOTICES("校园消息"), MENTORS("导师"),
}

private const val RESOURCE_PAGE_SIZE = 24

@Composable
fun ResourcesScreen(
    bottomPadding: Dp = 96.dp,
    modifier: Modifier = Modifier,
    viewModel: ResourcesViewModel = hiltViewModel(),
    noticesViewModel: NoticesViewModel? = null,
    selectedCampus: MapCampusId = MapCampusId.XIYUAN,
    onToggleCampus: () -> Unit = {},
    requestedTab: ResourcesHubTab? = null,
    onRequestedTabConsumed: () -> Unit = {},
    noticeUnreadCount: Int = 0,
    onNoticeUnreadCountChange: (Int) -> Unit = {},
    gradesRefreshing: Boolean = false,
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
    val noticesLoading = if (noticesViewModel != null) {
        noticesViewModel.state.collectAsStateWithLifecycle().value.loading
    } else {
        false
    }
    val roundElected by ElectiveSessionStore.roundElectedCourses.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var noticeFilterRequestSeq by remember { mutableIntStateOf(0) }
    var noticeActiveFilters by remember { mutableIntStateOf(0) }

    ResourcesContent(
        state = state,
        bottomPadding = bottomPadding,
        modifier = modifier,
        campusData = campusData,
        selectedCampus = selectedCampus,
        onToggleCampus = onToggleCampus,
        requestedTab = requestedTab,
        onRequestedTabConsumed = onRequestedTabConsumed,
        noticeUnreadCount = noticeUnreadCount,
        noticeActiveFilterCount = noticeActiveFilters,
        noticesLoading = noticesLoading,
        gradesRefreshing = gradesRefreshing,
        noticesContent = noticesViewModel?.let { vm ->
            { pad ->
                NoticesEmbeddedContent(
                    bottomPadding = pad,
                    selectedCampus = selectedCampus,
                    openFilterRequestSeq = noticeFilterRequestSeq,
                    onActiveFilterCountChange = { noticeActiveFilters = it },
                    onUnreadCountChange = onNoticeUnreadCountChange,
                    viewModel = vm,
                )
            }
        },
        mentorsContent = if (noticesViewModel != null) {
            { pad -> MentorsEmbeddedContent(bottomPadding = pad) }
        } else {
            null
        },
        onOpenNoticeFilters = { noticeFilterRequestSeq += 1 },
        onRefreshNotices = { noticesViewModel?.refresh() },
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ResourcesContent(
    state: ResourcesUiState,
    bottomPadding: Dp = 96.dp,
    selectedCampus: MapCampusId = MapCampusId.XIYUAN,
    onToggleCampus: () -> Unit = {},
    requestedTab: ResourcesHubTab? = null,
    onRequestedTabConsumed: () -> Unit = {},
    noticeUnreadCount: Int = 0,
    noticeActiveFilterCount: Int = 0,
    noticesLoading: Boolean = false,
    gradesRefreshing: Boolean = false,
    noticesContent: (@Composable (Dp) -> Unit)? = null,
    mentorsContent: (@Composable (Dp) -> Unit)? = null,
    onOpenNoticeFilters: () -> Unit = {},
    onRefreshNotices: () -> Unit = {},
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
    val favoriteSnackbar = remember { SnackbarHostState() }
    val toggleFavorite = rememberFavoriteToggleWithUndo(state.favorites, onToggleFavorite, favoriteSnackbar, "已取消收藏资料")
    var previewResource by remember { mutableStateOf(initialPreviewResource) }
    var previewSource by remember { mutableStateOf<Rect?>(null) }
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
    val gradesPanelState = rememberGradesPanelState(campusData.username, campusData.grades.items)
    var manualGpaExpanded by rememberSaveable { mutableStateOf(false) }
    val forecast = rememberForecastDraft(campusData)
    val allRealGrades = campusData.grades.items
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle, hubTab, state.exams) {
        if (hubTab != ResourcesHubTab.RESOURCES || state.exams.isEmpty()) return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                now = System.currentTimeMillis()
                delay(60_000L - now % 60_000L)
            }
        }
    }

    val catalog = state.catalog
    val resources = remember(catalog.resources, state.ugcResources) {
        val official = catalog.resources.filterNot { it.sourceType == "ugc" }
        val officialIds = official.mapTo(mutableSetOf()) { it.id }
        state.ugcResources.filterNot { it.id in officialIds } + official
    }
    val browsing = query.isBlank() && discipline == "全部"
    val scheduled = remember(state.exams, state.examTrust) {
        if (state.examTrust == DataTrustLevel.AUTH_EXPIRED) emptyList() else examOccurrences(state.exams)
    }
    val upcoming = remember(scheduled, now) { scheduled.filter { it.isUpcoming(now) }.map { it.exam } }
    val examPins = remember(upcoming, resources, browsing) {
        if (upcoming.isEmpty() || !browsing) emptyList() else examResourcePins(upcoming, resources, now)
    }
    val matched = remember(examPins) { examPins.count { it.matches.isNotEmpty() } }
    val index = remember(resources) { ResourceSearch(resources) }
    val matching = remember(index, query) { index.matches(query) }
    val disciplineCounts = remember(matching, state.favorites) {
        val counts = mutableMapOf<String, Int>()
        for (item in matching) counts[item.discipline] = (counts[item.discipline] ?: 0) + 1
        counts["全部"] = matching.size
        counts["收藏"] = matching.count { it.id in state.favorites }
        counts
    }
    val filteredResources = remember(matching, discipline, state.favorites) {
        when (discipline) {
            "全部" -> matching
            "收藏" -> matching.filter { it.id in state.favorites }
            else -> matching.filter { it.discipline == discipline }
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
    val resourceKeys = remember(visibleResources) { visibleResources.itemKeys("doc") { it.id.ifBlank { it.title } } }
    val aiKeys = remember(filteredAi) { filteredAi.itemKeys("ai") { it.id.ifBlank { it.title } } }
    val noticeKeys = remember(catalog.announcements) { catalog.announcements.itemKeys("notice") { it.id.ifBlank { it.title } } }
    val jobKeys = remember(catalog.jobs) { catalog.jobs.itemKeys("job") { it.id.ifBlank { it.title } } }
    val sectionLists = ResourcesHubTab.entries.associateWith { page ->
        key(page) { rememberLazyListState() }
    }
    val list = sectionLists.getValue(hubTab)
    val embeddedState = rememberSaveableStateHolder()
    val collapseProgress = rememberLazyListCollapseProgress(list)
    LaunchedEffect(requestedTab) {
        if (requestedTab != null) {
            hubTab = requestedTab
            onRequestedTabConsumed()
        }
    }
    val shownTabs = remember(winter, noticesContent != null, mentorsContent != null, hubTab == ResourcesHubTab.CAMPUS) {
        val order = if (winter) listOf(
            ResourcesHubTab.RESOURCES, ResourcesHubTab.NOTICES, ResourcesHubTab.MENTORS,
            ResourcesHubTab.AI, ResourcesHubTab.GPA, ResourcesHubTab.CAMPUS,
        ) else ResourcesHubTab.entries
        order.filter {
            when (it) {
                ResourcesHubTab.NOTICES -> noticesContent != null
                ResourcesHubTab.MENTORS -> mentorsContent != null
                ResourcesHubTab.CAMPUS -> noticesContent == null || hubTab == ResourcesHubTab.CAMPUS
                else -> true
            }
        }
    }
    val tabs = shownTabs.map { it.label }
    val focus = LocalFocusManager.current
    val selectTab: (Int) -> Unit = { index -> focus.clearFocus(); hubTab = shownTabs[index] }
    val pager = key(shownTabs) { rememberSectionPager(shownTabs.size, shownTabs.indexOf(hubTab).coerceAtLeast(0), selectTab) }

    val offline = state.syncNote == "离线缓存" || state.ugcCatalogOffline


    LiquidDetailScaffold(
        title = if (winter) "资料&信息" else "河科汇资料库",
        winterHeader = winter,
        subtitle = when {
            state.syncing -> "正在同步目录…"
            hubTab == ResourcesHubTab.RESOURCES && !browsing -> "匹配 ${filteredResources.size} 份资料"
            hubTab == ResourcesHubTab.RESOURCES -> "${resources.size} 份资料 · ${state.syncNote}"
            else -> state.syncNote
        },
        scrollCollapseProgress = if (hubTab == ResourcesHubTab.NOTICES || hubTab == ResourcesHubTab.MENTORS) {
            null
        } else {
            { collapseProgress.value }
        },
        modifier = modifier.background(iris.ground),
        actions = {
            if (winter) WinterCampusChip(selectedCampus, onToggleCampus)
            if (hubTab == ResourcesHubTab.NOTICES) {
                WinterCircleIconButton(
                    icon = Icons.Outlined.FilterList,
                    contentDescription = "筛选校园信息",
                    active = noticeActiveFilterCount > 0,
                    onClick = onOpenNoticeFilters,
                )
                WinterCircleIconButton(
                    icon = Icons.Outlined.Refresh,
                    contentDescription = "刷新校园消息",
                    active = noticesLoading,
                    onClick = { if (!noticesLoading) onRefreshNotices() },
                )
            } else if (hubTab == ResourcesHubTab.GPA) {
                if (winter) {
                    WinterCircleIconButton(
                        icon = Icons.Outlined.Refresh,
                        contentDescription = "刷新教务成绩",
                        active = gradesRefreshing,
                        onClick = { if (!gradesRefreshing) onRefreshGrades() },
                    )
                } else {
                    LiquidCircleButton(
                        onClick = { if (!gradesRefreshing) onRefreshGrades() },
                        size = 42.dp,
                        contentDescription = "刷新教务成绩",
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = null,
                            tint = if (gradesRefreshing) iris.iris else iris.ink,
                            modifier = Modifier.align(Alignment.Center).size(19.dp),
                        )
                    }
                }
            } else if (winter && hubTab != ResourcesHubTab.MENTORS) {
                WinterCircleIconButton(
                    icon = Icons.Outlined.Refresh,
                    contentDescription = if (hubTab == ResourcesHubTab.AI) "刷新 AI 资讯" else "刷新资料库",
                    active = state.syncing,
                    onClick = { if (!state.syncing) onRefresh() },
                )
            } else if (!winter) ContributorSupportHeaderPill(
                recipient = SponsorRecipient.WEIMING,
                onToast = onToast,
            )
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = state.syncing,
                items = buildList {
                    if (noticesContent != null) {
                        add(
                            LiquidMorphMenuItem(
                                label = "校园公告与招聘",
                                icon = Icons.Outlined.School,
                                onClick = { hubTab = ResourcesHubTab.CAMPUS },
                            ),
                        )
                    }
                    add(
                        LiquidMorphMenuItem(
                            label = "投稿复习资料",
                            icon = Icons.Outlined.Add,
                            onClick = {
                                requestedCourse = null
                                ugcOpen = true
                            },
                        ),
                    )
                    add(
                        LiquidMorphMenuItem(
                            label = "刷新河科汇目录",
                            icon = Icons.Outlined.Refresh,
                            badge = if (state.syncing) "同步中" else null,
                            enabled = !state.syncing,
                            onClick = onRefresh,
                        ),
                    )
                    add(
                        LiquidMorphMenuItem(
                            label = "科小喵 AI 助手",
                            icon = Icons.Outlined.AutoAwesome,
                            dividerBefore = true,
                            onClick = onOpenAssistant,
                        ),
                    )
                    add(
                        LiquidMorphMenuItem(
                            label = "完整成绩与绩点",
                            icon = Icons.Outlined.School,
                            onClick = onOpenGrades,
                        ),
                    )
                },
            )
        },
        headerExtra = {
            if (winter) WinterUnderlineTabs(
                tabs = shownTabs.map {
                    val label = when (it) {
                        ResourcesHubTab.RESOURCES -> "资料库"
                        ResourcesHubTab.AI -> "AI 资讯"
                        else -> it.label
                    }
                    WinterTabItem(label, unreadDot = it == ResourcesHubTab.NOTICES && noticeUnreadCount > 0)
                },
                pagerPosition = { pager.currentPage + pager.currentPageOffsetFraction },
                selectedIndex = shownTabs.indexOf(hubTab).coerceAtLeast(0),
                onSelect = selectTab,
            ) else LiquidSegmentedControl(
                items = tabs,
                selectedIndex = shownTabs.indexOf(hubTab).coerceAtLeast(0),
                onSelect = selectTab,
                pagerPosition = pager.currentPage + pager.currentPageOffsetFraction,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) { insets ->
        HorizontalPager(pager, Modifier.fillMaxSize(), key = { shownTabs[it].name }) { page ->
        val hubTab = shownTabs[page]
        val list = sectionLists.getValue(hubTab)
        val active = page == pager.settledPage && LocalMotionPageVisible.current
        CompositionLocalProvider(LocalMotionPageVisible provides active) section@{
        if (hubTab == ResourcesHubTab.NOTICES || hubTab == ResourcesHubTab.MENTORS) {
            Box(Modifier.fillMaxSize().padding(top = insets.calculateTopPadding())) {
                embeddedState.SaveableStateProvider(hubTab.name) {
                    if (hubTab == ResourcesHubTab.NOTICES) noticesContent?.invoke(bottomPadding)
                    else mentorsContent?.invoke(bottomPadding)
                }
            }
            return@section
        }
        val resRefreshing = if (hubTab == ResourcesHubTab.GPA) gradesRefreshing else state.syncing
        CatPullToRefreshContainer(
            refreshing = resRefreshing,
            enabled = active && !resRefreshing,
            outcome = when {
                resRefreshing -> CatRefreshOutcome.REFRESHING
                state.syncNote == "离线缓存" -> CatRefreshOutcome.FAILURE
                else -> CatRefreshOutcome.NEUTRAL_DONE
            },
            indicatorTopPadding = insets.calculateTopPadding() + 4.dp,
            onRefresh = { if (hubTab == ResourcesHubTab.GPA) onRefreshGrades() else onRefresh() },
            modifier = Modifier.fillMaxSize(),
        ) {
        val resStatus = when {
            resRefreshing -> IrisRefreshStatus.Syncing
            hubTab != ResourcesHubTab.GPA && state.syncNote == "离线缓存" -> IrisRefreshStatus.Notice("离线缓存 · 下拉重试更新")
            else -> IrisRefreshStatus.Hidden
        }
        LazyColumn(
            state = list,
            modifier = Modifier.fillMaxSize().imePadding().imeNestedScroll(),
            contentPadding = PaddingValues(
                start = IrisDimens.SidePadding,
                end = IrisDimens.SidePadding,
                top = insets.calculateTopPadding() + 8.dp,
                bottom = bottomPadding + 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(if (winter) 10.dp else 12.dp),
        ) {
            if (resStatus != IrisRefreshStatus.Hidden) {
                item(key = "res_refresh_status", contentType = "res_refresh_status") {
                    IrisRefreshStatusBar(resStatus, noticeColor = iris.hueRose, topPadding = 0.dp)
                }
            }
            if (state.syncing) {
                item(key = "sync_bar", contentType = "sync_bar") {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape),
                        color = iris.iris,
                        trackColor = iris.chip,
                    )
                }
            }

            when (hubTab) {
                ResourcesHubTab.NOTICES, ResourcesHubTab.MENTORS -> Unit
                ResourcesHubTab.RESOURCES -> {
                    item(key = "res_search_upload_row", contentType = "res_search_upload_row") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            WinterSearchBar(
                                query = query,
                                onQueryChange = {
                                    query = it
                                    visibleCount = RESOURCE_PAGE_SIZE
                                },
                                placeholder = "搜索课程、教材、讲义或试卷",
                                modifier = Modifier.weight(1f),
                            )
                            LiquidButton(
                                text = "投稿",
                                onClick = {
                                    requestedCourse = null
                                    ugcOpen = true
                                },
                                height = 46.dp,
                                contentPadding = PaddingValues(horizontal = 14.dp),
                                leadingIcon = Icons.Outlined.Add,
                            )
                        }
                    }
                    if (winter) item(key = "res_hero_banner") {
                        val firstPin = examPins.firstOrNull()
                        if (firstPin != null) {
                            WinterCatHeroBanner(
                                scene = WinterCatScene.LIBRARY,
                                eyebrow = (if (state.examTrust == DataTrustLevel.STALE_CACHE) "缓存考表" else "考前推荐") + " · ${examPins.size} 门待考",
                                eyebrowIcon = Icons.Outlined.AutoAwesome,
                                headline = firstPin.occurrence.exam.courseName,
                                subtitle = "${firstPin.occurrence.countdown(now)} · 点击${if (examsCollapsed) "展开" else "收起"}考前资料",
                                minHeight = 112.dp,
                                onClick = { examsCollapsed = !examsCollapsed },
                            )
                        } else {
                            WinterCatHeroBanner(
                                scene = WinterCatScene.LIBRARY,
                                eyebrow = "河科汇资料库 · ${selectedCampus.shortLabel}校区",
                                eyebrowIcon = Icons.Outlined.Description,
                                headline = "${resources.size} 份历年真题与讲义",
                                subtitle = "全校通用共享 · 原生 PDF 预览 · 点击投稿",
                                minHeight = 112.dp,
                                onClick = {
                                    requestedCourse = null
                                    ugcOpen = true
                                },
                            )
                        }
                    }
                    item(key = "res_chips", contentType = "filters") {
                        ResourceFilters(index.disciplines, disciplineCounts, discipline) {
                            discipline = it
                            visibleCount = RESOURCE_PAGE_SIZE
                            focus.clearFocus()
                        }
                    }
                    if (offline && !state.syncing) {
                        item(key = "catalog_error", contentType = "status") {
                            val what = when {
                                state.syncNote == "离线缓存" && state.ugcCatalogOffline -> "资料目录"
                                state.ugcCatalogOffline -> "同学投稿"
                                else -> "官方目录"
                            }
                            Row(
                                Modifier.fillMaxWidth().padding(start = 4.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "${what}未更新，显示本机可用内容", Modifier.weight(1f),
                                    style = MaterialTheme.typography.labelMedium, color = iris.grey,
                                )
                                LiquidButton("重试", onRefresh, primary = false, height = 38.dp)
                            }
                        }
                    }
                    if (browsing && !winter) {
                        item(key = "res_ai_shortcut", contentType = "assistant") {
                            AiChatShortcutCard(onOpenAssistant = onOpenAssistant)
                        }
                    }
                    if (examPins.isNotEmpty()) {
                        if (!winter) item(key = "exam_pins", contentType = "exam_pins") {
                            IrisFocusWashCard(Modifier.fillMaxWidth()) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Text("考前推荐 · 置顶资料", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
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
                            items(examPins, key = { "exam:${it.occurrence.exam.id}:${it.occurrence.exam.courseName}" }, contentType = { "examPin" }) { pin ->
                                ExamResourceCard(
                                    pin = pin,
                                    now = now,
                                    onPreview = { previewSource = null; previewResource = it },
                                    onRequest = {
                                        requestedCourse = pin.occurrence.exam.courseName
                                        ugcOpen = true
                                    },
                                )
                            }
                        }
                    }

                    if (filteredResources.isEmpty()) {
                        item(key = "res_empty", contentType = "empty") {
                            when {
                                state.syncing && resources.isEmpty() -> IrisLoadingState("正在加载资料…")
                                offline && resources.isEmpty() -> IrisRetryCard("本机还没有可用目录", onRefresh, detail = "请检查网络后重试。")
                                !browsing -> IrisRetryCard(
                                    if (discipline == "收藏" && query.isBlank()) "暂无可显示的收藏" else "没有匹配的资料",
                                    { query = ""; discipline = "全部"; visibleCount = RESOURCE_PAGE_SIZE; focus.clearFocus() },
                                    detail = if (discipline == "收藏" && query.isBlank()) "点按资料右侧的爱心即可收藏。" else "可以换个关键词或切换学科。",
                                    action = "查看全部资料", icon = Icons.Outlined.Search,
                                )
                                else -> IrisEmptyState("目录暂无资料", "欢迎投稿自己的课堂笔记。")
                            }
                        }
                    } else {
                        itemsIndexed(visibleResources, key = { i, _ -> resourceKeys[i] }, contentType = { _, _ -> "resource" }) { _, item ->
                            val coordinates = remember(item.id) { arrayOfNulls<LayoutCoordinates>(1) }
                            ResourceCard(
                                item = item,
                                favorited = item.id in state.favorites,
                                onToggleFavorite = { toggleFavorite(item.id) },
                                onClick = {
                                    previewSource = coordinates[0]?.motionBoundsOnScreen()
                                    previewResource = item
                                },
                                modifier = Modifier.animateItem().onGloballyPositioned { coordinates[0] = it },
                            )
                        }
                        if (visibleCount < filteredResources.size) {
                            item(key = "res_more", contentType = "res_more") {
                                LiquidButton(
                                    text = "已显示 ${visibleResources.size} / ${filteredResources.size} 份 · 加载更多",
                                    onClick = { visibleCount = (visibleCount + RESOURCE_PAGE_SIZE).coerceAtMost(filteredResources.size) },
                                    modifier = Modifier.fillMaxWidth(),
                                    primary = false,
                                )
                            }
                        }
                    }
                    if (winter) {
                        item(key = "library_support_footer", contentType = "footer") {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "河科汇共享目录 · 由 威明 维护",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                                    color = iris.grey,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                                )
                                ContributorSupportHeaderPill(
                                    recipient = SponsorRecipient.WEIMING,
                                    onToast = onToast,
                                    slim = true,
                                )
                            }
                        }
                    }
                }

                ResourcesHubTab.AI -> {
                    if (winter) item(key = "assistant_hero_banner") {
                        WinterCatHeroBanner(
                            scene = WinterCatScene.PROFILE,
                            eyebrow = "问问科小喵",
                            eyebrowIcon = Icons.Outlined.AutoAwesome,
                            headline = "课表、成绩与校园攻略随时问",
                            subtitle = "打开 AI 对话助手 · 支持自配模型与离线问答",
                            minHeight = 118.dp,
                            onClick = onOpenAssistant,
                        )
                    } else item(key = "assistant_entry", contentType = "assistant_entry") {
                        AiChatShortcutCard(onOpenAssistant = onOpenAssistant)
                    }
                    item(key = "ai_chips", contentType = "ai_chips") {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            HekehuiParser.AI_CATEGORIES.forEach { cat ->
                                if (winter) WinterFilterPill(
                                    label = cat,
                                    selected = aiCategory == cat,
                                    onClick = { aiCategory = cat },
                                ) else LiquidChip(
                                    text = cat,
                                    selected = aiCategory == cat,
                                    onClick = { aiCategory = cat },
                                )
                            }
                        }
                    }
                    if (filteredAi.isEmpty()) {
                        item(key = "ai_empty", contentType = "ai_empty") {
                            if (state.syncing) IrisLoadingState("正在读取文章…")
                            else if (state.syncNote == "离线缓存") IrisRetryCard("未能更新文章", onRefresh)
                            else IrisEmptyState("当前分类暂无文章", "可以切换其他分类。")
                        }
                    } else {
                        itemsIndexed(filteredAi, key = { i, _ -> aiKeys[i] }, contentType = { _, _ -> "article" }) { _, item ->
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
                        accountUsername = campusData.username.takeIf { schoolSignedIn }.orEmpty(),
                        currentTerm = campusData.account?.semesterName.orEmpty(),
                        loggedIn = schoolSignedIn || allRealGrades.isNotEmpty(),
                        refreshing = gradesRefreshing,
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

                    item(key = "local_gpa_toggle", contentType = "local_gpa_toggle") {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("离线手动 GPA 试算（非官方成绩）", modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                            LiquidChip(
                                text = if (manualGpaExpanded) "收起" else "展开试算",
                                selected = manualGpaExpanded,
                                onClick = { manualGpaExpanded = !manualGpaExpanded },
                            )
                        }
                    }
                    if (manualGpaExpanded) {
                        if (gpaSummary.totalCredits > 0) {
                            item(key = "gpa_summary", contentType = "gpa_summary") {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        GpaStatCard("5.0 试算绩点", String.format("%.3f", gpaSummary.gpa5), iris.iris, Modifier.weight(1f))
                                        GpaStatCard("4.0 试算绩点", String.format("%.3f", gpaSummary.gpa4), iris.hueTeal, Modifier.weight(1f))
                                    }
                                    Text(
                                        "均分 ${metric(gpaSummary.avgScore)} · 共 ${metric(gpaSummary.totalCredits)} 学分",
                                        color = iris.body, style = MaterialTheme.typography.bodyMedium,
                                    )
                                }
                            }
                        }

                        item(key = "gpa_form", contentType = "gpa_form") {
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
                                            onValueChange = { newCourseCredits = decimalEntry(it, 2) },
                                            label = { Text("学分") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedTextField(
                                            value = newCourseScore,
                                            onValueChange = { newCourseScore = decimalEntry(it, 3, max = 100) },
                                            label = { Text("成绩") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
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
                                            contentPadding = PaddingValues(horizontal = 12.dp),
                                        )
                                    }
                                }
                            }
                        }

                        items(state.gpaCourses, key = { "estimate:${it.id}" }, contentType = { "manualGrade" }) { entry ->
                            GpaCourseRow(entry, onDelete = { onRemoveGpaCourse(entry.id) })
                        }
                        item(key = "target_gpa", contentType = "target_gpa") {
                            TargetGpaCard(gpaSummary, targetGpa, { targetGpa = decimalEntry(it, 2) }, plannedCredits, { plannedCredits = decimalEntry(it, 3) })
                        }
                    }
                }

                ResourcesHubTab.CAMPUS -> {
                    if (catalog.announcements.isEmpty() && catalog.jobs.isEmpty()) {
                        item(key = "campus_empty", contentType = "campus_empty") {
                            IrisCard(Modifier.fillMaxWidth()) {
                                Text("目录暂无校园公告或招聘信息", Modifier.padding(16.dp), color = iris.body)
                            }
                        }
                    }
                    itemsIndexed(catalog.announcements, key = { i, _ -> noticeKeys[i] }, contentType = { _, _ -> "notice" }) { _, notice ->
                        CampusCatalogCard(notice.title, notice.category, notice.department, notice.summary) {
                            openCampusItem = HubArticle(
                                notice.title, notice.category, notice.department, notice.publishedAt,
                                notice.content.ifBlank { notice.summary },
                                sourceUrl = notice.sourceUrl.takeIf { it.startsWith("https://", ignoreCase = true) }.orEmpty(),
                            )
                        }
                    }
                    itemsIndexed(catalog.jobs, key = { i, _ -> jobKeys[i] }, contentType = { _, _ -> "job" }) { _, job ->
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

    val res = previewResource
    if (res == null) {
        Box(Modifier.fillMaxSize()) {
            SnackbarHost(favoriteSnackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPadding))
        }
    } else {
        NativeDocumentPreviewDialog(
            resource = res,
            source = previewSource,
            favoriteSnackbar = favoriteSnackbar,
            favorited = res.id in state.favorites,
            onToggleFavorite = { toggleFavorite(res.id) },
            onDownloadDocument = onDownloadDocument,
            onOpenFileWithSystem = onOpenFileWithSystem,
            onOpenExternalUrl = onOpenExternalUrl,
            onToast = onToast,
            onReport = { reason, detail ->
                val result = onReportResource(res.id, reason, detail)
                val receipt = result.getOrNull()
                val sent = receipt?.ok == true
                onToast(when {
                    !sent -> "举报未送达，请稍后重试"
                    receipt.quarantined -> "该资料已隔离，等待审核"
                    else -> "已提交举报，等待审核"
                })
                sent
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
                Text("课表、考试与学期报告", style = MaterialTheme.typography.bodySmall, color = iris.body, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                val shown = remember(pin, expanded) { if (expanded) pin.matches else pin.matches.take(2) }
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
    val bg = color.copy(alpha = 0.10f).compositeOver(IrisKeepsake.palette.card)
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(bg)
            .padding(horizontal = 7.dp, vertical = 2.dp),
    ) {
        Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = bg.readableInk(color))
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
        Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Medium, color = iris.grey)
    }
}

private val resourceSpaces = Regex("""\s+""")

private fun String.resourceTerm() = Normalizer.normalize(this, Normalizer.Form.NFKC).trim().lowercase()

internal class ResourceSearch(private val resources: List<ResourceItem>) {
    private val index = resources.map { item ->
        listOf(
            item.title, item.course, item.discipline, item.materialType, item.summary, item.year,
            item.contributor, item.fileType, item.aliases.joinToString(" "),
        ).joinToString(" ").resourceTerm()
    }
    val disciplines = (listOf("全部", "收藏") + HekehuiParser.STUDY_DISCIPLINES +
        resources.map { it.discipline }.filter { it.isNotBlank() }).distinct()

    fun matches(query: String): List<ResourceItem> {
        val terms = query.resourceTerm().split(resourceSpaces).filter(String::isNotEmpty)
        if (terms.isEmpty()) return resources
        return resources.filterIndexed { i, _ -> terms.all { it in index[i] } }
    }
}

@Composable
private fun ResourceFilters(
    categories: List<String>,
    counts: Map<String, Int>,
    current: String,
    onSelect: (String) -> Unit,
) {
    val iris = IrisKeepsake.palette
    var open by rememberSaveable { mutableStateOf(false) }
    val list = rememberLazyListState()
    LaunchedEffect(categories, current) {
        val index = categories.indexOf(current)
        if (index < 0) return@LaunchedEffect
        val layout = list.layoutInfo
        val item = layout.visibleItemsInfo.firstOrNull { it.index == index }
        if (item == null || item.offset < 0 || item.offset + item.size > layout.viewportEndOffset) {
            list.animateScrollToItem(index)
        }
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        LazyRow(Modifier.weight(1f), state = list, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            items(categories, key = { it }, contentType = { "category" }) { category ->
                LiquidChip(
                    category, current == category, { onSelect(category) },
                    badge = if (category == current || category == "收藏") (counts[category] ?: 0).toString() else null,
                )
            }
        }
        IrisIconAction({ open = true }, Modifier.background(iris.card, CircleShape)) {
            Icon(Icons.Outlined.Tune, "全部分类", tint = iris.ink, modifier = Modifier.size(20.dp))
        }
    }
    if (open) Dialog(onDismissRequest = { open = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        IrisCard(Modifier.padding(16.dp).widthIn(max = 490.dp).fillMaxWidth()) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("按学科查找", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    IrisIconAction({ open = false }) { Icon(Icons.Outlined.Close, "关闭筛选", tint = iris.ink) }
                }
                FlowRow(
                    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    categories.forEach { category ->
                        LiquidChip(
                            category, category == current, { onSelect(category); open = false },
                            badge = (counts[category] ?: 0).toString(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun FavoriteAction(
    selected: Boolean,
    onToggle: () -> Unit,
    itemId: String = "default",
    pending: Boolean = false,
    errorPulseKey: Int = 0,
) {
    val iris = IrisKeepsake.palette
    MorphingFavoriteIcon(
        itemId = itemId,
        selected = selected,
        onToggle = onToggle,
        style = FavoriteIconStyle.HEART,
        activeTint = iris.hueRose,
        inactiveTint = iris.grey,
        selectedDescription = "取消收藏",
        unselectedDescription = "收藏资料",
        pending = pending,
        errorPulseKey = errorPulseKey,
    )
}

@Composable
private fun ResourceCard(
    item: ResourceItem,
    favorited: Boolean,
    onToggleFavorite: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iris = IrisKeepsake.palette
    if (LocalUiStyle.current == UiStyle.WINTER) {
        WinterResourceCard(item, favorited, onToggleFavorite, onClick, modifier)
        return
    }
    val gallery = item.images.isNotEmpty() || item.fileType.equals("image", ignoreCase = true)
    val type = when {
        gallery -> if (item.images.size > 1) "图片 × ${item.images.size}" else "图片"
        else -> item.fileType.uppercase()
    }
    val tint = when {
        gallery -> iris.hueTeal
        item.fileType.equals("pdf", ignoreCase = true) -> iris.hueRose
        else -> iris.iris
    }
    val metadata = remember(item) {
        val author = item.contributor.ifBlank { if (item.sourceType == "ugc") "同学投稿" else "" }
        listOf(item.course, item.year, author).filter(String::isNotBlank).distinct().joinToString(" · ")
    }
    val size = remember(item.fileSizeBytes) { HekehuiParser.formatBytes(item.fileSizeBytes) }
    IrisCard(modifier.fillMaxWidth(), onClick = onClick) {
        Column(Modifier.fillMaxWidth().padding(start = 15.dp, end = 10.dp, top = 4.dp, bottom = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                FlowRow(
                    Modifier.weight(1f).padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    TypeBadge(type, tint)
                    if (item.materialType.isNotBlank()) TagBadge(item.materialType)
                    if (item.discipline.isNotBlank()) {
                        Text(item.discipline, style = MaterialTheme.typography.labelSmall, color = iris.grey,
                            modifier = Modifier.padding(vertical = 2.dp))
                    }
                }
                FavoriteAction(favorited, onToggleFavorite, itemId = item.id)
            }
            Column(Modifier.padding(end = 5.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(item.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = iris.ink)
                if (item.summary.isNotBlank() && item.summary != item.title) {
                    Text(item.summary, style = MaterialTheme.typography.bodySmall, color = iris.body,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(metadata, color = iris.grey, style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(if (item.fileSizeBytes > 0) size else "预览", color = iris.iris, style = MaterialTheme.typography.labelSmall)
                    Icon(Icons.Rounded.ChevronRight, null, tint = iris.grey, modifier = Modifier.size(14.dp))
                }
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
    modifier: Modifier = Modifier,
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

    WinterPanel(modifier) {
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
            MorphingFavoriteIcon(
                itemId = item.id,
                selected = favorited,
                onToggle = onToggleFavorite,
                style = FavoriteIconStyle.BOOKMARK,
                activeTint = iris.iris,
                inactiveTint = colors.dim,
                iconSize = 20.dp,
            )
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
            IrisIconAction(onDelete) {
                Icon(Icons.Outlined.Close, "删除课程", tint = iris.body, modifier = Modifier.size(18.dp))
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
                    label = { Text("目标 GPA") },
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
