package cn.edu.haust.campusassistant.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.IrisKeepsake
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.feature.resources.ResourcesContent
import cn.edu.haust.campusassistant.feature.resources.ResourcesHubTab
import cn.edu.haust.campusassistant.feature.resources.ResourcesUiState
import cn.edu.haust.scraper.resources.AiNewsItem
import cn.edu.haust.scraper.resources.CampusCatalog
import cn.edu.haust.scraper.resources.ResourceItem
import com.github.takahirom.roborazzi.captureRoboImage
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class ResourcesVisualParityTest {

    @get:Rule
    val composeRule = createComposeRule()

    @get:Rule val temp = TemporaryFolder()

    private fun sampleState(): ResourcesUiState {
        val resources = listOf(
            ResourceItem(
                id = "r1",
                title = "高等数学 A（上）近五年期末真题与详析",
                discipline = "高等数学与理化",
                course = "高等数学 A",
                materialType = "历年真题",
                fileType = "pdf",
                fileSizeBytes = 3_420_000L,
                year = "2025",
                summary = "整理河科大近五年统考真题，附考点分布与压轴题详解。",
                r2Url = "https://files.luoyangcampus.cn/docs/math-2025.pdf",
            ),
            ResourceItem(
                id = "r2",
                title = "机械精度设计与检测复习大纲（含公差表）",
                discipline = "机械与车辆",
                course = "机械精度设计与检测",
                materialType = "复习大纲",
                fileType = "docx",
                fileSizeBytes = 1_280_000L,
                year = "2026",
                summary = "覆盖形位公差、尺寸链计算、表面粗糙度高频考点。",
                r2Url = "https://files.luoyangcampus.cn/docs/mech-2026.docx",
            ),
        )
        val aiNews = listOf(
            AiNewsItem(
                id = "ai1",
                title = "大学生高效使用 AI 辅助文献阅读与公式推导指南",
                category = "科研效率",
                summary = "结合 PDF 论文精读与提示词模板，快速梳理研究脉络。",
                keyPoints = listOf("结构化提炼摘要与实验结论", "公式推导逐步核验防幻觉"),
                content = "完整教程正文...",
                sourceName = "河科汇编辑部",
                publishedAt = "2026-12-14",
            ),
        )
        return ResourcesUiState(
            catalog = CampusCatalog(
                schemaVersion = 1,
                updatedAt = "2026-12-15T10:00:00Z",
                resources = resources,
                aiNews = aiNews,
            ),
            syncNote = "已同步最新",
            favorites = setOf("r1"),
        )
    }

    @Test
    fun removingFavoriteInReaderOffersUndoInsideThatDialog() {
        val original = sampleState()
        val item = original.catalog.resources.first().copy(fileType = "zip")
        var state by mutableStateOf(original)
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                ResourcesContent(
                    state = state,
                    initialPreviewResource = item,
                    onToggleFavorite = { id ->
                        val favorites = state.favorites
                        state = state.copy(favorites = if (id in favorites) favorites - id else favorites + id)
                    },
                )
            }
        }
        val inReader = hasAnyAncestor(isDialog())
        val remove = hasContentDescription("取消收藏") and inReader
        composeRule.onNode(remove).assertIsDisplayed().performClick()
        composeRule.runOnIdle { assertTrue(item.id !in state.favorites) }
        composeRule.onNode(hasText("撤销") and inReader).assertIsDisplayed()
        composeRule.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resource_preview_undo_dark.png")
        composeRule.onNode(hasText("撤销") and inReader).performClick()
        composeRule.runOnIdle { assertTrue(item.id in state.favorites) }
        composeRule.onNode(remove).assertIsDisplayed()
    }

    @Test
    fun winterResourcesKeepsGpaAndLibraryNavigation() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = UiStyle.WINTER) {
                ResourcesContent(state = sampleState())
            }
        }
        composeRule.onNodeWithText("资料&信息").assertIsDisplayed()
        composeRule.onNodeWithText("河科汇资料库 · ", substring = true).assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/ui_style_winter_resources.png")
        composeRule.onNodeWithText("成绩绩点").performClick()
        composeRule.onNodeWithText("登录教务后查看成绩与绩点").assertIsDisplayed()
    }

    @Test
    fun bodySwipeSwitchesSectionsAndReturnsToTheCatalog() {
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = UiStyle.WINTER) {
                ResourcesContent(
                    state = sampleState(),
                    noticesContent = { Text("校园公告正文") },
                )
            }
        }
        composeRule.onNodeWithText("河科汇资料库 · ", substring = true).assertIsDisplayed()
        composeRule.onRoot().performTouchInput { swipeLeft() }
        composeRule.onNodeWithText("校园公告正文").assertIsDisplayed()
        composeRule.onRoot().performTouchInput { swipeRight() }
        composeRule.onNodeWithText("河科汇资料库 · ", substring = true).assertIsDisplayed()
    }

    @Test
    fun resourcesListAndGpaTab_lightTheme() {
        var loginOpened = false
        var assistantOpened = false
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = false, uiStyle = UiStyle.CLASSIC) {
                var state by remember { mutableStateOf(sampleState()) }
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ResourcesContent(
                        state = state,
                        onToggleFavorite = { id ->
                            val next = if (id in state.favorites) state.favorites - id else state.favorites + id
                            state = state.copy(favorites = next)
                        },
                        onLogin = { loginOpened = true },
                        onOpenAssistant = { assistantOpened = true },
                    )
                }
            }
        }

        composeRule.onNodeWithText("河科汇资料库").assertIsDisplayed()
        composeRule.onNodeWithText("高等数学 A（上）近五年期末真题与详析").assertIsDisplayed()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/resources_list_light.png")

        composeRule.onNodeWithText("成绩绩点").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("登录教务后查看成绩与绩点").assertIsDisplayed()
        composeRule.onNodeWithText("离线手动 GPA 试算（非官方成绩）").assertIsDisplayed()
        composeRule.onNodeWithText("5.0 试算绩点").assertDoesNotExist()
        composeRule.onNodeWithText("3.667").assertDoesNotExist()
        composeRule.onRoot().captureRoboImage("src/test/snapshots/images/resources_gpa_light.png")
        composeRule.onNodeWithText("登录教务账号").performClick()
        composeRule.runOnIdle { assertTrue(loginOpened) }

        composeRule.onNodeWithText("AI资讯").performClick()
        composeRule.onNodeWithText("AI 助手对话").performClick()
        composeRule.runOnIdle { assertTrue(assistantOpened) }
        composeRule.onNodeWithText("校园").performClick()
        composeRule.onNodeWithText("目录暂无校园公告或招聘信息").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "w412dp-h915dp-560dpi")
    fun resourceTitleScrollsUnderTheCollapsedTabStrip() {
        val base = sampleState()
        val rows = List(15) { i ->
            base.catalog.resources.first().copy(id = "paper-$i", title = "工程力学试题 ${i + 1}", summary = "")
        }
        val state = base.copy(catalog = base.catalog.copy(resources = rows), favorites = emptySet())
        composeRule.setContent {
            TestPage(dark = false, scale = 1f) { ResourcesContent(state = state) }
        }
        composeRule.scrollUnderHeader("doc:0:paper-2", 61)
        composeRule.onNodeWithText("河科汇资料库").assertIsDisplayed()
        composeRule.onNodeWithText("工程力学试题 3").assertIsDisplayed()
        composeRule.capturePage("resources_header_title_light")
        composeRule.assertSmoothHeaderEdges()
        composeRule.onNodeWithText("成绩绩点").performClick()
        composeRule.onNodeWithText("登录教务后查看成绩与绩点").assertIsDisplayed()
    }

    @Test
    fun resourcesList_darkThemeAndDocxPreview() {
        val state = sampleState()
        val document = temp.newFile("offline.docx")
        ZipOutputStream(document.outputStream()).use { zip ->
            zip.putNextEntry(ZipEntry("word/document.xml"))
            zip.write("<document><p><t>公差与配合</t></p></document>".toByteArray())
            zip.closeEntry()
        }
        composeRule.setContent {
            KeXiaoMiaoTheme(darkTheme = true) {
                Box(Modifier.fillMaxSize().background(IrisKeepsake.palette.ground)) {
                    ResourcesContent(
                        state = state,
                        initialTab = ResourcesHubTab.RESOURCES,
                        initialPreviewResource = state.catalog.resources[1],
                        onDownloadDocument = { Result.success(document) },
                    )
                }
            }
        }
        composeRule.waitUntil(5_000) {
            composeRule.onAllNodes(hasText("公差与配合")).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNode(hasText("DOCX") and hasAnyAncestor(isDialog())).assertIsDisplayed()
        composeRule.onNodeWithText("公差与配合").assertIsDisplayed()
        composeRule.onNodeWithText("系统应用打开").assertIsDisplayed()
        composeRule.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resources_preview_dark.png")
    }
}
