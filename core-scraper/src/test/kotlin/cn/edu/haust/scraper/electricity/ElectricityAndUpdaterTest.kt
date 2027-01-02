package cn.edu.haust.scraper.electricity

import cn.edu.haust.scraper.updater.UpdateManifest
import cn.edu.haust.scraper.updater.UpdateManifestParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ElectricityAndUpdaterTest {
    private val dormRoom = DormRoomSelection(
        campusId = "101", campusName = "乾园宿舍", buildingId = "6", buildingName = "乾园6#楼",
        roomId = "6105", roomName = "6105房间",
    )
    private val airconRoom = AirconSelection("1", "开元", "6", "乾园6#楼", "1", "1层", "room-1", "6105")

    @Test
    fun dormOptionsFilterPlaceholdersAndKeepTheFirstNamePerId() {
        val raw = """{
            "IsSuccess": true,
            "Content": [
                {"value": "-1", "label": "请选择"},
                {"value": "0", "label": "请选择"},
                {"value": 101, "label": " 乾园宿舍 "},
                {"id": "101", "name": "重复"},
                {"value": null, "id": "A_2.1", "name": "嘉园宿舍"},
                {"value": "", "id": "102", "name": "空值优先"},
                {"id": "bad/id", "name": "非法 ID"},
                {"id": "Boolean", "name": true},
                null
            ]
        }"""
        assertEquals(
            OptionParseResult.Ok(listOf(DormOption("101", "乾园宿舍"), DormOption("A_2.1", "嘉园宿舍"))),
            ElectricityParser.parseDormOptions(raw),
        )
        assertEquals(
            OptionParseResult.Ok(emptyList()),
            ElectricityParser.parseDormOptions("""{"IsSuccess":true,"Content":[]}"""),
        )
    }

    @Test
    fun dormOptionsDistinguishAuthBounceAndMalformedResponse() {
        for (raw in listOf(
            """{"RetCode":"N"}""",
            """{"d":{"code":2000}}""",
            """<script>window.location.href = 'CasLogin.aspx'</script>""",
        )) {
            assertTrue(ElectricityParser.parseDormOptions(raw) is OptionParseResult.AuthRequired)
        }
        assertEquals(
            OptionParseResult.Failure("查询失败"),
            ElectricityParser.parseDormOptions("""{"IsSuccess":"true","Content":[],"RetMsg":" 查询失败 "}"""),
        )
        assertTrue(ElectricityParser.parseDormOptions("{") is OptionParseResult.Failure)
    }

    @Test
    fun dormBalanceUsesDepNameAndCanonicalOrSelectedRoomLabel() {
        val wrapped = """{"d":{"RetCode":"T","Content":{"Succ":true,"CzThirdInfo":{
            "Czxm":" 乾园6#楼/6105 ","State":"4616.07","DepName":"27.53 度"
        }}}}"""
        assertEquals(
            DormPowerBalance("乾园6#楼/6105", 27.53, null, "T", 123L),
            ElectricityParser.parseDormBalance(wrapped, dormRoom, 123L),
        )
        val unwrapped = """{"RetCode":"T","Content":{"CzThirdInfo":{"DepName":0}}}"""
        assertEquals(
            DormPowerBalance("乾园宿舍/乾园6#楼/6105房间", 0.0, null, "T", 456L),
            ElectricityParser.parseDormBalance(unwrapped, dormRoom, 456L),
        )
    }

    @Test
    fun dormBalanceRequiresASuccessfulReading() {
        assertNull(ElectricityParser.parseDormBalance("""{"RetCode":"N"}""", dormRoom))
        assertNull(ElectricityParser.parseDormBalance(
            """{"RetCode":"T","Content":{"Succ":false,"CzThirdInfo":{"DepName":"1"}}}""", dormRoom,
        ))
        assertNull(ElectricityParser.parseDormBalance(
            """{"RetCode":"T","Content":{"CzThirdInfo":{"State":"10","DepName":"暂无"}}}""", dormRoom,
        ))
    }

    @Test
    fun kwhParsingUsesLegacyUnitsAndDecimalSyntax() {
        assertEquals(-1.25, ElectricityParser.parseKwhNumber("\uFEFF -1.25 千瓦时\u00A0"))
        assertEquals(8.5, ElectricityParser.parseKwhNumber("8.5 KWH"))
        assertEquals(0.0, ElectricityParser.parseKwhNumber("0度"))
        for (invalid in listOf(null, "", "+1", ".5", "1.", "1e3", "1,000", "１２", "12元", "9".repeat(400))) {
            assertNull(invalid, ElectricityParser.parseKwhNumber(invalid))
        }
    }

    @Test
    fun airconOptionsPreserveOrderAndDistinguishEmptyFromInvalid() {
        val raw = """{"code":"SUCCESS","roomlist":[
            {"id":1.0,"name":" 一楼 "}, {"id":"1","name":"重复"},
            {"id":"room-2","name":" 二楼 "}, {"id":"-1","name":"请选择"},
            {"id":"bad_id","name":"非法 ID"}, {"id":"3","name":3}
        ]}"""
        assertEquals(
            OptionParseResult.Ok(listOf(DormOption("1", "一楼"), DormOption("room-2", "二楼"), DormOption("-1", "请选择"))),
            ElectricityParser.parseAirconOptions(raw),
        )
        assertEquals(OptionParseResult.Ok(emptyList()), ElectricityParser.parseAirconOptions("""{"code":"SUCCESS","roomlist":[]}"""))
        assertEquals(
            OptionParseResult.Failure("宿舍列表格式无法识别"),
            ElectricityParser.parseAirconOptions("""{"code":"SUCCESS","roomlist":[{"id":"bad_id","name":"一楼"}]}"""),
        )
    }

    @Test
    fun airconOptionsExtractLegacyJsonAndPlainTextErrors() {
        assertEquals(
            OptionParseResult.Failure("首选消息"),
            ElectricityParser.parseAirconOptions("""{"code":"FAIL","subMsg":" 首选消息 ","returnmsg":"次选消息"}"""),
        )
        assertEquals(
            OptionParseResult.Failure("暂不可用"),
            ElectricityParser.parseAirconOptions("RspBaseVO [code=FAIL,\nmsg= 暂不可用 , subCode=200]"),
        )
        assertEquals(OptionParseResult.Failure("暂不可用"), ElectricityParser.parseAirconOptions("RspBaseVO [[msg=暂不可用]"))
        assertEquals(OptionParseResult.Failure("电控服务返回了无法识别的响应"), ElectricityParser.parseAirconOptions("unavailable"))
    }

    @Test
    fun airconBalanceUsesQuantityAndValidDescription() {
        assertEquals(
            AirconBalance("乾园6#楼 6105", null, -0.25, "100", 789L),
            ElectricityParser.parseAirconBalance(
                """{"returncode":100.0,"quantity":-0.25,"quantityunit":" KWH ","description":" 乾园6#楼 6105 "}""",
                airconRoom, 789L,
            ),
        )
        assertEquals(
            AirconBalance("6105", null, 0.0, "100", 789L),
            ElectricityParser.parseAirconBalance(
                """{"returncode":"100","quantity":"0","quantityunit":"千瓦时","description":"${"字".repeat(101)}"}""",
                airconRoom, 789L,
            ),
        )
    }

    @Test
    fun airconBalanceRejectsUnexpectedCodeUnitAndQuantity() {
        for (raw in listOf(
            """{"returncode":200,"quantity":2,"quantityunit":"度"}""",
            """{"returncode":" 100 ","quantity":2,"quantityunit":"度"}""",
            """{"returncode":100,"quantity":2,"quantityunit":"元"}""",
            """{"returncode":100,"quantity":"2度","quantityunit":"度"}""",
            """{"returncode":100,"quantity":"1e2","quantityunit":"度"}""",
            """{"returncode":100,"quantity":+2,"quantityunit":"度"}""",
        )) {
            assertNull(raw, ElectricityParser.parseAirconBalance(raw, airconRoom))
        }
    }

    @Test
    fun schemaOneManifestMapsTheLegacyStableRelease() {
        val raw = """{
            "schemaVersion":1,
            "stable":{
                "versionName":"0.3.4","versionCode":40,"apkUrl":"https://github.com/owner/repo/releases/app.apk",
                "notes":"正式版\n修复","size":4366538,"sha256":"digest","mirrors":["https://mirror.example/app.apk"]
            },
            "beta":{"versionName":"0.4.0-beta.1","versionCode":41,"apkUrl":"https://example.com/beta.apk"},
            "changelog":[]
        }"""
        assertEquals(
            UpdateManifest(1, "0.3.4", 40, "正式版\n修复", "https://github.com/owner/repo/releases/app.apk",
                "digest", 4_366_538L, listOf("https://mirror.example/app.apk")),
            UpdateManifestParser.parseManifest(raw),
        )
        assertNull(UpdateManifestParser.parseManifest("""{"stable":null,"beta":{"apkUrl":"https://example.com/beta.apk"}}"""))
    }

    @Test
    fun flatManifestUsesDefaultsAndRequiresReleaseFields() {
        val raw = """{"versionName":"1.0.0","versionCode":100,"apkUrl":"https://example.com/app.apk","unknown":1}"""
        val expected = UpdateManifest(versionName = "1.0.0", versionCode = 100, apkUrl = "https://example.com/app.apk")
        assertEquals(expected, UpdateManifestParser.parseManifest(raw))
        assertEquals(
            expected.copy(releaseNotes = "更新", sizeBytes = 5_000_000_000L, forceUpdate = true),
            UpdateManifestParser.parseManifest(raw.dropLast(1) + ""","releaseNotes":"更新","sizeBytes":5000000000,"forceUpdate":true}"""),
        )
        assertNull(UpdateManifestParser.parseManifest("""{"versionName":"1.0.0","apkUrl":"https://example.com/app.apk"}"""))
        assertNull(UpdateManifestParser.parseManifest("""{"versionName":"1.0.0","versionCode":100,"apkUrl":""}"""))
        assertNull(UpdateManifestParser.parseManifest("{bad"))
    }

    @Test
    fun manifestUrlsKeepLegacyPriorityAndShareACacheBuster() {
        val urls = UpdateManifestParser.buildManifestUrls("owner/repo", "preview")
        val raw = urls[3]
        val rawPrefix = "https://raw.githubusercontent.com/owner/repo/preview/update-manifest.json?t="
        assertTrue(raw.startsWith(rawPrefix))
        assertTrue(raw.removePrefix(rawPrefix).toLongOrNull() != null)
        assertEquals(listOf(
            "https://edgeone.gh-proxy.com/$raw",
            "https://gh-proxy.com/$raw",
            "https://ghfast.top/$raw",
            raw,
            "https://cdn.jsdelivr.net/gh/owner/repo@preview/update-manifest.json",
        ), urls)
        assertEquals("https://cdn.jsdelivr.net/gh/asweopqvcbmbko-cmyk/kexiaomiao@main/update-manifest.json",
            UpdateManifestParser.buildManifestUrls().last())
    }

    @Test
    fun apkUrlsPreferExplicitHttpsMirrorsAndDeduplicate() {
        for (host in listOf("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com")) {
            val apk = "https://$host/owner/repo/app.apk"
            val edge = "https://edgeone.gh-proxy.com/$apk"
            val extra = "https://mirror.example/app.apk"
            assertEquals(
                listOf(extra, edge, "https://gh-proxy.com/$apk", "https://ghfast.top/$apk", apk),
                UpdateManifestParser.buildApkDownloadUrls("\uFEFF $apk ", listOf(" $extra ", edge, "http://insecure.example/app.apk", extra)),
            )
        }
        val direct = "https://github.com.example/app.apk"
        assertEquals(listOf(direct), UpdateManifestParser.buildApkDownloadUrls(direct))
        assertTrue(UpdateManifestParser.buildApkDownloadUrls("http://example.com/app.apk", listOf(direct)).isEmpty())
    }

    @Test
    fun stableUpdateReplacesPreviousReleaseAndSameCodeTestBuilds() {
        val stable = UpdateManifest(versionName = "1.1.0", versionCode = 102, apkUrl = "https://example.com/app.apk")
        assertTrue(UpdateManifestParser.isNewer(stable, 101, "1.0.0"))
        for (test in 1..3) {
            assertTrue(UpdateManifestParser.isNewer(stable, 102, "1.1.0-test.$test"))
        }
        assertFalse(UpdateManifestParser.isNewer(stable, 102, "1.1.0"))
        assertFalse(UpdateManifestParser.isNewer(stable, 103, "1.1.1"))
    }

    @Test
    fun versionComparisonUsesSemverThenVersionCode() {
        val stable = UpdateManifest(versionName = "0.3.4", versionCode = 40, apkUrl = "https://example.com/app.apk")
        fun newer(candidate: String, current: String) =
            UpdateManifestParser.isNewer(stable.copy(versionName = candidate), 40, current)

        assertTrue(UpdateManifestParser.isNewer(stable, 100, "0.3.4-beta.10"))
        assertFalse(UpdateManifestParser.isNewer(stable, 1, "0.3.5"))
        assertTrue(UpdateManifestParser.isNewer(stable, 39, " v0.3.4+build.7 "))
        assertFalse(UpdateManifestParser.isNewer(stable, 40, "0.3.4"))
        assertTrue(newer("0.3.4-BETA.10", "0.3.4-beta.2"))
        assertTrue(newer("0.3.4-beta.alpha", "0.3.4-beta.99"))
        assertTrue(newer("0.3.4-beta.1", "0.3.4-beta"))
        assertTrue(newer("release-b", "release-a"))
    }
}
