package cn.edu.haust.campusassistant.feature.home

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.EventNote
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Checklist
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.EvStation
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.LocalLaundryService
import androidx.compose.material.icons.rounded.MeetingRoom
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PersonSearch
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.RateReview
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisFocusWashCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.rememberOpticalBackdrop
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.ChaoxingSummary
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.campusassistant.feature.academics.ExamOccurrence
import cn.edu.haust.campusassistant.feature.main.DataStatus
import cn.edu.haust.campusassistant.feature.schedule.cleanCourseName
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.ScheduledLiveSlot
import com.kyant.backdrop.backdrops.layerBackdrop
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray

internal enum class HomeModule(val title: String, val icon: ImageVector, val color: Color, val key: String) {
    FOCUS("下节课程", Icons.Rounded.Schedule, Color(0xFF5856D6), "focus"),
    CHAOXING("学习通待办", Icons.Rounded.School, Color(0xFFFF3B30), "chaoxing"),
    EXAM("考试倒计时", Icons.AutoMirrored.Rounded.EventNote, Color(0xFFFF2D55), "exam"),
    NOTICES("校园通知", Icons.Rounded.Notifications, Color(0xFF007AFF), "notices"),
    SCHEDULE("今日课表", Icons.Rounded.CalendarMonth, Color(0xFF00B894), "schedule"),
    POWER("宿舍电费", Icons.Rounded.Bolt, Color(0xFF00B894), "power"),
    CHARGERS("校园充电桩", Icons.Rounded.EvStation, Color(0xFF10B981), "chargers"),
    CARD("校园卡余额", Icons.Rounded.CreditCard, Color(0xFFFF9500), "card"),
    CLASSROOMS("空闲教室", Icons.Rounded.MeetingRoom, Color(0xFF3B82F6), "classrooms"),
    FOOD("今天吃什么", Icons.Rounded.Restaurant, Color(0xFFF59E0B), "food"),
    FITNESS("体质测试", Icons.Rounded.FitnessCenter, Color(0xFFAF52DE), "fitness"),
    PARCELS("顺路取件码", Icons.Rounded.QrCode2, Color(0xFF0EA5E9), "parcels"),
    UJING("U净洗衣", Icons.Rounded.LocalLaundryService, Color(0xFF06B6D4), "ujing"),
    MENTORS("导师查询", Icons.Rounded.PersonSearch, Color(0xFF6366F1), "mentors"),
    GRADES("成绩与绩点", Icons.Rounded.WorkspacePremium, Color(0xFF7C3AED), "grades"),
    ELECTIVES("选课中心", Icons.Rounded.Checklist, Color(0xFF2563EB), "electives"),
    EVALUATION("终结性评教", Icons.Rounded.RateReview, Color(0xFF9333EA), "evaluation"),
    HEKEHUI("河科汇", Icons.Rounded.AutoStories, Color(0xFFEC4899), "hekehui"),
    GUIDE("生存指北", Icons.AutoMirrored.Rounded.MenuBook, Color(0xFF14B8A6), "guide"),
    ASSISTANT("科小喵助手", Icons.Rounded.AutoAwesome, Color(0xFF8B5CF6), "assistant"),
    STUDY_FOCUS("自习专注", Icons.Rounded.Timer, Color(0xFF6366F1), "study_focus"),
}

private val defaultPinned = listOf(
    HomeModule.FOCUS, HomeModule.EXAM, HomeModule.NOTICES,
    HomeModule.SCHEDULE, HomeModule.POWER, HomeModule.CHARGERS, HomeModule.CARD,
    HomeModule.CHAOXING, HomeModule.FOOD,
)
private val fullWidthModules = setOf(
    HomeModule.FOCUS, HomeModule.EXAM, HomeModule.NOTICES, HomeModule.SCHEDULE, HomeModule.POWER,
)
private const val pinnedKey = "haust.ui.homePinnedCards.v2"

@Immutable
internal data class HomeCardData(
    val onOpen: () -> Unit,
    val primary: String,
    val secondary: String = "",
    val accessory: String = "",
)

@Composable
internal fun HomeDrawerContent(
    data: CampusSnapshot,
    chaoxingSummary: ChaoxingSummary,
    chargerSnapshot: ChargerSnapshot,
    today: LocalDate,
    now: Long,
    week: Int?,
    signedIn: Boolean,
    busy: Boolean,
    refreshing: Boolean,
    canRefresh: Boolean,
    todayClasses: List<cn.edu.haust.scraper.eams.CourseItem>,
    nextSlot: ScheduledLiveSlot?,
    nextExam: ExamOccurrence?,
    powerTab: HomePowerTab,
    onPowerTabChange: (HomePowerTab) -> Unit,
    bottomPadding: Dp,
    onCloseSheet: () -> Unit,
    onRefresh: () -> Unit,
    onLogin: () -> Unit,
    onOpenSchedule: () -> Unit,
    onOpenExams: () -> Unit,
    onOpenFitness: () -> Unit,
    onOpenFood: () -> Unit,
    onOpenParcels: () -> Unit,
    onOpenUjing: () -> Unit,
    onOpenMentors: () -> Unit = {},
    onOpenAssistant: () -> Unit,
    onOpenNotices: () -> Unit,
    onOpenElectricity: () -> Unit,
    onOpenClassrooms: () -> Unit,
    onOpenClassroomsForBuilding: (campus: String, building: String) -> Unit = { _, _ -> onOpenClassrooms() },
    onOpenChargers: () -> Unit,
    onOpenChaoxing: () -> Unit,
    onOpenGrades: () -> Unit = onOpenExams,
    onOpenElectives: () -> Unit = {},
    onOpenEvaluation: () -> Unit = {},
    onOpenHekehui: () -> Unit = {},
    onOpenGuide: () -> Unit = {},
    onOpenFocus: () -> Unit = {},
    onOpenQuickCode: () -> Unit = onOpenParcels,
    campusShortLabel: String = "开元",
    loadSchoolServices: Boolean = false,
) {

    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    val scope = rememberCoroutineScope()
    val preferences = remember(context) { context.getSharedPreferences("home_drawer", Context.MODE_PRIVATE) }
    var pinned by remember(preferences) {
        mutableStateOf(runCatching {
            val saved = preferences.getString(pinnedKey, null) ?: return@runCatching defaultPinned
            val array = JSONArray(saved)
            List(array.length()) { index ->
                HomeModule.entries.firstOrNull { it.key == array.optString(index) }
            }.filterNotNull().distinct()
        }.getOrDefault(defaultPinned))
    }
    val haptic = LocalHapticFeedback.current
    val largeText = LocalDensity.current.fontScale >= 1.2f
    val heroPinned = remember(pinned) { pinned.filter { it in fullWidthModules } }
    val bentoRows = remember(pinned, largeText) {
        pinned.filterNot { it in fullWidthModules }.chunked(if (largeText) 1 else 2)
    }
    val toolColumns = if (largeText) 3 else 4
    val toolGroups = remember {
        listOf(
            "学业教务" to listOf(
                HomeModule.SCHEDULE,
                HomeModule.EXAM,
                HomeModule.GRADES,
                HomeModule.CLASSROOMS,
                HomeModule.ELECTIVES,
                HomeModule.EVALUATION,
                HomeModule.STUDY_FOCUS,
            ),
            "校园生活" to listOf(
                HomeModule.POWER,
                HomeModule.CARD,
                HomeModule.PARCELS,
                HomeModule.FOOD,
                HomeModule.UJING,
                HomeModule.FITNESS,
            ),
            "资讯与助手" to listOf(
                HomeModule.NOTICES,
                HomeModule.MENTORS,
                HomeModule.GUIDE,
                HomeModule.ASSISTANT,
            ),
        )
    }
    fun savePinned(next: List<HomeModule>) {
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        preferences.edit().putString(pinnedKey, JSONArray(next.map { it.key }).toString()).apply()
        pinned = next
    }

    var savedDrawerPage by rememberSaveable { mutableIntStateOf(0) }
    val pager = rememberPagerState(initialPage = savedDrawerPage) { 2 }
    LaunchedEffect(pager.currentPage) { savedDrawerPage = pager.currentPage }
    var customModule by remember { mutableStateOf<HomeModule?>(null) }
    var foodIndex by rememberSaveable { mutableStateOf<Int?>(null) }
    var openCard by rememberSaveable(data.username) { mutableStateOf(false) }
    var cardSource by remember { mutableStateOf<Rect?>(null) }
    val cardCoordinates = remember { arrayOfNulls<LayoutCoordinates>(1) }
    var openPower by rememberSaveable { mutableStateOf(false) }
    val school = rememberHomeSchoolData(
        username = data.username,
        enabled = loadSchoolServices,
        loadCard = HomeModule.CARD in pinned || openCard,
    )
    val parcels = homeParcels()
    val recentNotices = homeRecentNotices()
    val food = foodIndex?.let(homeFoodChoices::get)
    val chargersAvailable = chargerSnapshot.syncedAt != null || chargerSnapshot.totalPorts > 0
    val chargerRatio = if (chargerSnapshot.totalPorts > 0) chargerSnapshot.freePorts.toFloat() / chargerSnapshot.totalPorts else null
    val cardData = mapOf(
        HomeModule.FOCUS to HomeCardData(onOpenSchedule, nextSlot?.let { cleanCourseName(it.name) } ?: "当前无即将开始的课程", nextSlot?.room.orEmpty()),
        HomeModule.CHAOXING to HomeCardData(
            onOpenChaoxing,
            if (chaoxingSummary.loggedIn) "${chaoxingSummary.todoCount} 项" else "连接学习通",
            when {
                !chaoxingSummary.loggedIn -> "同步作业与考试待办"
                chaoxingSummary.examSafeMode -> "考试保护中"
                chaoxingSummary.todoCount == 0 -> "当前待办已全部清零"
                else -> listOfNotNull(chaoxingSummary.nextCourse, chaoxingSummary.nextTitle).joinToString(" · ")
            },
            if (chaoxingSummary.urgentCount > 0 && !chaoxingSummary.examSafeMode) "${chaoxingSummary.urgentCount} 项紧急" else "",
        ),
        HomeModule.EXAM to HomeCardData(onOpenExams, nextExam?.exam?.courseName ?: when {
            !signedIn -> "登录后查看考试安排"
            !data.exams.hasSnapshot -> "考试安排待同步"
            else -> "暂无待考科目"
        },
            nextExam?.context.orEmpty(), nextExam?.countdown(now).orEmpty()),
        HomeModule.NOTICES to HomeCardData(onOpenNotices, "教务与学院通知", "查看最新校园公告"),
        HomeModule.SCHEDULE to HomeCardData(onOpenSchedule, if (todayClasses.isNotEmpty()) "今日 ${todayClasses.size} 段课" else "完整周课表"),
        HomeModule.POWER to HomeCardData({ openPower = true }, school.power(powerTab).headline, "空调电 · 照明电"),
        HomeModule.CHARGERS to HomeCardData(
            onOpenChargers,
            if (chargersAvailable) "${chargerSnapshot.freePorts} 空闲 / ${chargerSnapshot.totalStations} 站" else "查看车棚空位",
            if (chargerSnapshot.stale) "上次同步 · ${chargerSnapshot.totalPorts} 个充电口"
            else if (chargersAvailable) "${chargerSnapshot.chargingPorts} 个使用中 · 共 ${chargerSnapshot.totalPorts} 个充电口"
            else chargerSnapshot.error ?: "按站点查看剩余插口",
        ),
        HomeModule.CARD to HomeCardData(
            {
                if (signedIn) {
                    cardSource = cardCoordinates[0]?.motionBoundsOnScreen()
                    openCard = true
                } else onLogin()
            },
            school.card.headline,
            school.card.detail,
        ),
        HomeModule.CLASSROOMS to HomeCardData(onOpenClassrooms, "查找空闲教室", "按教学楼和节次筛选"),
        HomeModule.FOOD to HomeCardData(onOpenFood, food?.first ?: "食堂幸运转盘", food?.second ?: "从校内和周边餐点中随机抽取"),
        HomeModule.FITNESS to HomeCardData(onOpenFitness, school.fitness ?: "体测成绩未同步", "官方成绩 · 分数估算 · 校园跑"),
        HomeModule.PARCELS to HomeCardData(onOpenParcels, "${parcels.count} 件待取", parcels.stations.ifBlank { "复制物流短信，提取取件码" }),
        HomeModule.UJING to HomeCardData(onOpenUjing, "支付宝 · U净洗衣", "查看附近洗衣设备及使用状态"),
        HomeModule.MENTORS to HomeCardData(onOpenMentors, "1181 位师资", "离线秒搜博导硕导与研究方向", "21 学院"),
        HomeModule.GRADES to HomeCardData(onOpenGrades, if (data.grades.items.isNotEmpty()) "${data.grades.items.size} 门成绩" else "成绩与绩点", "河科大 ×1.2 · 期末推算 · 公选核查", "GPA"),
        HomeModule.ELECTIVES to HomeCardData(onOpenElectives, "教务直连选课", "130 门线上公选 · 冲突检测", "零落盘"),
        HomeModule.EVALUATION to HomeCardData(onOpenEvaluation, "合规评教助手", "梯度配额校验 · 手动确认提交", "零落盘"),
        HomeModule.HEKEHUI to HomeCardData(onOpenHekehui, "300+ 复习资料", "历年真题 · 考前自动置顶", "资料库"),
        HomeModule.GUIDE to HomeCardData(onOpenGuide, "河科大生存指北", "校园网 · 选课 · 体测攻略", "指南"),
        HomeModule.STUDY_FOCUS to HomeCardData(onOpenFocus, "番茄专注", "合成白噪音 · 勿扰联动 · 学习足迹", "专注"),
        HomeModule.ASSISTANT to HomeCardData(onOpenAssistant, "离线问答 · AI",
            if (signedIn) "${todayClasses.size} 段今日课 · 自配模型"
            else "免 Key 校内问答 · 学期报告", "AI"),
    )

    val backdrop = rememberOpticalBackdrop()
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier.matchParentSize()
                .then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)
                .background(Brush.verticalGradient(listOf(iris.groundTop, iris.ground))),
        )
        CompositionLocalProvider(LocalLiquidBackdrop provides backdrop) {
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 6.dp), contentAlignment = Alignment.Center) {
                    HomeDropletSwitcher(pager.currentPage, pager.currentPage + pager.currentPageOffsetFraction) { page ->
                        scope.launch { pager.animateScrollToPage(page) }
                    }
                }
                Box(Modifier.fillMaxWidth().weight(1f)) {
                    HorizontalPager(
                        state = pager,
                        modifier = Modifier.fillMaxSize(),
                        verticalAlignment = Alignment.Top,
                    ) { page ->
                        LazyColumn(
                            Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(IrisDimens.SidePadding, 8.dp, IrisDimens.SidePadding, bottomPadding + 16.dp),
                            verticalArrangement = Arrangement.spacedBy(IrisDimens.CardGap),
                        ) {
                        item(key = "header", contentType = "header") {
                            if (page == 0) {
                                HomeDrawerHeader(today, week, canRefresh, onCloseSheet, onRefresh)
                            } else {
                                HomeDrawerHeader(
                                    today, week, canRefresh, onCloseSheet, onRefresh,
                                    title = "校园工具箱", eyebrow = "长按图标可添加到「常用」",
                                )
                            }
                        }
                        if (page == 0) {
                            if (signedIn || busy || refreshing || data.courses.trust != null || HomeModule.FOCUS !in pinned) {
                                item(key = "status", contentType = "status") {
                                    DataStatus(data.courses, signedIn, busy || refreshing, onLogin, onRefresh)
                                }
                            }
                            if (pinned.isEmpty()) {
                                item(key = "empty", contentType = "empty") {
                                    IrisCard(Modifier.fillMaxWidth(), onClick = { scope.launch { pager.animateScrollToPage(1) } }) {
                                        Text("常用卡片为空 · 去工具页添加", Modifier.padding(16.dp))
                                    }
                                }
                            }
                            items(heroPinned, key = { it.key }, contentType = { it }) { module ->
                                val entry = cardData.getValue(module)
                                val open = if (module == HomeModule.POWER) onOpenElectricity else entry.onOpen
                                val anchor = if (module == HomeModule.CARD) Modifier.onGloballyPositioned { cardCoordinates[0] = it } else Modifier
                                val gestures = anchor.homeModuleGesture(open, "移到工具") { customModule = module }
                                when (module) {
                                    HomeModule.FOCUS -> if (nextSlot != null) {
                                        IrisNextClassFocusCard(nextSlot, now, today, gestures)
                                    } else {
                                        IrisIdleFocusCard(signedIn, data.courses.hasSnapshot, todayClasses.size, onLogin, onOpenSchedule, gestures)
                                    }
                                    HomeModule.NOTICES -> HomeNoticesPreviewCard(recentNotices, onOpenNotices, gestures)
                                    HomeModule.POWER -> HomePowerCard(powerTab, school.power(powerTab), onPowerTabChange, gestures)
                                    HomeModule.SCHEDULE -> HomeScheduleCard(todayClasses, today, week, data, gestures)
                                    else -> HomeInfoCard(module, entry, gestures)
                                }
                            }
                            if (bentoRows.isNotEmpty()) {
                                item(key = "bento_header", contentType = "bento_header") {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "常用服务",
                                            style = MaterialTheme.typography.titleSmall.copy(letterSpacing = (-0.1).sp),
                                            fontWeight = FontWeight.SemiBold,
                                            color = iris.ink,
                                        )
                                        Text(
                                            text = "长按自定义 · 左滑看工具",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.Medium,
                                            color = iris.grey,
                                            modifier = Modifier.combinedClickable(
                                                onClick = { scope.launch { pager.animateScrollToPage(1) } },
                                            ),
                                        )
                                    }
                                }
                                items(bentoRows, key = { "pair-" + it.first().key }, contentType = { "pair" }) { row ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Max),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        row.forEach { module ->
                                            val entry = cardData.getValue(module)
                                            val anchor = if (module == HomeModule.CARD) Modifier.onGloballyPositioned { cardCoordinates[0] = it } else Modifier
                                            val gestures = anchor
                                                .weight(1f)
                                                .fillMaxHeight()
                                                .homeModuleGesture(entry.onOpen, "移到工具") { customModule = module }
                                            val quickBldgs = if (module == HomeModule.CLASSROOMS) {
                                                if (campusShortLabel == "西苑") listOf("西苑1号楼", "西苑2号楼")
                                                else listOf("公教1", "公教2", "工科1")
                                            } else emptyList()
                                            HomeBentoTileCard(
                                                module = module,
                                                entry = entry,
                                                modifier = gestures,
                                                chargerRatio = if (module == HomeModule.CHARGERS) chargerRatio else null,
                                                quickBuildings = quickBldgs,
                                                onQuickBuilding = if (module == HomeModule.CLASSROOMS) { b ->
                                                    onOpenClassroomsForBuilding("${campusShortLabel}校区", b)
                                                } else null,
                                                actionLabel = when (module) {
                                                    HomeModule.FOOD -> "换一家"
                                                    HomeModule.PARCELS -> "快码"
                                                    else -> null
                                                },
                                                onAction = when (module) {
                                                    HomeModule.FOOD -> {
                                                        {
                                                            val alternatives = homeFoodChoices.indices.filter { it != foodIndex }
                                                            foodIndex = alternatives.random()
                                                        }
                                                    }
                                                    HomeModule.PARCELS -> onOpenQuickCode
                                                    else -> null
                                                },
                                            )
                                        }
                                        if (row.size == 1 && !largeText) Spacer(Modifier.weight(1f))
                                    }
                                }
                            }
                        } else {
                            items(toolGroups, key = { "group-" + it.first }, contentType = { "tool_group" }) { (groupTitle, modules) ->
                                HomeToolGroupCard(
                                    title = groupTitle,
                                    modules = modules,
                                    columns = toolColumns,
                                    entryOf = { cardData.getValue(it) },
                                    pinnedModules = pinned,
                                    onLongClick = { customModule = it },
                                )
                            }
                            if (pinned != defaultPinned) item(key = "restore", contentType = "restore") {
                                LiquidButton(text = "恢复默认卡片", onClick = { savePinned(defaultPinned) }, primary = false)
                            }
                        }
                    }
                    }
                    // Smooth top fade beneath the droplet switcher so scrolling cards never hard-chop
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(14.dp)
                            .align(Alignment.TopCenter)
                            .background(Brush.verticalGradient(listOf(iris.groundTop, Color.Transparent))),
                    )
                }
            }
        }
    }
    customModule?.let { module ->
        val alreadyPinned = module in pinned
        val action = if (alreadyPinned) "移到工具" else "添加到常用"
        AlertDialog(
            onDismissRequest = { customModule = null },
            icon = { HomeToolBadge(module, 46.dp) },
            title = { Text(module.title) },
            text = { Text(if (alreadyPinned) "在「工具」页显示为彩色图标。" else "在「常用」页显示为带实时信息和快捷操作的大卡片。") },
            confirmButton = {
                LiquidButton(text = action, onClick = {
                    savePinned(if (alreadyPinned) pinned - module else pinned + module)
                    customModule = null
                })
            },
            dismissButton = { LiquidButton(text = "取消", onClick = { customModule = null }, primary = false) },
        )
    }
    if (openPower) {
        AlertDialog(
            onDismissRequest = { openPower = false },
            title = { Text("宿舍电费") },
            text = { HomePowerCard(powerTab, school.power(powerTab), onPowerTabChange, Modifier) },
            confirmButton = { LiquidButton(text = "查看与绑定", onClick = {
                openPower = false
                onOpenElectricity()
            }) },
            dismissButton = { LiquidButton(text = "关闭", onClick = { openPower = false }, primary = false) },
        )
    }
    if (openCard) {
        HomeCampusCardDialog(school.card, source = cardSource, onDismiss = { openCard = false })
    }
}

@Composable
private fun HomeDrawerHeader(
    today: LocalDate,
    week: Int?,
    canRefresh: Boolean,
    onCloseSheet: () -> Unit,
    onRefresh: () -> Unit,
    title: String = today.format(weekdayFormatter),
    eyebrow: String = "${today.format(shortDateFormatter)} · ${week?.let { "第 $it 教学周" } ?: "校历"}",
) {
    val iris = IrisKeepsake.palette
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Bottom,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = eyebrow,
                style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 0.1.sp),
                fontWeight = FontWeight.Medium,
                color = iris.grey,
            )
            Text(
                text = title,
                fontSize = 27.sp,
                lineHeight = 33.sp,
                letterSpacing = (-0.5).sp,
                fontWeight = FontWeight.Bold,
                color = iris.ink,
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LiquidButton(
                text = "地图",
                onClick = onCloseSheet,
                primary = false,
                leadingIcon = Icons.Outlined.Map,
                height = IrisDimens.ControlSize,
                contentPadding = PaddingValues(horizontal = 12.dp),
            )
            LiquidButton(
                onClick = onRefresh,
                modifier = Modifier.size(IrisDimens.ControlSize).semantics { contentDescription = "刷新数据" },
                enabled = canRefresh,
                primary = false,
                height = IrisDimens.ControlSize,
                contentPadding = PaddingValues(0.dp),
            ) {
                Icon(Icons.Outlined.Refresh, null, Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun IrisNextClassFocusCard(
    slot: ScheduledLiveSlot,
    now: Long,
    today: LocalDate,
    modifier: Modifier,
) {
    val ongoing = slot.startAtMs <= now
    val date = remember(slot.startAtMs) { Instant.ofEpochMilli(slot.startAtMs).atZone(CampusZone).toLocalDate() }

    IrisFocusWashCard(modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.20f))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (ongoing) {
                        Box(Modifier.size(6.dp).clip(CircleShape).background(Color(0xFF8CF5BE)))
                    }
                    Text(
                        text = if (ongoing) "正在上课" else "下一节课",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                    )
                }
                Text(
                    text = "${if (date == today) slot.timeText else "${date.format(dashboardDate)} · ${slot.timeText}"} · 全部课表 ›",
                    style = MaterialTheme.typography.labelMedium,
                    color = Color.White.copy(alpha = 0.88f),
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = cleanCourseName(slot.name),
                    fontSize = 21.sp,
                    lineHeight = 27.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                )
                if (slot.room.isNotBlank()) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(
                            Icons.Outlined.LocationOn,
                            contentDescription = null,
                            tint = Color.White.copy(alpha = 0.84f),
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = slot.room,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White.copy(alpha = 0.86f),
                        )
                    }
                }
            }

            HomeCountdown(slot.startAtMs, now)
        }
    }
}

@Composable
private fun HomeCountdown(start: Long, now: Long) {
    // Only the visible countdown ticks each second. Longer intervals follow the minute clock.
    val time by produceState(now, start, now) {
        value = now
        while (start - value in 1L..3_600_000L) {
            delay(1_000)
            value = System.currentTimeMillis()
        }
    }
    val remaining = ((start - time + 999) / 1_000).coerceAtLeast(0)
    val label = when {
        remaining == 0L -> "正在上课"
        remaining >= 86_400 -> "${remaining / 86_400} 天 ${remaining / 3_600 % 24} 小时后开始"
        remaining >= 3_600 -> "${remaining / 3_600} 小时 ${remaining / 60 % 60} 分钟后开始"
        else -> "${remaining / 60} 分 ${remaining % 60} 秒后开始"
    }
    Text(label, style = MaterialTheme.typography.labelMedium, color = Color.White, fontWeight = FontWeight.Medium)
}

@Composable
private fun IrisIdleFocusCard(
    signedIn: Boolean,
    synced: Boolean,
    todayCount: Int,
    onLogin: () -> Unit,
    onOpenSchedule: () -> Unit,
    modifier: Modifier,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier.fillMaxWidth()) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                text = when {
                    !signedIn -> "登录教务，查看今天的课"
                    !synced -> "课表待同步"
                    todayCount == 0 -> "今天没有课"
                    else -> "今天的课都上完了"
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = iris.ink,
            )
            Text(
                text = when {
                    !signedIn -> "课表、考试都会在登录后同步到这里。"
                    !synced -> "同步课表后，这里会提醒你下一节课。"
                    else -> "好好休息，或者去自习室坐一会儿。"
                },
                style = MaterialTheme.typography.bodySmall,
                color = iris.grey,
            )
            Spacer(Modifier.height(4.dp))
            LiquidButton(
                text = if (!signedIn) "登录教务" else "查看全部课表",
                onClick = if (!signedIn) onLogin else onOpenSchedule,
            )
        }

    }
}

private val weekdayFormatter = DateTimeFormatter.ofPattern("EEEE", Locale.SIMPLIFIED_CHINESE)
internal val shortDateFormatter = DateTimeFormatter.ofPattern("M月d日", Locale.SIMPLIFIED_CHINESE)
private val dashboardDate = DateTimeFormatter.ofPattern("M月d日 EEEE", Locale.SIMPLIFIED_CHINESE)
