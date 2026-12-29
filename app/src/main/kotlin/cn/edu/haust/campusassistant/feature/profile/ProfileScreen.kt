package cn.edu.haust.campusassistant.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SettingsBrightness
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.rounded.Alarm
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Forum
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.LocalUiStyle
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.WinterCatHeroBanner
import cn.edu.haust.campusassistant.core.designsystem.WinterCatScene
import cn.edu.haust.campusassistant.core.designsystem.AmbientGlassBackground
import cn.edu.haust.campusassistant.core.designsystem.FluidSubpageOverlay
import cn.edu.haust.campusassistant.core.designsystem.IosDivider
import cn.edu.haust.campusassistant.core.designsystem.IosSectionHeader
import cn.edu.haust.campusassistant.core.designsystem.IrisCard
import cn.edu.haust.campusassistant.core.designsystem.IrisDimens
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.LiquidButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidCircleButton
import cn.edu.haust.campusassistant.core.designsystem.LiquidDetailScaffold
import cn.edu.haust.campusassistant.core.designsystem.LiquidSegmentedControl
import cn.edu.haust.campusassistant.core.designsystem.LocalLiquidBackdrop
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.rememberOpticalBackdrop
import cn.edu.haust.campusassistant.core.network.RouteMode
import cn.edu.haust.campusassistant.data.CampusSnapshot
import com.itos.coui.shape.CouiShape
import com.kyant.backdrop.backdrops.layerBackdrop

enum class ProfileModal {
    ACCOUNT, THEME, PUSH, NETWORK, ABOUT, COURSE_ALARM, DDL, TERM_REPORT, WIDGETS, CHARGER_DEVICE, SUPPORT, FEEDBACK, GUIDE, UPDATE,
}

private enum class ProfileGroup(val title: String) {
    ACCOUNT("账号与安全"),
    PREFERENCES("个性化与提醒"),
    CAMPUS("校园扩展"),
    SUPPORT("支持与关于"),
}

private enum class ProfileAppearance(val key: String, val label: String, val icon: ImageVector) {
    SYSTEM("system", "跟随系统", Icons.Outlined.SettingsBrightness),
    LIGHT("light", "浅色模式", Icons.Outlined.WbSunny),
    DARK("dark", "深色纯黑", Icons.Outlined.DarkMode),
}

private data class ProfileRowModel(
    val group: ProfileGroup,
    val title: String,
    val icon: ImageVector,
    val badgeBg: Color,
    val onClick: () -> Unit,
    val value: String? = null,
    val keywords: String = "",
    val syncing: Boolean = false,
) {
    fun matches(terms: List<String>): Boolean {
        val searchable = listOfNotNull(title, group.title, value, keywords).joinToString(" ")
        return terms.all { searchable.contains(it, ignoreCase = true) }
    }
}

@Composable
fun ProfileScreen(
    data: CampusSnapshot,
    settings: AppSettings,
    busy: Boolean,
    hideFromRecents: Boolean,
    bottomPadding: Dp,
    themeMode: String,
    visualEffectMode: VisualEffectMode = VisualEffectMode.LIQUID_GLASS,
    onThemeModeChange: (String) -> Unit,
    onVisualEffectModeChange: (VisualEffectMode) -> Unit = {},
    onUiStyleChange: (UiStyle) -> Unit = {},
    onReplayOnboarding: () -> Unit = {},
    onPreviewNewYearSplash: () -> Unit = {},
    onLogin: () -> Unit,
    onSwitch: () -> Unit,
    onLogout: () -> Unit,
    onLiveChange: (Boolean) -> Unit,
    onLeadChange: (Int) -> Unit,
    onHideChange: (Boolean) -> Unit,
    onRouteChange: (RouteMode) -> Unit,
    onTestAlarm: () -> Unit,
    onLivePreview: () -> Unit,
    onCheckUpdate: () -> Unit = {},
    onOpenElectricity: () -> Unit = {},
    onRefreshData: () -> Unit = {},
    onDiagnostics: () -> Unit,
    initialModal: ProfileModal? = null,
    onDetailVisibilityChange: (Boolean) -> Unit = {},
    detailBackEnabled: Boolean = true,
) {
    val uiStyle = LocalUiStyle.current
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val iris = IrisKeepsake.palette
    val services = LocalProfileServices.current
    val listState = rememberLazyListState()
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var activeModal by rememberSaveable { mutableStateOf(initialModal) }
    var updateOpenedFromAbout by rememberSaveable { mutableStateOf(false) }
    var manageSchoolAccount by rememberSaveable(data.username) { mutableStateOf(false) }
    var showLogoutConfirmation by rememberSaveable(data.username) { mutableStateOf(false) }

    val signedIn = data.username.isNotBlank()
    val studentName = data.account?.studentName?.takeIf(String::isNotBlank)
    val appearance = ProfileAppearance.entries.firstOrNull { it.key == themeMode } ?: ProfileAppearance.SYSTEM
    val versionTag = "v${BuildConfig.VERSION_NAME}"
    val routeMode = RouteMode.entries.firstOrNull { it.name == settings.routeMode } ?: RouteMode.AUTO

    val open: (ProfileModal) -> Unit = {
        focus.clearFocus()
        activeModal = it
    }
    val closeSheet: () -> Unit = { activeModal = null }
    val closeDetail: () -> Unit = {
        activeModal = if (activeModal == ProfileModal.UPDATE && updateOpenedFromAbout) ProfileModal.ABOUT else null
        updateOpenedFromAbout = false
    }
    val accountActionsOpen = activeModal == ProfileModal.ACCOUNT || manageSchoolAccount
    val closeAccountActions: () -> Unit = {
        manageSchoolAccount = false
        if (activeModal == ProfileModal.ACCOUNT) activeModal = null
    }
    val showDetail = when (activeModal) {
        ProfileModal.NETWORK, ProfileModal.PUSH, ProfileModal.WIDGETS, ProfileModal.CHARGER_DEVICE,
        ProfileModal.SUPPORT, ProfileModal.FEEDBACK, ProfileModal.GUIDE, ProfileModal.UPDATE, ProfileModal.ABOUT -> true
        else -> false
    }
    var lastDetailModal by rememberSaveable { mutableStateOf<ProfileModal?>(null) }
    LaunchedEffect(activeModal, showDetail) {
        if (showDetail && activeModal != null) {
            lastDetailModal = activeModal
        }
    }
    val reportDetailVisibility by rememberUpdatedState(onDetailVisibilityChange)
    LaunchedEffect(showDetail) { reportDetailVisibility(showDetail) }
    DisposableEffect(Unit) {
        onDispose { reportDetailVisibility(false) }
    }

    Box(Modifier.fillMaxSize()) {
        val rows = listOf(
            ProfileRowModel(
                ProfileGroup.ACCOUNT, "教务账号", Icons.Rounded.Person, Color(0xFF1E88E5),
                onClick = {
                    focus.clearFocus()
                    if (signedIn && !data.authExpired) {
                        manageSchoolAccount = true
                    } else {
                        onLogin()
                    }
                },
                value = when {
                    !signedIn -> "未登录"
                    data.authExpired -> "登录已过期"
                    else -> studentName ?: data.username
                },
                keywords = "学号 登录 统一认证",
            ),
            ProfileRowModel(
                ProfileGroup.ACCOUNT, "数据同步", Icons.Rounded.Sync, Color(0xFF22C55E),
                onClick = {
                    when {
                        !signedIn -> context.profileToast("请先登录教务账号后再同步课表与考试")
                        !busy && !services.refreshing -> onRefreshData()
                        else -> Unit
                    }
                },
                value = if (services.refreshing) "正在同步…" else "立即同步",
                keywords = "刷新 课表 考试",
                syncing = services.refreshing,
            ),
            ProfileRowModel(
                ProfileGroup.ACCOUNT, "存储与安全", Icons.Rounded.Shield, Color(0xFF0EA5E9),
                onClick = { open(ProfileModal.NETWORK) }, value = "缓存与凭据",
                keywords = "隐私 密码 线路 清除 会话",
            ),
            ProfileRowModel(
                ProfileGroup.PREFERENCES, "外观主题", Icons.Rounded.Palette, Color(0xFFF59E0B),
                onClick = { open(ProfileModal.THEME) }, value = if (uiStyle == UiStyle.WINTER) "冬夜 UI · ${appearance.label}" else appearance.label,
                keywords = "界面风格 经典 UI 冬夜 测试版 跟随系统 浅色模式 深色纯黑 液态玻璃 凝光流光 低功耗",
            ),
            ProfileRowModel(
                ProfileGroup.PREFERENCES, "推送与提醒", Icons.Rounded.Notifications, Color(0xFFEF4444),
                onClick = { open(ProfileModal.PUSH) },
                keywords = "通知 课程实况窗 课前提醒 勿扰",
            ),
            ProfileRowModel(
                ProfileGroup.PREFERENCES, "真响铃闹钟", Icons.Rounded.Alarm, Color(0xFF3B82F6),
                onClick = { open(ProfileModal.COURSE_ALARM) }, keywords = "课表 铃声",
            ),
            ProfileRowModel(
                ProfileGroup.PREFERENCES, "学习通 3h DDL", Icons.Rounded.Warning, Color(0xFFF97316),
                onClick = { open(ProfileModal.DDL) }, keywords = "超星 截止 作业 强提醒",
            ),
            ProfileRowModel(
                ProfileGroup.CAMPUS, "学期小报告", Icons.Rounded.BarChart, Color(0xFF8B5CF6),
                onClick = { open(ProfileModal.TERM_REPORT) }, value = "本机足迹", keywords = "统计 总结",
            ),
            ProfileRowModel(
                ProfileGroup.CAMPUS, "桌面小组件", Icons.Rounded.Dashboard, Color(0xFF1E88E5),
                onClick = { open(ProfileModal.WIDGETS) }, keywords = "桌面 小部件 Widget",
            ),
            ProfileRowModel(
                ProfileGroup.CAMPUS, "充电设备与实况", Icons.Rounded.Bolt, Color(0xFF14B8A6),
                onClick = { open(ProfileModal.CHARGER_DEVICE) }, keywords = "充电桩 匿名设备",
            ),
            ProfileRowModel(
                ProfileGroup.SUPPORT, "支持开发者", Icons.Rounded.Favorite, Color(0xFFEC4899),
                onClick = { open(ProfileModal.SUPPORT) }, value = "共建致谢", keywords = "赞赏 捐赠 贡献者 开源",
            ),
            ProfileRowModel(
                ProfileGroup.SUPPORT, "反馈交流", Icons.Rounded.Forum, Color(0xFF0EA5E9),
                onClick = { open(ProfileModal.FEEDBACK) }, value = "QQ 群", keywords = "日志 诊断 自检 问题 Issues",
            ),
            ProfileRowModel(
                ProfileGroup.SUPPORT, "河科大生存指北", Icons.Rounded.AutoStories, Color(0xFF14B8A6),
                onClick = { open(ProfileModal.GUIDE) }, value = "开源指南", keywords = "新生 校园网",
            ),
            ProfileRowModel(
                ProfileGroup.SUPPORT, "软件更新", Icons.Rounded.SystemUpdate, Color(0xFF6366F1),
                onClick = { open(ProfileModal.UPDATE) },
                value = when {
                    services.update.checking -> "正在检查…"
                    services.update.available != null -> "发现新版本"
                    else -> versionTag
                },
                keywords = "版本 升级 发布 Beta",
            ),
        )
        val terms = searchQuery.trim().split(Regex("\\s+")).filter(String::isNotBlank)
        val filteredRows = rows.filter { it.matches(terms) }
        val rowsByGroup = filteredRows.groupBy(ProfileRowModel::group)
        val showBrand = terms.all { "科小喵 关于应用 隐私 开源许可 新手引导 $versionTag".contains(it, ignoreCase = true) }

        LiquidDetailScaffold(
            title = "我的",
            titleStyle = MaterialTheme.typography.headlineLarge.copy(fontWeight = FontWeight.Bold),
            modifier = Modifier.background(iris.ground),
            headerExtra = {
                Row(
                    modifier = Modifier.fillMaxWidth()
                        .heightIn(min = 42.dp)
                        .clip(CouiShape(22.dp, 2.5f))
                        .background(iris.chip)
                        .padding(start = 14.dp, end = 6.dp, top = 3.dp, bottom = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.Search, null, tint = iris.grey, modifier = Modifier.size(18.dp))
                    Box(Modifier.weight(1f).padding(vertical = 9.dp)) {
                        if (searchQuery.isEmpty()) {
                            Text("搜索设置项", style = MaterialTheme.typography.bodyMedium, color = iris.grey)
                        }
                        BasicTextField(
                            value = searchQuery,
                                onValueChange = {
                                    searchQuery = it
                                    listState.requestScrollToItem(0)
                                },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = iris.ink),
                            cursorBrush = SolidColor(iris.iris),
                            modifier = Modifier.fillMaxWidth().semantics { contentDescription = "搜索设置项" },
                        )
                    }
                    if (searchQuery.isNotEmpty()) {
                            LiquidCircleButton(
                                onClick = {
                                    searchQuery = ""
                                    listState.requestScrollToItem(0)
                                },
                                size = 34.dp,
                                contentDescription = "清空搜索",
                            ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = null,
                                modifier = Modifier.align(Alignment.Center).size(17.dp),
                                tint = iris.ink,
                            )
                        }
                    }
                }
            },
        ) { headerInsets ->
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                state = listState,
                contentPadding = PaddingValues(
                    start = IrisDimens.SidePadding,
                    top = headerInsets.calculateTopPadding() + 8.dp,
                    end = IrisDimens.SidePadding,
                    bottom = bottomPadding + 16.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (showBrand) {
                    item(key = "app_identity") {
                        if (uiStyle == UiStyle.WINTER) {
                            WinterCatHeroBanner(
                                scene = WinterCatScene.PROFILE,
                                eyebrow = "科小喵 · $versionTag",
                                showAppIcon = true,
                                headline = "你好，${studentName ?: "同学"}",
                                subtitle = "河南科技大学 · 点击查看关于",
                                minHeight = 152.dp,
                                onClick = { open(ProfileModal.ABOUT) },
                            )
                        } else ProfileBrandCard(versionTag, onClick = { open(ProfileModal.ABOUT) })
                    }
                }
                ProfileGroup.entries.forEach { group ->
                    val rows = rowsByGroup[group].orEmpty()
                    if (rows.isNotEmpty()) {
                        item(key = group.name) { ProfileGroupCard(group.title, rows) }
                    }
                }
                if (filteredRows.isEmpty() && !showBrand) {
                    item {
                        Text("没有匹配的设置项", style = MaterialTheme.typography.bodyMedium, color = iris.grey)
                    }
                }
            }
        }

        FluidSubpageOverlay(
            visible = showDetail,
            onDismiss = closeDetail,
            enableEdgeSwipeBack = true,
            backEnabled = showDetail && detailBackEnabled && !accountActionsOpen,
        ) {
            AmbientGlassBackground {
                when (lastDetailModal) {
                    ProfileModal.NETWORK -> CompositionLocalProvider(
                        LocalProfileServices provides services.copy(
                            onManageSchoolAccount = if (signedIn) ({ manageSchoolAccount = true }) else null,
                        ),
                    ) {
                        StorageSecurityPage(
                            data = data,
                            hideFromRecents = hideFromRecents,
                            onHideChange = onHideChange,
                            routeMode = routeMode,
                            onRouteChange = onRouteChange,
                            onClearCache = services.onClearCache ?: { context.profileToast("暂时无法清除本地业务缓存") },
                            onLogoutChaoxing = services.onLogoutChaoxing ?: { context.profileToast("暂时无法退出学习通会话") },
                            onClearAllCredentials = services.onClearAllCredentials ?: { context.profileToast("暂时无法清除登录凭据") },
                            onBack = closeDetail,
                        )
                    }
                    ProfileModal.PUSH -> PushRemindersPage(
                        liveEnabled = settings.liveCourseEnabled,
                        leadMinutes = settings.remindLeadMinutes,
                        onLiveChange = onLiveChange,
                        onLeadChange = onLeadChange,
                        onTestAlarm = onTestAlarm,
                        onLivePreview = onLivePreview,
                        onBack = closeDetail,
                    )
                    ProfileModal.WIDGETS -> WidgetsConfigPage(onBack = closeDetail)
                    ProfileModal.CHARGER_DEVICE -> ChargerDeviceStatusPage(onBack = closeDetail)
                    ProfileModal.SUPPORT -> SupportDeveloperPage(onBack = closeDetail)
                    ProfileModal.FEEDBACK -> FeedbackExchangePage(onOpenDiagnostics = onDiagnostics, onBack = closeDetail)
                    ProfileModal.GUIDE -> InAppWebGuidePage(onBack = closeDetail)
                    ProfileModal.UPDATE -> SoftwareUpdatePage(
                        versionName = BuildConfig.VERSION_NAME,
                        versionCode = BuildConfig.VERSION_CODE,
                        onCheckUpdate = onCheckUpdate,
                        onBack = closeDetail,
                    )
                    ProfileModal.ABOUT -> AboutAppPage(
                        versionTag = versionTag,
                        termWeek = services.termWeek,
                        onReplayOnboarding = {
                            closeDetail()
                            onReplayOnboarding()
                        },
                        onPreviewNewYearSplash = onPreviewNewYearSplash,
                        onOpenUpdate = {
                            updateOpenedFromAbout = true
                            open(ProfileModal.UPDATE)
                        },
                        onBack = closeDetail,
                    )
                    else -> Unit
                }
            }
        }
    }

    when (activeModal) {
        ProfileModal.THEME -> ProfileSheet(onDismiss = closeSheet) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "外观主题",
                    modifier = Modifier.weight(1f).semantics { heading() },
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                LiquidCircleButton(onClick = closeSheet, contentDescription = "关闭", size = 44.dp) {
                    Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.align(Alignment.Center), tint = iris.ink)
                }
            }
            ProfileSettingCard {
                Text("界面风格", style = MaterialTheme.typography.titleSmall, color = iris.body)
                LiquidSegmentedControl(
                    items = UiStyle.entries.map { it.title },
                    selectedIndex = uiStyle.ordinal,
                    onSelect = { onUiStyleChange(UiStyle.entries[it]) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(uiStyle.description + " · 随时切回，不影响账户与资料", style = MaterialTheme.typography.bodySmall, color = iris.grey)
            }
            ProfileSettingCard {
                ProfileAppearanceCards(appearance, onThemeModeChange)
            }
            ProfileSettingCard {
                Text("视觉效果", style = MaterialTheme.typography.titleSmall, color = iris.body)
                LiquidSegmentedControl(
                    items = VisualEffectMode.entries.map { it.title },
                    selectedIndex = visualEffectMode.ordinal,
                    onSelect = { onVisualEffectModeChange(VisualEffectMode.entries[it]) },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(visualEffectMode.subtitle, style = MaterialTheme.typography.bodySmall, color = iris.grey)
            }
        }
        ProfileModal.COURSE_ALARM -> CourseAlarmDrawer(onDismiss = closeSheet)
        ProfileModal.DDL -> ChaoxingDdlSheet(onDismiss = closeSheet)
        ProfileModal.TERM_REPORT -> TermReportDrawer(data = data, onDismiss = closeSheet)
        else -> Unit
    }

    if (accountActionsOpen) {
        ProfileSheet(onDismiss = closeAccountActions) {
            Text("教务账号", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (signedIn) {
                Text(
                    text = listOfNotNull(
                        studentName,
                        data.username,
                        data.account?.semesterName?.takeIf(String::isNotBlank),
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                    color = iris.body,
                )
                if (data.authExpired) {
                    Text("当前登录已过期，请重新验证", color = iris.hueRose, style = MaterialTheme.typography.bodySmall)
                    LiquidButton(
                        text = "重新登录",
                        onClick = {
                            closeAccountActions()
                            onLogin()
                        },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    LiquidButton(
                        text = "切换账号",
                        onClick = {
                            closeAccountActions()
                            onSwitch()
                        },
                        enabled = !busy,
                        primary = false,
                        modifier = Modifier.weight(1f),
                    )
                    LiquidButton(
                        text = "退出登录",
                        onClick = { showLogoutConfirmation = true },
                        enabled = !busy,
                        primary = false,
                        accentColor = MaterialTheme.colorScheme.error,
                        modifier = Modifier.weight(1f),
                    )
                }
            } else {
                Text("登录后自动同步课表、成绩、考表与宿舍电费", color = iris.grey)
                LiquidButton(
                    text = "登录校园账号",
                    onClick = {
                        closeAccountActions()
                        onLogin()
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }

    if (showLogoutConfirmation && signedIn && accountActionsOpen) {
        Dialog(onDismissRequest = { showLogoutConfirmation = false }) {
            CompositionLocalProvider(LocalLiquidBackdrop provides null) {
                IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(24.dp, 2.5f)) {
                    Column(
                        modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("退出教务登录？", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text(
                            "将清除本机保存的教务凭据与账号缓存。",
                            style = MaterialTheme.typography.bodyMedium,
                            color = iris.body,
                        )
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            LiquidButton(
                                onClick = { showLogoutConfirmation = false },
                                primary = false,
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                            ) { Text("取消") }
                            LiquidButton(
                                onClick = {
                                    showLogoutConfirmation = false
                                    closeAccountActions()
                                    onLogout()
                                },
                                enabled = !busy,
                                accentColor = MaterialTheme.colorScheme.error,
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                            ) { Text("确认退出") }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProfileSheet(
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val iris = IrisKeepsake.palette
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = iris.ground,
        contentColor = iris.ink,
        shape = CouiShape(26.dp, 2.5f),
    ) {
        val backdrop = rememberOpticalBackdrop()
        Box(Modifier.fillMaxWidth()) {
            Box(
                Modifier.matchParentSize()
                    .then(if (backdrop != null) Modifier.layerBackdrop(backdrop) else Modifier)
                    .background(iris.ground),
            )
            CompositionLocalProvider(LocalLiquidBackdrop provides backdrop) {
                Column(
                    modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState())
                        .padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    content = content,
                )
            }
        }
    }
}

@Composable
private fun ProfileGroupCard(title: String, rows: List<ProfileRowModel>) {
    val iris = IrisKeepsake.palette
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        IosSectionHeader(title, modifier = Modifier.semantics { heading() })
        IrisCard(Modifier.fillMaxWidth()) {
            Column(Modifier.fillMaxWidth()) {
                rows.forEachIndexed { index, row ->
                    Row(
                        modifier = Modifier.fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .clickable(role = Role.Button, onClick = row.onClick)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        // 1:1 SleepDown 设置页轻量彩色矢量图标（无厚重方块底衬，清透统一）
                        Box(
                            modifier = Modifier.size(26.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = row.icon,
                                contentDescription = null,
                                tint = row.badgeBg,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(
                                row.title,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.Medium,
                                color = iris.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        row.value?.let {
                            Text(
                                it,
                                modifier = Modifier.widthIn(max = 128.dp),
                                style = MaterialTheme.typography.bodyMedium,
                                color = iris.grey,
                                textAlign = TextAlign.End,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (row.syncing) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(17.dp),
                                color = iris.iris,
                                strokeWidth = 2.dp,
                            )
                        } else {
                            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = iris.faint, modifier = Modifier.size(18.dp))
                        }
                    }
                    if (index < rows.lastIndex) {
                        IosDivider(startIndent = 58.dp, endIndent = 0.dp)
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileAppearanceCards(selected: ProfileAppearance, onSelect: (String) -> Unit) {
    val iris = IrisKeepsake.palette
    val shape = CouiShape(14.dp, 2.5f)
    Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ProfileAppearance.entries.forEach { appearance ->
            val active = appearance == selected
            val color = if (active) iris.iris else iris.ink
            Column(
                modifier = Modifier.weight(1f).heightIn(min = 80.dp)
                    .clip(shape)
                    .background(if (active) iris.irisTint else iris.ground)
                    .border(Dp.Hairline, if (active) iris.iris else iris.outline, shape)
                    .selectable(selected = active, role = Role.RadioButton, onClick = { onSelect(appearance.key) })
                    .padding(horizontal = 4.dp, vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
            ) {
                Icon(appearance.icon, contentDescription = null, modifier = Modifier.size(23.dp), tint = color)
                Text(
                    appearance.label,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                    textAlign = TextAlign.Center,
                    color = color,
                )
            }
        }
    }
}

@Composable
private fun ProfileSettingCard(content: @Composable ColumnScope.() -> Unit) {
    IrisCard(Modifier.fillMaxWidth(), shape = CouiShape(20.dp, 2.5f)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}
