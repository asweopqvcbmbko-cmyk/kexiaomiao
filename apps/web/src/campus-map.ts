import kaiyuanData from './data/kaiyuan-campus.json' with { type: 'json' }
import type { FeatureCollection, LineString, MultiLineString, MultiPolygon, Polygon } from 'geojson'

export type CampusId = 'kaiyuan' | 'xiyuan' | 'jinghua'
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
}

type CampusAreas<Properties = Record<string, unknown>> = FeatureCollection<Polygon | MultiPolygon, Properties>
type CampusData = {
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

/** 智惠充电各实测站点精确坐标（优先于按楼栋名猜测，支持标点校准台拖拽微调） */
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
const chineseNumbers = '一二三四五六'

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

  // 4) 农医 / 农林动科 / 医学院 / 致远楼 / 工程试验中心 / 体育馆 / 会议中心
  if (/农医/.test(text)) return findByName(/农医/)
  if (/农.*林|动科/.test(text)) return findByName(/农、林|动科/)
  if (/医学/.test(text)) return findByName(/医学院/)
  if (/致远/.test(text)) return findByName(/致远/)
  if (/工程试|工程训|实验中心|试验中心/.test(text)) return findByName(/工程试验中心/)
  if (/体育|操场|田径|球场|羽毛球|篮球|足球|排球|乒乓|网球|游泳/.test(text)) return findByName(/体育馆/)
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

/** 将 GCJ-02（高德/腾讯/微信定位与智惠充电接口）坐标转换为 OSM MapLibre 使用的 WGS-84 坐标 */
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
export function buildAmapAppUrl(targetName: string, center?: [number, number]): string {
  const q = encodeURIComponent(`河南科技大学开元校区 ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `androidamap://route/plan/?sourceApplication=kexiaomiao&dlat=${center[1]}&dlon=${center[0]}&dname=${q}&dev=1&t=2`
  }
  return `androidamap://poi?sourceApplication=kexiaomiao&keywords=${q}&dev=1`
}

/** 构造零 Key 高德网页兜底导航链接（未安装高德 App 或桌面端使用） */
export function buildExternalNavUrl(targetName: string, center?: [number, number]): string {
  const q = encodeURIComponent(`河南科技大学开元校区 ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `https://uri.amap.com/marker?position=${center[0]},${center[1]}&name=${q}&src=kexiaomiao&callnative=1`
  }
  return `https://uri.amap.com/search?keyword=${q}&city=410300&callnative=1`
}

/** 构造百度地图 App 直连步行导航深链（coord_type=wgs84 自动纠偏） */
export function buildBaiduAppUrl(targetName: string, center?: [number, number]): string {
  const name = `河南科技大学开元校区 ${targetName}`
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    const dest = encodeURIComponent(`latlng:${center[1]},${center[0]}|name:${name}`)
    return `baidumap://map/direction?destination=${dest}&coord_type=wgs84&mode=walking&src=andr.haust.kexiaomiao`
  }
  return `baidumap://map/place/search?query=${encodeURIComponent(name)}&region=${encodeURIComponent('洛阳市')}&src=andr.haust.kexiaomiao`
}

/** 构造零 Key 百度地图网页兜底导航链接（未安装百度地图 App 或桌面端使用） */
export function buildBaiduWebNavUrl(targetName: string, center?: [number, number]): string {
  const name = `河南科技大学开元校区 ${targetName}`
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    const dest = encodeURIComponent(`latlng:${center[1]},${center[0]}|name:${name}`)
    return `https://api.map.baidu.com/direction?destination=${dest}&coord_type=wgs84&mode=walking&output=html&src=webapp.haust.kexiaomiao`
  }
  return `https://map.baidu.com/search/${encodeURIComponent(name)}/`
}
