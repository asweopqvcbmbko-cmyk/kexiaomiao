import kaiyuanData from './data/kaiyuan-campus.json' with { type: 'json' }
import type { FeatureCollection, LineString, MultiLineString, MultiPolygon, Polygon } from 'geojson'

export type CampusId = 'kaiyuan' | 'xiyuan' | 'jinghua'
export type BuildingCategory = 'teaching' | 'lab' | 'library' | 'dorm' | 'dining' | 'sports' | 'admin' | 'other'

export type CampusBuilding = {
  id: string
  name: string
  category: BuildingCategory
  height: number
  center: [number, number]
  context?: boolean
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
  other: '其他设施'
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
    return findByName(/^公教楼群$/) ?? findByName(/^博园$/)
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
  if (/二食|第二.*食堂/.test(text)) return findByName(/第二学生食堂/)
  const exact = named.find((b) => b.name === text || `开元${b.name}` === text)
  if (exact) return exact
  if (/食堂|餐厅/.test(text)) return findByName(/食堂|餐厅/)

  return named.find((b) => text.includes(b.name)) ?? null
}

/** 构造零 Key 高德 App / 网页唤起导航链接（使用 WGS84/标注中心点与精准名称） */
export function buildExternalNavUrl(targetName: string, center?: [number, number]): string {
  const q = encodeURIComponent(`河南科技大学开元校区 ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `https://uri.amap.com/marker?position=${center[0]},${center[1]}&name=${q}&src=kexiaomiao&callnative=1`
  }
  return `https://uri.amap.com/search?keyword=${q}&city=410300&callnative=1`
}
