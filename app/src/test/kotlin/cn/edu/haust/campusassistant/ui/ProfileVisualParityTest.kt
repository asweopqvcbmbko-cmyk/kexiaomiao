package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.data.CampusSnapshot
import cn.edu.haust.campusassistant.feature.auth.LocalManualSchoolLogin
import cn.edu.haust.campusassistant.feature.auth.LoginSheet
import cn.edu.haust.campusassistant.feature.main.CampusLoginState
import cn.edu.haust.campusassistant.feature.profile.LocalProfileServices
import cn.edu.haust.campusassistant.feature.profile.ProfileScreen
import cn.edu.haust.campusassistant.feature.profile.ProfileServices
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowToast

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class ProfileVisualParityTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun setProfile(
        dark: Boolean = false,
        data: CampusSnapshot = CampusSnapshot(username = "test-user"),
        refreshing: () -> Boolean = { false },
        onLogin: () -> Unit = {},
        onLogout: () -> Unit = {},
        onRefresh: () -> Unit = {},
        onUiStyle: (UiStyle) -> Unit = {},
    ) {
        composeRule.setContent {
            var uiStyle by remember { mutableStateOf(UiStyle.CLASSIC) }
            KeXiaoMiaoTheme(darkTheme = dark, uiStyle = uiStyle) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    CompositionLocalProvider(LocalProfileServices provides ProfileServices(refreshing = refreshing())) {
                        ProfileScreen(
                            data = data,
                            settings = AppSettings(
                                activeUsername = data.username,
                                liveCourseEnabled = true,
                                remindLeadMinutes = 15,
                            ),
                            busy = false,
                            hideFromRecents = dark,
                            bottomPadding = 96.dp,
                            themeMode = if (dark) "dark" else "system",
                            onThemeModeChange = {},
                            onUiStyleChange = { uiStyle = it; onUiStyle(it) },
                            onLogin = onLogin,
                            onSwitch = {},
                            onLogout = onLogout,
                            onLiveChange = {},
                            onLeadChange = {},
                            onHideChange = {},
                            onRouteChange = {},
                            onTestAlarm = {},
                            onLivePreview = {},
                            onDiagnostics = {},
                            onRefreshData = onRefresh,
                        )
                    }
                }
            }
        }
    }

    @Test
    fun switchWinterAndBackFromProfileAppearance() {
        var selected = UiStyle.CLASSIC
        setProfile(onUiStyle = { selected = it })
        composeRule.onNodeWithContentDescription("搜索设置项").performTextReplacement("冬夜")
        composeRule.onNodeWithText("外观主题").performClick()
        composeRule.onNodeWithText("界面风格").assertIsDisplayed()
        composeRule.onNodeWithText(UiStyle.WINTER.title).performClick()
        composeRule.waitForIdle()
        assertEquals(UiStyle.WINTER, selected)
        composeRule.onNodeWithText("晴空蓝").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/ui_style_winter.png")
        composeRule.onNodeWithText(UiStyle.CLASSIC.title).performClick()
        composeRule.waitForIdle()
        assertEquals(UiStyle.CLASSIC, selected)
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/ui_style_classic.png")
    }

    @Test
    fun profileScreen_lightTheme() {
        setProfile()
        composeRule.onNodeWithText("我的").assertIsDisplayed()
        composeRule.onNodeWithText("教务账号").assertIsDisplayed()
        composeRule.onNodeWithText("存储与安全").assertIsDisplayed()
        composeRule.onNodeWithText("推送与提醒").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/profile_light.png")
    }

    @Test
    fun profileScreen_darkTheme() {
        setProfile(dark = true)
        composeRule.onNodeWithText("我的").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/profile_dark.png")
    }

    @Test
    fun profileAboutPage_opensFromBrandCard() {
        setProfile()
        composeRule.onNodeWithText("关于应用 ›").performClick()
        composeRule.onNodeWithText("关于应用").assertIsDisplayed()
        composeRule.onNodeWithText("项目仓库").assertIsDisplayed()
        composeRule.onNodeWithText("隐私政策与数据安全声明").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/profile_about_light.png")
    }

    @Test
    fun searchFindsEntriesBySynonymsAndThemeSheetCanClose() {
        setProfile()
        val search = composeRule.onNodeWithContentDescription("搜索设置项")
        for ((query, title) in listOf(
            "桌" to "桌面小组件",
            "小组件" to "桌面小组件",
            "缓 凭据" to "存储与安全",
            "闹钟" to "真响铃闹钟",
            "学习通 ddl" to "学习通 3h DDL",
            "报 学期" to "学期小报告",
            "充 实况 电" to "充电设备与实况",
            "反馈 日志 诊断" to "反馈交流",
            "指南" to "河科大生存指北",
            "更新" to "软件更新",
            "隐私" to "存储与安全",
            "关于" to "关于应用 ›",
            "赞 支持" to "支持开发者",
            "液态玻璃" to "外观主题",
        )) {
            search.performTextReplacement(query)
            composeRule.onNodeWithText(title).assertIsDisplayed()
        }
        composeRule.onNodeWithText("外观主题").performClick()
        composeRule.onNode(hasText("跟随系统") and hasAnyAncestor(isDialog())).assertIsDisplayed()
        composeRule.onNodeWithText("浅色模式").assertIsDisplayed()
        composeRule.onNodeWithText("深色纯黑").assertIsDisplayed()
        composeRule.onNodeWithText("凝光流光").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.onNodeWithText("我的").assertIsDisplayed()
    }

    @Test
    fun signedOutAccountOpensLoginDirectly() {
        var loginCount = 0
        setProfile(data = CampusSnapshot(), onLogin = { loginCount++ })
        composeRule.onNodeWithText("教务账号").performClick()
        composeRule.runOnIdle { assertEquals(1, loginCount) }
    }

    @Test
    fun signedInAccountOpensManagementAndShowsSyncProgress() {
        var loginCount = 0
        var refreshCount = 0
        val refreshing = mutableStateOf(false)
        setProfile(
            refreshing = { refreshing.value },
            onLogin = { loginCount++ },
            onRefresh = { refreshCount++ },
        )
        composeRule.onNodeWithText("数据同步").performClick()
        composeRule.runOnIdle {
            assertEquals(0, loginCount)
            assertEquals(1, refreshCount)
            refreshing.value = true
        }
        composeRule.onNodeWithText("正在同步…").assertIsDisplayed()
        composeRule.onNodeWithText("数据同步").performClick()
        composeRule.runOnIdle { assertEquals(1, refreshCount) }
        composeRule.onNodeWithText("教务账号").performClick()
        composeRule.onNodeWithText("切换账号").assertIsDisplayed()
        composeRule.runOnIdle { assertEquals(0, loginCount) }
    }

    @Test
    fun signedOutSyncShowsLoginPrompt() {
        var refreshCount = 0
        setProfile(data = CampusSnapshot(), onRefresh = { refreshCount++ })
        composeRule.onNodeWithText("数据同步").performClick()
        composeRule.runOnIdle {
            assertEquals(0, refreshCount)
            assertEquals("请先登录教务账号后再同步课表与考试", ShadowToast.getTextOfLatestToast())
        }
    }

    @Test
    fun logoutConfirmation_separatesActionsAndRequiresConfirmation() {
        var logoutCount = 0
        setProfile(onLogout = { logoutCount++ })
        composeRule.onNodeWithText("存储与安全").performClick()
        composeRule.onNodeWithText("管理教务账号").performClick()
        composeRule.onNodeWithText("退出登录").performClick()
        val cancel = composeRule.onNodeWithText("取消").assertIsDisplayed()
        val confirm = composeRule.onNodeWithText("确认退出").assertIsDisplayed()
        assertTrue(cancel.fetchSemanticsNode().boundsInRoot.right < confirm.fetchSemanticsNode().boundsInRoot.left)
        cancel.performClick()
        composeRule.runOnIdle { assertEquals(0, logoutCount) }

        composeRule.onNodeWithText("退出登录").performClick()
        confirm.performClick()
        composeRule.runOnIdle { assertEquals(1, logoutCount) }
    }

    @Test
    fun manualSchoolLoginUsesStudentNumberWithoutRequiringPassword() {
        var manualUsername: String? = null
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                CompositionLocalProvider(LocalManualSchoolLogin provides { username -> manualUsername = username }) {
                    LoginSheet(
                        state = CampusLoginState(visible = true, username = "test-user"),
                        rememberPassword = true,
                        onSubmit = { _, _, _ -> error("Unexpected password submission") },
                        onDismiss = {},
                    )
                }
            }
        }
        composeRule.onNodeWithText("学号").assertIsDisplayed()
        composeRule.onNodeWithText("密码").assertIsDisplayed()
        composeRule.onNodeWithText("记住密码（本机加密存储）").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("显示密码").performClick()
        composeRule.onNodeWithContentDescription("隐藏密码").assertIsDisplayed()
        composeRule.onNodeWithText("手动统一认证（网页登录）").performClick()
        composeRule.runOnIdle { assertEquals("test-user", manualUsername) }
    }
}
