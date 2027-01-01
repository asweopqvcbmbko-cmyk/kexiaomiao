package cn.edu.haust.campusassistant.feature.notices

import cn.edu.haust.campusassistant.core.designsystem.LiquidSwitch
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.compose.material3.Switch
import androidx.compose.runtime.rememberCoroutineScope
import cn.edu.haust.campusassistant.core.network.SchoolHttpClient
import kotlinx.coroutines.launch
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import cn.edu.haust.campusassistant.core.designsystem.LocalVisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import androidx.compose.animation.expandVertically
import cn.edu.haust.campusassistant.core.designsystem.MiuixNavSpecs
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.imeNestedScroll
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import cn.edu.haust.campusassistant.core.designsystem.CatPullToRefreshContainer
import cn.edu.haust.campusassistant.core.designsystem.CatRefreshOutcome
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatus
import cn.edu.haust.campusassistant.core.designsystem.IrisRefreshStatusBar
import cn.edu.haust.campusassistant.core.designsystem.rememberLazyListCollapseProgress
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.FilterAlt
import androidx.compose.material.icons.outlined.MarkEmailUnread
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Checkbox
import cn.edu.haust.campusassistant.core.designsystem.IrisLoadingState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.geometry.Rect
import cn.edu.haust.campusassistant.core.designsystem.MotionBottomPanel
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.MotionImage
import cn.edu.haust.campusassistant.core.designsystem.MotionImageViewer
import cn.edu.haust.campusassistant.core.designsystem.fitMotionImage
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cn.edu.haust.scraper.notices.NoticeParser
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.core.designsystem.AmbientGlassBackground
import cn.edu.haust.campusassistant.core.designsystem.IosDivider
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidExpandableSearchBar
import cn.edu.haust.campusassistant.core.designsystem.LiquidGlassCard
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidMorphMenuItem
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.WinterFilterPill
import cn.edu.haust.campusassistant.core.designsystem.WinterPanel
import cn.edu.haust.campusassistant.core.designsystem.WinterSearchBar
import cn.edu.haust.campusassistant.core.designsystem.hapticOverscroll
import cn.edu.haust.campusassistant.core.designsystem.rememberWinterColors
import cn.edu.haust.campusassistant.data.CampusDirectory
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.MAX_NOTICE_COLLEGES
import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.model.ScrapeResult
import cn.edu.haust.scraper.notices.CollegeCatalog
import cn.edu.haust.scraper.notices.NoticeListItem
import cn.edu.haust.scraper.notices.NoticeSourceKind
import com.itos.coui.shape.CouiShape
import java.time.LocalDate
import java.time.temporal.ChronoUnit

private val noticeShape = CouiShape(20.dp, 2.5f)
private val sheetShape = CouiShape(28.dp, 2.5f)
private val noticeChannels = listOf("全部", "教务处", "全校", "新闻", "学院")
private const val studentOnlyKey = "haust-notices-student-only"
private const val readNoticesKey = "haust-kxm-read-v1"

enum class NoticeCampusScope(val label: String, val campus: MapCampusId?) {
    ALL("全部校区", null),
    XIYUAN("西苑相关", MapCampusId.XIYUAN),
    KAIYUAN("开元相关", MapCampusId.KAIYUAN),
}

enum class NoticeTopicFilter(val label: String, private val pattern: Regex?) {
    ALL("全部主题", null),
    ACADEMIC("选课与考试", Regex("选课|补考|缓考|考试|重修|四六级|体测|绩点|转专业|毕业|学位|教务|成绩")),
    CALENDAR("放假与校历", Regex("放假|校历|开学|寒假|暑假|调休|作息|校车|班车")),
    AWARD("奖助与评优", Regex("奖学金|助学金|评优|评先|资助|勤工|推免|保研|三好|优秀")),
    CONTEST("科研与竞赛", Regex("竞赛|大赛|立项|创新|创业|学术|讲座|报告|实验室|考研|招聘|宣讲")),
    CAMPUS_LIFE("宿舍与后勤", Regex("宿舍|公寓|停水|停电|供暖|洗澡|浴池|食堂|餐厅|校园网|一卡通|图书馆|医保")),
    ;

    fun matches(title: String, sourceName: String): Boolean {
        val regex = pattern ?: return true
        return regex.containsMatchIn("$title $sourceName")
    }
}

enum class NoticeTimeRange(val label: String, val maxDays: Long?) {
    ALL("全部时间", null),
    WEEK("近 7 天", 7L),
    MONTH("近 30 天", 30L),
}

internal fun NoticeListItem.matchesCampusNoticeFilters(
    campusScope: NoticeCampusScope,
    topic: NoticeTopicFilter,
    timeRange: NoticeTimeRange,
    today: LocalDate,
): Boolean {
    val targetCampus = campusScope.campus
    if (targetCampus != null) {
        val inferred = CampusDirectory.inferNoticeCampus(title, sourceName)
        if (inferred != null && inferred != targetCampus) return false
    }
    if (!topic.matches(title, sourceName)) return false
    val maxDays = timeRange.maxDays
    if (maxDays != null) {
        val parsed = runCatching { LocalDate.parse(date.take(10)) }.getOrNull()
        if (parsed != null) {
            val diff = ChronoUnit.DAYS.between(parsed, today)
            if (diff > maxDays) return false
        }
    }
    return true
}

internal fun computeNoticeUnreadCount(context: Context, notices: List<NoticeListItem>): Int {
    if (notices.isEmpty()) return 0
    val prefs = context.applicationContext.getSharedPreferences("haust_notice_display", Context.MODE_PRIVATE)
    val studentOnly = prefs.getBoolean(studentOnlyKey, true)
    val readKeys = prefs.getStringSet(readNoticesKey, null).orEmpty()
    val available = if (studentOnly) notices.filter(NoticeListItem::isStudentRelevant) else notices
    return available.count { it.key !in readKeys }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun NoticesEmbeddedContent(
    bottomPadding: Dp,
    selectedCampus: MapCampusId = MapCampusId.XIYUAN,
    openFilterRequestSeq: Int = 0,
    onActiveFilterCountChange: (Int) -> Unit = {},
    modifier: Modifier = Modifier,
    onUnreadCountChange: (Int) -> Unit = {},
    viewModel: NoticesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var readerSource by remember { mutableStateOf<Rect?>(null) }
    val listState = rememberLazyListState()
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val context = LocalContext.current
    val preferences = remember(context) {
        context.applicationContext.getSharedPreferences("haust_notice_display", Context.MODE_PRIVATE)
    }
    var studentOnly by remember(preferences) { mutableStateOf(preferences.getBoolean(studentOnlyKey, true)) }
    var readKeys by remember(preferences) {
        mutableStateOf(preferences.getStringSet(readNoticesKey, null).orEmpty().toSet())
    }
    var showColleges by rememberSaveable { mutableStateOf(false) }
    var showKeywordsSheet by rememberSaveable { mutableStateOf(false) }
    var showDigest by rememberSaveable { mutableStateOf(false) }
    var showFilterSheet by rememberSaveable { mutableStateOf(false) }
    var unreadOnly by rememberSaveable { mutableStateOf(false) }
    var keywordHitsOnly by rememberSaveable { mutableStateOf(false) }
    var campusScope by rememberSaveable { mutableStateOf(NoticeCampusScope.ALL) }
    var topicFilter by rememberSaveable { mutableStateOf(NoticeTopicFilter.ALL) }
    var timeRange by rememberSaveable { mutableStateOf(NoticeTimeRange.ALL) }
    var collegeId by rememberSaveable { mutableStateOf<String?>(null) }
    var handledFilterSeq by remember { mutableIntStateOf(openFilterRequestSeq) }
    LaunchedEffect(openFilterRequestSeq) {
        if (openFilterRequestSeq > handledFilterSeq) {
            handledFilterSeq = openFilterRequestSeq
            showFilterSheet = true
        }
    }
    val preferredCampusScope = if (selectedCampus == MapCampusId.XIYUAN) NoticeCampusScope.XIYUAN else NoticeCampusScope.KAIYUAN
    val colleges = remember(state.subscribedCollegeIds) {
        state.subscribedCollegeIds.mapNotNull(CollegeCatalog::findById)
    }
    val selectedCollege = collegeId?.takeIf { it in state.subscribedCollegeIds }
    val studentNotices = remember(state.notices) { state.notices.filter(NoticeListItem::isStudentRelevant) }
    val available = if (studentOnly) studentNotices else state.notices
    val hiddenCount = state.notices.size - studentNotices.size
    val unreadCount = remember(available, readKeys) { available.count { it.key !in readKeys } }
    LaunchedEffect(unreadCount) { onUnreadCountChange(unreadCount) }
    val activeFilterCount = remember(campusScope, topicFilter, timeRange, unreadOnly, keywordHitsOnly, studentOnly) {
        var count = 0
        if (campusScope != NoticeCampusScope.ALL) count++
        if (topicFilter != NoticeTopicFilter.ALL) count++
        if (timeRange != NoticeTimeRange.ALL) count++
        if (unreadOnly) count++
        if (keywordHitsOnly) count++
        if (!studentOnly) count++
        count
    }
    LaunchedEffect(activeFilterCount) { onActiveFilterCountChange(activeFilterCount) }
    val campusMentionCount = remember(available, selectedCampus) {
        available.count { CampusDirectory.inferNoticeCampus(it.title, it.sourceName) == selectedCampus }
    }
    val keywordMatchMap = remember(available, state.subscribedKeywords) {
        if (state.subscribedKeywords.isEmpty()) emptyMap()
        else available.associate { n ->
            n.key to NoticeKeywordMatcher.matchedKeywords(n.title, n.sourceName, state.subscribedKeywords)
        }.filterValues { it.isNotEmpty() }
    }
    val today = LocalDate.now(CampusZone)
    val visible = remember(
        available, readKeys, unreadOnly, keywordHitsOnly, keywordMatchMap, campusScope, topicFilter, timeRange, today,
        state.category, selectedCollege, state.query,
    ) {
        val query = state.query.trim()
        val kind = state.category.kind
        available.filter { notice ->
            (kind == null || notice.sourceKind == kind) &&
                (kind != NoticeSourceKind.COLLEGE || selectedCollege == null || notice.sourceId == selectedCollege) &&
                (!unreadOnly || notice.key !in readKeys) &&
                (!keywordHitsOnly || notice.key in keywordMatchMap) &&
                notice.matchesCampusNoticeFilters(campusScope, topicFilter, timeRange, today) &&
                (query.isEmpty() || notice.title.contains(query, ignoreCase = true) ||
                    notice.sourceName.contains(query, ignoreCase = true) ||
                    CollegeCatalog.findById(notice.sourceId)?.name?.contains(query, ignoreCase = true) == true)
        }
    }
    val groups = remember(visible, today) { visible.groupBy { it.dateGroup(today) } }

    fun markRead(keys: Collection<String>) {
        readKeys = readKeys + keys
        preferences.edit().putStringSet(readNoticesKey, readKeys).apply()
    }

    fun toggleStudentOnly() {
        studentOnly = !studentOnly
        preferences.edit().putBoolean(studentOnlyKey, studentOnly).apply()
    }

    fun resetFilters() {
        unreadOnly = false
        keywordHitsOnly = false
        campusScope = NoticeCampusScope.ALL
        topicFilter = NoticeTopicFilter.ALL
        timeRange = NoticeTimeRange.ALL
        if (!studentOnly) {
            studentOnly = true
            preferences.edit().putBoolean(studentOnlyKey, true).apply()
        }
        collegeId = null
        viewModel.setCategory(NoticeCategory.ALL)
        viewModel.setQuery("")
    }

    LazyColumn(
        state = listState,
        modifier = modifier.fillMaxSize().hapticOverscroll().imeNestedScroll(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        contentPadding = PaddingValues(
            start = 18.dp,
            end = 18.dp,
            top = 4.dp,
            bottom = bottomPadding + 20.dp,
        ),
    ) {
        item(key = "emb_search") {
            WinterSearchBar(
                query = state.query,
                onQueryChange = viewModel::setQuery,
                placeholder = "搜索教务处、全校公告、学院通知或关键词",
            )
        }

        item(key = "emb_actions") {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (activeFilterCount > 0) "筛选命中 ${visible.size} 条 · 未读 $unreadCount 条"
                    else if (unreadCount > 0) "未读 $unreadCount 条 · 已订阅 ${state.subscribedCollegeIds.size} 学院"
                    else "全部通知已读 · 已订阅 ${state.subscribedCollegeIds.size} 学院",
                    style = MaterialTheme.typography.bodySmall,
                    color = iris.grey,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "全部已读",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = if (unreadCount > 0) iris.iris else iris.grey.copy(alpha = 0.55f),
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(enabled = unreadCount > 0) { markRead(available.map(NoticeListItem::key)) }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                    Text(
                        text = if (state.subscribedKeywords.isEmpty()) "关键词" else "关键词(${state.subscribedKeywords.size})",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.iris,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable { showKeywordsSheet = true }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                    Text(
                        text = "学院",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.iris,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(enabled = state.settingsLoaded && !state.savingSubscriptions) { showColleges = true }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                    Text(
                        text = "午报",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.iris,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(enabled = state.settingsLoaded) { showDigest = true }
                            .padding(horizontal = 4.dp, vertical = 4.dp),
                    )
                }
            }
        }

        // Layer 1: Pure Source Channels (全部 / 教务处 / 全校 / 新闻 / 学院)
        item(key = "emb_channels") {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                NoticeCategory.entries.forEachIndexed { idx, cat ->
                    WinterFilterPill(
                        label = noticeChannels.getOrElse(idx) { cat.label },
                        selected = state.category == cat,
                        onClick = { viewModel.setCategory(cat) },
                    )
                }
            }
        }

        // Layer 2: Dedicated Campus Info Filter Strip (筛选弹窗 + 校区 / 未读 / 主题 / 学生相关快捷筛选)
        item(key = "emb_filters") {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                WinterFilterPill(
                    label = if (activeFilterCount > 0) "筛选信息" else "筛选",
                    badge = if (activeFilterCount > 0) activeFilterCount.toString() else null,
                    selected = activeFilterCount > 0,
                    onClick = { showFilterSheet = true },
                )
                if (state.subscribedKeywords.isNotEmpty()) {
                    WinterFilterPill(
                        label = "命中订阅",
                        badge = keywordMatchMap.size.toString(),
                        selected = keywordHitsOnly,
                        onClick = { keywordHitsOnly = !keywordHitsOnly },
                    )
                }
                WinterFilterPill(
                    label = "${selectedCampus.shortLabel}相关",
                    badge = if (campusMentionCount > 0) campusMentionCount.toString() else null,
                    selected = campusScope == preferredCampusScope,
                    onClick = {
                        campusScope = if (campusScope == preferredCampusScope) NoticeCampusScope.ALL else preferredCampusScope
                    },
                )
                WinterFilterPill(
                    label = "未读",
                    badge = if (unreadCount > 0) unreadCount.toString() else null,
                    selected = unreadOnly,
                    onClick = { unreadOnly = !unreadOnly },
                )
                if (topicFilter != NoticeTopicFilter.ALL) {
                    WinterFilterPill(
                        label = topicFilter.label,
                        selected = true,
                        onClick = { showFilterSheet = true },
                    )
                }
                if (timeRange != NoticeTimeRange.ALL) {
                    WinterFilterPill(
                        label = timeRange.label,
                        selected = true,
                        onClick = { showFilterSheet = true },
                    )
                }
                WinterFilterPill(
                    label = if (studentOnly) "仅学生" else "含教工",
                    badge = if (studentOnly && hiddenCount > 0) "蔽$hiddenCount" else null,
                    selected = !studentOnly,
                    onClick = ::toggleStudentOnly,
                )
                if (activeFilterCount > 0) {
                    Text(
                        text = "重置",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.iris,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = ::resetFilters)
                            .padding(horizontal = 6.dp, vertical = 4.dp),
                    )
                }
            }
        }

        if (state.category == NoticeCategory.COLLEGE && colleges.isNotEmpty()) {
            item(key = "emb_colleges") {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    WinterFilterPill("全部学院", selected = selectedCollege == null, onClick = { collegeId = null })
                    colleges.forEach { college ->
                        WinterFilterPill(
                            label = college.shortName,
                            selected = selectedCollege == college.id,
                            onClick = { collegeId = college.id },
                        )
                    }
                }
            }
        }

        if (state.loading) {
            item(key = "emb_loading") {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth().clip(CircleShape),
                    color = iris.iris,
                    trackColor = iris.chip,
                )
            }
        }
        state.listError?.let { error ->
            item(key = "emb_err") {
                NoticeError(if (state.notices.isEmpty()) error else "$error 当前显示上次读取的通知。")
            }
        }

        if (visible.isNotEmpty()) {
            groups.entries.forEach { (groupLabel, notices) ->
                item(key = "emb_group:$groupLabel") {
                    Text(
                        text = groupLabel,
                        modifier = Modifier.fillMaxWidth().padding(start = 2.dp, top = 2.dp).semantics { heading() },
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = iris.grey,
                    )
                }
                item(key = "emb_panel:$groupLabel") {
                    WinterPanel {
                        notices.forEachIndexed { idx, notice ->
                            val anchor = remember(notice.key) { arrayOfNulls<LayoutCoordinates>(1) }
                            val unread = notice.key !in readKeys
                            if (idx > 0) IosDivider(startIndent = 16.dp, endIndent = 0.dp)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .onGloballyPositioned { anchor[0] = it }
                                    .clickable(role = Role.Button) {
                                        readerSource = anchor[0]?.motionBoundsOnScreen()
                                        markRead(listOf(notice.key))
                                        viewModel.openNotice(notice)
                                    }
                                    .padding(horizontal = 16.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        NoticeSourceBadge(notice)
                                        keywordMatchMap[notice.key]?.take(2)?.forEach { kw ->
                                            Text(
                                                text = "#$kw",
                                                modifier = Modifier
                                                    .clip(CircleShape)
                                                    .background(colors.amber.copy(alpha = 0.18f))
                                                    .padding(horizontal = 7.dp, vertical = 2.dp),
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                                color = colors.amber,
                                            )
                                        }
                                        CampusDirectory.inferNoticeCampus(notice.title, notice.sourceName)?.let { nCampus ->
                                            val tagColor = if (nCampus == selectedCampus) colors.mint else colors.amber
                                            Text(
                                                text = nCampus.shortLabel,
                                                modifier = Modifier
                                                    .clip(CircleShape)
                                                    .background(tagColor.copy(alpha = 0.16f))
                                                    .padding(horizontal = 7.dp, vertical = 2.dp),
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = tagColor,
                                            )
                                        }
                                        if (unread) {
                                            Box(
                                                modifier = Modifier
                                                    .size(7.dp)
                                                    .clip(CircleShape)
                                                    .background(colors.unreadDot),
                                            )
                                        }
                                        Box(Modifier.weight(1f))
                                        Text(
                                            text = notice.displayDate(today),
                                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                                            color = iris.grey,
                                        )
                                    }
                                    Text(
                                        text = notice.title,
                                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                                        fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Normal,
                                        color = if (unread) iris.ink else iris.body,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Icon(
                                    imageVector = Icons.Rounded.ChevronRight,
                                    contentDescription = null,
                                    tint = colors.dim,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }
        } else if (!state.loading && state.listError == null) {
            item(key = "emb_empty") {
                WinterPanel {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = when {
                                state.category == NoticeCategory.COLLEGE && colleges.isEmpty() -> "订阅学院后即可查看学院通知"
                                unreadOnly -> "暂无未读校园消息"
                                studentOnly && hiddenCount > 0 -> "当前无学生相关通知（已过滤 $hiddenCount 条教工公告）"
                                else -> "暂无匹配的校园消息"
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = iris.grey,
                        )
                        if (state.category == NoticeCategory.COLLEGE && colleges.isEmpty()) {
                            LiquidButton("去订阅学院", { showColleges = true }, primary = false, height = 38.dp)
                        } else if (activeFilterCount > 0 || state.query.isNotBlank() || state.category != NoticeCategory.ALL) {
                            LiquidButton(
                                "清除筛选",
                                ::resetFilters,
                                primary = false,
                                height = 38.dp,
                            )
                        }
                    }
                }
            }
        }
    }

    if (showFilterSheet) {
        CampusNoticeFilterSheet(
            visibleCount = visible.size,
            unreadCount = unreadCount,
            hiddenCount = hiddenCount,
            campusScope = campusScope,
            onCampusScopeChange = { campusScope = it },
            topicFilter = topicFilter,
            onTopicFilterChange = { topicFilter = it },
            timeRange = timeRange,
            onTimeRangeChange = { timeRange = it },
            unreadOnly = unreadOnly,
            onUnreadOnlyChange = { unreadOnly = it },
            studentOnly = studentOnly,
            onToggleStudentOnly = ::toggleStudentOnly,
            onReset = ::resetFilters,
            onDismiss = { showFilterSheet = false },
        )
    }

    if (showColleges) {
        CollegePickerSheet(
            subscribedIds = state.subscribedCollegeIds,
            onDismiss = { showColleges = false },
            onConfirm = { selectedIds ->
                collegeId = collegeId?.takeIf { it in selectedIds }
                viewModel.setSubscribedCollegeIds(selectedIds)
                showColleges = false
            },
        )
    }
    if (showKeywordsSheet) {
        NoticeKeywordSubscriptionSheet(
            subscribedKeywords = state.subscribedKeywords,
            matchCount = keywordMatchMap.size,
            onToggleKeyword = viewModel::toggleSubscribedKeyword,
            onClearAll = {
                keywordHitsOnly = false
                viewModel.setSubscribedKeywords(emptySet())
            },
            onDismiss = { showKeywordsSheet = false },
        )
    }
    if (showDigest) {
        DigestSettingsSheet(state, viewModel::setDigestEnabled, viewModel::previewDigest) { showDigest = false }
    }
    state.detail?.let { detail ->
        NoticeReaderSheet(detail, onDismiss = viewModel::closeNotice, onRetry = { viewModel.openNotice(detail.item) }, source = readerSource)
    }
}

@Composable
fun NoticesScreen(
    modifier: Modifier = Modifier,
    selectedCampus: MapCampusId = MapCampusId.KAIYUAN,
    onBack: (() -> Unit)? = null,
    viewModel: NoticesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val iris = IrisKeepsake.palette
    var readerSource by remember { mutableStateOf<Rect?>(null) }
    val context = LocalContext.current
    val preferences = remember(context) {
        context.applicationContext.getSharedPreferences("haust_notice_display", Context.MODE_PRIVATE)
    }
    var studentOnly by remember(preferences) { mutableStateOf(preferences.getBoolean(studentOnlyKey, true)) }
    var readKeys by remember(preferences) {
        mutableStateOf(preferences.getStringSet(readNoticesKey, null).orEmpty().toSet())
    }
    var showColleges by rememberSaveable { mutableStateOf(false) }
    var showKeywordsSheet by rememberSaveable { mutableStateOf(false) }
    var showFilterSheet by rememberSaveable { mutableStateOf(false) }
    var showDigest by rememberSaveable { mutableStateOf(false) }
    var unreadOnly by rememberSaveable { mutableStateOf(false) }
    var keywordHitsOnly by rememberSaveable { mutableStateOf(false) }
    var campusScope by rememberSaveable { mutableStateOf(NoticeCampusScope.ALL) }
    var topicFilter by rememberSaveable { mutableStateOf(NoticeTopicFilter.ALL) }
    var timeRange by rememberSaveable { mutableStateOf(NoticeTimeRange.ALL) }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var collegeId by rememberSaveable { mutableStateOf<String?>(null) }
    val preferredCampusScope = if (selectedCampus == MapCampusId.XIYUAN) NoticeCampusScope.XIYUAN else NoticeCampusScope.KAIYUAN
    val colleges = remember(state.subscribedCollegeIds) {
        state.subscribedCollegeIds.mapNotNull(CollegeCatalog::findById)
    }
    val selectedCollege = collegeId?.takeIf { it in state.subscribedCollegeIds }
    val studentNotices = remember(state.notices) { state.notices.filter(NoticeListItem::isStudentRelevant) }
    val available = if (studentOnly) studentNotices else state.notices
    val hiddenCount = state.notices.size - studentNotices.size
    val unreadCount = remember(available, readKeys) { available.count { it.key !in readKeys } }
    val campusMentionCount = remember(available, selectedCampus) {
        available.count { CampusDirectory.inferNoticeCampus(it.title, it.sourceName) == selectedCampus }
    }
    val keywordMatchMap = remember(available, state.subscribedKeywords) {
        if (state.subscribedKeywords.isEmpty()) emptyMap()
        else available.associate { n ->
            n.key to NoticeKeywordMatcher.matchedKeywords(n.title, n.sourceName, state.subscribedKeywords)
        }.filterValues { it.isNotEmpty() }
    }
    val activeFilterCount = remember(campusScope, topicFilter, timeRange, unreadOnly, keywordHitsOnly, studentOnly) {
        var count = 0
        if (campusScope != NoticeCampusScope.ALL) count++
        if (topicFilter != NoticeTopicFilter.ALL) count++
        if (timeRange != NoticeTimeRange.ALL) count++
        if (unreadOnly) count++
        if (keywordHitsOnly) count++
        if (!studentOnly) count++
        count
    }
    val today = LocalDate.now(CampusZone)
    val visible = remember(
        available, readKeys, unreadOnly, keywordHitsOnly, keywordMatchMap,
        campusScope, topicFilter, timeRange, today, state.category, selectedCollege, state.query,
    ) {
        val query = state.query.trim()
        val kind = state.category.kind
        available.filter { notice ->
            (kind == null || notice.sourceKind == kind) &&
                (kind != NoticeSourceKind.COLLEGE || selectedCollege == null || notice.sourceId == selectedCollege) &&
                (!unreadOnly || notice.key !in readKeys) &&
                (!keywordHitsOnly || notice.key in keywordMatchMap) &&
                notice.matchesCampusNoticeFilters(campusScope, topicFilter, timeRange, today) &&
                (query.isEmpty() || notice.title.contains(query, ignoreCase = true) ||
                    notice.sourceName.contains(query, ignoreCase = true) ||
                    CollegeCatalog.findById(notice.sourceId)?.name?.contains(query, ignoreCase = true) == true)
        }
    }
    val groups = remember(visible, today) { visible.groupBy { it.dateGroup(today) } }

    fun markRead(keys: Collection<String>) {
        readKeys = readKeys + keys
        preferences.edit().putStringSet(readNoticesKey, readKeys).apply()
    }

    fun toggleStudentOnly() {
        studentOnly = !studentOnly
        preferences.edit().putBoolean(studentOnlyKey, studentOnly).apply()
    }

    fun clearFilters() {
        unreadOnly = false
        keywordHitsOnly = false
        campusScope = NoticeCampusScope.ALL
        topicFilter = NoticeTopicFilter.ALL
        timeRange = NoticeTimeRange.ALL
        if (!studentOnly) {
            studentOnly = true
            preferences.edit().putBoolean(studentOnlyKey, true).apply()
        }
        collegeId = null
        viewModel.setCategory(NoticeCategory.ALL)
        viewModel.setQuery("")
    }

    val activeFilterSummary = buildList {
        if (campusScope != NoticeCampusScope.ALL) add(campusScope.label)
        if (topicFilter != NoticeTopicFilter.ALL) add(topicFilter.label)
        if (timeRange != NoticeTimeRange.ALL) add(timeRange.label)
        if (keywordHitsOnly) add("命中订阅")
        if (unreadOnly) add("仅未读")
        if (!studentOnly) add("含教工")
    }.joinToString(" · ")
    val subtitle = buildString {
        append("未读 $unreadCount 条 · 订阅 ${state.subscribedCollegeIds.size}/$MAX_NOTICE_COLLEGES")
        if (activeFilterSummary.isNotEmpty()) append(" · $activeFilterSummary")
    }

    val listState = rememberLazyListState()
    val collapseProgress = rememberLazyListCollapseProgress(listState)
    LiquidDetailScaffold(
        title = "校园通知",
        subtitle = subtitle,
        onBack = onBack,
        scrollCollapseProgress = { collapseProgress.value },
        modifier = modifier,
        actions = {
            LiquidCircleButton(
                onClick = {
                    if (searchOpen && state.query.isNotBlank()) {
                        viewModel.setQuery("")
                    }
                    searchOpen = !searchOpen
                },
                contentDescription = if (searchOpen) "收起搜索" else "搜索通知",
                size = 42.dp,
            ) {
                Icon(
                    imageVector = if (searchOpen) Icons.Rounded.Close else Icons.Outlined.Search,
                    contentDescription = null,
                    modifier = Modifier.align(Alignment.Center).size(19.dp),
                    tint = if (searchOpen || state.query.isNotBlank()) iris.iris else iris.ink,
                )
            }
            LiquidMorphMenuButton(
                buttonSize = 42.dp,
                badgeDot = activeFilterCount > 0 || state.subscribedKeywords.isNotEmpty(),
                items = listOf(
                    LiquidMorphMenuItem(
                        label = "刷新通知",
                        icon = Icons.Outlined.Refresh,
                        badge = if (state.loading) "同步中" else null,
                        enabled = !state.loading,
                        onClick = viewModel::refresh,
                    ),
                    LiquidMorphMenuItem(
                        label = "关键词订阅",
                        icon = Icons.Outlined.NotificationsActive,
                        badge = state.subscribedKeywords.size.takeIf { it > 0 }?.toString(),
                        onClick = { showKeywordsSheet = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "订阅学院",
                        icon = Icons.Outlined.School,
                        badge = "${state.subscribedCollegeIds.size}/$MAX_NOTICE_COLLEGES",
                        enabled = state.settingsLoaded && !state.savingSubscriptions,
                        onClick = { showColleges = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "午报设置",
                        icon = Icons.Outlined.NotificationsActive,
                        enabled = state.settingsLoaded,
                        onClick = { showDigest = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "高级筛选（校区/主题/时间）",
                        icon = Icons.Outlined.FilterAlt,
                        badge = activeFilterCount.takeIf { it > 0 }?.toString(),
                        selected = activeFilterCount > 0,
                        dividerBefore = true,
                        onClick = { showFilterSheet = true },
                    ),
                    LiquidMorphMenuItem(
                        label = "仅看学生相关",
                        icon = Icons.Outlined.FilterAlt,
                        badge = hiddenCount.takeIf { studentOnly && it > 0 }?.let { "蔽 $it" },
                        selected = studentOnly,
                        onClick = ::toggleStudentOnly,
                    ),
                    LiquidMorphMenuItem(
                        label = "只看未读",
                        icon = Icons.Outlined.MarkEmailUnread,
                        badge = unreadCount.toString(),
                        selected = unreadOnly,
                        onClick = { unreadOnly = !unreadOnly },
                    ),
                    LiquidMorphMenuItem(
                        label = "全部标为已读",
                        icon = Icons.Outlined.DoneAll,
                        enabled = unreadCount > 0,
                        onClick = { markRead(available.map(NoticeListItem::key)) },
                    ),
                ),
            )
        },
        headerExtra = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                AnimatedVisibility(
                    visible = searchOpen || state.query.isNotBlank(),
                    enter = expandVertically(),
                    exit = shrinkVertically(),
                ) {
                    LiquidExpandableSearchBar(
                        query = state.query,
                        onQueryChange = viewModel::setQuery,
                        placeholder = "搜索标题、来源或订阅关键词",
                        expanded = searchOpen || state.query.isNotBlank(),
                        onExpandedChange = { next ->
                            searchOpen = next
                            if (!next) viewModel.setQuery("")
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                LiquidSegmentedControl(
                    items = noticeChannels,
                    selectedIndex = state.category.ordinal,
                    onSelect = { viewModel.setCategory(NoticeCategory.entries[it]) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    LiquidChip(
                        text = if (activeFilterCount > 0) "筛选" else "筛选",
                        badge = activeFilterCount.takeIf { it > 0 }?.toString(),
                        selected = activeFilterCount > 0,
                        onClick = { showFilterSheet = true },
                    )
                    LiquidChip(
                        text = "关键词",
                        badge = state.subscribedKeywords.size.takeIf { it > 0 }?.toString(),
                        selected = state.subscribedKeywords.isNotEmpty() && !keywordHitsOnly,
                        onClick = { showKeywordsSheet = true },
                    )
                    if (state.subscribedKeywords.isNotEmpty()) {
                        LiquidChip(
                            text = "命中订阅",
                            badge = keywordMatchMap.size.toString(),
                            selected = keywordHitsOnly,
                            onClick = { keywordHitsOnly = !keywordHitsOnly },
                        )
                    }
                    LiquidChip(
                        text = "${selectedCampus.shortLabel}相关",
                        badge = campusMentionCount.takeIf { it > 0 }?.toString(),
                        selected = campusScope == preferredCampusScope,
                        onClick = {
                            campusScope = if (campusScope == preferredCampusScope) NoticeCampusScope.ALL else preferredCampusScope
                        },
                    )
                    if (topicFilter != NoticeTopicFilter.ALL) {
                        LiquidChip(text = topicFilter.label, selected = true, onClick = { showFilterSheet = true })
                    }
                    if (timeRange != NoticeTimeRange.ALL) {
                        LiquidChip(text = timeRange.label, selected = true, onClick = { showFilterSheet = true })
                    }
                    if (activeFilterCount > 0) {
                        LiquidChip(text = "重置", selected = false, onClick = ::clearFilters)
                    }
                }
                if (state.category == NoticeCategory.COLLEGE && colleges.isNotEmpty()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        LiquidChip("全部学院", selected = selectedCollege == null, onClick = { collegeId = null })
                        colleges.forEach { college ->
                            LiquidChip(
                                text = college.shortName,
                                selected = selectedCollege == college.id,
                                onClick = { collegeId = college.id },
                            )
                        }
                    }
                }
            }
        },
    ) { insets ->
        var prevLoading by remember { mutableStateOf(state.loading) }
        var catOutcome by remember { mutableStateOf(CatRefreshOutcome.IDLE) }
        LaunchedEffect(state.loading, state.listError) {
            if (state.loading && !prevLoading) {
                catOutcome = CatRefreshOutcome.REFRESHING
            } else if (!state.loading && prevLoading) {
                catOutcome = if (state.listError != null) CatRefreshOutcome.FAILURE else CatRefreshOutcome.SUCCESS
            }
            prevLoading = state.loading
        }
        CatPullToRefreshContainer(
            refreshing = state.loading,
            enabled = !state.loading,
            outcome = catOutcome,
            indicatorTopPadding = insets.calculateTopPadding() + 4.dp,
            onRefresh = viewModel::refresh,
            modifier = Modifier.fillMaxSize(),
        ) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().hapticOverscroll(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(
                start = 16.dp,
                end = 16.dp,
                top = insets.calculateTopPadding() + 8.dp,
                bottom = 24.dp,
            ),
        ) {
            item("notice_refresh_status") {
                val status = when {
                    state.loading -> IrisRefreshStatus.Syncing
                    state.listError != null -> IrisRefreshStatus.Notice("通知同步失败，显示上次内容")
                    else -> IrisRefreshStatus.Hidden
                }
                IrisRefreshStatusBar(status, noticeColor = iris.hueRose, topPadding = 0.dp)
            }
            state.subscriptionError?.let { err -> item("sub_err") { NoticeError(err) } }
            if (state.loading) {
                item("loading_bar") {
                    LinearProgressIndicator(Modifier.fillMaxWidth(), color = iris.iris, trackColor = iris.irisTint)
                }
            }
            state.listError?.let { error ->
                item("list_err") {
                    NoticeError(if (state.notices.isEmpty()) error else "$error 当前显示上次读取的通知。")
                }
            }
            if (visible.isNotEmpty()) {
                groups.entries.forEach { (groupLabel, notices) ->
                    item(key = "group:$groupLabel") {
                        Text(
                            text = groupLabel,
                            modifier = Modifier.fillMaxWidth().padding(start = 4.dp, top = 2.dp).semantics { heading() },
                            style = MaterialTheme.typography.titleSmall,
                            color = iris.slate,
                        )
                    }
                    items(notices, key = NoticeListItem::key) { notice ->
                        val anchor = remember(notice.key) { arrayOfNulls<LayoutCoordinates>(1) }
                        Box(
                            Modifier.onGloballyPositioned { anchor[0] = it }.animateItem(
                                fadeInSpec = tween(260),
                                placementSpec = MiuixNavSpecs.listPlacementSpring,
                                fadeOutSpec = tween(220),
                            ),
                        ) {
                            NoticeCard(
                                notice = notice,
                                unread = notice.key !in readKeys,
                                today = today,
                                matchedKeywords = keywordMatchMap[notice.key].orEmpty(),
                                selectedCampus = selectedCampus,
                            ) {
                                readerSource = anchor[0]?.motionBoundsOnScreen()
                                markRead(listOf(notice.key))
                                viewModel.openNotice(notice)
                            }
                        }
                    }
                }
            } else if (!state.loading && state.listError == null) {
                item {
                    Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val filtered = state.query.isNotBlank() || activeFilterCount > 0 || state.category != NoticeCategory.ALL
                        val allHidden = studentOnly && hiddenCount > 0 && available.isEmpty()
                        Text(
                            text = when {
                                state.category == NoticeCategory.COLLEGE && colleges.isEmpty() -> "订阅学院后即可查看学院通知。"
                                unreadOnly && state.query.isBlank() -> "没有未读通知。"
                                allHidden -> "当前没有学生相关通知。"
                                filtered -> "没有与筛选条件匹配的通知。"
                                else -> "暂无通知。"
                            },
                            color = iris.slate,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        if (allHidden || filtered) {
                            LiquidButton(
                                text = if (allHidden) "显示含教工通知" else "清除筛选",
                                onClick = if (allHidden) ::toggleStudentOnly else ::clearFilters,
                                primary = false,
                            )
                        }
                    }
                }
            }
        }
        }
    }

    if (showFilterSheet) {
        CampusNoticeFilterSheet(
            visibleCount = visible.size,
            unreadCount = unreadCount,
            hiddenCount = hiddenCount,
            campusScope = campusScope,
            onCampusScopeChange = { campusScope = it },
            topicFilter = topicFilter,
            onTopicFilterChange = { topicFilter = it },
            timeRange = timeRange,
            onTimeRangeChange = { timeRange = it },
            unreadOnly = unreadOnly,
            onUnreadOnlyChange = { unreadOnly = it },
            studentOnly = studentOnly,
            onToggleStudentOnly = ::toggleStudentOnly,
            onReset = ::clearFilters,
            onDismiss = { showFilterSheet = false },
        )
    }
    if (showColleges) {
        CollegePickerSheet(
            subscribedIds = state.subscribedCollegeIds,
            onDismiss = { showColleges = false },
            onConfirm = { selectedIds ->
                collegeId = collegeId?.takeIf { it in selectedIds }
                viewModel.setSubscribedCollegeIds(selectedIds)
                showColleges = false
            },
        )
    }
    if (showKeywordsSheet) {
        NoticeKeywordSubscriptionSheet(
            subscribedKeywords = state.subscribedKeywords,
            matchCount = keywordMatchMap.size,
            onToggleKeyword = viewModel::toggleSubscribedKeyword,
            onClearAll = {
                keywordHitsOnly = false
                viewModel.setSubscribedKeywords(emptySet())
            },
            onDismiss = { showKeywordsSheet = false },
        )
    }
    if (showDigest) {
        DigestSettingsSheet(state, viewModel::setDigestEnabled, viewModel::previewDigest) { showDigest = false }
    }
    state.detail?.let { detail ->
        NoticeReaderSheet(detail, onDismiss = viewModel::closeNotice, onRetry = { viewModel.openNotice(detail.item) }, source = readerSource)
    }
}

@Composable
private fun NoticeCard(
    notice: NoticeListItem,
    unread: Boolean,
    today: LocalDate,
    matchedKeywords: List<String> = emptyList(),
    selectedCampus: MapCampusId = MapCampusId.KAIYUAN,
    onClick: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val colors = rememberWinterColors()
    val academic = remember(notice.title) { academicNotice.containsMatchIn(notice.title) && notice.isStudentRelevant() }
    val inferredCampus = remember(notice.title, notice.sourceName) {
        CampusDirectory.inferNoticeCampus(notice.title, notice.sourceName)
    }
    val dot by animateColorAsState(
        targetValue = if (unread) iris.iris else Color.Transparent,
        label = "Notice unread dot",
    )
    LiquidGlassCard(
        onClick = onClick,
        shape = noticeShape,
        modifier = Modifier.fillMaxWidth().semantics { stateDescription = if (unread) "未读" else "已读" },
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(9.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    NoticeSourceBadge(notice)
                    matchedKeywords.take(2).forEach { kw ->
                        Text(
                            text = "#$kw",
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(colors.amber.copy(alpha = 0.18f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = colors.amber,
                            maxLines = 1,
                        )
                    }
                    inferredCampus?.let { nCampus ->
                        val tagColor = if (nCampus == selectedCampus) colors.mint else colors.amber
                        Text(
                            text = nCampus.shortLabel,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(tagColor.copy(alpha = 0.16f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = tagColor,
                            maxLines = 1,
                        )
                    }
                    Box(Modifier.weight(1f))
                    Text(
                        text = notice.displayDate(today),
                        style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                        color = iris.slate,
                        maxLines = 1,
                    )
                }
                Text(
                    text = notice.title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = if (unread || academic) FontWeight.Bold else FontWeight.Medium,
                    color = when {
                        academic -> iris.iris
                        unread -> iris.ink
                        else -> iris.slate
                    },
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.size(6.dp).background(dot, CircleShape))
                Icon(Icons.Rounded.ChevronRight, null, tint = iris.grey, modifier = Modifier.size(17.dp))
            }
        }
    }
}

@Composable
private fun NoticeSourceBadge(notice: NoticeListItem) {
    val iris = IrisKeepsake.palette
    val (label, accent) = when (notice.sourceKind) {
        NoticeSourceKind.JWC -> "教务处" to iris.hueBlue
        NoticeSourceKind.SCHOOL -> "官网公告" to iris.hueTeal
        NoticeSourceKind.NEWS -> "校园新闻" to iris.hueApricot
        NoticeSourceKind.COLLEGE ->
            (CollegeCatalog.findById(notice.sourceId)?.shortName ?: notice.sourceName.ifBlank { "学院通知" }) to iris.hueIris
    }
    Text(
        text = label,
        modifier = Modifier.background(lerp(iris.card, accent, 0.16f), CircleShape)
            .border(Dp.Hairline, accent.copy(alpha = 0.32f), CircleShape)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.SemiBold,
        color = lerp(iris.ink, accent, 0.46f),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CollegePickerSheet(subscribedIds: Set<String>, onDismiss: () -> Unit, onConfirm: (Set<String>) -> Unit) {
    val iris = IrisKeepsake.palette
    var draft by rememberSaveable { mutableStateOf(ArrayList(subscribedIds)) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = sheetShape,
        containerColor = iris.ground,
        contentColor = iris.ink,
    ) {
        AmbientGlassBackground(Modifier.fillMaxHeight(0.82f)) {
            Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
                Text("订阅学院", style = MaterialTheme.typography.titleLarge)
                Text(
                    "已选 ${draft.size} 个，最多可订阅 $MAX_NOTICE_COLLEGES 个学院。",
                    Modifier.padding(vertical = 8.dp),
                    color = iris.slate,
                )
                LazyColumn(Modifier.weight(1f)) {
                    items(CollegeCatalog.all, key = { it.id }) { college ->
                        val checked = college.id in draft
                        val enabled = checked || draft.size < MAX_NOTICE_COLLEGES
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 52.dp).toggleable(
                                value = checked,
                                enabled = enabled,
                                role = Role.Checkbox,
                                onValueChange = { select ->
                                    draft = ArrayList(if (select) draft + college.id else draft - college.id)
                                },
                            ),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Checkbox(checked = checked, onCheckedChange = null, enabled = enabled)
                            Text(college.name, color = if (enabled) iris.ink else iris.grey)
                        }
                    }
                }
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                ) {
                    LiquidButton("取消", onClick = onDismiss, primary = false)
                    LiquidButton("确认订阅", onClick = { onConfirm(draft.toSet()) })
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DigestSettingsSheet(
    state: NoticesUiState,
    onEnabledChange: (Boolean) -> Unit,
    onTest: () -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    ModalBottomSheet(onDismissRequest = onDismiss, shape = sheetShape, containerColor = iris.ground, contentColor = iris.ink) {
        Column(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("午报设置", style = MaterialTheme.typography.titleLarge)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("每日 ${state.digestTime} 校园通知午报", Modifier.weight(1f))
                LiquidSwitch(checked = state.digestEnabled, onCheckedChange = onEnabledChange, enabled = !state.testingDigest)
            }
            LiquidButton(
                text = if (state.testingDigest) "正在测试午报…" else "立即测试午报",
                onClick = onTest,
                enabled = !state.savingSubscriptions,
                loading = state.testingDigest,
                primary = false,
            )
            state.digestMessage?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = iris.slate) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NoticeReaderSheet(
    detail: NoticeDetailState,
    onDismiss: () -> Unit,
    onRetry: () -> Unit,
    source: Rect? = null,
) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val result = detail.result
    val body = when (result) {
        is ScrapeResult.TrustedData -> result.data
        is ScrapeResult.StaleCache -> result.cachedData
        else -> null
    }
    val originalUrl = body?.originalUrl.orEmpty().ifBlank { detail.item.url.ifBlank { detail.item.fallbackUrl } }
    var lightbox by remember { mutableStateOf<Pair<String, MotionImage>?>(null) }
    var inAppWebUrl by remember { mutableStateOf<String?>(null) }
    var downloadingUrl by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    MotionBottomPanel(source, onDismiss, covered = lightbox != null || inAppWebUrl != null) { close ->
        AmbientGlassBackground(Modifier.fillMaxSize()) {
            Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    NoticeSourceBadge(detail.item)
                    Text(
                        text = body?.date.orEmpty().ifBlank { detail.item.date },
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = iris.slate,
                    )
                    LiquidCircleButton(onClick = close, contentDescription = "关闭通知正文") {
                        Icon(Icons.Rounded.Close, null, Modifier.align(Alignment.Center).size(19.dp), tint = iris.ink)
                    }
                }
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().hapticOverscroll(),
                    contentPadding = PaddingValues(bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        Text(
                            text = body?.title.orEmpty().ifBlank { detail.item.title },
                            modifier = Modifier.semantics { heading() },
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    if (result == null) {
                        item {
                            LinearProgressIndicator(Modifier.fillMaxWidth(), color = iris.iris, trackColor = iris.irisTint)
                            Text("正在读取正文…", Modifier.padding(top = 8.dp), color = iris.slate)
                        }
                    } else if (body != null) {
                        if (result is ScrapeResult.StaleCache) item { NoticeError("当前显示本地缓存。 ${result.refreshError}") }
                        items(body.paragraphs) { paragraph ->
                            Text(paragraph, style = MaterialTheme.typography.bodyLarge, color = iris.body)
                        }
                        if (body.paragraphs.isEmpty() && body.imageUrls.isNotEmpty()) {
                            item { Text("正文以图片形式发布。", color = iris.slate) }
                        }
                        items(body.imageUrls) { url ->
                            NoticeInlineImageCard(
                                url = url,
                                refererUrl = originalUrl,
                                onZoom = { lightbox = url to it },
                                onOpenInApp = { inAppWebUrl = NoticeParser.toWebVpnUrl(url) },
                                onOpenExternal = { context.openNoticeUrl(url) },
                            )
                        }
                        if (body.attachments.isNotEmpty()) item { Text("附件", style = MaterialTheme.typography.titleMedium) }
                        items(body.attachments) { attachment ->
                            val isBusy = downloadingUrl == attachment.url
                            LiquidButton(
                                text = if (isBusy) "正在下载 ${attachment.name.ifBlank { "附件" }}…" else attachment.name.ifBlank { "下载附件" },
                                onClick = {
                                    if (downloadingUrl != null) return@LiquidButton
                                    downloadingUrl = attachment.url
                                    scope.launch {
                                        val res = downloadNoticeAttachment(
                                            context = context,
                                            rawUrl = attachment.url,
                                            displayName = attachment.name,
                                            refererUrl = originalUrl,
                                        )
                                        downloadingUrl = null
                                        res.onSuccess { (uri, mime, savedName) ->
                                            Toast.makeText(context, "已保存至 Download/科小喵/通知附件/$savedName", Toast.LENGTH_SHORT).show()
                                            runCatching {
                                                val openIntent = Intent(Intent.ACTION_VIEW)
                                                    .setDataAndType(uri, mime)
                                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                                                context.startActivity(openIntent)
                                            }.onFailure {
                                                Toast.makeText(context, "已保存附件，可在文件管理器中打开", Toast.LENGTH_SHORT).show()
                                            }
                                        }.onFailure { err ->
                                            Toast.makeText(context, err.message ?: "附件下载失败，尝试在应用内打开", Toast.LENGTH_SHORT).show()
                                            inAppWebUrl = NoticeParser.toWebVpnUrl(attachment.url)
                                        }
                                    }
                                },
                                loading = isBusy,
                                enabled = downloadingUrl == null,
                                primary = false,
                                trailingIcon = Icons.Outlined.Download,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    } else {
                        item {
                            NoticeError(when (result) {
                                is ScrapeResult.AuthExpired -> result.detail
                                is ScrapeResult.NetworkOrParseError -> result.detail
                                else -> "暂时无法读取正文。"
                            })
                            LiquidButton("重新加载正文", onClick = onRetry, primary = false, modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                }
                if (originalUrl.isNotBlank()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        LiquidButton(
                            text = "应用内阅读原文",
                            onClick = { inAppWebUrl = NoticeParser.toWebVpnUrl(originalUrl) },
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        )
                        LiquidButton(
                            text = "浏览器打开",
                            onClick = { context.openNoticeUrl(originalUrl) },
                            primary = false,
                            trailingIcon = Icons.AutoMirrored.Outlined.OpenInNew,
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        )
                    }
                }
            }
        }
    }
    lightbox?.let { (url, image) ->
        MotionImageViewer(
            image, "通知原图预览",
            onDismiss = { lightbox = null },
            onOpenExternal = { context.openNoticeUrl(url) },
        )
    }
    inAppWebUrl?.let { targetUrl ->
        NoticeWebViewDialog(
            title = body?.title.orEmpty().ifBlank { detail.item.title },
            url = targetUrl,
            onOpenExternal = { context.openNoticeUrl(targetUrl) },
            onDismiss = { inAppWebUrl = null },
        )
    }
}

@Composable
private fun NoticeInlineImageCard(
    url: String,
    refererUrl: String,
    onZoom: (MotionImage) -> Unit,
    onOpenInApp: () -> Unit,
    onOpenExternal: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val imageCoordinates = remember(url) { arrayOfNulls<LayoutCoordinates>(1) }
    var bitmap by remember(url) { mutableStateOf<ImageBitmap?>(null) }
    var loading by remember(url) { mutableStateOf(true) }
    LaunchedEffect(url, refererUrl) {
        loading = true
        bitmap = loadRemoteImageBitmap(url, refererUrl)
        loading = false
    }
    val shape = CouiShape(16.dp, 2.5f)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(iris.card)
            .border(0.75.dp, iris.outline, shape)
            .clickable(enabled = bitmap != null) {
                bitmap?.let { image ->
                    onZoom(MotionImage(image, imageCoordinates[0]?.motionBoundsOnScreen()?.let { fitMotionImage(it, image) }))
                }
            }
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val duration = if (LocalVisualEffectMode.current == VisualEffectMode.LOW_POWER) 0 else 170
        AnimatedContent(
            targetState = loading to bitmap,
            transitionSpec = { fadeIn(tween(duration)) togetherWith fadeOut(tween(duration / 2)) },
            label = "通知图片加载",
        ) { (busy, image) ->
            when {
                busy -> {
                    IrisLoadingState("正在读取通知图片…", Modifier.heightIn(min = 120.dp))
                }
                image != null -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Image(
                        bitmap = image,
                        contentDescription = "通知图片，点击全屏缩放查看",
                        modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp, max = 360.dp)
                            .onGloballyPositioned { imageCoordinates[0] = it }.clip(CouiShape(12.dp, 2.5f)),
                        contentScale = ContentScale.Fit,
                    )
                    Text("点击图片可全屏双指缩放 / 双击放大", style = MaterialTheme.typography.labelSmall, color = iris.grey)
                }
                else -> {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiquidButton(
                            text = "应用内查看图片",
                            onClick = onOpenInApp,
                            primary = false,
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        )
                        LiquidButton(
                            text = "浏览器打开",
                            onClick = onOpenExternal,
                            primary = false,
                            trailingIcon = Icons.AutoMirrored.Outlined.OpenInNew,
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        )
                    }
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun NoticeWebViewDialog(
    title: String,
    url: String,
    onOpenExternal: () -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    val context = LocalContext.current
    var progress by remember(url) { mutableIntStateOf(0) }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(iris.ground),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 16.dp, end = 16.dp, top = 42.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = title.ifBlank { "通知原文" },
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                LiquidButton(
                    text = "浏览器",
                    onClick = onOpenExternal,
                    primary = false,
                    height = 34.dp,
                    contentPadding = PaddingValues(horizontal = 10.dp),
                )
                LiquidCircleButton(onClick = onDismiss, size = 36.dp, contentDescription = "关闭原文阅读器") {
                    Icon(Icons.Rounded.Close, null, Modifier.align(Alignment.Center).size(18.dp), tint = iris.ink)
                }
            }
            if (progress in 1..99) {
                LinearProgressIndicator(
                    progress = { progress / 100f },
                    modifier = Modifier.fillMaxWidth(),
                    color = iris.iris,
                    trackColor = iris.chip,
                )
            }
            AndroidView(
                modifier = Modifier.fillMaxWidth().weight(1f),
                factory = { viewCtx ->
                    WebView(viewCtx).apply {
                        CookieManager.getInstance().setAcceptCookie(true)
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                        settings.apply {
                            javaScriptEnabled = true
                            domStorageEnabled = true
                            builtInZoomControls = true
                            displayZoomControls = false
                            useWideViewPort = true
                            loadWithOverviewMode = true
                            allowFileAccess = false
                            allowContentAccess = false
                            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                progress = newProgress
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                val target = request.url
                                val host = target.host.orEmpty().lowercase()
                                val isCampus = host == "haust.edu.cn" || host.endsWith(".haust.edu.cn")
                                if (!isCampus && (target.scheme == "https" || target.scheme == "http")) {
                                    context.openNoticeUrl(target.toString())
                                    return true
                                }
                                return false
                            }
                        }
                        loadUrl(url)
                    }
                },
                onRelease = { wv -> wv.stopLoading(); wv.destroy() },
            )
        }
    }
}

private suspend fun loadRemoteImageBitmap(rawUrl: String, refererUrl: String = ""): ImageBitmap? = withContext(Dispatchers.IO) {
    val safe = rawUrl.trim()
    if (!safe.startsWith("https://") && !safe.startsWith("http://")) return@withContext null
    val webVpn = NoticeParser.toWebVpnUrl(safe)
    val candidates = listOf(safe, webVpn).distinct()
    val cookieManager = runCatching { CookieManager.getInstance() }.getOrNull()

    for (candidate in candidates) {
        val loaded = runCatching {
            val conn = (URL(candidate).openConnection() as HttpURLConnection).apply {
                connectTimeout = 8_000
                readTimeout = 10_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36")
                setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
                val cookie = cookieManager?.getCookie(candidate).orEmpty()
                if (cookie.isNotBlank()) setRequestProperty("Cookie", cookie)
                val ref = if (refererUrl.isNotBlank()) {
                    if (candidate == webVpn && webVpn != safe) NoticeParser.toWebVpnUrl(refererUrl) else refererUrl
                } else ""
                if (ref.isNotBlank()) setRequestProperty("Referer", ref)
            }
            try {
                if (conn.responseCode !in 200..299) return@runCatching null
                val contentType = conn.contentType.orEmpty().lowercase()
                if (contentType.contains("text/html") || contentType.contains("application/xhtml")) {
                    return@runCatching null
                }
                conn.inputStream.use { stream ->
                    val bytes = stream.readBytes()
                    if (bytes.isEmpty() || bytes.size > 12 * 1024 * 1024) return@runCatching null
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                }
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
        if (loaded != null) return@withContext loaded
    }
    null
}

@Composable
private fun NoticeError(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
}

private fun NoticeListItem.dateGroup(today: LocalDate): String = when {
    date == today.toString() -> "今天"
    date >= today.minusDays(7).toString() && date < today.toString() -> "近 7 天"
    else -> "更早"
}

private fun NoticeListItem.displayDate(today: LocalDate): String = when (date) {
    today.toString() -> "今天"
    today.minusDays(1).toString() -> "昨天"
    else -> if (date.startsWith("${today.year}-")) date.drop(5).replace('-', '/') else date
}

private val explicitStudent = Regex(
    "学生评教|全体学生|各位同学|同学们|在校生|学生选课|学生宿舍|校园招聘|双选会|(?:本科生|研究生|硕士生|博士生)(?!导师)",
)
private val academicNotice = Regex(
    "选课|退课|补选|重修|补考|缓考|期末|期中|考试|考场|成绩|绩点|学分|学籍|四六级|cet|普通话|体测|" +
        "转专业|辅修|毕业|答辩|学位|保研|推免|考研|调课|停课|补课|校历|评教|奖学金|助学金|学业|教学安排",
    RegexOption.IGNORE_CASE,
)
private val generalStudent = Regex(
    "学生|同学|本科|研究生|放假|开学|返校|迎新|军训|教材|导师双选|实习|就业|宣讲会|励志|助学贷款|勤工助学|" +
        "资助|评优|宿舍|公寓|澡堂|食堂|图书馆|自习|一卡通|校园卡|医保|体检|竞赛|大创|创新创业|挑战杯|蓝桥杯|" +
        "社团|志愿|团委|学生会|讲座|报告会|开放预约|检修|停水|停电|断网|校园网",
)
private val administrativeNotice = Regex(
    "招标|中标|评标|废标|流标|竞争性磋商|竞争性谈判|询价公告|询价采购|单一来源|政府采购|采购公告|采购项目|" +
        "比选公告|竞价公告|成交公告|维修改造工程|工程施工|工程监理|公务用车|资产清查|国有资产|固定资产|报废资产|" +
        "财务报销|预算申报|人事招聘|岗位招聘|公开招聘(?:专任)?(?:教师|辅导员|工作人员|博士)|人才引进",
)
private val facultyNotice = Regex(
    "教职工|教工|职称|岗位聘任|岗聘|聘期考核|年度考核|绩效工资|薪酬|工资调整|公积金|人事处|人事代理|高层次人才|" +
        "博士后|辅导员选聘|班主任考核|青年教师|专任教师|骨干教师|新进教师|教学名师|教师发展|师德师风|教师教学竞赛|" +
        "教师技能|教师培训|教代会|工会|女职工|离退休|老干部|干部任免|干部考察|任前公示|处级干部|科级干部|" +
        "民主生活会|党政联席|巡察|巡视|国家自然科学基金|国家社科基金|科研项目申报|横向课题|科研奖励|教学成果奖|" +
        "教改项目|一流课程申报|硕导遴选|博导遴选|导师遴选",
)
private val softAdministrative = Regex(
    "教师|师资|教授|人事|采购|竞价|课题申报|基金申报|教学团队|教研室|科技处|财务处|评审.*公示|监考教师",
)

private fun NoticeListItem.isStudentRelevant(): Boolean = when {
    explicitStudent.containsMatchIn(title) -> true
    administrativeNotice.containsMatchIn(title) || facultyNotice.containsMatchIn(title) -> false
    academicNotice.containsMatchIn(title) || generalStudent.containsMatchIn(title) -> true
    else -> !softAdministrative.containsMatchIn(title)
}

private fun Context.openNoticeUrl(url: String) {
    val uri = Uri.parse(url)
    if (uri.scheme?.lowercase() !in setOf("http", "https") || uri.host.isNullOrBlank()) {
        Toast.makeText(this, "此链接无法打开。", Toast.LENGTH_SHORT).show()
        return
    }
    try {
        startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "未找到可打开链接的浏览器。", Toast.LENGTH_SHORT).show()
    } catch (_: SecurityException) {
        Toast.makeText(this, "此链接无法打开。", Toast.LENGTH_SHORT).show()
    }
}

private suspend fun downloadNoticeAttachment(
    context: Context,
    rawUrl: String,
    displayName: String,
    refererUrl: String,
): Result<Triple<Uri, String, String>> = withContext(Dispatchers.IO) {
    runCatching {
        val normalizedDirect = rawUrl.trim().let {
            if (it.startsWith("http://") && Uri.parse(it).host?.endsWith(".haust.edu.cn", ignoreCase = true) == true) {
                "https://" + it.removePrefix("http://")
            } else it
        }
        val vpnCandidate = NoticeParser.toWebVpnUrl(normalizedDirect)
        val candidates = listOf(normalizedDirect, vpnCandidate).filter { it.startsWith("https://") }.distinct()
        if (candidates.isEmpty()) error("附件地址无效")

        var lastError = "附件下载失败"
        for (candidate in candidates) {
            val conn = (java.net.URL(candidate).openConnection() as java.net.HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 25_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", SchoolHttpClient.USER_AGENT)
                val host = Uri.parse(candidate).host.orEmpty().lowercase()
                if (host == "haust.edu.cn" || host.endsWith(".haust.edu.cn")) {
                    val cookie = runCatching { CookieManager.getInstance().getCookie(candidate) }.getOrNull().orEmpty()
                    if (cookie.isNotBlank()) setRequestProperty("Cookie", cookie)
                }
                val ref = if (refererUrl.isNotBlank()) {
                    if (host.contains("-s.haust.edu.cn")) NoticeParser.toWebVpnUrl(refererUrl) else refererUrl
                } else ""
                if (ref.isNotBlank()) setRequestProperty("Referer", ref)
            }
            try {
                if (conn.responseCode !in 200..299) {
                    lastError = "下载失败（HTTP ${conn.responseCode}）"
                    continue
                }
                val contentType = conn.contentType.orEmpty().substringBefore(';').trim().lowercase()
                if (contentType == "text/html" || contentType == "application/xhtml+xml") {
                    lastError = "需要登录校园 WebVPN 后再下载此附件"
                    continue
                }
                val safeName = displayName.trim()
                    .replace(Regex("""[\\/:*?"<>|]"""), "_")
                    .take(100)
                    .ifBlank { Uri.parse(candidate).lastPathSegment?.take(80).orEmpty().ifBlank { "通知附件_${System.currentTimeMillis()}" } }
                val ext = safeName.substringAfterLast('.', "").lowercase()
                val mime = contentType.takeIf { it.isNotBlank() && it != "application/octet-stream" }
                    ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                    ?: "application/octet-stream"

                val savedUri: Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                        put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/科小喵/通知附件")
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val resolver = context.contentResolver
                    val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: error("无法创建下载文件")
                    try {
                        resolver.openOutputStream(itemUri)?.use { out ->
                            conn.inputStream.use { input ->
                                val buf = ByteArray(16 * 1024)
                                var total = 0L
                                while (true) {
                                    val n = input.read(buf)
                                    if (n <= 0) break
                                    total += n
                                    if (total > 60L * 1024L * 1024L) error("附件体积超过 60 MB 限制")
                                    out.write(buf, 0, n)
                                }
                            }
                        } ?: error("无法写入下载文件")
                        values.clear()
                        values.put(MediaStore.Downloads.IS_PENDING, 0)
                        resolver.update(itemUri, values, null, null)
                        itemUri
                    } catch (t: Throwable) {
                        runCatching { resolver.delete(itemUri, null, null) }
                        throw t
                    }
                } else {
                    @Suppress("DEPRECATION")
                    val dir = java.io.File(
                        context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.cacheDir,
                        "科小喵/通知附件",
                    ).apply { mkdirs() }
                    val file = java.io.File(dir, safeName)
                    java.io.FileOutputStream(file).use { out ->
                        conn.inputStream.use { input -> input.copyTo(out) }
                    }
                    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                }
                return@runCatching Triple(savedUri, mime, safeName)
            } finally {
                conn.disconnect()
            }
        }
        error(lastError)
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun CampusNoticeFilterSheet(
    visibleCount: Int,
    unreadCount: Int,
    hiddenCount: Int,
    campusScope: NoticeCampusScope,
    onCampusScopeChange: (NoticeCampusScope) -> Unit,
    topicFilter: NoticeTopicFilter,
    onTopicFilterChange: (NoticeTopicFilter) -> Unit,
    timeRange: NoticeTimeRange,
    onTimeRangeChange: (NoticeTimeRange) -> Unit,
    unreadOnly: Boolean,
    onUnreadOnlyChange: (Boolean) -> Unit,
    studentOnly: Boolean,
    onToggleStudentOnly: () -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    MotionBottomPanel(source = null, onDismiss = onDismiss, fraction = 0.84f) { close ->
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "筛选校园信息",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = iris.ink,
                )
                Text(
                    text = "当前命中 $visibleCount 条",
                    style = MaterialTheme.typography.labelMedium,
                    color = iris.grey,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("校区范围", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NoticeCampusScope.entries.forEach { scope ->
                        WinterFilterPill(
                            label = scope.label,
                            selected = campusScope == scope,
                            onClick = { onCampusScopeChange(scope) },
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("信息主题", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NoticeTopicFilter.entries.forEach { topic ->
                        WinterFilterPill(
                            label = topic.label,
                            selected = topicFilter == topic,
                            onClick = { onTopicFilterChange(topic) },
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("发布时间", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NoticeTimeRange.entries.forEach { range ->
                        WinterFilterPill(
                            label = range.label,
                            selected = timeRange == range,
                            onClick = { onTimeRangeChange(range) },
                        )
                    }
                }
            }

            WinterPanel {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Switch) { onUnreadOnlyChange(!unreadOnly) }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("仅看未读消息（$unreadCount 条）", style = MaterialTheme.typography.bodyMedium, color = iris.ink)
                    Switch(checked = unreadOnly, onCheckedChange = onUnreadOnlyChange)
                }
                IosDivider(startIndent = 14.dp, endIndent = 0.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Switch) { onToggleStudentOnly() }
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("仅看学生相关公告", style = MaterialTheme.typography.bodyMedium, color = iris.ink)
                        if (hiddenCount > 0) {
                            Text("开启可自动屏蔽 $hiddenCount 条纯教工/招标类公告", style = MaterialTheme.typography.labelSmall, color = iris.grey)
                        }
                    }
                    Switch(checked = studentOnly, onCheckedChange = { onToggleStudentOnly() })
                }
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LiquidButton(
                    text = "重置筛选",
                    onClick = onReset,
                    primary = false,
                    modifier = Modifier.weight(1f),
                )
                LiquidButton(
                    text = "查看 $visibleCount 条结果",
                    onClick = close,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun NoticeKeywordSubscriptionSheet(
    subscribedKeywords: Set<String>,
    matchCount: Int,
    onToggleKeyword: (String) -> Unit,
    onClearAll: () -> Unit,
    onDismiss: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    var input by rememberSaveable { mutableStateOf("") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = iris.ground,
        contentColor = iris.ink,
        shape = sheetShape,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = "公告关键词订阅",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                    )
                    Text(
                        text = "已订阅 ${subscribedKeywords.size}/${NoticeKeywordMatcher.MAX_KEYWORDS} 项 · 当前命中 $matchCount 条",
                        style = MaterialTheme.typography.labelSmall,
                        color = iris.grey,
                    )
                }
                if (subscribedKeywords.isNotEmpty()) {
                    Text(
                        text = "清空",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = iris.hueRose,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = onClearAll)
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }

            Text(
                text = "命中的校园通知会在列表高亮标签并支持一键筛选；刷新发现新命中通知或每日午报时优先本地提醒。",
                style = MaterialTheme.typography.bodySmall,
                color = iris.grey,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.weight(1f)) {
                    WinterSearchBar(
                        query = input,
                        onQueryChange = { input = it.take(16) },
                        placeholder = "输入自定义关键词，如「选课」「资助」",
                    )
                }
                LiquidButton(
                    text = "添加",
                    onClick = {
                        val normalized = NoticeKeywordMatcher.normalizeKeyword(input)
                        if (normalized.isNotBlank() && normalized !in subscribedKeywords &&
                            subscribedKeywords.size < NoticeKeywordMatcher.MAX_KEYWORDS
                        ) {
                            onToggleKeyword(normalized)
                            input = ""
                        }
                    },
                    enabled = input.trim().isNotBlank() && subscribedKeywords.size < NoticeKeywordMatcher.MAX_KEYWORDS,
                    height = 42.dp,
                )
            }

            if (subscribedKeywords.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("已订阅关键词（点击移除）", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        subscribedKeywords.sorted().forEach { kw ->
                            WinterFilterPill(
                                label = "#$kw ×",
                                selected = true,
                                onClick = { onToggleKeyword(kw) },
                            )
                        }
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("高频推荐标签", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = iris.ink)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NoticeKeywordMatcher.RECOMMENDED_KEYWORDS.forEach { kw ->
                        val active = kw in subscribedKeywords
                        WinterFilterPill(
                            label = if (active) "✓ $kw" else "+ $kw",
                            selected = active,
                            onClick = { onToggleKeyword(kw) },
                        )
                    }
                }
            }

            LiquidButton(
                text = "完成",
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
