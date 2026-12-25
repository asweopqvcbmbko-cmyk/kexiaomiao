// 充电聚合层：数据源为自建后端 /api/v1（路线 A）。
import { groupByStation, providerLabel } from './charge-core.ts'
import type { StationItem } from './charge-core.ts'
import type { ChargerAreaStat, ChargerData, ChargerRow } from '../../types'

/**
 * 充电桩采集入口（自建 Go 后端 /api/v1）
 *
 * 数据源：GET https://charge.qianze.top/api/v1/stations（slim=1，详情页按需拉 /api/v1/site）
 * 鉴权与重试在 charge-backend.ts 内完成；本层只做聚合与落库结构。
 */

const COVERAGE_NOTE = '数据来自自建充电后端（双新电器 / 充电桩平台 / 乐摇摇 / 大功率快充）'

/** 把后端站点列表聚合为按楼栋分组的 ChargerRow；不改变后端原始插口编号。 */
function aggregate(items: StationItem[]): {
  rows: ChargerRow[]
  byArea: Record<string, ChargerAreaStat>
  totals: ChargerAreaStat
} {
  const grouped = groupByStation(items || [])
  const rows: ChargerRow[] = grouped.map((row) => ({
    area: row.zoneLabel || row.areaId || '其他',
    // 卡片展示用短名（乾园8号楼），stationName 保留后端原名供 /site 查询
    display: row.name,
    raw: row.rawName,
    key: row.key,
    provider: row.provider,
    providerName: row.providerName,
    areaId: row.areaId,
    zone: row.zone,
    zoneLabel: row.zoneLabel,
    stationIds: row.stationIds,
    stationName: row.rawName,
    devices: row.stationIds.join(','),
    deviceCount: row.deviceCount,
    points: row.stationIds.length,
    total: row.totalPorts,
    free: row.freePorts,
    charging: row.chargingPorts,
    // 真实距离或 null；999999 只用于排序，绝不能透传给 UI（CONTRACT §4.6）
    distance: row.distanceMeters,
    distanceMeters: row.distanceMeters,
    lat: row.lat,
    lng: row.lng,
    maxElapsedMinutes: row.maxElapsedMinutes,
    full: row.full,
    connectors: row.connectors,
    jump: row.jump,
    error: null
  }))

  const byArea: Record<string, ChargerAreaStat> = {}
  const totals: ChargerAreaStat = { points: 0, devices: 0, total: 0, free: 0 }
  for (const row of rows) {
    const area = row.area
    const bucket = (byArea[area] = byArea[area] || { points: 0, devices: 0, total: 0, free: 0 })
    bucket.points += 1
    bucket.devices += row.deviceCount
    bucket.total += row.total
    bucket.free += row.free
    totals.points += 1
    totals.devices += row.deviceCount
    totals.total += row.total
    totals.free += row.free
  }
  return { rows, byArea, totals }
}

/** 统一把后端返回的距离转成 number | null，绝不返回哨兵值。 */
function toDistance(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * @param {{ backend: import('./charge-backend').ChargeBackend }} opts
 */
async function collect(opts: { backend: import('./charge-backend').ChargeBackend; poll?: boolean }): Promise<ChargerData> {
  if (!opts.backend) throw new Error('充电后端未初始化')
  // 列表仅需站点级聚合字段（totalPorts/freePorts/chargingPorts/maxElapsedMinutes）；
  // 详情页 StationDetailView 已通过 chargeSiteDetail 按需拉取 /api/v1/site 的插口明细。
  const list = await opts.backend.fetchStations({ slim: true, poll: Boolean(opts.poll) })
  const items = list.items || []
  if (!items.length) {
    // 拿到 0 条不能当成功：调用方会据此回落缓存
    throw new Error('充电后端没有返回任何站点（接口可能变更或采集器离线）')
  }

  const normalized = items.map((item) => ({
    ...item,
    distanceMeters: toDistance(item.distanceMeters)
  }))
  const { rows, byArea, totals } = aggregate(normalized)
  return {
    fetchedAt: new Date().toISOString(),
    anchor: { name: '河南科技大学开元校区', lat: 34.59693, lng: 112.4208 },
    rawDevices: items.length,
    ageSec: list.ageSec ?? null,
    stale: Boolean(list.stale),
    localCache: false,
    providers: [...new Set(items.map((item) => item.provider).filter(Boolean))],
    rows,
    byArea,
    totals,
    coverageNote: COVERAGE_NOTE
  }
}

export interface ChargerPollVisibilityState {
  onboardingOpen: boolean
  visible: boolean
  tab: string
  sub: string | null
}

/** 仅在应用前台可见且停留在充电桩主 Tab（无子页面遮挡）时运行 60s 定时轮询。 */
export function shouldRunChargerPollTimer(state: ChargerPollVisibilityState): boolean {
  return !state.onboardingOpen && state.visible && !state.sub && state.tab === 'chargers'
}

export interface ChargerFocusRefreshState extends ChargerPollVisibilityState {
  lastSyncMs: number
  nowMs: number
  minIntervalMs: number
}

/** 回到前台或切回首页/充电桩主 Tab 且距离上次同步已满周期时立即补刷一次。 */
export function shouldRefreshChargersOnFocus(state: ChargerFocusRefreshState): boolean {
  if (state.onboardingOpen || !state.visible || state.sub) return false
  if (state.tab !== 'chargers' && state.tab !== 'home') return false
  return state.lastSyncMs <= 0 || state.nowMs - state.lastSyncMs >= state.minIntervalMs
}

export { collect, aggregate, COVERAGE_NOTE, providerLabel }
