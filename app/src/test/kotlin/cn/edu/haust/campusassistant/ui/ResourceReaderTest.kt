package cn.edu.haust.campusassistant.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.feature.resources.NativeDocumentPreviewDialog
import cn.edu.haust.campusassistant.feature.resources.ResourcesContent
import cn.edu.haust.campusassistant.feature.resources.ResourcesUiState
import cn.edu.haust.campusassistant.feature.resources.renderPages
import cn.edu.haust.scraper.resources.CampusCatalog
import cn.edu.haust.scraper.resources.ResourceItem
import com.github.takahirom.roborazzi.captureRoboImage
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h780dp-xhdpi")
class ResourceReaderTest {
    @get:Rule val ui = createComposeRule()
    @get:Rule val folder = TemporaryFolder()

    private val math = ResourceItem(
        id = "one", title = "微积分复习手册", discipline = "高等数学与理化", course = "微积分",
        year = "2026", aliases = listOf("高数"), materialType = "期末复习",
        summary = "整理极限、微分和积分的基本关系与常见误区。",
    )
    private val data = ResourcesUiState(
        catalog = CampusCatalog(resources = listOf(math, math.copy(
            id = "two", title = "课后笔记", discipline = "机械与车辆", course = "机械制图",
            aliases = emptyList(), summary = "", fileType = "docx",
        ))),
    )

    @Test fun pdfKeepsControlsFixedAcrossAspectRatiosAndRapidPaging() {
        val pdf = folder.newFile("sample.pdf")
        // The JVM has no Android PDF engine. Supply just the raster, use the real reader & page queue.
        fun rasterize(index: Int): Bitmap {
            val n = index + 1
            val bitmap = Bitmap.createBitmap(480, if (n == 2) 320 else 650, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(Color.WHITE)
            val canvas = Canvas(bitmap)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(42, 63, 118); textSize = 30f }
            canvas.drawText("Calculus    /    0$n", 32f, 72f, paint)
            paint.strokeWidth = 1f
            canvas.drawLine(32f, 92f, 444f, 92f, paint)
            paint.textSize = 21f
            canvas.drawText("1.   f(x) = x² + 3x", 32f, 138f, paint)
            paint.color = Color.rgb(42, 132, 116)
            canvas.drawText("     f'(x) = 2x + 3", 32f, 178f, paint)
            return bitmap
        }
        var downloads = 0
        ui.setContent {
            TestPage(false) {
                NativeDocumentPreviewDialog(
                    resource = math, favorited = false, onToggleFavorite = {},
                    onDownloadDocument = { downloads++; Result.success(pdf) },
                    onOpenFileWithSystem = { _, _ -> }, onOpenExternalUrl = {}, onToast = {},
                    onReport = { _, _ -> false }, onDismiss = {},
                    loadPdf = { _, requests, _, publish -> renderPages(requests, 4, publish, ::rasterize) },
                )
            }
        }
        fun waitForPage(page: Int) {
            ui.waitUntil(12000L) {
                ui.onAllNodes(hasContentDescription("${math.title} 第 $page 页")).fetchSemanticsNodes().isNotEmpty()
            }
        }
        waitForPage(1)
        val previous = ui.onNodeWithText("上一页")
        val next = ui.onNodeWithText("下一页")
        val controls = ui.onNodeWithTag("reader-page-controls")
        previous.assertIsNotEnabled()
        val bar = controls.fetchSemanticsNode().boundsInRoot
        val bounds = next.fetchSemanticsNode().boundsInRoot
        next.performClick()
        waitForPage(2)
        assertEquals(bar, controls.fetchSemanticsNode().boundsInRoot)
        assertEquals(bounds, next.fetchSemanticsNode().boundsInRoot)
        ui.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resource_pdf_landscape_page.png")
        next.performClick()
        next.performClick()
        waitForPage(4)
        next.assertIsNotEnabled()
        assertEquals(bar, controls.fetchSemanticsNode().boundsInRoot)
        ui.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resource_pdf_portrait_page.png")
        previous.performClick()
        waitForPage(3)
        ui.runOnIdle { assertEquals(1, downloads) }
    }

    @Test fun docxPaginatesLocallyAndReturnsToPreviousPage() {
        val source = folder.newFile("long.docx")
        val xml = buildString {
            append("<document>")
            repeat(50) { n -> append("<p><t>第${n + 1}节　极限与连续。先判断定义域，再分析函数在该点附近的变化。</t></p>") }
            append("</document>")
        }
        ZipOutputStream(source.outputStream()).use {
            it.putNextEntry(ZipEntry("word/document.xml"))
            it.write(xml.toByteArray())
            it.closeEntry()
        }
        ui.setContent {
            TestPage(true) {
                ResourcesContent(
                    data, initialPreviewResource = data.catalog.resources.last(),
                    onDownloadDocument = { Result.success(source) },
                )
            }
        }
        val first = hasText("第1节", substring = true)
        ui.waitUntil(10000) { ui.onAllNodes(first).fetchSemanticsNodes().isNotEmpty() }
        val next = ui.onNodeWithText("下一页")
        val bounds = next.fetchSemanticsNode().boundsInRoot
        next.performClick()
        ui.onNode(first).assertDoesNotExist()
        ui.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resource_docx_large.png")
        ui.onNodeWithText("上一页").performClick()
        ui.onNode(first).assertIsDisplayed()
        assertEquals(bounds, next.fetchSemanticsNode().boundsInRoot)
    }

    @Test fun invalidPreviewRetryAndReportFailureKeepTheDraft() {
        var attempts = 0
        var reports = 0
        val empty = folder.newFile("broken.docx")
        ui.setContent {
            TestPage(true) {
                ResourcesContent(
                    data, initialPreviewResource = data.catalog.resources.last(),
                    onDownloadDocument = { attempts++; if (attempts == 1) Result.failure(IllegalStateException()) else Result.success(empty) },
                    onReportResource = { _, _, _ -> reports++; Result.failure(IllegalStateException()) },
                )
            }
        }
        ui.onNodeWithText("重试").performClick()
        ui.waitUntil(8000) { ui.onAllNodes(hasText("暂时无法预览")).fetchSemanticsNodes().isNotEmpty() }
        ui.runOnIdle { assertEquals(2, attempts) }
        ui.onNodeWithContentDescription("举报异常资料").performClick()
        ui.onNodeWithText("广告或无关内容").performClick()
        ui.onNode(hasSetTextAction() and hasAnyAncestor(isDialog())).performTextInput("课堂无关")
        ui.onNodeWithText("提交举报").performClick()
        ui.onNodeWithText("课堂无关").assertIsDisplayed()
        ui.onNodeWithText("举报未送达", substring = true).assertIsDisplayed()
        ui.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/resource_report_dark.png")
        ui.onNodeWithText("取消").performClick()
        ui.onNodeWithContentDescription("资料详情").performClick()
        ui.onNodeWithText("返回阅读").performClick()
        ui.onNodeWithText("暂时无法预览").assertIsDisplayed()
        ui.runOnIdle { assertEquals(1, reports) }
    }

    @Test fun filteringByAliasYearAndFavoritesWithoutOpeningFile() = checkFiltering(UiStyle.WINTER)

    @Test fun classicFilteringAndFavoritesWithoutOpeningFile() = checkFiltering(UiStyle.CLASSIC)

    private fun checkFiltering(style: UiStyle) {
        val winter = style == UiStyle.WINTER
        val prefix = if (winter) "resource" else "resource_classic"
        var state by mutableStateOf(data)
        var previewed = false
        ui.setContent {
            TestPage(true, uiStyle = style) {
                ResourcesContent(
                    state,
                    onToggleFavorite = { id -> state = state.copy(favorites = setOf(id)) },
                    onDownloadDocument = { previewed = true; Result.failure(IllegalStateException()) },
                )
            }
        }
        ui.onNode(hasSetTextAction()).performTextInput("高数 ２０２６")
        ui.onNodeWithText(math.title).assertIsDisplayed()
        ui.onNodeWithText("课后笔记").assertDoesNotExist()
        ui.onNodeWithContentDescription("收藏资料").performClick()
        ui.assertFullText(if (winter) "资料&信息" else "河科汇资料库", "成绩绩点")
        ui.capturePage("${prefix}_search_dark")
        ui.onNodeWithContentDescription("清空搜索").performClick()
        ui.onNodeWithText("收藏").performClick()
        ui.onNodeWithText("课后笔记").assertDoesNotExist()
        ui.onNodeWithText(math.title).assertIsDisplayed()
        ui.runOnIdle { assertTrue(!previewed && math.id in state.favorites) }
        ui.onNodeWithContentDescription("全部分类").performClick()
        ui.onNodeWithText("按学科查找").assertIsDisplayed()
        ui.onNode(isDialog()).captureRoboImage("src/test/snapshots/images/${prefix}_disciplines_dark.png")
        ui.onNodeWithText("医学与农林").performClick()
        ui.onNodeWithText("查看全部资料").performClick()
        ui.onNodeWithText("课后笔记").assertIsDisplayed()
    }
}
