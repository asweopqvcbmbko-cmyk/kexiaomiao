package cn.edu.haust.campusassistant.feature.academics

import android.content.Context
import androidx.compose.ui.platform.LocalContext
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import cn.edu.haust.campusassistant.core.designsystem.MotionBottomPanel
import cn.edu.haust.campusassistant.core.designsystem.motionBoundsOnScreen
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.edu.haust.campusassistant.core.designsystem.HapticKind
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisFocusWashCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.RollingCounterText
import cn.edu.haust.campusassistant.core.designsystem.rememberNativeHaptics
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.GradeItem
import com.itos.coui.shape.CouiShape
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val GRADE_TRIAL_PREFS = "haust_grade_trial_prefs_v1"

@Stable
class GradesPanelState(
    private val context: Context? = null,
    private val accountKey: String = "",
) {
    var selectedTerm by mutableStateOf<String?>(null)
    var onlyPublicElective by mutableStateOf(false)
    var simMode by mutableStateOf(false)
    var excludedKeys by mutableStateOf<Set<String>>(emptySet())
    var factorOverrides by mutableStateOf<Map<String, Double>>(emptyMap())
    var query by mutableStateOf("")

    init {
        restorePersisted()
    }

    private fun storageKey(suffix: String): String {
        val id = accountKey.trim().ifEmpty { "guest" }
        return "${id}_$suffix"
    }

    private fun restorePersisted() {
        val ctx = context ?: return
        runCatching {
            val prefs = ctx.applicationContext.getSharedPreferences(GRADE_TRIAL_PREFS, Context.MODE_PRIVATE)
            val rawFactors = prefs.getString(storageKey("factors"), null).orEmpty().trim()
            if (rawFactors.isNotEmpty()) {
                val obj = JSONObject(rawFactors)
                val map = linkedMapOf<String, Double>()
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = obj.optDouble(k, Double.NaN)
                    if (v == 1.0 || v == 1.2) map[k] = v
                }
                factorOverrides = map
            }
            val rawExcluded = prefs.getString(storageKey("excluded"), null).orEmpty().trim()
            if (rawExcluded.isNotEmpty()) {
                val arr = JSONArray(rawExcluded)
                val set = linkedSetOf<String>()
                for (i in 0 until arr.length()) {
                    val item = arr.optString(i, "").trim()
                    if (item.isNotEmpty()) set.add(item)
                }
                excludedKeys = set
            }
        }
    }

    // v1.0.0 saved keys without a course code. Never apply one old override to
    // multiple courses when their titles and scores happen to match.
    internal fun migrateTrialKeys(grades: List<GradeItem>) {
        if (grades.isEmpty() || (excludedKeys.isEmpty() && factorOverrides.isEmpty())) return
        val byLegacyKey = grades.groupBy { "${it.semester}|${it.courseName}|${it.credits}|${it.scoreText}" }
        val factors = factorOverrides.toMutableMap()
        val excluded = excludedKeys.toMutableSet()
        for ((old, matches) in byLegacyKey) {
            val current = gradeTrialKey(matches.singleOrNull() ?: continue)
            factors.remove(old)?.let { factors.putIfAbsent(current, it) }
            if (excluded.remove(old)) excluded.add(current)
        }
        if (factors != factorOverrides || excluded != excludedKeys) {
            factorOverrides = factors
            excludedKeys = excluded
            persist()
        }
    }

    private fun persist() {
        val ctx = context ?: return
        runCatching {
            val prefs = ctx.applicationContext.getSharedPreferences(GRADE_TRIAL_PREFS, Context.MODE_PRIVATE)
            val factorObj = JSONObject()
            factorOverrides.forEach { (k, v) -> factorObj.put(k, v) }
            val excludedArr = JSONArray()
            excludedKeys.forEach { excludedArr.put(it) }
            prefs.edit()
                .putString(storageKey("factors"), factorObj.toString())
                .putString(storageKey("excluded"), excludedArr.toString())
                .apply()
        }
    }

    val hasOverrides: Boolean
        get() = excludedKeys.isNotEmpty() || factorOverrides.isNotEmpty() || selectedTerm != null || onlyPublicElective

    fun resetTrial() {
        excludedKeys = emptySet()
        factorOverrides = emptyMap()
        persist()
    }

    fun resetAll() {
        selectedTerm = null
        onlyPublicElective = false
        query = ""
        resetTrial()
    }

    fun toggleExclude(key: String) {
        excludedKeys = if (key in excludedKeys) excludedKeys - key else excludedKeys + key
        persist()
    }

    fun toggleFactor(grade: GradeItem) {
        val key = gradeTrialKey(grade)
        val defaultFactor = courseFactor(grade.category)
        val current = factorOverrides[key] ?: defaultFactor
        val next = if (current == 1.2) 1.0 else 1.2
        factorOverrides = if (next == defaultFactor) factorOverrides - key else factorOverrides + (key to next)
        persist()
    }
}

@Composable
fun rememberGradesPanelState(accountKey: String, grades: List<GradeItem> = emptyList()): GradesPanelState {
    val context = LocalContext.current
    val state = remember(accountKey, context) { GradesPanelState(context, accountKey) }
    androidx.compose.runtime.LaunchedEffect(state, grades) { state.migrateTrialKeys(grades) }
    return state
}

internal data class GradesPanelSummary(
    val haustGpa: Double,
    val totalCreditPoints: Double,
    val gpa5: Double,
    val weightedScore: Double,
    val earnedCredits: Double,
    val count: Int,
    val failedCount: Int,
    val termCount: Int,
)

internal fun computeGradesPanelSummary(
    grades: List<GradeItem>,
    factorOverrides: Map<String, Double>,
): GradesPanelSummary {
    val summary = GradesSummaryCalculator.summarizeGrades(
        records = grades,
        factorOverrides = factorOverrides,
        idOf = { g, _ -> gradeTrialKey(g) },
    )
    return GradesPanelSummary(
        haustGpa = summary.haustGpa,
        totalCreditPoints = summary.totalCreditPoints,
        gpa5 = summary.gpa5,
        weightedScore = summary.weightedScore,
        earnedCredits = summary.earnedCredits,
        count = summary.count,
        failedCount = summary.failedCount,
        termCount = summary.termSummaries.size,
    )
}

internal fun LazyListScope.gradesPanelItems(
    keyPrefix: String,
    grades: List<GradeItem>,
    enrolledCourses: List<CourseItem>,
    currentTerm: String,
    loggedIn: Boolean,
    refreshing: Boolean,
    fetchedAtMillis: Long?,
    panelState: GradesPanelState,
    forecast: ForecastState,
    mode: Int,
    showModeSwitch: Boolean,
    onModeChange: (Int) -> Unit,
    onLogin: () -> Unit,
    onRefresh: () -> Unit,
    onOpenElectives: (() -> Unit)? = null,
    onOpenElectivesForBucket: ((PublicElectiveBucketId?) -> Unit)? = null,
    roundElectedCourses: List<RoundElectedCourseRef> = emptyList(),
    demoHint: Boolean = false,
    coursesFetchedAtMillis: Long? = fetchedAtMillis,
    accountUsername: String = "",
) {
    val terms = grades.map(GradeItem::semester).filter(String::isNotBlank).distinct().sortedDescending()
    val activeTerm = panelState.selectedTerm?.takeIf { it in terms }
    val publicElectiveCount = grades.count { PublicElectiveCalculator.isPublicElective(it.category) }
    val termGrades = grades.filter { activeTerm == null || it.semester == activeTerm }
    val includedForSummary = if (panelState.simMode) {
        termGrades.filterNot { gradeTrialKey(it) in panelState.excludedKeys }
    } else {
        termGrades
    }
    val queryLower = panelState.query.trim().lowercase(Locale.ROOT)
    val visibleGrades = grades.filter { g ->
        if (activeTerm != null && g.semester != activeTerm) return@filter false
        if (panelState.onlyPublicElective && !PublicElectiveCalculator.isPublicElective(g.category)) return@filter false
        if (queryLower.isEmpty()) return@filter true
        "${g.courseName} ${g.courseCode} ${g.category} ${g.semester}".lowercase(Locale.ROOT).contains(queryLower)
    }

    item(key = "${keyPrefix}_privacy") {
        GradesPrivacyBar(fetchedAtMillis = fetchedAtMillis)
    }

    if (mode == 0 && loggedIn && accountUsername.isNotBlank() && !demoHint) {
        item(key = "${keyPrefix}_grade_radar") {
            GradeRadarCard(
                username = accountUsername,
                refreshing = refreshing,
                onCheckNow = onRefresh,
            )
        }
    }

    if (showModeSwitch) {
        item(key = "${keyPrefix}_mode_switch") {
            LiquidSegmentedControl(
                items = listOf("历年成绩与绩点", "本学期期末推算"),
                selectedIndex = mode,
                onSelect = onModeChange,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    if (mode == 1) {
        val rows = forecast.rows
        item(key = "${keyPrefix}_forecast_note") {
            Text(
                text = if (demoHint) "演示模式不保存" else "试算与目标绩点仅保存在本机，切换账号时清除。",
                style = MaterialTheme.typography.labelSmall,
                color = IrisKeepsake.palette.grey,
            )
        }
        item(key = "${keyPrefix}_forecast_summary") {
            ForecastSummary(grades, rows, forecast.draft.target, forecast::setTarget)
        }
    item(key = "${keyPrefix}_forecast_toolbar") {
            val haptics = rememberNativeHaptics()
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "勾选课程，修改学分与预计分数",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall,
                    color = IrisKeepsake.palette.grey,
                )
                LiquidButton(
                    text = "＋ 手动加课",
                    onClick = {
                        haptics.perform(HapticKind.CLICK)
                        forecast.addCourse()
                    },
                    primary = false,
                    height = 36.dp,
                )
            }
        }
        if (rows.isEmpty()) {
            item(key = "${keyPrefix}_forecast_empty") {
                GradesEmptyStateCard(
                    title = "暂无待推算课程",
                    subtitle = "同步本学期课表后将自动带入待考课程，或点击手动加课试算绩点。",
                    actionText = "添加一门课程",
                    onAction = forecast::addCourse,
                )
            }
        } else {
            items(rows, key = { "${keyPrefix}_fc_${it.id}" }) { row ->
                ForecastCourseCard(row, forecast::update, forecast::remove)
            }
        }
        return
    }

    // History mode
    if (!loggedIn && grades.isEmpty()) {
        item(key = "${keyPrefix}_need_login") {
            GradesEmptyStateCard(
                title = "登录教务后查看成绩与绩点",
                subtitle = "必修课按 1.2 倍加权，选修和公选课按 1 倍计算，并自动核查 12 学分公选课毕业进度。",
                actionText = "登录教务账号",
                onAction = onLogin,
            )
        }
        return
    }

    if (grades.isEmpty()) {
        item(key = "${keyPrefix}_empty") {
            GradesEmptyStateCard(
                title = if (refreshing) "正在从教务系统读取成绩…" else "暂未读取到成绩记录",
                subtitle = "从教务系统同步历年成绩，按学期查看河科大加权 GPA。",
                actionText = if (refreshing) "同步中…" else "立即同步成绩",
                actionEnabled = !refreshing,
                onAction = onRefresh,
            )
        }
        return
    }

    item(key = "${keyPrefix}_hero") {
        val summary = remember(includedForSummary, panelState.factorOverrides) {
            computeGradesPanelSummary(includedForSummary, panelState.factorOverrides)
        }
        GradesHeroSummaryCard(
            termLabel = activeTerm ?: "全部学期",
            summary = summary,
            simMode = panelState.simMode,
            onToggleSim = { panelState.simMode = !panelState.simMode },
        )
    }

    item(key = "${keyPrefix}_public_elective") {
        val audit = remember(grades, enrolledCourses, currentTerm, roundElectedCourses, coursesFetchedAtMillis) {
            val resolvedTerm = PublicElectiveEngine.inferTimetableTerm(
                explicitTerm = currentTerm,
                courses = enrolledCourses,
                grades = grades,
                fetchedAtEpochMs = coursesFetchedAtMillis,
            )
            PublicElectiveEngine.compute(
                grades = grades,
                enrolledCourses = enrolledCourses,
                currentTerm = resolvedTerm,
                roundElectedCourses = roundElectedCourses,
                hasGradeHistory = grades.isNotEmpty(),
            )
        }
        PublicElectiveCard(
            audit = audit,
            mode = PublicElectiveCardMode.COMPACT,
            onOpenElectives = onOpenElectives,
            onOpenElectivesForBucket = onOpenElectivesForBucket,
            onSyncGrades = onRefresh,
            syncingGrades = refreshing,
        )
    }

    item(key = "${keyPrefix}_chips") {
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LiquidChip(
                text = "全部 (${grades.size})",
                selected = activeTerm == null && !panelState.onlyPublicElective,
                onClick = {
                    panelState.selectedTerm = null
                    panelState.onlyPublicElective = false
                },
            )
            LiquidChip(
                text = "仅看公选 ($publicElectiveCount)",
                selected = panelState.onlyPublicElective,
                onClick = { panelState.onlyPublicElective = !panelState.onlyPublicElective },
            )
            if (terms.size > 1) {
                terms.forEach { t ->
                    LiquidChip(
                        text = t,
                        selected = activeTerm == t,
                        onClick = { panelState.selectedTerm = if (activeTerm == t) null else t },
                    )
                }
            }
        }
    }

    if (panelState.simMode) {
        item(key = "${keyPrefix}_sim_banner") {
            val iris = IrisKeepsake.palette
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = iris.card,
                border = BorderStroke(0.75.dp, iris.hairline),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "点卡片排除/恢复；点「×1.2 / ×1.0」可手动改课程系数",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp),
                        color = iris.grey,
                        modifier = Modifier.weight(1f),
                    )
                    if (panelState.excludedKeys.isNotEmpty() || panelState.factorOverrides.isNotEmpty()) {
                        Text(
                            text = "重置试算",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.iris,
                            modifier = Modifier
                                .padding(start = 8.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { panelState.resetTrial() }
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                }
            }
        }
    }

    item(key = "${keyPrefix}_search") {
        val iris = IrisKeepsake.palette
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = iris.card,
            border = BorderStroke(0.75.dp, iris.hairline),
            modifier = Modifier.fillMaxWidth().height(42.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 13.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Outlined.Search, contentDescription = null, tint = iris.grey, modifier = Modifier.size(16.dp))
                BasicTextField(
                    value = panelState.query,
                    onValueChange = { panelState.query = it },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp, color = iris.ink),
                    cursorBrush = SolidColor(iris.iris),
                    modifier = Modifier.weight(1f),
                    decorationBox = { inner ->
                        Box {
                            if (panelState.query.isEmpty()) {
                                Text(
                                    "搜索课程名、类别或代码…",
                                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.5.sp),
                                    color = iris.grey,
                                )
                            }
                            inner()
                        }
                    },
                )
                if (panelState.query.isNotEmpty()) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = "清空搜索",
                        tint = iris.grey,
                        modifier = Modifier
                            .size(22.dp)
                            .clip(CircleShape)
                            .clickable { panelState.query = "" }
                            .padding(3.dp),
                    )
                }
            }
        }
    }

    if (visibleGrades.isEmpty()) {
        item(key = "${keyPrefix}_filter_empty") {
            IrisCard(Modifier.fillMaxWidth()) {
                Text(
                    text = "当前筛选条件下暂无课程成绩。",
                    style = MaterialTheme.typography.bodySmall,
                    color = IrisKeepsake.palette.grey,
                    modifier = Modifier.fillMaxWidth().padding(20.dp),
                    textAlign = TextAlign.Center,
                )
            }
        }
    } else {
        itemsIndexed(visibleGrades, key = { index, grade -> "${keyPrefix}_g_${gradeTrialKey(grade)}_$index" }) { _, grade ->
            val key = gradeTrialKey(grade)
            val isExcluded = panelState.simMode && key in panelState.excludedKeys
            val factor = panelState.factorOverrides[key] ?: courseFactor(grade.category)
            GradesListRowCard(
                grade = grade,
                simMode = panelState.simMode,
                excluded = isExcluded,
                factor = factor,
                onToggleExclude = { panelState.toggleExclude(key) },
                onToggleFactor = { panelState.toggleFactor(grade) },
            )
        }
    }
}

@Composable
private fun GradesPrivacyBar(fetchedAtMillis: Long?) {
    val iris = IrisKeepsake.palette
    val syncLabel = remember(fetchedAtMillis) {
        fetchedAtMillis?.takeIf { it > 0L }?.let { ts ->
            val formatter = DateTimeFormatter.ofPattern("M/d HH:mm").withZone(CampusZone)
            "更新于 ${formatter.format(Instant.ofEpochMilli(ts))}"
        }
    }
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = Icons.Outlined.Shield,
            contentDescription = null,
            tint = iris.iris,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = "直连教务 · 本机计算 · 退出登录后清空",
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
            color = iris.grey,
            modifier = Modifier.weight(1f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (syncLabel != null) {
            Text(
                text = syncLabel,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 11.sp,
                    fontFeatureSettings = "tnum",
                ),
                color = iris.grey,
            )
        }
    }
}

@Composable
private fun GradesHeroSummaryCard(
    termLabel: String,
    summary: GradesPanelSummary,
    simMode: Boolean,
    onToggleSim: () -> Unit,
) {
    IrisFocusWashCard(
        modifier = Modifier.fillMaxWidth(),
        shape = CouiShape(22.dp, 2.5f),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(
                    modifier = Modifier.weight(1f).padding(end = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = "$termLabel · 河科大平均学分绩点",
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White.copy(alpha = 0.88f),
                    )
                    RollingCounterText(
                        text = String.format(Locale.ROOT, "%.2f", summary.haustGpa),
                        style = MaterialTheme.typography.displaySmall.copy(
                            fontSize = 36.sp,
                            lineHeight = 40.sp,
                            letterSpacing = (-1).sp,
                        ),
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White,
                    )
                    Text(
                        text = if (summary.termCount > 1) {
                            "各学期绩点先保留两位小数，再按学期学分加权（学位线 >2.5）"
                        } else {
                            "∑(学分×绩点×系数) ÷ ∑学分 · 必修 ×1.2 / 选修 ×1.0（学位线 >2.5）"
                        },
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 11.sp,
                            lineHeight = 15.sp,
                        ),
                        color = Color.White.copy(alpha = 0.84f),
                    )
                }

                Surface(
                    shape = CircleShape,
                    color = if (simMode) Color.White else Color.White.copy(alpha = 0.16f),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.34f)),
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable { onToggleSim() },
                ) {
                    Text(
                        text = if (simMode) "✓ 试算中" else "勾选试算",
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                        fontWeight = FontWeight.Bold,
                        color = if (simMode) Color(0xFF524FD0) else Color.White,
                        maxLines = 1,
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HeroKpiBox(
                    label = "总学分绩点",
                    modifier = Modifier.weight(1f),
                ) {
                    RollingCounterText(
                        text = String.format(Locale.ROOT, "%.2f", summary.totalCreditPoints),
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = 16.sp,
                        ),
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White,
                        maxLines = 1,
                    )
                }
                HeroKpiBox(
                    label = "标准 5.0 / 均分",
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)) {
                                append(String.format(Locale.ROOT, "%.2f", summary.gpa5))
                            }
                            withStyle(SpanStyle(fontSize = 11.sp, color = Color.White.copy(alpha = 0.86f))) {
                                append(" / ${String.format(Locale.ROOT, "%.1f", summary.weightedScore)}")
                            }
                        },
                        style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                        color = Color.White,
                        maxLines = 1,
                    )
                }
                HeroKpiBox(
                    label = "已获学分",
                    modifier = Modifier.weight(1f),
                ) {
                    val crText = if (summary.earnedCredits == summary.earnedCredits.toLong().toDouble()) {
                        summary.earnedCredits.toLong().toString()
                    } else {
                        String.format(Locale.ROOT, "%.1f", summary.earnedCredits)
                    }
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)) {
                                append(crText)
                            }
                            withStyle(SpanStyle(fontSize = 11.sp, color = Color.White.copy(alpha = 0.85f))) {
                                append(" / ${summary.count}门")
                            }
                        },
                        style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                        color = Color.White,
                        maxLines = 1,
                    )
                }
            }

            if (summary.failedCount > 0) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xFFEF4444).copy(alpha = 0.28f))
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = "当前筛选范围有 ${summary.failedCount} 门未通过课程（未计入已获学分）",
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp),
                        color = Color.White,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }
    }
}

@Composable
private fun HeroKpiBox(
    label: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.14f))
            .padding(horizontal = 9.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
            color = Color.White.copy(alpha = 0.84f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        content()
    }
}

@Composable
private fun GradesListRowCard(
    grade: GradeItem,
    simMode: Boolean,
    excluded: Boolean,
    factor: Double,
    onToggleExclude: () -> Unit,
    onToggleFactor: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    var inspect by remember(grade) { mutableStateOf(false) }
    var source by remember(grade) { mutableStateOf<Rect?>(null) }
    val rowCoordinates = remember(grade) { arrayOfNulls<LayoutCoordinates>(1) }
    val gp = gradePoint(grade)
    val cp = if (gp != null && grade.credits.isFinite() && grade.credits > 0) grade.credits * gp * factor else null
    val peBucket = PublicElectiveCalculator.normalizeBucket(grade.category)
    val detailParts = buildList {
        grade.semester.takeIf(String::isNotBlank)?.let(this::add)
        grade.category.takeIf(String::isNotBlank)?.let(this::add)
        if (grade.credits > 0) {
            val cr = if (grade.credits == grade.credits.toLong().toDouble()) grade.credits.toLong().toString()
            else String.format(Locale.ROOT, "%.1f", grade.credits)
            add("$cr 学分")
        }
        cp?.let { add("学分绩点 ${String.format(Locale.ROOT, "%.2f", it)}") }
        if (grade.isRetake) add("补考/重修")
    }

    IrisCard(
        modifier = Modifier
            .fillMaxWidth()
            .alpha(if (excluded) 0.45f else 1f)
            .onGloballyPositioned { rowCoordinates[0] = it },
        shape = CouiShape(16.dp, 2.5f),
        onClick = if (simMode) onToggleExclude else {
            { source = rowCoordinates[0]?.motionBoundsOnScreen(); inspect = true }
        },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = buildString {
                            if (simMode) append(if (excluded) "○ " else "● ")
                            append(grade.courseName)
                        },
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Surface(
                        shape = CircleShape,
                        color = if (factor == 1.2) iris.irisTint else iris.chip,
                        border = BorderStroke(0.75.dp, iris.hairline),
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable { onToggleFactor() },
                    ) {
                        Text(
                            text = if (factor == 1.2) "×1.2" else "×1.0",
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 10.5.sp,
                                fontFeatureSettings = "tnum",
                            ),
                            fontWeight = FontWeight.Bold,
                            color = if (factor == 1.2) iris.iris else iris.slate,
                        )
                    }
                }
                if (peBucket != null) {
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(iris.irisTint)
                            .padding(horizontal = 7.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = "公选 · ${peBucket.shortLabel}",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
                            fontWeight = FontWeight.Bold,
                            color = iris.iris,
                        )
                    }
                }
                if (detailParts.isNotEmpty()) {
                    Text(
                        text = detailParts.joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.slate,
                        lineHeight = 16.sp,
                    )
                }
            }

            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = grade.scoreText.ifBlank { "未公布" },
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontSize = 18.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    fontWeight = FontWeight.ExtraBold,
                    color = if (grade.passed) iris.ink else Color(0xFFEF4444),
                    maxLines = 1,
                )
                Text(
                    text = when {
                        gp != null -> "绩点 ${String.format(Locale.ROOT, "%.2f", gp)}"
                        grade.passed -> "通过"
                        else -> "未通过"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 11.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    color = iris.grey,
                    maxLines = 1,
                )
            }
        }
    }
    if (inspect) {
        MotionBottomPanel(source, onDismiss = { inspect = false }, fraction = 0.52f) { close ->
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(grade.courseName, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(grade.scoreText.ifBlank { "成绩未公布" }, style = MaterialTheme.typography.headlineSmall)
                if (grade.courseCode.isNotBlank()) Text("课程编号 ${grade.courseCode}", color = iris.grey)
                detailParts.forEach { Text(it, color = iris.body) }
                if (gp != null) Text("绩点 ${String.format(Locale.ROOT, "%.2f", gp)}", color = iris.body)
                LiquidButton("关闭成绩详情", onClick = close, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun GradesEmptyStateCard(
    title: String,
    subtitle: String,
    actionText: String,
    actionEnabled: Boolean = true,
    onAction: () -> Unit,
) {
    val iris = IrisKeepsake.palette
    IrisCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(iris.irisTint),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.School,
                    contentDescription = null,
                    tint = iris.iris,
                    modifier = Modifier.size(24.dp),
                )
            }
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = iris.ink,
                textAlign = TextAlign.Center,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = iris.grey,
                textAlign = TextAlign.Center,
                lineHeight = 19.sp,
            )
            LiquidButton(
                text = actionText,
                onClick = onAction,
                enabled = actionEnabled,
                height = 42.dp,
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            )
        }
    }
}

@Composable
private fun GradeRadarCard(
    username: String,
    refreshing: Boolean,
    onCheckNow: () -> Unit,
) {
    val context = LocalContext.current
    val iris = IrisKeepsake.palette
    var radarState by remember(username, refreshing) {
        mutableStateOf(GradeRadarStore.readState(context, username))
    }

    IrisCard(
        modifier = Modifier.fillMaxWidth(),
        shape = CouiShape(18.dp, 2.5f),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(iris.irisTint),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.NotificationsActive,
                        contentDescription = null,
                        tint = iris.iris,
                        modifier = Modifier.size(19.dp),
                    )
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = "出分雷达",
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 14.5.sp),
                        fontWeight = FontWeight.Bold,
                        color = iris.ink,
                    )
                    Text(
                        text = when {
                            !radarState.enabled -> "已暂停 · 开启后每次同步自动比对新出分"
                            radarState.baselineEstablished -> "同步后比对新成绩 · 系统通知跟随推送总开关"
                            else -> "首次同步后自动建立本机成绩基线"
                        },
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp),
                        color = iris.grey,
                        maxLines = 2,
                    )
                }
                Switch(
                    checked = radarState.enabled,
                    onCheckedChange = { next ->
                        GradeRadarStore.setEnabled(context, next)
                        radarState = radarState.copy(enabled = next)
                    },
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = iris.iris,
                    ),
                )
            }

            if (radarState.pendingAlerts.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = iris.irisTint,
                    border = BorderStroke(0.75.dp, iris.iris.copy(alpha = 0.28f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "发现 ${radarState.pendingAlerts.size} 门新出分科目",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold,
                                color = iris.iris,
                            )
                            Text(
                                text = "我知道了",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = iris.iris,
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .clickable {
                                        GradeRadarStore.dismissAlerts(context)
                                        radarState = radarState.copy(pendingAlerts = emptyList())
                                    }
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }
                        radarState.pendingAlerts.take(5).forEach { alert ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = alert.courseName,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = iris.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                                )
                                Text(
                                    text = alert.scoreText,
                                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                                    fontWeight = FontWeight.ExtraBold,
                                    color = if (alert.passed) iris.iris else Color(0xFFEF4444),
                                )
                            }
                        }
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                ) {
                    LiquidButton(
                        text = if (refreshing) "检查中…" else "立即检测新成绩",
                        onClick = onCheckNow,
                        enabled = !refreshing,
                        primary = false,
                        height = 34.dp,
                    )
                }
            }
        }
    }
}
