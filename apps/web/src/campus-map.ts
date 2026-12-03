import kaiyuanData from './data/kaiyuan-campus.json' with { type: 'json' }

export type CampusId = 'kaiyuan' | 'xiyuan' | 'jinghua'
export type BuildingCategory = 'teaching' | 'lab' | 'library' | 'dorm' | 'dining' | 'sports' | 'admin' | 'other'

export type CampusBuilding = {
  id: string
  name: string
  category: BuildingCategory
  height: number
  center: [number, number]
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

export const KAIYUAN_CAMPUS = kaiyuanData

export const KAIYUAN_BUILDINGS: CampusBuilding[] = (kaiyuanData.buildings.features || [])
  .map((f: any) => ({
    id: String(f.properties?.id || ''),
    name: String(f.properties?.name || ''),
    category: (f.properties?.category || 'other') as BuildingCategory,
    height: Number(f.properties?.height || 14),
    center: (f.properties?.center || kaiyuanData.center) as [number, number]
  }))
  .filter((b) => Boolean(b.id && b.name))

/**
 * 将教务课表/实验课里的教室名（如「开元公教5-515」「开元工科6号楼工6-103多媒体」「电子技术实验室(开元工科2-307)」）
 * 精准匹配到开元校区 3D 地图上的真实楼栋。
 */
export function matchRoomToBuilding(roomText: string, buildings: CampusBuilding[] = KAIYUAN_BUILDINGS): CampusBuilding | null {
  const raw = String(roomText || '').normalize('NFKC').trim()
  if (!raw) return null
  const text = raw.replace(/\s+/g, '')

  const findByName = (re: RegExp) => buildings.find((b) => re.test(b.name)) || null

  // 1) 公教 1-5 / 公共教学楼 / 博园 → 博园教学楼群
  if (/公教|公共教学|博园/.test(text)) {
    return findByName(/^博园$/)
  }

  // 2) 工科 N 号楼 / 工N-xxx
  const gongMatch = text.match(/工科?\s*([1-6一二三四五六])/)
  if (gongMatch) {
    const cnMap: Record<string, string> = { 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6' }
    const num = cnMap[gongMatch[1]] || gongMatch[1]
    return findByName(new RegExp(`^工科${num}号楼$`)) || findByName(/^工科[13]号楼$/)
  }

  // 3) 文科 N 号楼 / 文N-xxx
  const wenMatch = text.match(/文科?\s*([12一二])/)
  if (wenMatch) {
    const num = wenMatch[1] === '一' ? '1' : wenMatch[1] === '二' ? '2' : wenMatch[1]
    return findByName(new RegExp(`^文科${num}号楼$`))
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
  const dormMatch = text.match(/(嘉园|菁园|乾园)\s*(\d{1,2})/)
  if (dormMatch) {
    return findByName(new RegExp(`^${dormMatch[1]}${dormMatch[2]}号楼$`))
  }
  if (/嘉园餐厅/.test(text)) return findByName(/嘉园餐厅/)
  if (/二食|第二.*食堂/.test(text)) return findByName(/第二学生食堂/)
  if (/食堂|餐厅/.test(text)) return findByName(/食堂|餐厅/)

  // 6) 通用名称包含兜底
  const normalized = text.replace(/^开元/, '')
  for (const b of buildings) {
    if (b.name && (normalized.includes(b.name) || b.name.includes(normalized))) {
      return b
    }
  }
  return null
}

/** 构造零 Key 高德 App / 网页唤起导航链接（使用 WGS84/标注中心点与精准名称） */
export function buildExternalNavUrl(targetName: string, center?: [number, number]): string {
  const q = encodeURIComponent(`河南科技大学开元校区 ${targetName}`)
  if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
    return `https://uri.amap.com/marker?position=${center[0]},${center[1]}&name=${q}&src=kexiaomiao&callnative=1`
  }
  return `https://uri.amap.com/search?keyword=${q}&city=410300&callnative=1`
}
