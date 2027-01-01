package cn.edu.haust.campusassistant.feature.profile

import cn.edu.haust.campusassistant.core.designsystem.LiquidSwitch
import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.CampusStatusWidgetProvider
import cn.edu.haust.campusassistant.KeXiaoMiaoApp
import cn.edu.haust.campusassistant.TodayScheduleWidgetProvider
import cn.edu.haust.campusassistant.WeekScheduleWidgetProvider
import cn.edu.haust.campusassistant.alarm.CourseAlarmScheduler
import cn.edu.haust.campusassistant.alarm.DdlAlertScheduler
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.push.NativePushManager
import cn.edu.haust.campusassistant.core.push.PushContract
import cn.edu.haust.campusassistant.core.push.PushPrefsBridge
import cn.edu.haust.campusassistant.core.push.PushSettings
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidChip
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.data.CampusRepository
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.data.CampusZone
import cn.edu.haust.campusassistant.data.termMonday
import cn.edu.haust.campusassistant.feature.academics.examOccurrences
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingViewModel
import cn.edu.haust.campusassistant.feature.chargers.ChargeLiveIslandController
import cn.edu.haust.campusassistant.feature.chargers.ChargePollScheduler
import cn.edu.haust.campusassistant.widget.CampusWidgetStore
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.eams.CourseItem
import cn.edu.haust.scraper.eams.PeriodSchedule
import cn.edu.haust.scraper.model.DataTrustLevel
import com.itos.coui.shape.CouiShape
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@Composable
internal fun PushRemindersPage(
    liveEnabled: Boolean,
    leadMinutes: Int,
    onLiveChange: (Boolean) -> Unit,
    onLeadChange: (Int) -> Unit,
    onTestAlarm: () -> Unit,
    onLivePreview: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val prefs = profilePreferences(PushContract.PREFS_NAME)
    val entryPoint = remember(context.applicationContext) {
        (context.applicationContext as? KeXiaoMiaoApp)?.let {
            EntryPointAccessors.fromApplication(it, ProfileExperienceLocalData::class.java)
        }
    }
    val enabled by profileBoolean(prefs, PushPrefsBridge.KEY_MASTER_ENABLED, default = false)
    val autoDnd by profileBoolean(prefs, PushPrefsBridge.KEY_AUTO_DND, default = false)
    val autoMuteMedia by profileBoolean(prefs, PushPrefsBridge.KEY_AUTO_MUTE_MEDIA, default = false)
    val soundModeStr by profilePreference(prefs, PushPrefsBridge.KEY_SOUND_MODE) {
        getString(PushPrefsBridge.KEY_SOUND_MODE, "silent") ?: "silent"
    }
    val soundMode = if (soundModeStr == "vibrate") 1 else 0
    val bedtimeEnabled by profileBoolean(prefs, PushPrefsBridge.KEY_BEDTIME_ENABLED, default = false)
    val digestEnabled by profileBoolean(prefs, PushPrefsBridge.KEY_NOTICE_DIGEST_ENABLED, default = false)
    val examCountdown by profileBoolean(prefs, PushPrefsBridge.KEY_EXAM_COUNTDOWN, default = false)
    val chaoxingHomework by profileBoolean(prefs, PushPrefsBridge.KEY_CHAOXING_HOMEWORK, default = false)
    val lowPowerEnabled by profileBoolean(prefs, PushPrefsBridge.KEY_LOW_POWER_ENABLED, default = false)
    val lowPowerThreshold by profileInt(
        prefs,
        PushPrefsBridge.KEY_LOW_POWER_THRESHOLD_KWH,
        5..50,
        PushPrefsBridge.DEFAULT_LOW_POWER_KWH,
    )
    val lead = leadMinutes.coerceIn(5, 45)
    val pushStatus = remember(enabled, autoDnd, digestEnabled, liveEnabled) {
        entryPoint?.nativePushManager()?.status()
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) onTestAlarm()
    }
    val previewPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted && enabled && liveEnabled) onLivePreview()
    }
    var showDdlSheet by rememberSaveable { mutableStateOf(false) }

    fun syncEngine() {
        val repo = entryPoint?.campusRepository() ?: return
        scope.launch { repo.resyncPush() }
    }

    ProfileExperiencePage("推送与提醒", onBack) {
        ExperienceCard {
            ProfileSwitch(
                title = "开启推送与提醒",
                checked = enabled,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_MASTER_ENABLED, it) }
                    syncEngine()
                },
                description = "默认关闭 · 开启后按下方分项在本地排程提醒，不经过云端",
            )
        }
        ExperienceCard("上课自动勿扰", enabled) {
            ProfileSwitch(
                title = "上课时自动开启勿扰",
                checked = autoDnd,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_AUTO_DND, it) }
                    syncEngine()
                },
                enabled = enabled,
                description = "需授予系统勿扰权限，下课后自动恢复",
            )
            ProfileSwitch(
                title = "上课时自动静音媒体音量",
                checked = autoMuteMedia,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_AUTO_MUTE_MEDIA, it) }
                    syncEngine()
                },
                enabled = enabled,
            )
            ExperienceText("上课安静模式")
            ProfileSegments(listOf("完全静音", "仅振动"), soundMode, enabled) { index ->
                prefs.edit { putString(PushPrefsBridge.KEY_SOUND_MODE, if (index == 1) "vibrate" else "silent") }
                syncEngine()
            }
        }
        ExperienceCard("课前提醒", enabled) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    ExperienceText("提前提醒时间")
                    ExperienceText("$lead 分钟", secondary = true)
                }
                LiquidButton("−5", { onLeadChange((lead - 5).coerceAtLeast(5)) },
                    enabled = enabled && lead > 5, primary = false, height = 40.dp,
                    contentPadding = PaddingValues(horizontal = 12.dp))
                LiquidButton("+5", { onLeadChange((lead + 5).coerceAtMost(45)) },
                    enabled = enabled && lead < 45, primary = false, height = 40.dp,
                    contentPadding = PaddingValues(horizontal = 12.dp))
            }
            ExperienceText("通知样式")
            ProfileSegments(listOf("普通通知", "实时活动"), if (liveEnabled) 1 else 0, enabled) {
                onLiveChange(it == 1)
            }
        }
        ExperienceCard("课程实时活动", enabled) {
            ProfileSwitch("课程实况窗", liveEnabled, onLiveChange, enabled,
                "支持系统实况胶囊、流体云与超级岛")
            LiquidButton("预览课程实况", onClick = {
                if (context.needsNotificationPermission()) {
                    previewPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    onLivePreview()
                }
            }, enabled = enabled && liveEnabled, primary = false)
        }
        ExperienceCard("校园提醒", enabled) {
            ProfileSwitch(
                title = "明日课程晚报（22:00）",
                checked = bedtimeEnabled,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_BEDTIME_ENABLED, it) }
                    syncEngine()
                },
                enabled = enabled,
                description = "每晚 22:00 汇总明日课程安排",
            )
            ProfileSwitch(
                title = "每日 12:00 校园通知汇总",
                checked = digestEnabled,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_NOTICE_DIGEST_ENABLED, it) }
                    syncEngine()
                },
                enabled = enabled,
                description = "默认关闭 · 汇总教务处与已订阅学院最新通知",
            )
            if (digestEnabled && enabled) {
                LiquidButton(
                    text = "立即实测午间汇总",
                    onClick = {
                        val pushMgr = entryPoint?.nativePushManager()
                        if (pushMgr != null) {
                            scope.launch {
                                val res = pushMgr.previewNoticeDigest()
                                context.profileToast(
                                    if (res != null && res.count > 0) "已发送通知汇总（${res.count} 条）"
                                    else "暂无可汇总的新通知，请先在通知页刷新",
                                )
                            }
                        }
                    },
                    primary = false,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            ProfileSwitch(
                title = "考试倒计时与考前 7/3 天复习提醒",
                checked = examCountdown,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_EXAM_COUNTDOWN, it) }
                    syncEngine()
                },
                enabled = enabled,
                description = "考前 7/3 天 09:00 推送复习提醒，考前 1 小时提醒考场（完整考表请在「学习通 → 考试」查看）",
            )
            ProfileSwitch(
                title = "学习通作业提醒",
                checked = chaoxingHomework,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_CHAOXING_HOMEWORK, it) }
                    syncEngine()
                },
                enabled = enabled,
                description = "配合学习通 DDL 预警按需提醒未交作业",
            )
            ProfileSwitch(
                title = "宿舍低电费预警",
                checked = lowPowerEnabled,
                onChange = {
                    prefs.edit { putBoolean(PushPrefsBridge.KEY_LOW_POWER_ENABLED, it) }
                },
                enabled = enabled,
                description = "空调或照明电低于 ${lowPowerThreshold} 度时提醒（24 小时内仅提醒一次）",
            )
            if (lowPowerEnabled) {
                ProfileSlider(
                    title = "低电费预警阈值",
                    value = lowPowerThreshold,
                    range = 5..50,
                    unit = " 度",
                    enabled = enabled,
                ) { next ->
                    prefs.edit { putInt(PushPrefsBridge.KEY_LOW_POWER_THRESHOLD_KWH, next) }
                }
            }
        }
        ExperienceCard("学习通 3h DDL 强提醒") {
            ExperienceText("作业或在线考试临近截止前 3 小时发出强提醒与锁屏弹窗", secondary = true)
            LiquidButton(
                text = "配置 3h DDL 强提醒",
                onClick = { showDdlSheet = true },
                primary = false,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        ExperienceCard("系统权限与 10 秒实测") {
            if (pushStatus != null) {
                val promotedSuffix = if (Build.VERSION.SDK_INT >= 36) {
                    val charNote = when (pushStatus.live.lastPromotableCharacteristics) {
                        true -> "（特征达标）"
                        false -> "（特征未达标）"
                        null -> ""
                    }
                    " · 实况通知${if (pushStatus.live.promotedUpdatesAllowed) "已允许" else "未允许"}$charNote"
                } else ""
                ExperienceText(
                    "已排程 ${pushStatus.scheduledReminderCount} 条提醒 · 精确闹钟${if (pushStatus.exactAlarmsAllowed) "已允许" else "未允许"} · 电池白名单${if (pushStatus.ignoringBatteryOptimizations) "已开启" else "未开启"}$promotedSuffix",
                    secondary = true,
                )
            }
            LiquidButton("测试 10 秒闹钟", onClick = {
                if (context.needsNotificationPermission()) {
                    notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    onTestAlarm()
                }
            }, modifier = Modifier.fillMaxWidth())
            if (Build.VERSION.SDK_INT >= 36) {
                LiquidButton("实况通知 / 超级岛权限", {
                    val opened = entryPoint?.nativePushManager()?.openSettings(PushSettings.PROMOTED_NOTIFICATIONS) == true
                    if (!opened) context.openNotificationSettings()
                }, modifier = Modifier.fillMaxWidth(), primary = false)
            }
            LiquidButton("系统通知设置", { context.openNotificationSettings() },
                modifier = Modifier.fillMaxWidth(), primary = false)
            LiquidButton("精确闹钟权限", { context.openExactAlarmSettings() },
                modifier = Modifier.fillMaxWidth(), primary = false)
            LiquidButton("申请电池优化白名单", {
                val opened = entryPoint?.nativePushManager()?.openSettings(PushSettings.BATTERY) == true
                if (!opened) context.openProfileSettings(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            }, modifier = Modifier.fillMaxWidth(), primary = false)
            LiquidButton("勿扰模式权限设置", {
                val opened = entryPoint?.nativePushManager()?.openSettings(PushSettings.DND) == true
                if (!opened) context.openProfileSettings(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
            }, modifier = Modifier.fillMaxWidth(), primary = false)
        }
    }
    if (showDdlSheet) {
        ChaoxingDdlSheet(onDismiss = { showDdlSheet = false })
    }
}

@Composable
internal fun CourseAlarmDrawer(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val prefs = profilePreferences(CourseAlarmScheduler.PREFS_NAME)
    val enabled by profileBoolean(prefs, "enabled")
    val mode by profileInt(prefs, "mode", 0..2, 0)
    val earlyLead by profileInt(prefs, "early_lead_minutes", 25..60, 40)
    val normalLead by profileInt(prefs, "normal_lead_minutes", 15..45, 30)
    val includeExams by profileBoolean(prefs, "include_exams", default = true)
    val skipWeekends by profileBoolean(prefs, "skip_weekends")
    val toneMode by profileInt(prefs, CourseAlarmScheduler.KEY_TONE_MODE, 0..1, 0)
    val (data, settings) = localProfileAcademics()
    val now by profileClock()
    val alarmVolumePercent = remember(context, now) {
        runCatching {
            val am = context.getSystemService(AudioManager::class.java)
            val maxV = am?.getStreamMaxVolume(AudioManager.STREAM_ALARM) ?: 0
            val curV = am?.getStreamVolume(AudioManager.STREAM_ALARM) ?: 0
            if (maxV > 0) ((curV * 100f) / maxV).roundToInt() else 0
        }.getOrDefault(0)
    }
    val termStart = settings?.termMonday()
    val preview = remember(data, termStart, now, mode, earlyLead, normalLead, includeExams, skipWeekends) {
        courseAlarmPreview(data, termStart, now, mode, earlyLead, normalLead, includeExams, skipWeekends)
    }

    fun syncRealAlarms(showToast: Boolean = false) {
        val count = CourseAlarmScheduler.sync(context, data, settings)
        if (showToast) {
            context.profileToast(if (count > 0) "已调度未来 7 天共 $count 个原生课表闹钟" else "已更新课表闹钟状态")
        }
    }

    ProfileExperienceSheet("课表闹钟", onDismiss) {
        ExperienceCard {
            ProfileSwitch("开启课表闹钟", enabled, {
                prefs.edit { putBoolean("enabled", it) }
                syncRealAlarms(showToast = true)
            }, description = "独立 USAGE_ALARM 通道渐强响铃 · 默认关闭")
        }
        ExperienceCard("叫醒规则", enabled) {
            ProfileSegments(listOf("首节", "上午", "每段课"), mode, enabled) {
                prefs.edit { putInt("mode", it) }
                syncRealAlarms()
            }
            ProfileSlider("早八提前量", earlyLead, 25..60, " 分钟", enabled, onFinished = { syncRealAlarms() }) {
                prefs.edit { putInt("early_lead_minutes", it) }
            }
            ProfileSlider("常规课程提前量", normalLead, 15..45, " 分钟", enabled, onFinished = { syncRealAlarms() }) {
                prefs.edit { putInt("normal_lead_minutes", it) }
            }
            val snoozeOn by profileBoolean(prefs, "snooze", default = true)
            ProfileSwitch("贪睡提醒（5 分钟）", snoozeOn, {
                prefs.edit { putBoolean("snooze", it) }
                syncRealAlarms()
            }, enabled)
            ProfileSwitch("考试日自动调整", includeExams, {
                prefs.edit { putBoolean("include_exams", it) }
                syncRealAlarms()
            }, enabled)
            ProfileSwitch("跳过周末", skipWeekends, {
                prefs.edit { putBoolean("skip_weekends", it) }
                syncRealAlarms()
            }, enabled, "开启考试日调整后，周末仍可预览考试闹钟")
            ExperienceText("铃声来源")
            ProfileSegments(listOf("系统闹钟铃声", "内置清脆铃声"), toneMode, true) {
                prefs.edit { putInt(CourseAlarmScheduler.KEY_TONE_MODE, it) }
            }
            ExperienceText(
                if (alarmVolumePercent <= 10) {
                    "当前系统闹钟音量 ${alarmVolumePercent}%（偏低）：闹钟严格尊重系统闹钟音量，请调高系统闹钟音量以确保叫醒。"
                } else {
                    "当前系统闹钟音量 ${alarmVolumePercent}% · 走独立 USAGE_ALARM 通道，系统铃声不可读时自动切换内置铃声。"
                },
                secondary = true,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiquidButton(
                    text = "立即试听响铃",
                    onClick = { CourseAlarmScheduler.triggerTestRing(context) },
                    primary = true,
                    modifier = Modifier.weight(1f),
                )
                LiquidButton(
                    text = "5 秒后锁屏实测",
                    onClick = {
                        val ok = CourseAlarmScheduler.scheduleDelayedTestRing(context, 5)
                        context.profileToast(
                            if (ok) "已设好 5 秒后真响铃，现在可以锁屏测试"
                            else "未能排程测试闹钟，请检查精确闹钟权限",
                        )
                    },
                    primary = false,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        ExperienceCard("未来 7 天闹钟预览") {
            ExperienceText(
                when {
                    data.courses.items.isEmpty() -> data.emptyScheduleMessage()
                    termStart == null -> "请先设置教学周起始日期。"
                    else -> "按本机课表与当前规则预览"
                },
                secondary = true,
            )
            preview.forEach { day ->
                HorizontalDivider(thickness = 0.75.dp, color = IrisKeepsake.palette.outline)
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    ExperienceText("${day.date.format(profileDateFormat)} · ${profileWeekdays[day.date.dayOfWeek.value - 1]}")
                    if (day.alarms.isEmpty()) {
                        ExperienceText(day.emptyMessage, secondary = true)
                    }
                    day.alarms.forEach { alarm -> ExperienceText(alarm, secondary = true) }
                }
            }
        }
    }
}

@Composable
internal fun ChaoxingDdlSheet(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val prefs = profilePreferences("kxm_ddl_alert_prefs")
    val enabled by profileBoolean(prefs, "enabled")
    val lead by profileInt(prefs, "lead_index", 0..1, 0)
    var permissions by remember(context) { mutableStateOf(context.ddlPermissions()) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(context, lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) permissions = context.ddlPermissions()
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    val now by profileClock()
    val study = if (context.applicationContext is KeXiaoMiaoApp) {
        val viewModel: ChaoxingViewModel = hiltViewModel()
        val state by viewModel.uiState.collectAsStateWithLifecycle()
        state
    } else null
    val dashboard = study?.dashboard
    val upcoming = remember(dashboard, study?.settings?.ignoredCourses, study?.manualDone, now) {
        if (dashboard == null || dashboard.fetchedAtEpochMs <= 0L) {
            null
        } else {
            val works = ChaoxingParser.filterByIgnoredCourses(dashboard.works, study.settings.ignoredCourses) {
                listOf(it.course)
            }
            works.asSequence()
                .filter { it.uncommitted && !ChaoxingParser.isWorkExpired(it) }
                .distinctBy(ChaoxingParser::getWorkKey)
                .filterNot { ChaoxingParser.getWorkKey(it) in study.manualDone }
                .count { work ->
                    val minutes = ChaoxingParser.parseLeftTimeMinutes(work.leftTime)
                    val deadline = minutes?.let { dashboard.fetchedAtEpochMs + it * 60_000L }
                    deadline != null && deadline - now in 1..(72L * 60 * 60_000)
                }
        }
    }
    val leads = listOf("截止前 3 小时", "截止前 1 小时")

    fun syncDdlAlarms(showToast: Boolean = false) {
        val count = if (dashboard != null) {
            DdlAlertScheduler.sync(
                context = context,
                works = dashboard.works,
                fetchedAtEpochMs = dashboard.fetchedAtEpochMs,
                ignoredCourses = study.settings.ignoredCourses.toSet(),
                manualDone = study.manualDone.keys,
            )
        } else {
            DdlAlertScheduler.sync(context, emptyList(), 0L, emptySet(), emptySet())
        }
        if (showToast) {
            context.profileToast(if (count > 0) "已调度 $count 项学习通 DDL 强提醒" else "已更新 DDL 强提醒设置")
        }
    }

    ProfileExperienceSheet("学习通 DDL 强提醒", onDismiss) {
        ExperienceCard {
            ProfileSwitch("开启 DDL 强提醒", enabled, {
                prefs.edit { putBoolean("enabled", it) }
                syncDdlAlarms(showToast = true)
            }, description = "支持锁屏强提醒与 30 分钟贪睡 · 默认关闭")
        }
        ExperienceCard("提醒时间", enabled) {
            ProfileSegments(leads, lead, enabled) {
                prefs.edit { putInt("lead_index", it) }
                syncDdlAlarms()
            }
        }
        ExperienceMetric("未来 72 小时内待交作业", upcoming?.let { "$it 项" } ?: "—",
            when {
                study?.authExpired == true -> "学习通登录已过期"
                study?.error != null -> "学习通上次同步失败"
                upcoming == null -> "请先在学习通页同步作业"
                else -> "按本机已同步且有截止时间的作业统计"
            })
        ExperienceCard("权限检查") {
            PermissionRow("锁屏显示", permissions.lockScreen) { context.openLockScreenSettings() }
            PermissionRow("精确闹钟", permissions.exactAlarm) { context.openExactAlarmSettings() }
        }
        LiquidButton("试弹一次原生强提醒", {
            DdlAlertScheduler.launchPreview(context, leads[lead])
        }, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
internal fun TermReportDrawer(data: CampusSnapshot, onDismiss: () -> Unit) {
    val (_, settings) = localProfileAcademics()
    val now by profileClock()
    val week = settings?.termMonday()?.let { start -> teachingWeek(start, campusDate(now)) }
    val term = data.account?.semesterName.orEmpty()
    val report = remember(data, term) { summarizeProfileTerm(data, term) }

    ProfileExperienceSheet("学期小报告", onDismiss) {
        if (data.courses.items.isEmpty()) {
            ExperienceCard("暂无课表记录") {
                ExperienceText(data.emptyScheduleMessage(), secondary = true)
            }
        } else {
            ExperienceMetric(term.ifBlank { "当前学期" }, week?.let { "第 $it 周" } ?: "教学周待定",
                data.courses.trust.profileCacheNote())
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ExperienceMetric("课程总数", "${report.courseCount} 门", modifier = Modifier.weight(1f))
                ExperienceMetric("总学分", report.credits, modifier = Modifier.weight(1f))
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ExperienceMetric("最忙的一天", report.busiestDay, modifier = Modifier.weight(1f))
                ExperienceMetric("考试场次", report.examCount, modifier = Modifier.weight(1f))
            }
            ExperienceMetric("校园足迹", report.topVenue ?: "暂无上课地点",
                report.topVenue?.let { "${report.venueCount} 处课表地点 · 最常上课地点" })
            ExperienceCard("最常使用模块") {
                ExperienceText("本机暂无模块使用统计。", secondary = true)
            }
        }
    }
}

@Composable
internal fun WidgetsConfigPage(onBack: () -> Unit) {
    val context = LocalContext.current
    val prefs = profilePreferences(CampusWidgetStore.PREFS_NAME)
    val styleKey by profilePreference(prefs, "appearance_style") { getString("appearance_style", "glass") ?: "glass" }
    val savedOpacity by profileInt(prefs, "appearance_opacity", 35..100, 86)
    val weekends by profileBoolean(prefs, "appearance_show_weekend")
    val material = if (styleKey == "card") 1 else 0
    var opacityDraft by rememberSaveable { mutableStateOf<Int?>(null) }
    val opacity = opacityDraft ?: savedOpacity
    val glass = material == 0

    ProfileExperiencePage("桌面小组件", onBack) {
        ExperienceCard("一键添加到桌面") {
            ExperienceText("3 款原生矢量小组件均自动跟随系统深浅色 1 帧换肤，支持自由缩放。", secondary = true)
            LiquidButton(
                "添加「今日课表 · 4×2」到桌面",
                { context.pinProfileWidget(TodayScheduleWidgetProvider::class.java) },
                modifier = Modifier.fillMaxWidth(),
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiquidButton(
                    "整周课表 · 4×4",
                    { context.pinProfileWidget(WeekScheduleWidgetProvider::class.java) },
                    modifier = Modifier.weight(1f),
                    primary = false,
                )
                LiquidButton(
                    "校园状态 · 2×2",
                    { context.pinProfileWidget(CampusStatusWidgetProvider::class.java) },
                    modifier = Modifier.weight(1f),
                    primary = false,
                )
            }
        }
        ExperienceCard("外观样式") {
            ExperienceText("卡片材质")
            ProfileSegments(listOf("磨砂玻璃", "纯净卡片"), material) { idx ->
                CampusWidgetStore.saveAppearance(context, if (idx == 1) "card" else "glass", opacity, weekends)
            }
            ProfileSlider("不透明度", opacity, 35..100, "%", onFinished = {
                CampusWidgetStore.saveAppearance(context, styleKey, opacity, weekends)
                opacityDraft = null
            }) {
                opacityDraft = it
            }
            ProfileSwitch("整周课表显示周末", weekends, { show ->
                CampusWidgetStore.saveAppearance(context, styleKey, opacity, show)
            })
        }
        WidgetStylePreview("今日课表", "4×2", glass, opacity) {
            WidgetPreviewRow("高等数学", "08:00 · 公教1-101")
            WidgetPreviewRow("大学英语", "10:00 · 公教2-203")
        }
        WidgetStylePreview("整周课表", "4×4", glass, opacity) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                profileWeekdays.take(if (weekends) 7 else 5).forEach { day ->
                    val iris = IrisKeepsake.palette
                    Text(day.removePrefix("周"),
                        modifier = Modifier.background(iris.irisTint, CouiShape(6.dp)).padding(horizontal = 6.dp, vertical = 3.dp),
                        style = MaterialTheme.typography.labelSmall, color = iris.ink)
                }
            }
            ExperienceText("5 大节原生矢量网格 · 自动高亮今日列", secondary = true)
        }
        WidgetStylePreview("校园状态", "2×2", glass, opacity) {
            WidgetPreviewRow("最近考试", "3 天后")
            WidgetPreviewRow("学习通待办", "2 项")
            WidgetPreviewRow("宿舍电费", "48.5 度")
        }
    }
}

@Composable
internal fun ChargerDeviceStatusPage(onBack: () -> Unit) {
    val context = LocalContext.current
    val prefs = profilePreferences("kxm_charger_device_prefs")
    val devicePrefs = profilePreferences(chargerIdentityPrefs)
    val registered by profilePreference(devicePrefs, "device_token") { !getString("device_token", null).isNullOrBlank() }
    val revoked by profileBoolean(devicePrefs, "device_revoked")
    val bgPoll by profileBoolean(prefs, "background_poll")
    val liveIsland by profileBoolean(prefs, "live_island", default = true)
    var action by rememberSaveable { mutableStateOf<ChargerDeviceAction?>(null) }

    ProfileExperiencePage("充电设备与实况", onBack) {
        ExperienceMetric(
            "匿名设备凭证",
            when {
                revoked -> "已注销"
                registered -> "已激活"
                else -> "待激活"
            },
            "仅用于充电服务，与校园账号隔离",
        )
        ExperienceCard("充电提醒与实况") {
            StoredProfileSwitch(prefs, "favorite_slot_alert", "收藏站点空位提醒")
            ProfileSwitch("15 分钟后台轮询", bgPoll, { enabled ->
                prefs.edit { putBoolean("background_poll", enabled) }
                ChargePollScheduler.setPeriodicEnabled(context, enabled)
                context.profileToast(if (enabled) "已开启 15 分钟充电空位后台轮询" else "已关闭后台轮询")
            }, description = "使用系统 JobScheduler 省电轮询收藏站点空位")
            ProfileSwitch("充电实况窗 / 超级岛", liveIsland, { enabled ->
                prefs.edit { putBoolean("live_island", enabled) }
                if (!enabled) ChargeLiveIslandController.stop(context)
            }, description = "在充电桩详情中点击任意插口即可钉到顶部实况岛")
        }
        ExperienceCard("设备管理") {
            LiquidButton("轮换匿名设备凭证", { action = ChargerDeviceAction.ROTATE },
                modifier = Modifier.fillMaxWidth(), primary = false)
            LiquidButton("注销并重置设备状态", { action = ChargerDeviceAction.RESET },
                modifier = Modifier.fillMaxWidth(), primary = false, accentColor = MaterialTheme.colorScheme.error)
        }
    }
    action?.let { selected ->
        ProfileExperienceSheet(selected.title, { action = null }) {
            ExperienceText(selected.description, secondary = true)
            LiquidButton(selected.confirmLabel, onClick = {
                devicePrefs.edit {
                    remove("device_token")
                    remove("device_revoked")
                    if (selected == ChargerDeviceAction.ROTATE) putString("device_uid", UUID.randomUUID().toString())
                    else remove("device_uid")
                }
                if (selected == ChargerDeviceAction.RESET) {
                    ChargePollScheduler.setPeriodicEnabled(context, false)
                    ChargeLiveIslandController.stop(context)
                    prefs.edit {
                        remove("favorite_slot_alert")
                        remove("background_poll")
                        remove("live_island")
                    }
                }
                action = null
                context.profileToast(selected.feedback)
            }, modifier = Modifier.fillMaxWidth())
            LiquidButton("取消", { action = null }, modifier = Modifier.fillMaxWidth(), primary = false)
        }
    }
}

private enum class ChargerDeviceAction(
    val title: String,
    val description: String,
    val confirmLabel: String,
    val feedback: String,
) {
    ROTATE("轮换匿名设备凭证", "将更换本机匿名标识并移除旧令牌，下次访问充电服务时重新注册。", "确认轮换", "已更换本机匿名标识"),
    RESET("注销并重置设备状态", "将清除本机充电设备凭证并关闭这三项充电提醒设置。", "确认注销", "已清除本机充电设备状态"),
}

// Keep the charger repository's anonymous identity separate from the new page's preferences.
private const val chargerIdentityPrefs = "kexiaomiao_charge_device"

@Composable
private fun ProfileExperiencePage(
    title: String,
    onBack: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    LiquidDetailScaffold(title, onBack = onBack, modifier = Modifier.background(iris.ground)) { insets ->
        LazyColumn(
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(start = 16.dp, top = insets.calculateTopPadding() + 8.dp,
                end = 16.dp, bottom = insets.calculateBottomPadding() + 32.dp),
        ) {
            item {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProfileExperienceSheet(
    title: String,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(30.dp, 2.5f)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = shape,
        containerColor = iris.ground,
        contentColor = iris.ink,
        dragHandle = null,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp, top = 12.dp, bottom = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            LiquidCircleButton(onDismiss, size = 44.dp, contentDescription = "关闭") {
                Icon(Icons.Outlined.Close, contentDescription = null, modifier = Modifier.align(Alignment.Center), tint = iris.ink)
            }
        }
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = content,
        )
    }
}

@Composable
private fun ExperienceCard(
    title: String? = null,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(20.dp, 2.5f)
    IrisCard(modifier.fillMaxWidth().alpha(if (enabled) 1f else 0.48f).border(0.75.dp, iris.outline, shape), shape) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (title != null) {
                Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleSmall,
                    color = iris.ink, fontWeight = FontWeight.SemiBold)
            }
            content()
        }
    }
}

@Composable
private fun ExperienceText(text: String, secondary: Boolean = false) {
    Text(
        text = text,
        style = (if (secondary) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium)
            .copy(fontFeatureSettings = "tnum"),
        color = if (secondary) IrisKeepsake.palette.grey else IrisKeepsake.palette.ink,
    )
}

@Composable
private fun MetricValue(value: String) {
    Text(value, style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
        color = IrisKeepsake.palette.ink, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun ExperienceMetric(label: String, value: String, detail: String? = null, modifier: Modifier = Modifier) {
    ExperienceCard(modifier = modifier) {
        ExperienceText(label, secondary = true)
        MetricValue(value)
        detail?.let { ExperienceText(it, secondary = true) }
    }
}

@Composable
private fun ProfileSwitch(
    title: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
    enabled: Boolean = true,
    description: String? = null,
) {
    Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            ExperienceText(title)
            description?.let { ExperienceText(it, secondary = true) }
        }
        LiquidSwitch(checked, onCheckedChange = onChange, enabled = enabled,
            modifier = Modifier.semantics { contentDescription = title })
    }
}

@Composable
private fun StoredProfileSwitch(
    prefs: SharedPreferences,
    key: String,
    title: String,
    default: Boolean = false,
    enabled: Boolean = true,
) {
    val checked by profileBoolean(prefs, key, default)
    ProfileSwitch(title, checked, { prefs.edit { putBoolean(key, it) } }, enabled)
}

@Composable
private fun ProfileSegments(labels: List<String>, selection: Int, enabled: Boolean = true, onSelect: (Int) -> Unit) {
    if (enabled) {
        LiquidSegmentedControl(labels, selection, onSelect, Modifier.fillMaxWidth())
    } else {
        val iris = IrisKeepsake.palette
        val trackShape = CouiShape(22.dp)
        Row(
            Modifier.fillMaxWidth().heightIn(min = 40.dp)
                .background(iris.chipGround, trackShape).border(0.75.dp, iris.outline, trackShape)
                .semantics(mergeDescendants = true) { disabled() },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            labels.forEachIndexed { index, label ->
                Text(label, modifier = Modifier.weight(1f).padding(horizontal = 2.dp),
                    color = if (index == selection) iris.ink else iris.grey,
                    fontWeight = if (index == selection) FontWeight.SemiBold else FontWeight.Normal,
                    style = MaterialTheme.typography.labelMedium,
                    textAlign = TextAlign.Center)
            }
        }
    }
}

@Composable
private fun ProfileSlider(
    title: String,
    value: Int,
    range: IntRange,
    unit: String,
    enabled: Boolean = true,
    onFinished: (() -> Unit)? = null,
    onChange: (Int) -> Unit,
) {
    val iris = IrisKeepsake.palette
    Column {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            ExperienceText(title)
            ExperienceText("$value$unit", secondary = true)
        }
        Slider(
            value = value.toFloat(),
            onValueChange = { onChange(it.roundToInt()) },
            modifier = Modifier.semantics { contentDescription = title },
            enabled = enabled,
            valueRange = range.first.toFloat()..range.last.toFloat(),
            onValueChangeFinished = onFinished,
            colors = SliderDefaults.colors(thumbColor = iris.iris, activeTrackColor = iris.iris),
        )
    }
}

@Composable
private fun WidgetStylePreview(
    title: String,
    size: String,
    glass: Boolean,
    opacity: Int,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(15.dp, 2.5f)
    val alpha = opacity / 100f
    val fill = if (glass) {
        Modifier.background(Brush.linearGradient(listOf(iris.card.copy(alpha = alpha),
            iris.chip.copy(alpha = (alpha - 0.15f).coerceAtLeast(0f)))), shape)
    } else {
        Modifier.background(iris.card.copy(alpha = alpha), shape)
    }
    ExperienceCard("$title · $size") {
        Column(
            Modifier.fillMaxWidth().background(iris.irisTint, shape).padding(8.dp)
                .then(fill).border(0.75.dp, iris.outline, shape).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            content()
        }
        ExperienceText("样式预览 · 示例内容", secondary = true)
    }
}

@Composable
private fun WidgetPreviewRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        ExperienceText(label)
        ExperienceText(value, secondary = true)
    }
}

@Composable
private fun PermissionRow(label: String, status: String, openSettings: () -> Unit) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            ExperienceText(label)
            ExperienceText(status, secondary = true)
        }
        LiquidChip("去设置", selected = false, onClick = openSettings,
            modifier = Modifier.semantics { contentDescription = "${label}设置" })
    }
}

@Composable
private fun profilePreferences(name: String): SharedPreferences {
    val context = LocalContext.current.applicationContext
    return remember(context, name) { context.getSharedPreferences(name, Context.MODE_PRIVATE) }
}

@Composable
private fun profileBoolean(prefs: SharedPreferences, key: String, default: Boolean = false): State<Boolean> =
    profilePreference(prefs, key) { getBoolean(key, default) }

@Composable
private fun profileInt(prefs: SharedPreferences, key: String, range: IntRange, default: Int): State<Int> =
    profilePreference(prefs, key) { getInt(key, default).coerceIn(range) }

@Composable
private fun <T> profilePreference(prefs: SharedPreferences, key: String, read: SharedPreferences.() -> T): State<T> {
    val value = remember(prefs, key) { mutableStateOf(prefs.read()) }
    DisposableEffect(prefs, key) {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changed ->
            if (changed == key || changed == null) value.value = prefs.read()
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        value.value = prefs.read()
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    return value
}

@EntryPoint
@InstallIn(SingletonComponent::class)
internal interface ProfileExperienceLocalData {
    fun campusRepository(): CampusRepository
    fun nativePushManager(): NativePushManager
}

@Composable
private fun localProfileAcademics(): Pair<CampusSnapshot, AppSettings?> {
    val application = LocalContext.current.applicationContext
    val repository = remember(application) {
        (application as? KeXiaoMiaoApp)?.let {
            EntryPointAccessors.fromApplication(it, ProfileExperienceLocalData::class.java).campusRepository()
        }
    } ?: return CampusSnapshot() to null
    val data by repository.data.collectAsStateWithLifecycle()
    val settings by repository.settings.collectAsStateWithLifecycle(initialValue = null)
    return data to settings
}

@Composable
private fun profileClock(): State<Long> = produceState(System.currentTimeMillis()) {
    while (true) {
        delay(60_000 - value % 60_000)
        value = System.currentTimeMillis()
    }
}

private val profileWeekdays = listOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")
private val profileDateFormat = DateTimeFormatter.ofPattern("M月d日", Locale.SIMPLIFIED_CHINESE)
private val profileClockFormat = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(CampusZone)
private val profileRoomNumber = Regex("""[-－—]\d.*$|\d{3,}$""")

private fun campusDate(now: Long): LocalDate = Instant.ofEpochMilli(now).atZone(CampusZone).toLocalDate()

private fun teachingWeek(start: LocalDate, date: LocalDate): Int? =
    if (date < start) null else (ChronoUnit.WEEKS.between(start, date).toInt() + 1).takeIf { it in 1..52 }

private fun CampusSnapshot.emptyScheduleMessage(): String = when {
    courses.trust == DataTrustLevel.AUTH_EXPIRED -> "教务登录已过期，请登录后同步课表。"
    courses.trust == DataTrustLevel.NETWORK_OR_PARSE_ERROR -> "课表同步失败，本机暂无可用记录。"
    courses.trust == DataTrustLevel.NOT_INTEGRATED -> "课表暂未接入。"
    courses.trust == DataTrustLevel.TRUSTED_EMPTY -> "本学期暂无课程。"
    courses.hasSnapshot -> "上次同步的课表没有课程。"
    username.isBlank() -> "登录教务并同步课表后即可查看。"
    else -> "请先同步本学期课表。"
}

private fun DataTrustLevel?.profileCacheNote(): String? = when (this) {
    DataTrustLevel.AUTH_EXPIRED -> "教务登录已过期 · 显示本机记录"
    DataTrustLevel.STALE_CACHE, DataTrustLevel.NETWORK_OR_PARSE_ERROR -> "来自上次同步的本机记录"
    else -> null
}

private data class AlarmPreviewDay(val date: LocalDate, val alarms: List<String>, val emptyMessage: String)
private data class AlarmCandidate(val start: Long, val name: String, val exam: Boolean = false)

private fun courseAlarmPreview(
    data: CampusSnapshot,
    termStart: LocalDate?,
    now: Long,
    mode: Int,
    earlyLead: Int,
    normalLead: Int,
    includeExams: Boolean,
    skipWeekends: Boolean,
): List<AlarmPreviewDay> {
    val today = campusDate(now)
    val exams = if (includeExams) examOccurrences(data.exams.items).groupBy { it.date } else emptyMap()
    return List(7) { offset ->
        val date = today.plusDays(offset.toLong())
        val weekendSkipped = skipWeekends && date.dayOfWeek.value >= 6
        val week = termStart?.let { teachingWeek(it, date) }
        val candidates = buildList {
            exams[date].orEmpty().forEach { occurrence ->
                occurrence.start?.takeIf { it > now }?.let { add(AlarmCandidate(it, occurrence.exam.courseName, exam = true)) }
            }
            if (week != null && !weekendSkipped) {
                data.courses.items.asSequence().filter { it.dayOfWeek == date.dayOfWeek.value && week in it.weeks }
                    .distinctBy(CourseItem::startPeriod)
                    .forEach { course ->
                        PeriodSchedule.timesFor(course.startPeriod, date)?.first?.let { time ->
                            add(AlarmCandidate(date.atTime(time).atZone(CampusZone).toInstant().toEpochMilli(), course.name))
                        }
                    }
            }
        }.sortedWith(compareBy<AlarmCandidate> { it.start }.thenByDescending { it.exam })
        val picked = pickAlarmCandidates(candidates, mode)
        val alarms = picked.mapNotNull { item ->
            val hour = Instant.ofEpochMilli(item.start).atZone(CampusZone).hour
            val lead = if (item.exam || hour < 9) earlyLead else normalLead
            val ringAt = item.start - lead * 60_000L
            if (ringAt <= now + 10_000L) null
            else "${profileClockFormat.format(Instant.ofEpochMilli(ringAt))} · ${if (item.exam) "考试 · " else ""}${item.name}"
        }
        val emptyMessage = when {
            picked.isNotEmpty() -> "预计响铃时间已过"
            weekendSkipped -> "已跳过周末课程"
            data.courses.items.isEmpty() || termStart == null -> "课表待同步"
            else -> "没有符合规则的闹钟"
        }
        AlarmPreviewDay(date, alarms, emptyMessage)
    }
}

private fun pickAlarmCandidates(candidates: List<AlarmCandidate>, mode: Int): List<AlarmCandidate> = when (mode) {
    0 -> candidates.take(1)
    1 -> {
        val morning = candidates.filter { it.exam || Instant.ofEpochMilli(it.start).atZone(CampusZone).hour < 12 }
        val first = morning.firstOrNull()
        if (first == null) emptyList()
        else listOf(first) + morning.drop(1).filter { it.exam && it.start - first.start >= 45 * 60_000L }
    }
    else -> buildList {
        candidates.forEach { candidate ->
            val last = lastOrNull()
            if (last == null || candidate.start - last.start >= 30 * 60_000L) add(candidate)
        }
    }
}

private data class ProfileTermSummary(
    val courseCount: Int,
    val credits: String,
    val busiestDay: String,
    val examCount: String,
    val topVenue: String?,
    val venueCount: Int,
)

private fun summarizeProfileTerm(data: CampusSnapshot, term: String): ProfileTermSummary {
    val courses = data.courses.items
    val unique = courses.groupBy { it.id.ifBlank { it.name } }
    val termKey = profileTermKey(term)
    val gradeCredits = data.grades.items.filter { termKey.isNotEmpty() && profileTermKey(it.semester) == termKey }
        .groupBy { it.courseName.trim() }
    val knownCredits = unique.values.mapNotNull { slots ->
        slots.mapNotNull(CourseItem::credits).filter { it.isFinite() && it >= 0.0 }.maxOrNull()
            ?: gradeCredits[slots.first().name.trim()].orEmpty().map { it.credits }
                .filter { it.isFinite() && it >= 0.0 }.maxOrNull()
    }
    val busiestDay = courses.groupBy(CourseItem::dayOfWeek).filterKeys { it in 1..7 }
        .mapValues { (_, slots) -> slots.sumOf { (it.endPeriod - it.startPeriod + 1).coerceAtLeast(0) } }
        .toSortedMap().maxByOrNull { it.value }?.takeIf { it.value > 0 }?.key
    val venues = courses.mapNotNull { course ->
        val room = course.room.trim()
        room.replace(profileRoomNumber, "").trim().ifBlank { room }.takeIf(String::isNotBlank)
    }.groupBy { it }.mapValues { it.value.size }
    val exams = data.exams.items.filter {
        termKey.isEmpty() || it.semester.isBlank() || profileTermKey(it.semester) == termKey
    }
    val examCount = when {
        data.exams.items.isNotEmpty() || data.exams.hasSnapshot ||
            data.exams.trust == DataTrustLevel.TRUSTED_EMPTY -> "${exams.size} 场"
        else -> "待同步"
    }
    val credits = when {
        knownCredits.isEmpty() -> "待同步"
        knownCredits.size < unique.size -> "≥ ${String.format(Locale.ROOT, "%.1f", knownCredits.sum())}"
        else -> String.format(Locale.ROOT, "%.1f", knownCredits.sum())
    }
    return ProfileTermSummary(unique.size, credits, busiestDay?.let { profileWeekdays[it - 1] } ?: "—",
        examCount, venues.maxByOrNull { it.value }?.key, venues.size)
}

private fun profileTermKey(value: String): String = Normalizer.normalize(value, Normalizer.Form.NFKC)
    .filterNot(Char::isWhitespace)
    .replace('—', '-').replace('–', '-')
    .replace("第一学期", "1学期").replace("第二学期", "2学期")
    .replace("第1学期", "1学期").replace("第2学期", "2学期")
    .replace("一学期", "1学期").replace("二学期", "2学期")

private data class DdlPermissions(val lockScreen: String, val exactAlarm: String)

private fun Context.ddlPermissions(): DdlPermissions {
    val alarm = getSystemService(AlarmManager::class.java)
    val notifications = getSystemService(NotificationManager::class.java)
    val lockScreen = when {
        Build.VERSION.SDK_INT < 34 -> "由系统通知设置管理"
        ContextCompat.checkSelfPermission(this, Manifest.permission.USE_FULL_SCREEN_INTENT) != PackageManager.PERMISSION_GRANTED ->
            "未授权全屏锁屏提醒"
        notifications?.canUseFullScreenIntent() == true -> "已允许全屏锁屏提醒"
        else -> "未开启"
    }
    return DdlPermissions(
        lockScreen,
        when {
            Build.VERSION.SDK_INT < 31 -> "系统支持"
            alarm?.canScheduleExactAlarms() == true -> "已开启"
            else -> "未开启"
        },
    )
}

private fun Context.needsNotificationPermission(): Boolean = Build.VERSION.SDK_INT >= 33 &&
    ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

private fun Context.openNotificationSettings() = openProfileSettings(Settings.ACTION_APP_NOTIFICATION_SETTINGS)

private fun Context.openExactAlarmSettings() {
    if (Build.VERSION.SDK_INT >= 31) openProfileSettings(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, appSpecific = true)
    else profileToast("当前系统无需单独开启精确闹钟权限")
}

private fun Context.openLockScreenSettings() {
    if (Build.VERSION.SDK_INT >= 34 &&
        ContextCompat.checkSelfPermission(this, Manifest.permission.USE_FULL_SCREEN_INTENT) == PackageManager.PERMISSION_GRANTED
    ) {
        openProfileSettings(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, appSpecific = true)
    } else {
        openNotificationSettings()
    }
}

private fun Context.openProfileSettings(action: String, appSpecific: Boolean = false) {
    val packageUri = Uri.fromParts("package", packageName, null)
    val intent = Intent(action).apply {
        if (appSpecific) data = packageUri
        if (action == Settings.ACTION_APP_NOTIFICATION_SETTINGS) putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (!launchProfileSettings(intent) && !launchProfileSettings(fallback)) profileToast("未能打开系统设置")
}

private fun Context.launchProfileSettings(intent: Intent): Boolean = try {
    startActivity(intent)
    true
} catch (_: ActivityNotFoundException) {
    false
} catch (_: SecurityException) {
    false
}

private fun Context.pinProfileWidget(providerClass: Class<*> = TodayScheduleWidgetProvider::class.java) {
    val manager = AppWidgetManager.getInstance(this)
    val component = android.content.ComponentName(this, providerClass)
    when {
        !manager.isRequestPinAppWidgetSupported -> profileToast("请长按桌面空白处，从「小组件」里添加科小喵。")
        else -> {
            val requested = runCatching { manager.requestPinAppWidget(component, null, null) }.getOrDefault(false)
            if (requested) profileToast("已发送添加请求，请在桌面确认。")
            else profileToast("请长按桌面空白处，从「小组件」里添加科小喵。")
        }
    }
}
