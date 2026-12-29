package cn.edu.haust.campusassistant.data

import cn.edu.haust.scraper.campusmap.MapCampusId
import cn.edu.haust.scraper.electricity.DormOption
import java.text.Normalizer

data class CampusExpressStation(
    val label: String,
    val mapBuilding: String,
    val detail: String,
)

enum class CampusLifeShortcutAction {
    MAP_BUILDING,
    FOOD,
    PARCELS,
    ELECTRICITY,
}

data class CampusLifeShortcut(
    val title: String,
    val subtitle: String,
    val action: CampusLifeShortcutAction,
    val mapBuilding: String? = null,
)

data class CampusGuideProfile(
    val campusId: MapCampusId,
    val displayName: String,
    val address: String,
    val zoneSummary: String,
    val teachingBuildingsSummary: String,
    val diningSummary: String,
    val bathSummary: String,
    val electricityTip: String,
    val mapSearchPlaceholder: String,
    val expressStations: List<CampusExpressStation>,
    val lifeShortcuts: List<CampusLifeShortcut>,
)

object CampusDirectory {
    private val whitespaceRegex = Regex("\\s+")
    private val xiyuanRoomRegex = Regex(
        "西苑|南院|北院|南苑|北苑|南九|齿轮|轴承|青滇路|天桥|49号",
    )
    private val kaiyuanRoomRegex = Regex(
        "开元|公教|工科|文科|农医|农、林|农科|医学院|致远|博园|嘉园|菁园|乾园|乾元|德园|龙门|会议中心|新体育馆|国际教育|生命科学|小北门",
    )
    private val xiyuanBareBuildingRegex = Regex("^(?:1[01]|[1-9])(?:号(?:公寓|教学)?楼|-\\d{3})")

    private val xiyuanDormRegex = Regex("西苑|南院|北院|南苑|北苑")
    private val kaiyuanDormRegex = Regex("开元|嘉园|菁园|乾园|乾元|德园")

    private val xiyuanProfile = CampusGuideProfile(
        campusId = MapCampusId.XIYUAN,
        displayName = "西苑校区",
        address = "西苑路 48 号",
        zoneSummary = "南院 / 北院（西苑人行天桥相连）",
        teachingBuildingsSummary = "1–11 号楼 · 南北苑实验楼 · 图书馆",
        diningSummary = "北苑餐厅 · 南院食堂 · 青滇路小吃街",
        bathSummary = "西苑澡堂（南院 3/4 号公寓间，支持一卡通或扫码）",
        electricityTip = "西苑南院 1–9 号公寓、北院 10–11 号公寓按楼栋绑定照明与空调电表；选楼时已将含「西苑 / 南院 / 北院」的选项置顶。",
        mapSearchPlaceholder = "搜索西苑楼栋（如 3号楼、北苑餐厅、西苑澡堂、天桥…）",
        expressStations = listOf(
            CampusExpressStation("科大49号驿站", "科大49号菜鸟驿站", "7号楼西北 · 天桥南侧"),
            CampusExpressStation("西苑西侧驿站", "菜鸟驿站（西苑西侧）", "10号公寓楼西南沿街"),
            CampusExpressStation("南院南门驿站", "菜鸟驿站（南院南门）", "体育馆南侧 · 联盟路"),
            CampusExpressStation("南院东北角驿站", "菜鸟驿站（南院东北角）", "网球场东侧 · 近2/8号楼"),
        ),
        lifeShortcuts = listOf(
            CampusLifeShortcut("西苑澡堂", "南院 3/4 号楼间 · 扫码/一卡通", CampusLifeShortcutAction.MAP_BUILDING, "西苑澡堂"),
            CampusLifeShortcut("北苑 / 南院食堂", "西苑食堂与青滇路小吃", CampusLifeShortcutAction.FOOD),
            CampusLifeShortcut("西苑 4 处驿站", "49号 / 西侧 / 南门 / 东北角", CampusLifeShortcutAction.PARCELS),
            CampusLifeShortcut("西苑人行天桥", "横跨西苑路 · 南北院通道", CampusLifeShortcutAction.MAP_BUILDING, "西苑人行天桥"),
        ),
    )

    private val kaiyuanProfile = CampusGuideProfile(
        campusId = MapCampusId.KAIYUAN,
        displayName = "开元校区",
        address = "开元大道 263 号",
        zoneSummary = "嘉园 / 菁园 / 乾园 / 德园",
        teachingBuildingsSummary = "公教 1–5 · 工科 1–6 · 文科 1–2 · 农医 · 致远楼",
        diningSummary = "嘉园 · 菁园 · 乾元餐厅 · 龙翔街 / 洛宜路 / 学子街",
        bathSummary = "乾园/嘉园浴池（圈存机不通用）· 菁园楼内浴室（大白U帮）",
        electricityTip = "开元校区按嘉园 / 菁园 / 乾园楼栋绑定（嘉园照明电支持入口刷卡机，乾园照明与空调均支持「我i科大」）；选楼时已优先置顶开元相关选项。",
        mapSearchPlaceholder = "搜索开元楼栋（如 公教2、图书馆、嘉园餐厅、乾园浴池…）",
        expressStations = listOf(
            CampusExpressStation("嘉园快递点", "嘉园快递点", "极兔（全科大）· 近嘉园12号楼"),
            CampusExpressStation("菁园6号楼", "菁园6号楼快递点", "申通（菁园/嘉园/科大）"),
            CampusExpressStation("菁园11号楼", "菁园11号楼快递点", "京东 / 顺丰（菁园）"),
            CampusExpressStation("乾园商业街", "乾园商业街快递点", "圆通/中通/韵达/邮政/京东/顺丰"),
            CampusExpressStation("乾园小木屋", "乾园小木屋快递点", "申通 · 乾园商业街东侧"),
        ),
        lifeShortcuts = listOf(
            CampusLifeShortcut("乾园 / 嘉园浴池", "圈存机不通用 · 菁园用大白U帮", CampusLifeShortcutAction.MAP_BUILDING, "乾园浴池"),
            CampusLifeShortcut("三园食堂 & 校外", "嘉园 / 菁园 / 乾元 · 龙翔街", CampusLifeShortcutAction.FOOD),
            CampusLifeShortcut("三园快递点", "嘉园 / 菁园 / 乾园商业街", CampusLifeShortcutAction.PARCELS),
            CampusLifeShortcut("校园网 / 一卡通大厅", "图书馆二楼网络信息中心", CampusLifeShortcutAction.MAP_BUILDING, "网络信息中心服务大厅"),
        ),
    )

    fun profile(campus: MapCampusId): CampusGuideProfile = when (campus) {
        MapCampusId.XIYUAN -> xiyuanProfile
        MapCampusId.KAIYUAN -> kaiyuanProfile
    }

    fun parseCampusHint(hint: String?, fallback: MapCampusId = MapCampusId.KAIYUAN): MapCampusId {
        val norm = normalize(hint)
        if (norm.isEmpty()) return fallback
        return when {
            "西苑" in norm || norm.equals("xiyuan", ignoreCase = true) -> MapCampusId.XIYUAN
            "开元" in norm || norm.equals("kaiyuan", ignoreCase = true) -> MapCampusId.KAIYUAN
            else -> fallback
        }
    }

    fun inferCampusForRoom(room: String, fallback: MapCampusId): MapCampusId {
        val norm = normalize(room)
        if (norm.isEmpty()) return fallback
        return when {
            xiyuanRoomRegex.containsMatchIn(norm) -> MapCampusId.XIYUAN
            kaiyuanRoomRegex.containsMatchIn(norm) -> MapCampusId.KAIYUAN
            xiyuanBareBuildingRegex.containsMatchIn(norm) -> MapCampusId.XIYUAN
            else -> fallback
        }
    }

    fun matchClassroomCampus(campuses: List<String>, requestedCampus: String?): String {
        if (campuses.isEmpty()) return ""
        val req = requestedCampus?.trim().orEmpty()
        if (req.isNotEmpty()) {
            campuses.firstOrNull { it.equals(req, ignoreCase = true) }?.let { return it }
            val shortReq = req.removeSuffix("校区")
            campuses.firstOrNull { it.contains(shortReq, ignoreCase = true) || shortReq.contains(it.removeSuffix("校区"), ignoreCase = true) }
                ?.let { return it }
        }
        return campuses.firstOrNull { it.contains("开元") } ?: campuses.first()
    }

    fun matchesDormOptionForCampus(optionName: String, campus: MapCampusId): Boolean {
        val norm = normalize(optionName)
        if (norm.isEmpty()) return false
        return when (campus) {
            MapCampusId.XIYUAN -> xiyuanDormRegex.containsMatchIn(norm)
            MapCampusId.KAIYUAN -> kaiyuanDormRegex.containsMatchIn(norm)
        }
    }

    fun prioritizeDormOptionsForCampus(options: List<DormOption>, campus: MapCampusId): List<DormOption> {
        if (options.size <= 1) return options
        val (matching, rest) = options.partition { matchesDormOptionForCampus(it.name, campus) }
        return if (matching.isEmpty()) options else matching + rest
    }

    fun inferNoticeCampus(title: String, sourceName: String): MapCampusId? {
        val text = "$title $sourceName"
        val hasXiyuan = "西苑" in text
        val hasKaiyuan = "开元" in text
        return when {
            hasXiyuan && !hasKaiyuan -> MapCampusId.XIYUAN
            hasKaiyuan && !hasXiyuan -> MapCampusId.KAIYUAN
            else -> null
        }
    }

    private fun normalize(raw: String?): String =
        Normalizer.normalize(raw.orEmpty(), Normalizer.Form.NFKC).replace(whitespaceRegex, "")
}
