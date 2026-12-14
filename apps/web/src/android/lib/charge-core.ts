/**
 * 充电桩核心纯函数（路线 A）
 *
 * 全部为无副作用纯函数，不 import Capacitor / DOM，便于 Node 离线单测。
 * 业务红线出处：campus-docs/CONTRACT.md §4（插口原号、12 小时文案、满载判定、分组、主键）。
 */

/** 后端不截断真实时长；前端进度条与文案按 12 小时封顶（CONTRACT §4.2）。 */
export const CAP_MINUTES = 720

/** 无距离时排序用的哨兵值（CONTRACT §4.4：无距离视为 999999）。 */
export const UNKNOWN_DISTANCE = 999999

export type ConnectorStatus = 'AVAILABLE' | 'CHARGING' | 'OFFLINE' | 'FAULT' | 'UNKNOWN'

export type Connector = {
  /** 平台原始编号，原样展示，禁止 +1 / 按下标重排（CONTRACT §4.1）。 */
  connectorId: string
  status: ConnectorStatus
  power?: number | null
  elapsedMinutes?: number | null
  chargingSince?: string | null
  remainingMinutes?: number | null
  estimatedEndTime?: string | null
  elapsedSource?: string | null
  /** 分组后回填：该插口所属站点，便于详情定位。 */
  stationId?: string
}

export type StationJump = { name?: string | null; appId?: string | null }

export type StationItem = {
  provider: string
  providerHost?: string | null
  stationId: string
  name: string
  areaId?: string | null
  zone?: string | null
  totalPorts?: number | null
  freePorts?: number | null
  chargingPorts?: number | null
  lat?: number | null
  lng?: number | null
  distanceMeters?: number | null
  online?: boolean | null
  sourceUpdatedAt?: string | null
  syncedAt?: string | null
  connectors?: Connector[] | null
  maxElapsedMinutes?: number | null
  jump?: StationJump | null
}

export type StationList = {
  ageSec?: number | null
  cachedAt?: string | null
  chargingPorts?: number | null
  freePorts?: number | null
  items?: StationItem[] | null
  stale?: boolean | null
  syncedAt?: string | null
  total?: number | null
  totalPorts?: number | null
}

export type SiteDetail = {
  chargingPorts?: number | null
  devices?: StationItem[] | null
  freePorts?: number | null
  generatedAt?: string | null
  name?: string | null
  provider?: string | null
  totalPorts?: number | null
}

/** 后端 alertProviderDisplay 的权威中文名（internal/api/alert_handlers.go:54-59）。 */
const PROVIDER_LABELS: Record<string, string> = {
  zzsx: '双新电器',
  cdz: '充电桩平台',
  leyaoyao: '乐摇摇',
  isfdz: '大功率快充'
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] || provider || '未知平台'
}

/**
 * 楼栋展示名：把后端原始名规范成用户看得懂的短名。
 * 规则移植自原 rules-chargers.ts 的 name_rules（不改语义），
 * 例：河科大开元校区乾园8 → 乾园8号楼；河科大德园1 → 德园1号楼。
 */
const NAME_RULES: Array<[RegExp, string]> = [
  [/^河科大开元校区(菁园|嘉园|乾园)(\d+)$/, '{1}{2}号楼'],
  [/^河科大(德园)(\d+)$/, '{1}{2}号楼'],
  [/^河科大(小北门)(大功率\d+)$/, '{1}{2}'],
  [/^河科大开元校区(致远楼|文科\d+号楼)(\d*)$/, '{1}{2}'],
  [/^河科大(?:开元校区)?(.+)$/, '{1}']
]

export function displayName(rawName: string): string {
  const name = String(rawName || '').trim()
  if (!name) return '未知点位'
  for (const [re, format] of NAME_RULES) {
    const m = re.exec(name)
    if (!m) continue
    return format.replace(/\{(\d+)\}/g, (_all, i) => {
      const idx = Number(i)
      if (idx === 0) return m[0]
      return m[idx] == null ? '' : m[idx]
    })
  }
  return name
}

export function zoneLabel(zone?: string | null): string | undefined {
  if (zone === 'north') return '北区'
  if (zone === 'south') return '南区'
  return undefined
}

/** CONTRACT §4.5：favKey = provider|name|areaId，空串视为无效。 */
export function favKeyOf(provider: string, name: string, areaId?: string | null): string {
  if (!provider || !name) return ''
  return `${provider}|${name}|${areaId || ''}`
}

export function isValidFavKey(key: string): boolean {
  if (!key || key.length > 255) return false
  const parts = key.split('|')
  if (parts.length < 3) return false
  return Boolean(parts[0]) && Boolean(parts[1])
}

/** CONTRACT §4.5 跨端端口主键：provider|port|stationId|connectorId。 */
export function portKeyOf(provider: string, stationId: string, connectorId: string): string {
  if (!provider || !stationId || connectorId === undefined || connectorId === null || connectorId === '') return ''
  return `${provider}|port|${stationId}|${connectorId}`
}

/** 后端提醒接口的端口 Key 格式：port:provider:stationId:connectorId（TASK.md §2.3）。 */
export function notifyPortKeyOf(provider: string, stationId: string, connectorId: string): string {
  if (!provider || !stationId || connectorId === undefined || connectorId === null || connectorId === '') return ''
  return `port:${provider}:${stationId}:${connectorId}`
}

/** 平台编号是标识符，保留已有前导零，不补零、不递增。 */
export function pinLabel(connectorId: string | number | null | undefined): string {
  if (connectorId === null || connectorId === undefined || connectorId === '') return '—'
  return String(connectorId)
}

/** 实时详情与列表均使用所属设备的原始编号，缺少插口的设备保留在站级统计中。 */
export function sitePorts(site: SiteDetail) {
  const devices = site.devices ?? []
  const connectors: Connector[] = []
  let missing = 0
  for (const device of devices) {
    if (!device.connectors?.length) missing++
    for (const port of device.connectors ?? []) {
      connectors.push({ ...port, stationId: String(device.stationId) })
    }
  }
  const summary = `站级数据 · 空闲 ${site.freePorts ?? '未知'} / 总端口 ${site.totalPorts ?? '未知'}`
  const notice = connectors.length === 0
    ? `${summary}。该站未提供插口明细，请以现场设备指示灯为准。`
    : missing ? `${summary}。另有 ${missing} 台设备未提供插口明细，请以现场设备指示灯为准。` : ''
  return { connectors, notice, deviceCount: devices.length, missingDeviceCount: missing }
}

/** 进度条宽度百分比：忽略负值，按 720 分钟封顶（CONTRACT §4.2）。 */
export function capProgress(elapsedMinutes?: number | null): number {
  if (elapsedMinutes === null || elapsedMinutes === undefined || (elapsedMinutes as unknown) === '') return 0
  const minutes = Number(elapsedMinutes)
  if (!Number.isFinite(minutes) || minutes <= 0) return 0
  return (Math.min(minutes, CAP_MINUTES) / CAP_MINUTES) * 100
}

function durationText(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

export type ChargeDescription = {
  /** 真实已充分钟（不封顶）；未知时为 null。 */
  minutes: number | null
  /** 封顶 12 小时的进度百分比（0~100）。 */
  percent: number
  overtime: boolean
  elapsed: string
  /** 预计最多剩余时长；未知或超时时为空串。 */
  remaining: string
  /** 副文案：始终使用「预计最多」口径，绝不编造承诺。 */
  sub: string
}

/** 单插口三段式时长口径（对齐小程序 chargeTime.js 与 CONTRACT §4.2）。 */
export function describeCharge(
  connector?: Pick<Connector, 'elapsedMinutes' | 'chargingSince'> | null,
  nowMs = Date.now()
): ChargeDescription {
  let raw: number | null = null
  if (connector && connector.elapsedMinutes !== null && connector.elapsedMinutes !== undefined && (connector.elapsedMinutes as unknown) !== '') {
    const n = Number(connector.elapsedMinutes)
    if (Number.isFinite(n) && n >= 0) raw = Math.floor(n)
  } else if (connector?.chargingSince) {
    const started = Date.parse(connector.chargingSince)
    if (Number.isFinite(started)) raw = Math.max(0, Math.floor((nowMs - started) / 60_000))
  }
  if (raw === null) {
    return {
      minutes: null,
      percent: 0,
      overtime: false,
      elapsed: '时长未知',
      remaining: '',
      sub: '预计最多充 12 小时'
    }
  }
  const overtime = raw > CAP_MINUTES
  const remain = Math.max(0, CAP_MINUTES - raw)
  const percent = Math.min(100, Math.round((Math.min(raw, CAP_MINUTES) / CAP_MINUTES) * 100))
  return {
    minutes: raw,
    percent,
    overtime,
    elapsed: durationText(raw),
    remaining: overtime ? '' : durationText(remain),
    sub: overtime
      ? '已超过预计的 12 小时'
      : `预计最多剩余 ${durationText(remain)}`
  }
}

/** 找出单台设备上充电最久的插口（用于设备卡底部的最快释放参考）。 */
export function deviceLongestCharging(connectors?: Connector[] | null, nowMs = Date.now()): ChargeDescription | null {
  let best: ChargeDescription | null = null
  for (const c of connectors || []) {
    if (!c || c.status !== 'CHARGING') continue
    const desc = describeCharge(c, nowMs)
    if (desc.minutes == null || desc.minutes <= 0) continue
    if (!best || desc.minutes > (best.minutes ?? -1)) best = desc
  }
  return best
}

/** 单台设备推荐的第一个空闲插口原号（无空闲返回空串）。 */
export function recommendPort(connectors?: Connector[] | null): string {
  for (const c of connectors || []) {
    if (c && c.status === 'AVAILABLE') return pinLabel(c.connectorId)
  }
  return ''
}

/** 满载站点真实文案（对齐小程序 occupancy.js，绝不编造排队分钟数）。 */
export function fullStationHint(maxElapsedMinutes?: number | null): string {
  if (maxElapsedMinutes === null || maxElapsedMinutes === undefined || (maxElapsedMinutes as unknown) === '') {
    return '已满 · 无空闲口'
  }
  const n = Number(maxElapsedMinutes)
  if (!Number.isFinite(n) || n < 0) return '已满 · 无空闲口'
  const m = Math.floor(n)
  if (m === 0) return '有插口刚起充 · 预计最多再 12 小时'
  if (m > CAP_MINUTES) return `最久已充 ${durationText(m)}（已超过 12 小时）`
  const remain = Math.max(0, CAP_MINUTES - m)
  if (remain <= 0) return '有插口已充 12 小时 · 预计最多充 12 小时'
  return `最久已充 ${durationText(m)} · 预计最多再 ${durationText(remain)}`
}

/** 站点占用百分比（0~100）；满载按 100 计，totalPorts=0 返回 0。 */
export function occupancyPercent(row: Pick<StationRow, 'totalPorts' | 'freePorts'>): number {
  const total = Number(row.totalPorts) || 0
  const free = Number(row.freePorts) || 0
  if (total <= 0) return 0
  if (free <= 0) return 100
  return Math.max(0, Math.min(100, Math.round(((total - free) / total) * 100)))
}

/**
 * 充电时长文案（CONTRACT §4.2）。
 * 未超过 12 小时：「已充 X · 预计最多充 12 小时」；
 * 超过 12 小时：照实显示真实时长并明确「已超过 12 小时」。
 */
export function elapsedLabel(elapsedMinutes?: number | null): string {
  if (elapsedMinutes === null || elapsedMinutes === undefined || (elapsedMinutes as unknown) === '') {
    return '充电时长未知'
  }
  const minutes = Number(elapsedMinutes)
  if (!Number.isFinite(minutes) || minutes < 0) return '充电时长未知'
  const real = Math.floor(minutes)
  if (real > CAP_MINUTES) return `已充 ${durationText(real)}（已超过 12 小时）`
  return `已充 ${durationText(real)} · 预计最多充 12 小时`
}

/** 满载判定：空闲口数 = 0；总口数 = 0 属于离线/未接入，不是满载（CONTRACT §4.3）。 */
export function isFull(row: Pick<StationRow, 'totalPorts' | 'freePorts'>): boolean {
  return Number(row.totalPorts) > 0 && Number(row.freePorts) === 0
}

/** 占用率文案（CONTRACT §4.3）。 */
export function occupancyLabel(row: Pick<StationRow, 'totalPorts' | 'freePorts'>): string {
  const total = Number(row.totalPorts) || 0
  const free = Number(row.freePorts) || 0
  if (total <= 0) return '未接入插口数据'
  if (free === 0) return '已满 · 无空闲口'
  const occupancy = Math.max(0, Math.min(100, Math.round(((total - free) / total) * 100)))
  if (occupancy >= 90) return `${occupancy}% 紧张占用`
  if (occupancy < 60) return '车位极充裕 · 推荐前往'
  return `${occupancy}% 占用`
}

export type StationRow = {
  key: string
  provider: string
  providerName: string
  /** 展示短名（乾园8号楼）；后端原名见 rawName。 */
  name: string
  /** 后端返回的原始站点名，/api/v1/site 查询必须用它，不能用短名。 */
  rawName: string
  areaId: string
  zone?: string
  zoneLabel?: string
  stationIds: string[]
  deviceCount: number
  totalPorts: number
  freePorts: number
  chargingPorts: number
  /** 组内取 max；null 表示「不知道」，0 表示「刚充」（CONTRACT §4.4）。 */
  maxElapsedMinutes: number | null
  /** 组内取 min；null 表示不知道距离。 */
  distanceMeters: number | null
  lat: number | null
  lng: number | null
  connectors: Connector[]
  jump?: StationJump | null
  online: boolean
  full: boolean
}

function finiteOrNull(value: unknown): number | null {
  // Number(null) / Number('') / Number(false) 都会变成 0，必须先排除
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * 分组聚合（CONTRACT §4.4）。
 * key = provider|(name||stationId)|(areaId||'')；
 * 距离取 min、最长已充取 max、≥3 台有坐标取中位数、其余取最近一台；
 * 排序：有空闲的在前，再按距离升序（无距离 999999）。
 */
export function groupByStation(items: StationItem[]): StationRow[] {
  const groups = new Map<string, {
    provider: string
    name: string
    areaId: string
    zones: Set<string>
    stationIds: string[]
    totalPorts: number
    freePorts: number
    chargingPorts: number
    maxElapsed: number | null
    distance: number | null
    coords: Array<{ lat: number; lng: number; distance: number | null }>
    connectors: Connector[]
    jump: StationJump | null
    online: boolean
  }>()

  for (const item of items || []) {
    if (!item || !item.provider) continue
    const name = String(item.name || item.stationId || '').trim()
    const areaId = item.areaId == null ? '' : String(item.areaId)
    const key = `${item.provider}|${name}|${areaId}`
    let group = groups.get(key)
    if (!group) {
      group = {
        provider: item.provider,
        name,
        areaId,
        zones: new Set<string>(),
        stationIds: [],
        totalPorts: 0,
        freePorts: 0,
        chargingPorts: 0,
        maxElapsed: null,
        distance: null,
        coords: [],
        connectors: [],
        jump: item.jump && (item.jump.name || item.jump.appId) ? item.jump : null,
        online: false
      }
      groups.set(key, group)
    }
    group.stationIds.push(String(item.stationId))
    group.totalPorts += Number(item.totalPorts) || 0
    group.freePorts += Number(item.freePorts) || 0
    group.chargingPorts += Number(item.chargingPorts) || 0
    if (item.zone) group.zones.add(String(item.zone))
    if (typeof item.online === 'boolean' && item.online) group.online = true
    if (!group.jump && item.jump && (item.jump.name || item.jump.appId)) group.jump = item.jump

    const elapsed = finiteOrNull(item.maxElapsedMinutes)
    if (elapsed !== null) {
      group.maxElapsed = group.maxElapsed === null ? elapsed : Math.max(group.maxElapsed, elapsed)
    }

    const distance = finiteOrNull(item.distanceMeters)
    if (distance !== null) {
      group.distance = group.distance === null ? distance : Math.min(group.distance, distance)
    }

    const lat = finiteOrNull(item.lat)
    const lng = finiteOrNull(item.lng)
    if (lat !== null && lng !== null) group.coords.push({ lat, lng, distance })

    for (const c of item.connectors || []) {
      if (!c || c.connectorId === undefined || c.connectorId === null) continue
      group.connectors.push({ ...c, stationId: String(item.stationId) })
    }
  }

  const rows: StationRow[] = []
  for (const group of groups.values()) {
    let lat: number | null
    let lng: number | null
    if (group.coords.length >= 3) {
      lat = median(group.coords.map((c) => c.lat))
      lng = median(group.coords.map((c) => c.lng))
    } else if (group.coords.length > 0) {
      const nearest = [...group.coords].sort(
        (a, b) => (a.distance ?? UNKNOWN_DISTANCE) - (b.distance ?? UNKNOWN_DISTANCE)
      )[0]
      lat = nearest.lat
      lng = nearest.lng
    } else {
      lat = null
      lng = null
    }

    const zones = [...group.zones]
    const row: StationRow = {
      key: `${group.provider}|${group.name}|${group.areaId}`,
      provider: group.provider,
      providerName: providerLabel(group.provider),
      name: displayName(group.name),
      rawName: group.name,
      areaId: group.areaId,
      zone: zones.length === 1 ? zones[0] : undefined,
      zoneLabel: zones.length === 1 ? zoneLabel(zones[0]) : undefined,
      stationIds: group.stationIds,
      deviceCount: group.stationIds.length,
      totalPorts: group.totalPorts,
      freePorts: group.freePorts,
      chargingPorts: group.chargingPorts,
      maxElapsedMinutes: group.maxElapsed,
      distanceMeters: group.distance,
      lat: lat === null ? null : Number(lat.toFixed(6)),
      lng: lng === null ? null : Number(lng.toFixed(6)),
      connectors: group.connectors,
      jump: group.jump,
      online: group.online,
      full: false
    }
    row.full = isFull(row)
    rows.push(row)
  }

  return sortRows(rows, 'distance')
}

export type SortMode = 'distance' | 'free' | 'elapsed'

export function sortRows(rows: StationRow[], mode: SortMode): StationRow[] {
  const byFreeFirst = (a: StationRow, b: StationRow) => Number(b.freePorts > 0) - Number(a.freePorts > 0)
  const byDistance = (a: StationRow, b: StationRow) =>
    (a.distanceMeters ?? UNKNOWN_DISTANCE) - (b.distanceMeters ?? UNKNOWN_DISTANCE)
  const sorted = [...rows]
  if (mode === 'free') {
    sorted.sort((a, b) => b.freePorts - a.freePorts || byDistance(a, b) || a.name.localeCompare(b.name))
  } else if (mode === 'elapsed') {
    sorted.sort(
      (a, b) =>
        (b.maxElapsedMinutes ?? -1) - (a.maxElapsedMinutes ?? -1) ||
        byFreeFirst(a, b) ||
        byDistance(a, b)
    )
  } else {
    sorted.sort((a, b) => byFreeFirst(a, b) || byDistance(a, b) || a.name.localeCompare(b.name))
  }
  return sorted
}

/** 距离展示：null 时显示「距离未知」，禁止编造（CONTRACT §4.6）。 */
export function distanceLabel(distanceMeters?: number | null): string {
  // Number(null) === 0，必须显式排除 null / undefined / 空串
  if (distanceMeters === null || distanceMeters === undefined || (distanceMeters as unknown) === '') return '距离未知'
  const n = Number(distanceMeters)
  if (!Number.isFinite(n) || n < 0) return '距离未知'
  if (n < 1000) return `${Math.round(n)} m`
  return `${(n / 1000).toFixed(1)} km`
}

/** 步行参考分钟文案（按 ~75 m/min 估算，仅用于 ≤ 3 km 的已知距离；无距离返回空串）。 */
export function walkingHint(distanceMeters?: number | null): string {
  if (distanceMeters === null || distanceMeters === undefined || (distanceMeters as unknown) === '') return ''
  const n = Number(distanceMeters)
  if (!Number.isFinite(n) || n < 0 || n > 3000) return ''
  const mins = Math.max(1, Math.round(n / 75))
  return `步行约 ${mins} 分钟`
}

/**
 * 将后端返回的 GCJ-02（高德/腾讯/微信）坐标转换为 WGS-84（与矢量地图和系统 GPS 一致）。
 * 越界或无效坐标返回 null，不伪造坐标。
 */
export function gcj02ToWgs84Coord(lng?: number | null, lat?: number | null): [number, number] | null {
  if (lng === null || lng === undefined || lat === null || lat === undefined) return null
  const lo = Number(lng)
  const la = Number(lat)
  if (!Number.isFinite(lo) || !Number.isFinite(la)) return null
  if (Math.abs(lo) < 0.001 && Math.abs(la) < 0.001) return null
  if (Math.abs(la) > 90 || Math.abs(lo) > 180) return null
  // 境外不做 GCJ-02 纠偏，原样返回
  if (lo < 72.004 || lo > 137.8347 || la < 0.8293 || la > 55.8271) {
    return [Number(lo.toFixed(6)), Number(la.toFixed(6))]
  }
  const PI = Math.PI
  const a = 6378245.0
  const ee = 0.00669342162296594323
  const x = lo - 105.0
  const y = la - 35.0
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  dLat += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLat += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0
  dLat += ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0

  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  dLng += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLng += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0
  dLng += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0

  const radLat = (la / 180.0) * PI
  let magic = Math.sin(radLat)
  magic = 1 - ee * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI)
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI)
  return [Number((lo - dLng).toFixed(6)), Number((la - dLat).toFixed(6))]
}

/** 计算两个 WGS-84 坐标 [lng, lat] 间的球面直线距离（米）；无效输入返回 null。 */
export function haversineMeters(
  from?: readonly [number, number] | null,
  to?: readonly [number, number] | null
): number | null {
  if (!from || !to) return null
  const [lng1, lat1] = from
  const [lng2, lat2] = to
  if (
    !Number.isFinite(lng1) || !Number.isFinite(lat1) ||
    !Number.isFinite(lng2) || !Number.isFinite(lat2) ||
    Math.abs(lat1) > 90 || Math.abs(lat2) > 90 ||
    Math.abs(lng1) > 180 || Math.abs(lng2) > 180
  ) {
    return null
  }
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const p1 = toRad(lat1)
  const p2 = toRad(lat2)
  const dp = toRad(lat2 - lat1)
  const dl = toRad(lng2 - lng1)
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))))
}

/**
 * 解析站点在 WGS-84 矢量地图上的真实坐标：
 * 1. 优先使用矢量图实测校准点（calibrated[row.name]）；
 * 2. 否则将后端 GCJ-02 经纬度纠偏为 WGS-84；
 * 3. 无坐标（如 isfdz）返回 null，绝不伪造。
 */
export function resolveStationCoord(
  row: { name?: string | null; lng?: number | null; lat?: number | null },
  calibrated?: Record<string, [number, number]>
): [number, number] | null {
  const key = row.name ? String(row.name).trim() : ''
  if (key && calibrated && calibrated[key]) {
    const [lo, la] = calibrated[key]
    if (Number.isFinite(lo) && Number.isFinite(la)) return [lo, la]
  }
  return gcj02ToWgs84Coord(row.lng, row.lat)
}

export function countByStatus(connectors: Connector[]): Record<ConnectorStatus, number> {
  const out: Record<ConnectorStatus, number> = {
    AVAILABLE: 0,
    CHARGING: 0,
    OFFLINE: 0,
    FAULT: 0,
    UNKNOWN: 0
  }
  for (const c of connectors || []) {
    const status = c && c.status ? c.status : 'UNKNOWN'
    if (status in out) out[status as ConnectorStatus] += 1
  }
  return out
}

/** 状态四态色（CONTRACT §3.0.1）。 */
export const STATUS_COLORS: Record<ConnectorStatus, string> = {
  AVAILABLE: '#34C759',
  CHARGING: '#FF9500',
  FAULT: '#FF3B30',
  OFFLINE: '#8E8E93',
  UNKNOWN: '#AEAEB2'
}

export const STATUS_LABELS: Record<ConnectorStatus, string> = {
  AVAILABLE: '空闲',
  CHARGING: '充电中',
  FAULT: '故障',
  OFFLINE: '离线',
  UNKNOWN: '未知'
}
