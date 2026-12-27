import { periodTime, sessionsForWeek, type Sess } from '../adapters.ts'
import {
  getCampusPois,
  matchRoomToCampusBuilding,
  type CampusBuilding,
  type MapCampusId
} from '../campus-map.ts'
import type { CourseTable } from '../types.ts'

export type ResolvedDormLocation = {
  name: string
  center: [number, number]
  campusId: MapCampusId
  exact: boolean
}

function haversineMetersCampus(a: readonly [number, number], b: readonly [number, number]): number {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export type ParcelBrandId =
  | 'cainiao'
  | 'taobao'
  | 'sf'
  | 'jd'
  | 'jitu'
  | 'shentong'
  | 'yuantong'
  | 'zhongtong'
  | 'yunda'
  | 'ems'
  | 'pdd'
  | 'other'

export type ParcelBrandMeta = {
  id: ParcelBrandId
  label: string
  short: string
  accent: string
}

export const PARCEL_BRANDS: Record<ParcelBrandId, ParcelBrandMeta> = {
  cainiao: { id: 'cainiao', label: '菜鸟驿站', short: '菜鸟', accent: '#007aff' },
  taobao: { id: 'taobao', label: '淘宝物流', short: '淘宝', accent: '#f65a17' },
  sf: { id: 'sf', label: '顺丰速运', short: '顺丰', accent: '#1f2937' },
  jd: { id: 'jd', label: '京东快递', short: '京东', accent: '#e1251b' },
  jitu: { id: 'jitu', label: '极兔速递', short: '极兔', accent: '#dc2626' },
  shentong: { id: 'shentong', label: '申通快递', short: '申通', accent: '#ea580c' },
  yuantong: { id: 'yuantong', label: '圆通速递', short: '圆通', accent: '#7c3aed' },
  zhongtong: { id: 'zhongtong', label: '中通快递', short: '中通', accent: '#0284c7' },
  yunda: { id: 'yunda', label: '韵达快递', short: '韵达', accent: '#d97706' },
  ems: { id: 'ems', label: '中国邮政', short: '邮政', accent: '#15803d' },
  pdd: { id: 'pdd', label: '多多驿站', short: '多多', accent: '#e02e24' },
  other: { id: 'other', label: '校园驿站', short: '驿站', accent: '#475569' }
}

export type ParcelItem = {
  id: string
  code: string
  brand: ParcelBrandId
  stationName: string
  poiId?: string
  campusId: MapCampusId
  nearGate?: string
  /** 已脱敏的短地址提示（不含手机号与姓名） */
  locationHint?: string
  createdAt: string
  pickedUpAt?: string
}

export type ParcelPrefs = {
  /** 下课前自动把顺路取件码顶到通知栏 */
  autoAfterClassNotify: boolean
  /** 下课前提前几分钟弹出（默认 3 分钟） */
  leadMinutesBeforeEnd: number
}

export type ParcelStationGroup = {
  key: string
  stationName: string
  poiId?: string
  poi?: CampusBuilding
  campusId: MapCampusId
  nearGate?: string
  brands: ParcelBrandId[]
  items: ParcelItem[]
  /** 距离当前/下一节下课教学楼的步行距离与绕路估算 */
  fromClassMeters?: number
  detourMeters?: number
  detourMinutes?: number
  walkMinutes?: number
  isOnTheWay: boolean
  /** 若有实时校园 GPS，距驿站距离（米） */
  nearUserMeters?: number
  isNearUser: boolean
}

export type DismissalWindow = {
  courseName: string
  room: string
  endTimeStr: string
  endAtMs: number
  startAtMs: number
  /** in_class: 正在上课；just_ended: 刚下课 25 分钟内；upcoming: 今日下一节 */
  phase: 'in_class' | 'just_ended' | 'upcoming'
  minutesUntilEnd: number
  buildingCenter?: [number, number]
  buildingName?: string
}

export type AfterClassParcelPlan = {
  pendingCount: number
  groups: ParcelStationGroup[]
  dismissal: DismissalWindow | null
  primaryGroup: ParcelStationGroup | null
  nearbyGroup: ParcelStationGroup | null
}

const PARCELS_STORAGE_KEY = 'haust.parcels.items.v1'
const PARCELS_PREFS_KEY = 'haust.parcels.prefs.v1'
const DEFAULT_PARCEL_PREFS: ParcelPrefs = {
  autoAfterClassNotify: true,
  leadMinutesBeforeEnd: 3
}

const WALK_METERS_PER_MIN = 75
const ON_THE_WAY_MAX_DETOUR_M = 280
const ON_THE_WAY_NEAR_CLASS_M = 240
const ON_THE_WAY_NEAR_DORM_M = 260
const NEAR_USER_THRESHOLD_M = 180

export const SAMPLE_PARCEL_SMS = [
  '【菜鸟驿站】您的包裹已到河科大开元乾园商业街菜鸟驿站，请凭取件码 12-3-4088、12-3-4089 及时领取，如有疑问联系 13800138000。',
  '【顺丰速运】您的顺丰快件已存放至菁园11号楼快递点，取件码 SF6829，请下课后顺路取件。',
  '【极兔速递】您的快递已到达嘉园12号楼极兔驿站，凭 6-2-1095 取件。'
].join('\n')

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function safeWriteJson(key: string, val: unknown) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(val))
    }
  } catch {
    /* ignore storage errors */
  }
}

export function readStoredParcels(): ParcelItem[] {
  const list = safeReadJson<unknown>(PARCELS_STORAGE_KEY, [])
  if (!Array.isArray(list)) return []
  return list.filter(
    (item): item is ParcelItem =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as ParcelItem).id === 'string' &&
          typeof (item as ParcelItem).code === 'string' &&
          typeof (item as ParcelItem).stationName === 'string'
      )
  )
}

export function writeStoredParcels(items: ParcelItem[], requireSuccess = false): ParcelItem[] {
  const trimmed = items.slice(0, 60)
  // 自动导入成功后会确认原生队列，不能吞掉配额不足等写入错误。
  if (requireSuccess) localStorage.setItem(PARCELS_STORAGE_KEY, JSON.stringify(trimmed))
  else safeWriteJson(PARCELS_STORAGE_KEY, trimmed)
  return trimmed
}

export function clearStoredParcels(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PARCELS_STORAGE_KEY)
    }
  } catch {
    /* ignore */
  }
}

export function readParcelPrefs(): ParcelPrefs {
  const saved = safeReadJson<Partial<ParcelPrefs>>(PARCELS_PREFS_KEY, {})
  const lead = Number(saved.leadMinutesBeforeEnd)
  return {
    autoAfterClassNotify: saved.autoAfterClassNotify !== false,
    leadMinutesBeforeEnd: Number.isFinite(lead) && lead >= 0 && lead <= 15 ? Math.round(lead) : DEFAULT_PARCEL_PREFS.leadMinutesBeforeEnd
  }
}

export function writeParcelPrefs(next: ParcelPrefs): ParcelPrefs {
  safeWriteJson(PARCELS_PREFS_KEY, next)
  return next
}

/** 去除手机号、座机与敏感数字，避免将个人联系方式落盘或写入通知 */
export function redactParcelHint(raw: string): string {
  return String(raw || '')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '')
    .replace(/\b(?:0\d{2,3}-?\d{7,8}|400-?\d{3}-?\d{4}|95\d{3,4})\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function detectBrand(text: string): ParcelBrandId {
  const s = text.normalize('NFKC')
  if (/顺丰|丰巢|\bSF\b/i.test(s)) return 'sf'
  if (/京东|\bJD\b/i.test(s)) return 'jd'
  if (/极兔/.test(s)) return 'jitu'
  if (/申通/.test(s)) return 'shentong'
  if (/圆通|妈妈驿站/.test(s)) return 'yuantong'
  if (/中通|兔喜/.test(s)) return 'zhongtong'
  if (/韵达/.test(s)) return 'yunda'
  if (/邮政|\bEMS\b|邮乐/i.test(s)) return 'ems'
  if (/多多驿站|多多买菜|拼多多/.test(s)) return 'pdd'
  if (/菜鸟|裹裹|丹鸟/.test(s)) return 'cainiao'
  return 'other'
}

function findNearestGateName(center: [number, number], campusId: MapCampusId): string | undefined {
  const gates = getCampusPois(campusId).filter((p) => p.category === 'gate')
  let best: { name: string; d: number } | null = null
  for (const g of gates) {
    const d = haversineMetersCampus(center, g.center)
    if (!best || d < best.d) best = { name: g.name, d }
  }
  if (!best || best.d > 480) return undefined
  return best.name.replace(/^开元校区|^西苑/, '')
}

function resolveParcelStation(
  text: string,
  brand: ParcelBrandId,
  defaultCampus: MapCampusId
): { campusId: MapCampusId; poi?: CampusBuilding; stationName: string; nearGate?: string } {
  const s = text.normalize('NFKC')
  const explicitXiyuan = /西苑|49号|南院|北院|西苑路|天桥/.test(s)
  const explicitKaiyuan = /开元|嘉园|菁园|乾园|乾元|德园|小木屋|商业街|小北门/.test(s)
  const campusId: MapCampusId =
    explicitXiyuan && !explicitKaiyuan
      ? 'xiyuan'
      : explicitKaiyuan && !explicitXiyuan
        ? 'kaiyuan'
        : defaultCampus

  const expressPois = getCampusPois(campusId).filter((p) => p.category === 'express')
  const byId = (id: string) => expressPois.find((p) => p.id === id)
  let poi: CampusBuilding | undefined

  if (campusId === 'kaiyuan') {
    if (/嘉园|极兔/.test(s) || brand === 'jitu') {
      poi = byId('poi-express-jiayuan')
    } else if (/小木屋/.test(s) || (brand === 'shentong' && /乾园|乾元/.test(s))) {
      poi = byId('poi-express-qianyuan-cabin')
    } else if (/菁园\s*6|菁6/.test(s) || (brand === 'shentong' && !/乾园|乾元/.test(s))) {
      poi = byId('poi-express-jingyuan6')
    } else if (/菁园\s*11|菁11/.test(s) || ((brand === 'jd' || brand === 'sf') && /菁园/.test(s))) {
      poi = byId('poi-express-jingyuan11')
    } else if (/乾园|乾元|商业街/.test(s)) {
      poi = byId('poi-express-qianyuan-street')
    } else if (brand === 'jd' || brand === 'sf') {
      poi = byId('poi-express-jingyuan11') ?? byId('poi-express-qianyuan-street')
    } else {
      poi = byId('poi-express-qianyuan-street') ?? expressPois[0]
    }
  } else {
    if (/南门|体育馆/.test(s)) {
      poi = byId('poi-xiyuan-express-south-south')
    } else if (/东北角|网球场|2号|8号/.test(s)) {
      poi = byId('poi-xiyuan-express-south-ne')
    } else if (/西侧|10号|西苑路/.test(s)) {
      poi = byId('poi-xiyuan-express-west')
    } else if (/49号|7号|天桥|北院/.test(s)) {
      poi = byId('poi-xiyuan-express-49')
    } else {
      poi = byId('poi-xiyuan-express-49') ?? expressPois[0]
    }
  }

  const nearGate = poi ? findNearestGateName(poi.center, campusId) : undefined
  const stationName = poi ? poi.name : `${PARCEL_BRANDS[brand].label}`
  return { campusId, poi, stationName, nearGate }
}

function isLikelyFalseCode(candidate: string): boolean {
  const c = candidate.trim()
  if (!c || c.length < 4 || c.length > 16) return true
  // 排除日期如 2026-12-25 / 12-25 / 01-03
  if (/^20\d{2}-\d{1,2}-\d{1,2}$/.test(c)) return true
  if (/^(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\d|3[01])$/.test(c)) return true
  // 排除 11 位手机号或 9+ 位纯数字运单号
  if (/^1[3-9]\d{9}$/.test(c)) return true
  if (/^\d{9,}$/.test(c)) return true
  // 排除时间格式
  if (/^\d{1,2}:\d{2}$/.test(c)) return true
  // 排除纯字母
  if (/^[A-Za-z]+$/.test(c)) return true
  return false
}

function normalizeCodeToken(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .replace(/[—–－_]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
    .toUpperCase()
}

function extractCodesFromSegment(segment: string, hasCourierContext: boolean): string[] {
  const s = segment.normalize('NFKC')
  // 先遮蔽手机号、座机、日期、尾号，防止误匹配
  const cleaned = s
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, ' ')
    .replace(/\b(?:0\d{2,3}-\d{7,8}|400-\d{3}-\d{4}|95\d{3,4})\b/g, ' ')
    .replace(/20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}[日]?/g, ' ')
    .replace(/尾号\s*\d{3,6}/g, ' ')
    .replace(/\d{1,2}[:：]\d{2}(?:\s*[-~至]\s*\d{1,2}[:：]\d{2})?/g, ' ')

  const found: string[] = []
  const pushIfValid = (raw: string) => {
    const token = normalizeCodeToken(raw)
    if (!isLikelyFalseCode(token) && !found.includes(token)) {
      found.push(token)
    }
  }

  // 1) 关键词锚定提取（支持同一条短信内顿号/逗号分隔的多个取件码，兼容 12-3-4088 与 SF6829 / 849201）
  const singleCodePattern = '(?:[A-Za-z0-9]{1,4}(?:[-—–－][A-Za-z0-9]{1,5}){1,3}|[A-Za-z]{0,3}\\d{4,8}[A-Za-z]?)'
  const keywordRe = new RegExp(
    `(?:取件码|提货码|取货码|开箱码|取件凭证|凭码|凭|签收码|快递码)(?:为|是|[:：\\s])*(${singleCodePattern}(?:[\\s、,，/]+${singleCodePattern})*)`,
    'gi'
  )
  let match: RegExpExecArray | null
  while ((match = keywordRe.exec(cleaned)) !== null) {
    const chunk = match[1]
    const parts = chunk.split(/[\s、,，/]+/).filter(Boolean)
    for (const part of parts) {
      if (/[A-Za-z0-9]/.test(part) && /\d/.test(part)) {
        pushIfValid(part)
      }
    }
  }

  // 2) 多段货架编码（如 12-3-4088、A2-15-08、6-2-1095）
  const shelfRe = /(?<![A-Za-z0-9-])([A-Za-z]{0,2}\d{1,3}-[A-Za-z0-9]{1,3}-[A-Za-z0-9]{2,6})(?![A-Za-z0-9-])/g
  while ((match = shelfRe.exec(cleaned)) !== null) {
    pushIfValid(match[1])
  }

  // 3) 明确快递上下文中的 2 段货架码或 5–8 位验证码/取件码（如 SF6829、B12-304、验证码 492810）
  if (hasCourierContext && found.length === 0) {
    const twoPartRe = /(?<![A-Za-z0-9-])([A-Za-z]{0,2}\d{1,3}-[A-Za-z0-9]{3,6})(?![A-Za-z0-9-])/g
    while ((match = twoPartRe.exec(cleaned)) !== null) {
      pushIfValid(match[1])
    }
    const verifyRe = /(?:验证码|提取码|包裹码)[:：\s为是]*([A-Za-z]{0,2}\d{4,8})/gi
    while ((match = verifyRe.exec(cleaned)) !== null) {
      pushIfValid(match[1])
    }
  }

  return found
}

function extractLocationHint(segment: string): string | undefined {
  const clean = redactParcelHint(segment)
  const m = /(?:已到|到达|存放至|放置于|位于|请到|到)([^，,。！!；;\n]{2,26}(?:驿站|快递点|柜|门|楼|商业街|小木屋|超市|服务站|丰巢))/.exec(clean)
  if (m && m[1]) return m[1].trim()
  return undefined
}

/**
 * 纯本地解析单条或多条快递短信 / 剪贴板文本，自动识别品牌、取件码与河科大校内驿站分组。
 * 绝不上传任何文本，且自动脱敏手机号。
 */
export function parseParcelText(
  rawText: string,
  defaultCampus: MapCampusId = 'kaiyuan',
  nowIso = new Date().toISOString()
): ParcelItem[] {
  const input = String(rawText || '').trim()
  if (!input) return []

  // 按换行或短信签名【...】拆分为独立短信片段
  const lines = input
    .split(/\r?\n+/)
    .flatMap((line) => line.split(/(?=【[^】]{2,14}】)/))
    .map((line) => line.trim())
    .filter(Boolean)

  const out: ParcelItem[] = []
  const seen = new Set<string>()

  for (const segment of lines) {
    const brand = detectBrand(segment)
    const hasCourierContext =
      brand !== 'other' || /取件|驿站|快递|包裹|快件|丰巢|货架|提货|自提|代收|派送/.test(segment)
    const codes = extractCodesFromSegment(segment, hasCourierContext)
    if (codes.length === 0) continue

    const station = resolveParcelStation(segment, brand, defaultCampus)
    const hint = extractLocationHint(segment)
    for (const code of codes) {
      const dedupKey = `${station.stationName}|${code}`
      if (seen.has(dedupKey)) continue
      seen.add(dedupKey)
      out.push({
        id: `parcel:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}:${code}`,
        code,
        brand,
        stationName: station.stationName,
        poiId: station.poi?.id,
        campusId: station.campusId,
        nearGate: station.nearGate,
        locationHint: hint,
        createdAt: nowIso
      })
    }
  }

  return out
}

/** 合并新解析出的取件码，按（驿站 + 取件码）去重并保留尚未取件的旧项 */
export function mergeParsedParcels(existing: ParcelItem[], incoming: ParcelItem[]): { next: ParcelItem[]; added: ParcelItem[] } {
  const existingKeys = new Set(
    existing.filter((p) => !p.pickedUpAt).map((p) => `${p.stationName}|${p.code.toUpperCase()}`)
  )
  const added: ParcelItem[] = []
  for (const item of incoming) {
    const key = `${item.stationName}|${item.code.toUpperCase()}`
    if (existingKeys.has(key)) continue
    existingKeys.add(key)
    added.push(item)
  }
  return {
    next: [...added, ...existing].slice(0, 60),
    added
  }
}

/** 安卓只传取件所需的结构化字段，不接收整条通知。 */
export type ParcelNotice = {
  id: string
  source: 'cainiao' | 'taobao'
  code: string
  station: string
  time: number
}

export function mergeParcelNotices(existing: ParcelItem[], notices: ParcelNotice[], campus: MapCampusId): ParcelItem[] {
  const next = [...existing]
  for (const notice of notices) {
    const { source, code, station, time } = notice
    if ((source !== 'cainiao' && source !== 'taobao') || !Number.isFinite(time) ||
        !/^[A-Z0-9-]{4,16}$/.test(code) || !/\d/.test(code) || /^\d{9,}$/.test(code.replaceAll('-', ''))) continue

    const known = /^(?:乾园(?:小木屋)?|嘉园|菁园(?:6|11)|西苑(?:南门|东北角|西侧|北院))$/.test(station)
    const location = known ? resolveParcelStation(station, source, campus) : null
    const campusId = location?.campusId ?? (station === '西苑' ? 'xiyuan' : station === '开元' ? 'kaiyuan' : campus)
    const item: ParcelItem = {
      id: 'notice:' + notice.id,
      code, brand: source, campusId,
      stationName: location?.stationName ?? '取件点待确认',
      poiId: location?.poi?.id,
      nearGate: location?.nearGate,
      createdAt: new Date(time).toISOString()
    }

    // 同一包裹可能先后收到淘宝、菜鸟和手动粘贴的消息。保留更具体的位置及已取件状态。
    const index = next.findIndex((old) => old.id === item.id || (
      old.code.toUpperCase() === code && (!station || old.campusId === campusId || !old.poiId) &&
      (!old.poiId || !item.poiId || old.poiId === item.poiId) &&
      (!old.pickedUpAt || time <= Date.parse(old.pickedUpAt) + 24 * 60 * 60 * 1000)
    ))
    if (index < 0) next.unshift(item)
    else if (!next[index].poiId && item.poiId && !next[index].pickedUpAt) {
      next[index] = { ...item, id: next[index].id, createdAt: next[index].createdAt }
    }
  }
  return next.slice(0, 60)
}

function parseHmToday(hm: string, refDate: Date): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim())
  if (!m) return null
  const dt = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), Number(m[1]), Number(m[2]), 0, 0)
  return dt.getTime()
}

/** 从今日课表中找最相关的下课时间窗（正在上课 > 刚下课 25 分钟内 > 今日下一节） */
export function findRelevantDismissal(
  todaySessions: Sess[],
  campusId: MapCampusId,
  nowMs: number = Date.now()
): DismissalWindow | null {
  if (!todaySessions.length) return null
  const nowDate = new Date(nowMs)
  const windows: DismissalWindow[] = []

  // 按节次时间合并同一堂课
  const seen = new Set<string>()
  for (const sess of todaySessions) {
    const key = `${sess.start}-${sess.end}-${sess.name}`
    if (seen.has(key)) continue
    seen.add(key)
    const [startStr] = periodTime(sess.start, nowDate)
    const [, endStr] = periodTime(sess.end, nowDate)
    const startAtMs = parseHmToday(startStr, nowDate)
    const endAtMs = parseHmToday(endStr, nowDate)
    if (startAtMs == null || endAtMs == null) continue

    const minutesUntilEnd = Math.round((endAtMs - nowMs) / 60_000)
    let phase: DismissalWindow['phase'] | null = null
    if (nowMs >= startAtMs && nowMs <= endAtMs) {
      phase = 'in_class'
    } else if (nowMs > endAtMs && nowMs - endAtMs <= 25 * 60_000) {
      phase = 'just_ended'
    } else if (startAtMs > nowMs) {
      phase = 'upcoming'
    }
    if (!phase) continue

    const matched = sess.room ? matchRoomToCampusBuilding(sess.room, campusId) : null
    windows.push({
      courseName: sess.name,
      room: sess.room || '',
      endTimeStr: endStr,
      endAtMs,
      startAtMs,
      phase,
      minutesUntilEnd,
      buildingCenter: matched?.building.center,
      buildingName: matched?.building.name
    })
  }

  const order = { in_class: 0, just_ended: 1, upcoming: 2 }
  windows.sort((a, b) => order[a.phase] - order[b.phase] || a.endAtMs - b.endAtMs)
  return windows[0] ?? null
}

/**
 * 结合待取快递、今日课表下课时间、教学楼→宿舍路径与可选实时 GPS，
 * 按驿站分好组并计算出最顺路的驿站与通知栏置顶方案。
 */
export function evaluateAfterClassParcels(opts: {
  parcels: ParcelItem[]
  campusId: MapCampusId
  todaySessions: Sess[]
  dormOrigin: ResolvedDormLocation
  userLocation?: [number, number] | null
  nowMs?: number
}): AfterClassParcelPlan {
  const nowMs = opts.nowMs ?? Date.now()
  const pending = opts.parcels.filter((p) => !p.pickedUpAt && p.campusId === opts.campusId)
  const dismissal = findRelevantDismissal(opts.todaySessions, opts.campusId, nowMs)
  if (pending.length === 0) {
    return { pendingCount: 0, groups: [], dismissal, primaryGroup: null, nearbyGroup: null }
  }

  const pois = getCampusPois(opts.campusId)
  const groupMap = new Map<string, ParcelStationGroup>()
  for (const item of pending) {
    const key = item.poiId || item.stationName
    const existing = groupMap.get(key)
    if (existing) {
      existing.items.push(item)
      if (!existing.brands.includes(item.brand)) existing.brands.push(item.brand)
    } else {
      const poi = item.poiId ? pois.find((p) => p.id === item.poiId) : pois.find((p) => p.name === item.stationName)
      groupMap.set(key, {
        key,
        stationName: item.stationName,
        poiId: item.poiId || poi?.id,
        poi,
        campusId: item.campusId,
        nearGate: item.nearGate || (poi ? findNearestGateName(poi.center, opts.campusId) : undefined),
        brands: [item.brand],
        items: [item],
        isOnTheWay: false,
        isNearUser: false
      })
    }
  }

  const groups = [...groupMap.values()].map((g) => {
    const center = g.poi?.center
    if (center) {
      if (opts.userLocation) {
        const nearM = Math.round(haversineMetersCampus(opts.userLocation, center))
        g.nearUserMeters = nearM
        g.isNearUser = nearM <= NEAR_USER_THRESHOLD_M
      }
      const startCoord = dismissal?.buildingCenter ?? opts.dormOrigin.center
      const endCoord = opts.dormOrigin.center
      const fromClassM = Math.round(haversineMetersCampus(startCoord, center))
      g.fromClassMeters = fromClassM
      g.walkMinutes = Math.max(1, Math.round(fromClassM / WALK_METERS_PER_MIN))
      if (dismissal?.buildingCenter) {
        const directM = haversineMetersCampus(dismissal.buildingCenter, endCoord)
        const toDormM = haversineMetersCampus(center, endCoord)
        const viaM = fromClassM + toDormM
        const detourM = Math.max(0, Math.round(viaM - directM))
        g.detourMeters = detourM
        g.detourMinutes = Math.round(detourM / WALK_METERS_PER_MIN)
        g.isOnTheWay =
          detourM <= ON_THE_WAY_MAX_DETOUR_M ||
          fromClassM <= ON_THE_WAY_NEAR_CLASS_M ||
          toDormM <= ON_THE_WAY_NEAR_DORM_M
      } else {
        g.detourMeters = fromClassM
        g.detourMinutes = g.walkMinutes
        g.isOnTheWay = fromClassM <= 360
      }
    }
    return g
  })

  groups.sort((a, b) => {
    if (a.isNearUser !== b.isNearUser) return a.isNearUser ? -1 : 1
    if (a.isOnTheWay !== b.isOnTheWay) return a.isOnTheWay ? -1 : 1
    const da = a.detourMeters ?? a.fromClassMeters ?? 9999
    const db = b.detourMeters ?? b.fromClassMeters ?? 9999
    if (da !== db) return da - db
    return b.items.length - a.items.length
  })

  const nearbyGroup = groups.find((g) => g.isNearUser) ?? null
  const primaryGroup = nearbyGroup ?? groups[0] ?? null
  return {
    pendingCount: pending.length,
    groups,
    dismissal,
    primaryGroup,
    nearbyGroup
  }
}

/** 生成顶在通知栏的取件码标题与多行正文字段（按品牌/驿站分组清晰排布） */
export function formatParcelNotification(
  group: ParcelStationGroup,
  dismissal?: DismissalWindow | null,
  dormName?: string
): { title: string; body: string } {
  const byBrand = new Map<ParcelBrandId, string[]>()
  for (const item of group.items) {
    const arr = byBrand.get(item.brand) || []
    arr.push(item.code)
    byBrand.set(item.brand, arr)
  }
  const codeLines = [...byBrand.entries()].map(
    ([brand, codes]) => `${PARCEL_BRANDS[brand].short}：${codes.join('、')}`
  )
  const gateHint = group.nearGate ? `（近${group.nearGate}）` : ''
  const title = `📦 取件码 · ${group.stationName}${gateHint}（${group.items.length}件）`

  let routeLead = ''
  if (group.isNearUser && group.nearUserMeters != null) {
    routeLead = `距驿站仅约 ${group.nearUserMeters}m，已将取件码置顶：`
  } else if (dismissal && group.walkMinutes != null) {
    const detourText =
      group.isOnTheWay && (group.detourMinutes ?? 0) <= 3
        ? `回${dormName || '宿舍'}顺路经过`
        : `步行约 ${group.walkMinutes ?? 3} 分钟`
    routeLead = `《${dismissal.courseName}》${dismissal.endTimeStr} 下课，${detourText}：`
  } else {
    routeLead = '待取包裹已置顶通知栏，到货架直接报码：'
  }

  return {
    title,
    body: `${routeLead}\n${codeLines.join('\n')}`
  }
}

/**
 * 为未来 2 天的下课时间点生成原生定时取件提醒排程（下课前 leadMinutesBeforeEnd 分钟自动顶到通知栏）。
 */
export function buildParcelDismissalSchedules(opts: {
  parcels: ParcelItem[]
  prefs: ParcelPrefs
  table: CourseTable | null
  currentWeek: number
  campusId: MapCampusId
  dormOrigin: ResolvedDormLocation
  nowMs: number
}): Array<{
  key: string
  triggerAt: number
  title: string
  body: string
  ongoing: boolean
}> {
  if (!opts.prefs.autoAfterClassNotify || !opts.table?.courses?.length) return []
  const pending = opts.parcels.filter((p) => !p.pickedUpAt && p.campusId === opts.campusId)
  if (!pending.length) return []

  const nowDate = new Date(opts.nowMs)
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 0, 0, 0, 0)
  const todayWd = todayStart.getDay() === 0 ? 7 : todayStart.getDay()
  const leadMs = opts.prefs.leadMinutesBeforeEnd * 60_000
  const minTrigger = opts.nowMs + 15_000
  const out: Array<{ key: string; triggerAt: number; title: string; body: string; ongoing: boolean }> = []

  for (let dayOffset = 0; dayOffset < 2; dayOffset++) {
    const dayDate = new Date(todayStart.getTime() + dayOffset * 86_400_000)
    const wd = dayDate.getDay() === 0 ? 7 : dayDate.getDay()
    const weekDelta = Math.floor((todayWd - 1 + dayOffset) / 7)
    const weekNum = Math.max(1, (opts.currentWeek || 1) + weekDelta)
    const daySessions = sessionsForWeek(opts.table, weekNum)
      .filter((s) => s.day === wd)
      .sort((a, b) => a.start - b.start)

    const seenEnd = new Set<string>()
    for (const sess of daySessions) {
      const [startStr] = periodTime(sess.start, dayDate)
      const [, endStr] = periodTime(sess.end, dayDate)
      const startAtMs = parseHmToday(startStr, dayDate)
      const endAtMs = parseHmToday(endStr, dayDate)
      if (startAtMs == null || endAtMs == null) continue
      const triggerAt = endAtMs - leadMs
      const endKey = `${dayOffset}:${endStr}`
      if (triggerAt <= minTrigger || seenEnd.has(endKey)) continue
      seenEnd.add(endKey)

      const matched = sess.room ? matchRoomToCampusBuilding(sess.room, opts.campusId) : null
      const plan = evaluateAfterClassParcels({
        parcels: pending,
        campusId: opts.campusId,
        todaySessions: [sess],
        dormOrigin: opts.dormOrigin,
        nowMs: startAtMs + 60_000
      })
      const targetGroup = plan.primaryGroup
      if (!targetGroup) continue
      const dismissal: DismissalWindow = {
        courseName: sess.name,
        room: sess.room || '',
        endTimeStr: endStr,
        endAtMs,
        startAtMs,
        phase: 'in_class',
        minutesUntilEnd: opts.prefs.leadMinutesBeforeEnd,
        buildingCenter: matched?.building.center,
        buildingName: matched?.building.name
      }
      const { title, body } = formatParcelNotification(targetGroup, dismissal, opts.dormOrigin.name)
      out.push({
        key: `parcel-dismiss:${dayDate.getFullYear()}-${dayDate.getMonth() + 1}-${dayDate.getDate()}:${endStr}:${targetGroup.key}`,
        triggerAt,
        title,
        body,
        ongoing: true
      })
    }
  }

  return out
}
