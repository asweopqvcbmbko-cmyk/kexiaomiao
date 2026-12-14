import kaiyuanData from './data/kaiyuan-campus.json' with { type: 'json' }
import xiyuanData from './data/xiyuan-campus.json' with { type: 'json' }
import type { FeatureCollection, LineString, MultiLineString, MultiPolygon, Polygon } from 'geojson'

export type CampusId = 'kaiyuan' | 'xiyuan' | 'jinghua'
export type MapCampusId = 'kaiyuan' | 'xiyuan'
export type BuildingCategory =
  | 'teaching'
  | 'lab'
  | 'library'
  | 'dorm'
  | 'dining'
  | 'sports'
  | 'admin'
  | 'bath'
  | 'express'
  | 'charger'
  | 'gate'
  | 'other'

export type CampusBuilding = {
  id: string
  name: string
  category: BuildingCategory
  height: number
  center: [number, number]
  context?: boolean
  desc?: string
  badge?: string
  isPoi?: boolean
  chargerKey?: string
  /** 仅靠片区中心兜底落点（无实测/后端坐标），不参与真实测距 */
  approximate?: boolean
}

type CampusAreas<Properties = Record<string, unknown>> = FeatureCollection<Polygon | MultiPolygon, Properties>
export type CampusData = {
  campusId: CampusId
  name: string
  center: [number, number]
  bounds: [[number, number], [number, number]]
  campus: CampusAreas
  water: CampusAreas
  green: CampusAreas
  surfaces: CampusAreas
  roads: FeatureCollection<LineString | MultiLineString>
  buildings: CampusAreas<CampusBuilding>
  roofs: CampusAreas<{ id: string; category: BuildingCategory; base: number; height: number }>
}

export const CAMPUS_SHORT_LABEL: Record<MapCampusId, string> = {
  kaiyuan: '开元',
  xiyuan: '西苑'
}

export const CAMPUS_FULL_NAME: Record<MapCampusId, string> = {
  kaiyuan: '河南科技大学开元校区',
  xiyuan: '河南科技大学西苑校区'
}

export const BUILDING_CATEGORY_LABEL: Record<BuildingCategory, string> = {
  teaching: '教学楼',
  lab: '实验 / 中心',
  library: '图书馆',
  dorm: '学生公寓',
  dining: '食堂餐厅',
  sports: '体育场馆',
  admin: '会议 / 行政',
  bath: '澡堂 / 浴池',
  express: '快递站点',
  charger: '充电桩',
  gate: '校门出入口',
  other: '其他设施'
}

export const HAUST_GUIDE_URL = 'https://docs.qq.com/doc/DZlNsbmhTSXRuUURa'

/** 来自 HAUST-guide 与开元校区实测的生活服务 POI（澡堂 / 快递点 / 失物招领 / 服务大厅 / 校门） */
export const KAIYUAN_POIS: CampusBuilding[] = [
  {
    id: 'poi-bath-qianyuan',
    name: '乾园浴池',
    category: 'bath',
    height: 12,
    center: [112.423986, 34.602348],
    badge: '10:00-21:00',
    desc: '营业 10:00–21:00（冬季 20:30 / 夏季 21:00 停止发钥匙）；需在入口圈存机圈存浴资（与嘉园不通用），有插座可带吹风机。',
    isPoi: true
  },
  {
    id: 'poi-bath-jiayuan',
    name: '嘉园浴池',
    category: 'bath',
    height: 12,
    center: [112.40935, 34.60488],
    badge: '10:00-21:00',
    desc: '营业 10:00–21:00；有锁柜需 20 元现金押金，无锁柜可自带锁；需在入口圈存机圈存浴资（与乾园不通用），可自带吹风机。',
    isPoi: true
  },
  {
    id: 'poi-bath-jingyuan',
    name: '菁园楼内浴室',
    category: 'bath',
    height: 12,
    center: [112.4130, 34.5975],
    badge: '大白U帮',
    desc: '菁园 1–14 号楼每栋一楼均设有浴室，使用「大白U帮」App 充值预约（最低充值 30 元，余额可退）。',
    isPoi: true
  },
  {
    id: 'poi-express-jiayuan',
    name: '嘉园快递点',
    category: 'express',
    height: 10,
    center: [112.41085, 34.60418],
    badge: '极兔',
    desc: '代收：极兔（全科大）。位于嘉园 12 号楼附近。',
    isPoi: true
  },
  {
    id: 'poi-express-jingyuan6',
    name: '菁园6号楼快递点',
    category: 'express',
    height: 10,
    center: [112.41297, 34.59718],
    badge: '申通',
    desc: '代收：申通（地址填写菁园 / 嘉园 / 科大）。',
    isPoi: true
  },
  {
    id: 'poi-express-jingyuan11',
    name: '菁园11号楼快递点',
    category: 'express',
    height: 10,
    center: [112.414053, 34.596929],
    badge: '京东/顺丰',
    desc: '代收：京东（地址写科大 / 菁园）、顺丰（地址写菁园）。',
    isPoi: true
  },
  {
    id: 'poi-express-qianyuan-street',
    name: '乾园商业街快递点',
    category: 'express',
    height: 10,
    center: [112.42270, 34.60305],
    badge: '圆通/中通等',
    desc: '代收：圆通、中通、韵达、丹鸟、邮政、京东（嘉园 / 乾园）、顺丰（科大 / 嘉园 / 菁园）。',
    isPoi: true
  },
  {
    id: 'poi-express-qianyuan-cabin',
    name: '乾园小木屋快递点',
    category: 'express',
    height: 10,
    center: [112.42365, 34.60312],
    badge: '申通',
    desc: '位于乾园商业街东侧；代收：申通（地址填写科大 / 嘉园 / 乾园）。',
    isPoi: true
  },
  {
    id: 'poi-gate-north',
    name: '开元校区北门',
    category: 'gate',
    height: 8,
    center: [112.415912, 34.610098],
    desc: '开元大道 263 号主校门，机动车与访客预约主出入口。',
    isPoi: true
  },
  {
    id: 'poi-gate-small-north',
    name: '开元校区小北门',
    category: 'gate',
    height: 8,
    center: [112.411445, 34.607468],
    desc: '紧邻嘉园生活区，步行、骑行与外卖快捷通道。',
    isPoi: true
  },
  {
    id: 'poi-gate-west',
    name: '开元校区西门',
    category: 'gate',
    height: 8,
    center: [112.409011, 34.60046],
    desc: '靠近菁园与嘉园西侧，人员快捷出入口。',
    isPoi: true
  },
  {
    id: 'poi-lost-jiayuan',
    name: '嘉园失物招领（学区之家）',
    category: 'other',
    height: 10,
    center: [112.410719, 34.604723],
    badge: '失物招领',
    desc: '位于嘉园 10 号楼二楼「学区之家」，开放时间：周一至周五 8:00–18:00。',
    isPoi: true
  },
  {
    id: 'poi-lost-jingyuan',
    name: '菁园失物招领（农科1号楼116）',
    category: 'other',
    height: 10,
    center: [112.414462, 34.599767],
    badge: '失物招领',
    desc: '位于农科 1 号楼 116 室，开放时间：周一至周日 8:00–18:00。',
    isPoi: true
  },
  {
    id: 'poi-lost-qianyuan',
    name: '乾园失物招领（一站式服务中心）',
    category: 'other',
    height: 10,
    center: [112.422179, 34.601926],
    badge: '失物招领',
    desc: '位于乾园 8 号楼一楼「一站式服务中心」，开放时间：周一至周日 7:00–22:00。',
    isPoi: true
  },
  {
    id: 'poi-hall-net',
    name: '网络信息中心服务大厅',
    category: 'other',
    height: 12,
    center: [112.415134, 34.608489],
    badge: '校园网',
    desc: '位于开元校区图书馆二楼，可现场办理校园网缴费、账号与一卡通相关业务。',
    isPoi: true
  },
  {
    id: 'poi-hall-jiayuan',
    name: '嘉园一卡通自助服务大厅',
    category: 'other',
    height: 10,
    center: [112.40935, 34.604618],
    badge: '一卡通',
    desc: '位于嘉园餐厅一楼，支持一卡通自助领款、补卡与挂失等服务。',
    isPoi: true
  },
  {
    id: 'poi-deyuan-compound',
    name: '科大·德园',
    category: 'dorm',
    height: 14,
    center: [112.42095, 34.60855],
    badge: '教工区',
    desc: '位于开元校区东北角（西区/东区/南区），含河科大附属幼儿园、社区卫生服务站与德园充电桩。',
    isPoi: true
  },
  {
    id: 'poi-jiayuan-17',
    name: '嘉园17号楼',
    category: 'dorm',
    height: 18,
    center: [112.40985, 34.60332],
    badge: '新公寓',
    desc: '嘉园新建学生公寓楼（位于贾谊路南侧、自强路与程颐路之间）。',
    isPoi: true
  },
  {
    id: 'poi-jingyuan-15',
    name: '菁园15号楼',
    category: 'dorm',
    height: 18,
    center: [112.41578, 34.59738],
    badge: '新宿舍',
    desc: '菁园新建学生宿舍（中建八局菁园 15/16 号学生宿舍项目）。',
    isPoi: true
  },
  {
    id: 'poi-jingyuan-16',
    name: '菁园16号楼',
    category: 'dorm',
    height: 18,
    center: [112.41598, 34.59688],
    badge: '新宿舍',
    desc: '菁园新建学生宿舍（中建八局菁园 15/16 号学生宿舍项目）。',
    isPoi: true
  },
  {
    id: 'poi-pe-college',
    name: '体育学院',
    category: 'teaching',
    height: 16,
    center: [112.41635, 34.59895],
    desc: '位于开元南操场西侧、新体育馆旁。',
    isPoi: true
  },
  {
    id: 'poi-longmen-lab',
    name: '龙门实验室',
    category: 'lab',
    height: 18,
    center: [112.41055, 34.59795],
    badge: '科研平台',
    desc: '河南省重点科创平台，位于开元校区南部牡丹大道侧。',
    isPoi: true
  },
  {
    id: 'poi-life-science',
    name: '生命科学馆',
    category: 'lab',
    height: 16,
    center: [112.41148, 34.59835],
    desc: '位于开元校区农医教学区南侧、菁园北侧。',
    isPoi: true
  },
  {
    id: 'poi-badminton-hall',
    name: '风雨操场 / 羽毛球馆',
    category: 'sports',
    height: 14,
    center: [112.40718, 34.60302],
    desc: '开元校区西侧体育运动区室内场馆，紧邻嘉园田径场。',
    isPoi: true
  },
  {
    id: 'poi-intl-edu',
    name: '国际教育学院',
    category: 'teaching',
    height: 16,
    center: [112.41578, 34.60885],
    desc: '位于开元校区图书馆东侧、博学路旁。',
    isPoi: true
  },
  {
    id: 'poi-fitness-center',
    name: '体质健康检测中心',
    category: 'sports',
    height: 14,
    center: [112.41395, 34.60815],
    desc: '位于开元校区图书馆/会议中心南侧、博学路旁，负责学生体测相关服务。',
    isPoi: true
  }
]

const BUILDING_TIPS_MAP: Record<string, string> = {
  图书馆: '二楼设网络信息中心服务大厅；阅览室座位无需预约、无人即可入座，馆内校园网免费。',
  公教4教学楼: '考研自习室：4-301 / 4-302 / 4-305 多媒体教室（每间约 266 座）。',
  公教5教学楼: '考研自习室：5-502 多媒体教室（约 200 座）。',
  校医院: '大学生普通门诊可按规定报销，就诊请携带校园一卡通与医保凭证。',
  嘉园餐厅: '一楼设一卡通自助服务大厅；餐厅免费覆盖校园 Wi-Fi，支持一卡通或扫码付款。',
  菁园餐厅: '原第二学生食堂；餐厅免费覆盖校园 Wi-Fi，支持一卡通或二维码付款。',
  乾元餐厅: '餐厅免费覆盖校园 Wi-Fi，支持一卡通或二维码付款。',
  嘉园1号楼: '六人间 · 上床下桌；网口 100M，寝室电费在入口刷卡机充值，空调电费在「我i科大」充值。',
  嘉园2号楼: '六人间 · 上下铺 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园3号楼: '四人间 · 上床下桌 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园4号楼: '四人间 · 上床下桌 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园5号楼: '六人间 · 上床下桌；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园6号楼: '六人间 · 上下铺 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园7号楼: '六人间 · 上下铺 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园8号楼: '六人间 · 上下铺 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园9号楼: '六人间 · 上下铺 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园10号楼: '四人间 · 上床下桌 · 独卫；二楼设嘉园失物招领「学区之家」（周一至周五 8:00–18:00）。',
  嘉园11号楼: '四人间 · 上床下桌 · 独卫；网口 100M，寝室电费入口刷卡机充值，空调电费「我i科大」充值。',
  嘉园12号楼: '四人间 · 上床下桌 · 独卫；楼下附近设有嘉园极兔快递点。'
}

/** 按建筑名称返回来自 HAUST-guide 的实用贴士 */
export function getBuildingGuideTip(name: string): string | undefined {
  if (BUILDING_TIPS_MAP[name]) return BUILDING_TIPS_MAP[name]
  if (/^乾园\d+号楼$/.test(name)) {
    const extra = name === '乾园8号楼' ? '一楼设「一站式服务中心」与失物招领（7:00–22:00）；' : ''
    return `${extra}六人间 · 上下铺 · 独卫；千兆 1000M 网口，1/5 层有自动售货机，寝室与空调电费均可在「我i科大」充值。`
  }
  if (/^菁园\d+号楼$/.test(name)) {
    const fourBed = /^菁园(3|6|10|11)号楼$/.test(name)
    const extra = name === '菁园6号楼' ? '楼下有申通快递点；' : name === '菁园11号楼' ? '楼下有京东/顺丰快递点；' : ''
    return `${extra}${fourBed ? '四人间 · 上床下桌 · 独卫' : '六人间'}；每栋一楼设浴室（「大白U帮」预约），网口 100M。`
  }
  return undefined
}

/** 园区与地标参考中心点（用于充电桩兜底落点） */
export const KAIYUAN_AREA_CENTERS: Record<string, [number, number]> = {
  小北门: [112.411539, 34.607693],
  德园: [112.420378, 34.61027],
  嘉园: [112.4104, 34.6054],
  菁园: [112.413342, 34.597393],
  乾园: [112.4218, 34.6024],
  开元: [112.415295, 34.602624]
}

/** 各充电站点实测精确坐标（优先于按楼栋名猜测，支持标点校准台拖拽微调） */
export const KAIYUAN_CHARGER_CENTERS: Record<string, [number, number]> = {
  乾园1号楼: [112.42082, 34.60305],
  乾园8号楼: [112.422179, 34.60178],
  嘉园4号楼: [112.409512, 34.60618],
  菁园1号楼: [112.411856, 34.597912],
  菁园12号楼: [112.414658, 34.598374],
  德园1号楼: [112.420791, 34.611819],
  德园2号楼: [112.420031, 34.611343],
  致远楼1: [112.41195, 34.60162],
  致远楼2: [112.41230, 34.60162],
  小北门大功率1: [112.410467, 34.607294],
  小北门大功率2: [112.410655, 34.607429],
  小北门大功率3: [112.410835, 34.607584]
}

export const KAIYUAN_CAMPUS = kaiyuanData as unknown as CampusData
export const KAIYUAN_BUILDINGS = KAIYUAN_CAMPUS.buildings.features.map(({ properties }) => properties)

/** 西苑校区生活服务 POI（按高德地图 25m-50m 实测 + 西苑南/北院官方平面图核对） */
export const XIYUAN_POIS: CampusBuilding[] = [
  {
    id: 'poi-xiyuan-gate-north-south',
    name: '西苑北院南门',
    category: 'gate',
    height: 8,
    center: [112.36668, 34.66454],
    desc: '西苑路 48 号北院主校门（紧邻西苑天桥），与南院隔西苑路相对。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-gate-north-north',
    name: '西苑北院北门',
    category: 'gate',
    height: 8,
    center: [112.36685, 34.66732],
    desc: '位于郑青路侧、10 号楼北侧，北院北侧出入口。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-gate-south-north',
    name: '西苑南院北门',
    category: 'gate',
    height: 8,
    center: [112.36695, 34.66420],
    desc: '西苑南院沿西苑路正门（平面图标注为南门、高德标注为北门），正对国旗广场与 3 号楼。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-gate-south-south',
    name: '西苑南院南门',
    category: 'gate',
    height: 8,
    center: [112.36582, 34.66018],
    desc: '位于联盟路侧、体育馆南侧，紧邻南门菜鸟驿站。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-overpass',
    name: '西苑人行天桥',
    category: 'gate',
    height: 8,
    center: [112.36633, 34.66456],
    badge: '南北院通道',
    desc: '横跨西苑路连接南院（7 号楼旁）与北院（北院南门旁）的快捷步行天桥。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-bath-south',
    name: '西苑澡堂',
    category: 'bath',
    height: 12,
    center: [112.366549, 34.660787],
    badge: '南院浴池',
    desc: '位于西苑南院 4 号公寓楼北侧、1 号公寓楼西侧，支持校园一卡通或扫码洗浴。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-express-south-south',
    name: '菜鸟驿站（南院南门）',
    category: 'express',
    height: 10,
    center: [112.36605, 34.66035],
    badge: '菜鸟驿站',
    desc: '位于西苑南院体育馆南侧、南门门卫旁（高德地图实测标注）。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-express-south-ne',
    name: '菜鸟驿站（南院东北角）',
    category: 'express',
    height: 10,
    center: [112.37025, 34.66345],
    badge: '菜鸟驿站',
    desc: '位于西苑南院东北角、网球场东侧，方便 2/8 号楼与东侧宿舍区取件。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-charger-north',
    name: '北院充电桩',
    category: 'charger',
    height: 10,
    center: [112.36745, 34.66638],
    badge: '北院',
    desc: '位于西苑北院 10 号楼南侧停车处东侧、北苑餐厅北侧。',
    isPoi: true
  },
  {
    id: 'poi-xiyuan-service-south',
    name: '南院商业服务区',
    category: 'other',
    height: 10,
    center: [112.36661, 34.66128],
    badge: '超市/开水/营业厅',
    desc: '集中分布移动营业厅、理发店、超市与开水房，位于 3 号公寓楼西侧、南苑餐厅南侧。',
    isPoi: true
  }
]

export const XIYUAN_AREA_CENTERS: Record<string, [number, number]> = {
  西苑北院: [112.3666, 34.6660],
  北院: [112.3666, 34.6660],
  西苑南院: [112.3676, 34.6620],
  南院: [112.3676, 34.6620],
  西苑: [112.3674, 34.6634]
}

export const XIYUAN_CHARGER_CENTERS: Record<string, [number, number]> = {}

export const XIYUAN_CAMPUS = xiyuanData as unknown as CampusData
export const XIYUAN_BUILDINGS = XIYUAN_CAMPUS.buildings.features.map(({ properties }) => properties)

export const CAMPUS_DATA_MAP: Record<MapCampusId, CampusData> = {
  kaiyuan: KAIYUAN_CAMPUS,
  xiyuan: XIYUAN_CAMPUS
}

export function getCampusBuildings(campusId: MapCampusId): CampusBuilding[] {
  return campusId === 'xiyuan' ? XIYUAN_BUILDINGS : KAIYUAN_BUILDINGS
}

export function getCampusPois(campusId: MapCampusId): CampusBuilding[] {
  return campusId === 'xiyuan' ? XIYUAN_POIS : KAIYUAN_POIS
}

export function getCampusAreaCenters(campusId: MapCampusId): Record<string, [number, number]> {
  return campusId === 'xiyuan' ? XIYUAN_AREA_CENTERS : KAIYUAN_AREA_CENTERS
}

export function getCampusChargerCenters(campusId: MapCampusId): Record<string, [number, number]> {
  return campusId === 'xiyuan' ? XIYUAN_CHARGER_CENTERS : KAIYUAN_CHARGER_CENTERS
}

export const ALL_CALIBRATED_CHARGER_CENTERS: Record<string, [number, number]> = {
  ...KAIYUAN_CHARGER_CENTERS,
  ...XIYUAN_CHARGER_CENTERS
}

/** 判断 WGS-84 坐标 [lng, lat] 是否落在指定校区矢量图边界内（与 KaiyuanMap maxBounds 一致） */
export function isCoordInCampus(coord: readonly [number, number] | null | undefined, campusId: MapCampusId, pad = 0.004): boolean {
  if (!coord) return false
  const [lng, lat] = coord
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false
  const b = CAMPUS_DATA_MAP[campusId].bounds
  return lng >= b[0][0] - pad && lng <= b[1][0] + pad && lat >= b[0][1] - pad && lat <= b[1][1] + pad
}

/** 判断 WGS-84 坐标落在开元还是西苑校区；都不在则返回 null */
export function detectCampusAtLocation(coord: readonly [number, number] | null | undefined, pad = 0.004): MapCampusId | null {
  if (isCoordInCampus(coord, 'kaiyuan', pad)) return 'kaiyuan'
  if (isCoordInCampus(coord, 'xiyuan', pad)) return 'xiyuan'
  return null
}

/** 从教室名/宿舍名/站点名判断所属校区 */
export function detectCampusFromText(text: string): MapCampusId | null {
  const s = String(text || '').normalize('NFKC').replace(/\s+/g, '')
  if (!s) return null
  if (/西苑|南院|北院/.test(s)) return 'xiyuan'
  if (/开元|嘉园|菁园|乾园|乾元|德园|公教|博园|致远|农医|小北门|工科[1-6一二三四五六]|文科[1-6一二三四五六]/.test(s)) {
    return 'kaiyuan'
  }
  return null
}

/** 按课表教室列表与绑定宿舍自动判断用户默认校区（无明确信号时默认开元） */
export function detectDefaultCampus(opts: { rooms?: string[]; dormRoom?: string }): MapCampusId {
  let kaiyuanScore = 0
  let xiyuanScore = 0
  for (const room of opts.rooms || []) {
    const c = detectCampusFromText(room)
    if (c === 'xiyuan') xiyuanScore += 2
    else if (c === 'kaiyuan') kaiyuanScore += 2
  }
  if (opts.dormRoom) {
    const dormCampus = detectCampusFromText(opts.dormRoom)
    if (dormCampus === 'xiyuan') xiyuanScore += 3
    else if (dormCampus === 'kaiyuan') kaiyuanScore += 3
  }
  return xiyuanScore > kaiyuanScore ? 'xiyuan' : 'kaiyuan'
}

const chineseNumbers = '一二三四五六七八九十'

function matchXiyuanRoomToBuilding(text: string, buildings: CampusBuilding[] = XIYUAN_BUILDINGS): CampusBuilding | null {
  const named = buildings.filter((b) => b.name && !b.context)
  const findByName = (re: RegExp) => named.find((b) => re.test(b.name)) ?? null

  if (/图书馆/.test(text)) return findByName(/^图书馆$/)
  if (/档案馆/.test(text)) return findByName(/档案馆/)
  if (/轴承陈列|陈列馆/.test(text)) return findByName(/中国轴承陈列馆/)
  if (/高端轴承|协同创新/.test(text)) return findByName(/高端轴承/)
  if (/齿轮/.test(text)) return findByName(/齿轮制造/)
  if (/音乐厅|南九/.test(text)) return findByName(/南九音乐厅/)
  if (/游泳/.test(text)) return findByName(/科大游泳馆/)
  if (/体育|操场|田径|球场|篮球|足球|排球|羽毛球|乒乓/.test(text)) return findByName(/^体育馆$/)
  if (/大学生活动|学生活动/.test(text)) return findByName(/大学生活动中心/)
  if (/宾馆/.test(text)) return findByName(/科大宾馆/)
  if (/澡堂|浴池/.test(text)) return findByName(/西苑澡堂/)

  // 学院别名直达（高德实测学院所在楼栋）
  if (/机电/.test(text)) return findByName(/^3号楼$/)
  if (/车辆|交通/.test(text)) return findByName(/^2号楼$/)
  if (/农装|农业装备/.test(text)) return findByName(/^1号楼$/)
  if (/软件/.test(text)) return findByName(/^9号楼$/)

  const isNorth = /北院/.test(text)
  if (/食堂|餐厅/.test(text)) {
    if (isNorth) return findByName(/北苑餐厅/)
    return findByName(/南苑餐厅/) ?? findByName(/餐厅/)
  }

  // 公寓匹配：西苑1号公寓 / 南院4号公寓楼 / 北院11号宿舍 / 12号公寓楼
  const dormNum = text.match(/(?:西苑|南院|北院)?(1[0-2]|[1-9])号?(?:学生)?(?:公寓|宿舍)/)
  if (dormNum) {
    return findByName(new RegExp(`^${dormNum[1]}号公寓楼$`))
  }

  // 教学楼编号：西苑北院10号楼 / 西苑3-201 / 南院4号楼 / 西苑教6-102
  const bldMatch = text.match(/(?:西苑|北院|南院|教|教学楼|主楼|楼)[^0-9]*?(1[0-1]|[1-9])(?:\s*号|\s*[-－—]|教学楼|楼|$)/)
  if (bldMatch) {
    return findByName(new RegExp(`^${bldMatch[1]}号楼$`))
  }

  if (/实验/.test(text)) return isNorth ? findByName(/齿轮制造|高端轴承/) : findByName(/^2号楼$/)
  if (/主楼|教学/.test(text)) return isNorth ? findByName(/^1号楼$/) : findByName(/^3号楼$/)

  const exact = named.find((b) => b.name === text || `西苑${b.name}` === text)
  if (exact) return exact
  return named.find((b) => text.includes(b.name)) ?? null
}

/**
 * 跨校区教室匹配：自动识别开元或西苑，返回命中的校区与建筑。
 */
export function matchRoomToCampusBuilding(
  roomText: string,
  preferredCampus: MapCampusId = 'kaiyuan'
): { campusId: MapCampusId; building: CampusBuilding } | null {
  const text = String(roomText || '').normalize('NFKC').replace(/\s+/g, '')
  if (!text) return null

  const detected = detectCampusFromText(text)
  const order: MapCampusId[] = detected
    ? [detected, detected === 'xiyuan' ? 'kaiyuan' : 'xiyuan']
    : [preferredCampus, preferredCampus === 'xiyuan' ? 'kaiyuan' : 'xiyuan']

  for (const campusId of order) {
    const matched = campusId === 'xiyuan'
      ? matchXiyuanRoomToBuilding(text, [...XIYUAN_BUILDINGS, ...XIYUAN_POIS])
      : matchRoomToBuilding(text, [...KAIYUAN_BUILDINGS, ...KAIYUAN_POIS])
    if (matched) return { campusId, building: matched }
  }
  return null
}

/**
 * 将教务课表/实验课里的教室名（如「开元公教5-515」「开元工科6号楼工6-103多媒体」「电子技术实验室(开元工科2-307)」）
 * 精准匹配到开元校区 3D 地图上的真实楼栋。
 */
export function matchRoomToBuilding(roomText: string, buildings: CampusBuilding[] = KAIYUAN_BUILDINGS): CampusBuilding | null {
  const text = String(roomText || '').normalize('NFKC').replace(/\s+/g, '')
  if (!text) return null

  const named = buildings.filter((b) => b.name && !b.context)
  const findByName = (re: RegExp) => named.find((b) => re.test(b.name)) ?? null

  if (/博园/.test(text)) return findByName(/^博园$/)
  if (/公教|公共教学/.test(text)) {
    const gjNum = text.match(/(?:公教|公共教学楼?)([1-5一二三四五])(?!\d)/)
    if (gjNum) {
      const digit = gjNum[1]
      const num = chineseNumbers.includes(digit) ? chineseNumbers.indexOf(digit) + 1 : digit
      const exactGj = findByName(new RegExp(`^公教${num}教学楼$`))
      if (exactGj) return exactGj
    }
    return findByName(/^公教楼群$/) ?? findByName(/^公教1教学楼$/) ?? findByName(/^博园$/)
  }
  if (/图书馆/.test(text)) return findByName(/^图书馆$/)
  if (/校医院/.test(text)) return findByName(/^校医院$/)

  const numbered = text.match(/(工|文)科?([1-6一二三四五六])(?!\d)/)
  if (numbered) {
    const [, section, digit] = numbered
    const num = chineseNumbers.includes(digit) ? chineseNumbers.indexOf(digit) + 1 : digit
    return findByName(new RegExp(`^${section}科${num}号楼$`))
  }

  // 4) 农医 / 农林动科 / 医学院 / 致远楼 / 工程试验中心 / 龙门实验室 / 生命科学馆 / 体育馆 / 会议中心
  if (/农医/.test(text)) return findByName(/农医/)
  if (/农.*林|动科/.test(text)) return findByName(/农、林|动科/)
  if (/医学/.test(text)) return findByName(/医学院/)
  if (/致远/.test(text)) return findByName(/致远/)
  if (/龙门/.test(text)) return findByName(/龙门实验室/)
  if (/生命科学/.test(text)) return findByName(/生命科学馆/)
  if (/体育学院/.test(text)) return findByName(/体育学院/)
  if (/新体育馆/.test(text)) return findByName(/新体育馆/)
  if (/国际教育/.test(text)) return findByName(/国际教育学院/)
  if (/体测|体质健康/.test(text)) return findByName(/体质健康检测中心/)
  if (/羽毛球|风雨操场/.test(text)) return findByName(/风雨操场|羽毛球馆/)
  if (/工程试|工程训|实验中心|试验中心/.test(text)) return findByName(/工程试验中心/)
  if (/体育|操场|田径|球场|篮球|足球|排球|乒乓|网球|游泳/.test(text)) return findByName(/体育馆/)
  if (/会议/.test(text)) return findByName(/会议中心/)

  // 5) 公寓 / 食堂精确匹配（嘉园 / 菁园 / 乾园）
  const dormMatch = text.match(/(嘉园|菁园|乾园)(\d{1,2})(?!\d)/)
  if (dormMatch) {
    return findByName(new RegExp(`^${dormMatch[1]}${dormMatch[2]}号楼$`))
  }
  if (/嘉园餐厅/.test(text)) return findByName(/嘉园餐厅/)
  if (/菁园餐厅|二食|第二.*食堂/.test(text)) return findByName(/菁园餐厅|第二学生食堂/)
  if (/乾元餐厅|乾园.*食堂|乾园.*餐厅/.test(text)) return findByName(/乾元餐厅/)
  const exact = named.find((b) => b.name === text || `开元${b.name}` === text)
  if (exact) return exact
  if (/食堂|餐厅/.test(text)) return findByName(/食堂|餐厅/)

  return named.find((b) => text.includes(b.name)) ?? null
}

/** 将 GCJ-02（高德/腾讯/微信定位等）坐标转换为 OSM MapLibre 使用的 WGS-84 坐标 */
export function gcj02ToWgs84(lng: number, lat: number): [number, number] {
  const PI = Math.PI
  const a = 6378245.0
  const ee = 0.00669342162296594323
  const x = lng - 105.0
  const y = lat - 35.0
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  dLat += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLat += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0
  dLat += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0

  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  dLng += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLng += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0
  dLng += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0

  const radLat = (lat / 180.0) * PI
  let magic = Math.sin(radLat)
  magic = 1 - ee * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI)
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI)
  return [+(lng - dLng).toFixed(6), +(lat - dLat).toFixed(6)]
}

/** 构造高德地图 App 直连步行导航深链（dev=1 自动将 WGS84 转为高德坐标，t=2 为步行导航） */
export function buildAmapAppUrl(targetName: string, center?: [number, number], campusId: MapCampusId = 'kaiyuan'): string {
  const q = encodeURIComponent(`${CAMPUS_FULL_NAME[campusId]} ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `androidamap://route/plan/?sourceApplication=kexiaomiao&dlat=${center[1]}&dlon=${center[0]}&dname=${q}&dev=1&t=2`
  }
  return `androidamap://poi?sourceApplication=kexiaomiao&keywords=${q}&dev=1`
}

/** 构造零 Key 高德网页兜底导航链接（未安装高德 App 或桌面端使用） */
export function buildExternalNavUrl(targetName: string, center?: [number, number], campusId: MapCampusId = 'kaiyuan'): string {
  const q = encodeURIComponent(`${CAMPUS_FULL_NAME[campusId]} ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `https://uri.amap.com/marker?position=${center[0]},${center[1]}&name=${q}&src=kexiaomiao&callnative=1`
  }
  return `https://uri.amap.com/search?keyword=${q}&city=410300&callnative=1`
}

/** 构造百度地图 App 直连步行导航深链（coord_type=wgs84 自动纠偏） */
export function buildBaiduAppUrl(targetName: string, center?: [number, number], campusId: MapCampusId = 'kaiyuan'): string {
  const name = `${CAMPUS_FULL_NAME[campusId]} ${targetName}`
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    const dest = encodeURIComponent(`latlng:${center[1]},${center[0]}|name:${name}`)
    return `baidumap://map/direction?destination=${dest}&coord_type=wgs84&mode=walking&src=andr.haust.kexiaomiao`
  }
  return `baidumap://map/place/search?query=${encodeURIComponent(name)}&region=${encodeURIComponent('洛阳市')}&src=andr.haust.kexiaomiao`
}

/** 构造零 Key 百度地图网页兜底导航链接（未安装百度地图 App 或桌面端使用） */
export function buildBaiduWebNavUrl(targetName: string, center?: [number, number], campusId: MapCampusId = 'kaiyuan'): string {
  const name = `${CAMPUS_FULL_NAME[campusId]} ${targetName}`
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    const dest = encodeURIComponent(`latlng:${center[1]},${center[0]}|name:${name}`)
    return `https://api.map.baidu.com/direction?destination=${dest}&coord_type=wgs84&mode=walking&output=html&src=webapp.haust.kexiaomiao`
  }
  return `https://map.baidu.com/search/${encodeURIComponent(name)}/`
}
