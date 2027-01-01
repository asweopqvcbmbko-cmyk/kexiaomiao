package cn.edu.haust.campusassistant.feature.onboarding

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.push.PushSettings
import cn.edu.haust.campusassistant.core.push.notificationSettingsIntents
import cn.edu.haust.campusassistant.feature.parcels.ParcelLocalStore

internal enum class Access(
    val title: String,
    val purpose: String,
    val icon: ImageVector,
    val minSdk: Int = 26,
) {
    NOTIFICATIONS("消息通知", "用于课程、考试、作业截止、出分和充电提醒。可在推送设置中分别调整。", Icons.Outlined.NotificationsActive),
    LOCATION("使用期间定位", "用于校园地图和充电桩距离。可选大致位置，也可手动选择校区。", Icons.Outlined.LocationOn),
    EXACT("精确闹钟", "让课表闹钟和作业截止提醒按时触发。", Icons.Outlined.Alarm, 31),
    FULL_SCREEN("锁屏全屏提醒", "允许课表闹钟和作业强提醒在锁屏时显示全屏界面。", Icons.Outlined.Fullscreen, 34),
    LIVE("实时通知", "在支持的设备上显示课程进度和充电实况，需要先允许消息通知。", Icons.Outlined.Bolt, 36),
    BATTERY("后台运行", "若锁屏后提醒延迟，可取消电池优化限制，可能增加耗电。", Icons.Outlined.BatteryFull),
    DND("勿扰模式控制", "上课或自习时按设置调整系统勿扰模式。仍需在对应功能内打开联动。", Icons.Outlined.DoNotDisturbOn),
    PARCEL("取件码通知访问", "系统授权可读取其他应用通知。开启自动识别后，仅在本机处理菜鸟和淘宝的取件通知。也可以手动粘贴。", Icons.Outlined.Inventory2),
    INSTALL("安装应用更新", "仅在主动安装已核对来源的 APK 时需要。建议更新时再开启，用完可关闭。", Icons.Outlined.SystemUpdate),
}

internal fun availableAccess(sdk: Int): List<Access> = Access.entries.filter { sdk >= it.minSdk }

internal enum class AccessState(val label: String) {
    ALLOWED("已开启"), APPROXIMATE("大致位置"), MISSING("去授权"), UNKNOWN("去查看")
}

private fun Context.accessState(item: Access): AccessState = runCatching {
    fun granted(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    val sdk = Build.VERSION.SDK_INT
    val manager = getSystemService(NotificationManager::class.java)
    val enabled = when (item) {
        Access.NOTIFICATIONS -> NotificationManagerCompat.from(this).areNotificationsEnabled() &&
            (sdk < 33 || granted(Manifest.permission.POST_NOTIFICATIONS))
        Access.LOCATION -> when {
            granted(Manifest.permission.ACCESS_FINE_LOCATION) -> true
            granted(Manifest.permission.ACCESS_COARSE_LOCATION) -> return AccessState.APPROXIMATE
            else -> false
        }
        Access.EXACT -> sdk >= 31 && getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true
        Access.FULL_SCREEN -> sdk >= 34 && manager?.canUseFullScreenIntent() == true
        Access.LIVE -> sdk >= 36 && manager?.canPostPromotedNotifications() == true &&
            NotificationManagerCompat.from(this).areNotificationsEnabled()
        Access.BATTERY -> getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(packageName) == true
        Access.DND -> manager?.isNotificationPolicyAccessGranted == true
        Access.PARCEL -> ParcelLocalStore(this).isListenerGranted()
        Access.INSTALL -> packageManager.canRequestPackageInstalls()
    }
    if (enabled) AccessState.ALLOWED else AccessState.MISSING
}.getOrDefault(AccessState.UNKNOWN)

internal fun accessSettings(item: Access, packageName: String, sdk: Int, missing: Boolean = true): List<Intent> {
    val uri = Uri.fromParts("package", packageName, null)
    return buildList {
        when (item) {
            Access.NOTIFICATIONS -> addAll(notificationSettingsIntents(packageName, PushSettings.NOTIFICATIONS, sdk))
            Access.LIVE -> addAll(notificationSettingsIntents(packageName, PushSettings.PROMOTED_NOTIFICATIONS, sdk))
            Access.EXACT -> if (sdk >= 31) add(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, uri))
            Access.FULL_SCREEN -> if (sdk >= 34) add(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, uri))
            Access.DND -> add(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
            Access.PARCEL -> add(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            Access.INSTALL -> add(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, uri))
            Access.BATTERY -> {
                if (missing) add(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, uri))
                add(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
            Access.LOCATION -> Unit
        }
        add(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri))
    }
}

@Composable
internal fun PermissionChecklist() {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    var revision by remember { mutableIntStateOf(0) }
    var askedNotifications by rememberSaveable { mutableStateOf(false) }
    var askedLocation by rememberSaveable { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { revision++ }
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) revision++
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    val sdk = Build.VERSION.SDK_INT
    val states = remember(context, revision) { availableAccess(sdk).associateWith { context.accessState(it) } }
    AccessRows(states) { item ->
        val target = if (item == Access.LIVE && states[Access.NOTIFICATIONS] == AccessState.MISSING)
            Access.NOTIFICATIONS else item
        val missing = states[target] == AccessState.MISSING
        when {
            target == Access.NOTIFICATIONS && sdk >= 33 && missing && !askedNotifications &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED -> {
                askedNotifications = true
                launcher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            }
            target == Access.LOCATION && missing && !askedLocation -> {
                askedLocation = true
                launcher.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
            }
            else -> {
                val opened = accessSettings(target, context.packageName, sdk, missing).any {
                    runCatching { context.startActivity(it) }.isSuccess
                }
                if (!opened) Toast.makeText(context, "请在系统设置中找到科小喵，管理应用权限", Toast.LENGTH_LONG).show()
            }
        }
    }
}

@Composable
internal fun AccessRows(states: Map<Access, AccessState>, onChoose: (Access) -> Unit) {
    val iris = IrisKeepsake.palette
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("只开启需要的功能", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = iris.ink)
        Text("所有授权均可跳过。点选一项后再由系统确认，也可以稍后在「我的 → 权限管理」调整。",
            style = MaterialTheme.typography.bodyMedium, color = iris.body)
        states.forEach { (item, state) ->
            if (item == Access.EXACT || item == Access.BATTERY || item == Access.PARCEL) {
                val group = when (item) {
                    Access.EXACT -> "提醒与实况"
                    Access.BATTERY -> "后台与勿扰"
                    else -> "特殊访问"
                }
                Text(group, Modifier.padding(top = 4.dp).semantics { heading() },
                    style = MaterialTheme.typography.titleSmall, color = iris.ink, fontWeight = FontWeight.Bold)
            }
            val allowed = state == AccessState.ALLOWED || state == AccessState.APPROXIMATE
            val color = if (allowed) iris.hueTeal else iris.iris
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(iris.card)
                    .clickable(role = Role.Button, onClickLabel = "管理${item.title}") { onChoose(item) }
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(item.icon, null, Modifier.size(21.dp), tint = color)
                    Text(item.title, Modifier.weight(1f), color = iris.ink, style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold)
                    Text(state.label, Modifier.background(color.copy(alpha = 0.1f), CircleShape)
                        .padding(horizontal = 10.dp, vertical = 5.dp), color = color, style = MaterialTheme.typography.labelMedium)
                }
                Text(item.purpose, color = iris.body, style = MaterialTheme.typography.bodySmall)
            }
        }
        Text("账号和服务", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold, color = iris.ink)
        Text("教务账号用于课表、成绩、考试和电费。作业与课件需在「学习通」单独登录。取件码自动识别还需在「取件码」中开启。日历和文件由系统界面逐次确认，应用内悬浮猫无需系统悬浮窗权限。",
            style = MaterialTheme.typography.bodySmall, color = iris.body)
    }
}

@Composable
internal fun PermissionPage(onClose: () -> Unit, firstVisit: Boolean = false) {
    val iris = IrisKeepsake.palette
    LiquidDetailScaffold(
        title = "权限管理",
        modifier = Modifier.background(iris.ground),
        onBack = onClose,
        floatingBottom = if (firstVisit) ({
            Box(Modifier.fillMaxWidth().background(iris.ground).padding(16.dp), contentAlignment = Alignment.Center) {
                LiquidButton(text = "完成，进入科小喵", onClick = onClose, modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth())
            }
        }) else null,
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max = 620.dp).fillMaxWidth().verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 14.dp).navigationBarsPadding(),
            ) { PermissionChecklist() }
        }
    }
}
