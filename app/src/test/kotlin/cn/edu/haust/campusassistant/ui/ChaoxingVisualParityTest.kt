package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.data.ChaoxingSettingsState
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingContent
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingSection
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingUiState
import cn.edu.haust.campusassistant.feature.chaoxing.ChaoxingUndoToast
import cn.edu.haust.scraper.chaoxing.ChaoxingActivity
import cn.edu.haust.scraper.chaoxing.ChaoxingCourse
import cn.edu.haust.scraper.chaoxing.ChaoxingCourseProgress
import cn.edu.haust.scraper.chaoxing.ChaoxingDashboard
import cn.edu.haust.scraper.chaoxing.ChaoxingExam
import cn.edu.haust.scraper.chaoxing.ChaoxingWork
import com.github.takahirom.roborazzi.captureRoboImage
import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class ChaoxingVisualParityTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val fixedNow = LocalDateTime.of(2026, 12, 16, 12, 0)
        .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

    @Test
    fun expiredSessionWithoutCacheShowsOneConnectCard() {
        var launchRequested = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                ChaoxingContent(
                    state = ChaoxingUiState(authExpired = true),
                    onLaunchApp = { launchRequested = true },
                )
            }
        }
        composeRule.onNodeWithText("登录超星学习通").assertIsDisplayed()
        composeRule.onNodeWithText("重新登录").assertDoesNotExist()
        composeRule.onNodeWithText("打开学习通 App").performClick()
        composeRule.runOnIdle { assertTrue(launchRequested) }
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chaoxing_connect_dark.png")
    }

    private fun sampleState(examSafe: Boolean = false, undo: ChaoxingUndoToast? = null): ChaoxingUiState {
        val works = listOf(
            ChaoxingWork(
                workId = "w1", courseId = "c1", clazzId = "cl1",
                title = "第六章 尺寸链计算作业", course = "机械精度设计与检测",
                leftTime = "剩余3小时20分钟", status = "待提交", uncommitted = true,
                url = "https://mooc1-api.chaoxing.com/work/w1",
            ),
            ChaoxingWork(
                workId = "w2", courseId = "c2", clazzId = "cl2",
                title = "实验报告四：PWM 电机调速", course = "单片机原理及应用",
                leftTime = "剩余2天4小时", status = "待提交", uncommitted = true,
                url = "https://mooc1-api.chaoxing.com/work/w2",
            ),
            ChaoxingWork(
                workId = "w3", courseId = "c3", clazzId = "cl3",
                title = "课后习题（已截止）", course = "大学物理",
                leftTime = "已截止", status = "已过期", uncommitted = true, expired = true,
                url = "https://mooc1-api.chaoxing.com/work/w3",
            ),
        )
        val exams = listOf(
            ChaoxingExam(
                examId = "e1", courseId = "c1", classId = "cl1",
                title = "公差配合阶段测验", course = "机械精度设计与检测",
                timeLeft = "2026-12-18 09:00 至 2026-12-18 11:00", status = "未开始",
                finished = false, expired = false, url = "https://mooc1.chaoxing.com/exam/e1",
            ),
        )
        val courses = listOf(
            ChaoxingCourse("c1", "cl1", "2026-2027-1 机械精度设计与检测", teacher = "张教授"),
            ChaoxingCourse("c2", "cl2", "单片机原理及应用", teacher = "李老师"),
            ChaoxingCourse("c3", "cl3", "高等数学（上）", teacher = "王老师"),
        )
        val activities = listOf(
            ChaoxingActivity(
                activeId = "a1", activeType = "2", title = "第15周课堂签到",
                courseId = "c1", clazzId = "cl1", courseName = "机械精度设计与检测",
                ongoing = true, finished = false, type = "签到", status = "进行中",
                url = "https://mobilelearn.chaoxing.com/widget/pcpick/stu/index",
            ),
            ChaoxingActivity(
                activeId = "a2", activeType = "42", title = "随堂小测：形位公差",
                courseId = "c1", clazzId = "cl1", courseName = "机械精度设计与检测",
                ongoing = true, finished = false, type = "随堂测验", status = "进行中",
                url = "https://mobilelearn.chaoxing.com/widget/pcpick/stu/index",
            ),
        )
        val progress = listOf(
            ChaoxingCourseProgress("c1", "cl1", "机械精度设计与检测", "张教授", 14, 20, 70, "https://stat2-ans.chaoxing.com/1"),
            ChaoxingCourseProgress("c2", "cl2", "单片机原理及应用", "李老师", 18, 24, 75, "https://stat2-ans.chaoxing.com/2"),
            ChaoxingCourseProgress("c3", "cl3", "高等数学（上）", "王老师", 30, 30, 100, "https://stat2-ans.chaoxing.com/3"),
        )
        return ChaoxingUiState(
            dashboard = ChaoxingDashboard(works, exams, courses, activities, progress, fetchedAtEpochMs = fixedNow),
            activities = activities,
            progress = progress,
            settings = ChaoxingSettingsState(examSafeMode = examSafe),
            undoToast = undo,
        )
    }

    @Test
    fun chaoxingTodos_lightThemeAndTabSwitching() = checkCourseTabs(UiStyle.WINTER)

    @Test
    fun classicCourseTabSwitching() = checkCourseTabs(UiStyle.CLASSIC)

    private fun checkCourseTabs(style: UiStyle) {
        val winter = style == UiStyle.WINTER
        val prefix = if (winter) "chaoxing" else "chaoxing_classic"
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = style) {
                var state by remember { mutableStateOf(sampleState()) }
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChaoxingContent(
                        state = state,
                        timetableCourseNames = listOf("机械精度设计与检测", "单片机原理及应用"),
                        nowMs = fixedNow,
                        onToggleManualDone = { key, title ->
                            state = state.copy(
                                manualDone = state.manualDone + (key to fixedNow),
                                undoToast = ChaoxingUndoToast(key, title),
                            )
                        },
                    )
                }
            }
        }

        composeRule.onNodeWithText("学习通").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("更多操作").performClick()
        composeRule.onNodeWithText("打开学习通 App").assertIsDisplayed().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("24 小时内截止").assertIsDisplayed()
        composeRule.onNodeWithText("剩 3h 20m").assertIsDisplayed()
        composeRule.capturePage("${prefix}_todos_light")

        composeRule.onNodeWithText(if (winter) "课程资料" else "资料").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("本学期课程").assertIsDisplayed()
        composeRule.capturePage("${prefix}_materials_light")

        composeRule.onNodeWithText(if (winter) "学习进度" else "进度").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("左滑课程卡片可快速忽略").assertIsDisplayed()
        composeRule.onNodeWithText("70%").assertIsDisplayed()
        composeRule.capturePage("${prefix}_progress_light")
    }

    @Test
    fun chaoxingTodos_darkThemeWithExamSafeBanner() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChaoxingContent(
                        state = sampleState(
                            examSafe = true,
                            undo = ChaoxingUndoToast("work:c1:w1", "第六章 尺寸链计算作业"),
                        ),
                        nowMs = fixedNow,
                    )
                }
            }
        }
        composeRule.onNodeWithText("关闭").assertIsDisplayed()
        composeRule.onNodeWithText("撤销").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/chaoxing_todos_dark_safe.png")
    }

    @Test
    fun chaoxingSettingsModal_lightTheme() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ChaoxingContent(
                        state = sampleState(),
                        initialSection = ChaoxingSection.TODO,
                        initialSettingsOpen = true,
                        nowMs = fixedNow,
                    )
                }
            }
        }
        composeRule.onNodeWithText("学习设置").assertIsDisplayed()
        composeRule.onNodeWithText("按课程忽略（忽略后各标签均隐藏）").assertIsDisplayed()
        composeRule.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/chaoxing_settings_light.png")
    }

    @Test
    @Config(qualifiers = "w360dp-h780dp-xhdpi")
    fun checkingPersistsImmediatelyCanReverseAndDoesNotOpenCourse() {
        var state by mutableStateOf(sampleState())
        val title = "第六章 尺寸链计算作业"
        val key = "work:c1:w1"
        var opened = 0
        composeRule.setContent {
            TestPage(dark = true) {
                ChaoxingContent(
                    state, nowMs = fixedNow + 30 * 60_000, bottomPadding = 12.dp,
                    onOpenUrl = { _, _ -> opened++ },
                    onToggleManualDone = { id, text ->
                        val add = id !in state.manualDone
                        state = state.copy(
                            manualDone = if (add) mapOf(id to fixedNow) else emptyMap(),
                            undoToast = if (add) ChaoxingUndoToast(id, text) else null,
                        )
                    },
                    onUndoManualDone = { state = state.copy(manualDone = emptyMap(), undoToast = null) },
                )
            }
        }
        composeRule.onNodeWithText("距截止 · 作业").assertIsDisplayed()
        composeRule.mainClock.autoAdvance = false
        try {
            composeRule.onNodeWithContentDescription("标记完成：$title").performClick()
            assertTrue(key in state.manualDone)
            composeRule.mainClock.advanceTimeBy(345L)
            composeRule.onNodeWithContentDescription("撤销完成：$title").assertIsOn()
            composeRule.capturePage("chaoxing_check_dark")
            composeRule.onNodeWithText("撤销").performClick()
            composeRule.mainClock.advanceTimeBy(900L)
            composeRule.onNodeWithContentDescription("标记完成：$title").assertIsOff().performClick()
            composeRule.mainClock.advanceTimeBy(1300L)
            composeRule.onNodeWithContentDescription("标记完成：$title").assertDoesNotExist()
            composeRule.onNodeWithText("撤销").performClick()
        } finally {
            composeRule.mainClock.autoAdvance = true
        }
        composeRule.onNodeWithContentDescription("标记完成：$title").assertIsDisplayed()
        composeRule.runOnIdle { assertTrue(state.manualDone.isEmpty() && opened == 0) }
    }

    @Test
    @Config(qualifiers = "w360dp-h780dp-xhdpi")
    fun errorsDoNotImplyNothingDue() {
        val empty = ChaoxingUiState(dashboard = ChaoxingDashboard(emptyList(), emptyList(), fetchedAtEpochMs = fixedNow))
        var state by mutableStateOf(ChaoxingUiState(loading = true))
        var retryCount = 0
        composeRule.setContent {
            TestPage(dark = false) {
                ChaoxingContent(state, nowMs = fixedNow, onRefresh = { _, _ -> retryCount++ })
            }
        }
        composeRule.onNodeWithText("正在同步学习通…").assertIsDisplayed()
        composeRule.capturePage("chaoxing_sync_light")
        composeRule.runOnIdle { state = ChaoxingUiState(error = "untrusted response") }
        composeRule.onNodeWithText("重试").performClick()
        composeRule.runOnIdle { assertEquals(1, retryCount); state = empty.copy(authExpired = true) }
        composeRule.onNodeWithText("重新登录").assertIsDisplayed()
        composeRule.onNodeWithText("当前没有未完成待办").assertDoesNotExist()
        composeRule.runOnIdle { state = empty.copy(activitiesError = "offline") }
        composeRule.onNodeWithText("课堂活动未同步").assertIsDisplayed()
        composeRule.onNodeWithText("当前没有未完成待办").assertDoesNotExist()
        composeRule.runOnIdle { state = empty }
        composeRule.onNodeWithText("当前没有未完成待办").assertIsDisplayed()
        composeRule.capturePage("chaoxing_empty_light")
    }

    @Test
    @Config(qualifiers = "w360dp-h780dp-xhdpi")
    fun searchByTeacherAndRequireTwoTapsToIgnore() = checkCourseFiltering(UiStyle.WINTER)

    @Test
    @Config(qualifiers = "w360dp-h780dp-xhdpi")
    fun classicSearchAndConfirmIgnore() = checkCourseFiltering(UiStyle.CLASSIC)

    private fun checkCourseFiltering(style: UiStyle) {
        val winter = style == UiStyle.WINTER
        var ignored: String? = null
        composeRule.setContent {
            TestPage(dark = true, uiStyle = style) {
                ChaoxingContent(
                    sampleState(), initialSection = ChaoxingSection.MATERIALS, nowMs = fixedNow,
                    onToggleIgnoreCourse = { ignored = it },
                )
            }
        }
        composeRule.onNode(hasSetTextAction()).performTextInput("王老师")
        composeRule.onNodeWithText("高等数学（上）").assertIsDisplayed()
        composeRule.onNodeWithText("单片机原理及应用").assertDoesNotExist()
        composeRule.onNodeWithContentDescription("清空搜索").performClick()
        composeRule.onNodeWithText("单片机原理及应用").assertIsDisplayed()
        composeRule.onNodeWithText(if (winter) "学习进度" else "进度").performClick()
        composeRule.onNodeWithContentDescription("忽略课程：机械精度设计与检测").performClick()
        composeRule.onNodeWithText("忽略").performClick()
        composeRule.runOnIdle { assertNull(ignored) }
        composeRule.onNodeWithText("确认忽略").assertIsDisplayed()
        composeRule.capturePage(if (winter) "chaoxing_progress_actions_dark" else "chaoxing_classic_progress_actions_dark")
        composeRule.onNodeWithText("确认忽略").performClick()
        composeRule.runOnIdle { assertEquals("机械精度设计与检测", ignored) }
    }
}
