/**
 * Stage 3 充电后台 WorkManager 轮询 + Android 16 充电灵动岛桥接层。
 *
 * - 桌面 / 普通浏览器环境安全降级为不支持（返回 supported: false，不抛错、不暴露原生操作）
 * - 纯函数部分可在 Node 离线单测中直接验证，与原生 ChargeLiveIslandController 口径保持 1:1 一致
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { CAP_MINUTES, pinLabel, type ConnectorStatus } from './charge-core.ts'

export interface ChargeLiveTarget {
  provider: string
  stationName: string
  displayName: string
  stationId: string
  connectorId: string
  status: ConnectorStatus | string
  elapsedMinutes?: number | null
  power?: number | null
  startedWatchAtMs?: number
  lastSyncAtMs?: number
}

export interface ChargeLiveIslandStatus {
  supported: boolean
  sdkInt: number
  notificationsEnabled: boolean
  permissionGranted: boolean
  promotedAllowed: boolean
  backgroundPollEnabled: boolean
  lastPollAt: number
  lastPollDelivered: number
  lastPollStatus: string
  liveActive: boolean
  liveTarget?: ChargeLiveTarget | null
  started?: boolean
  queued?: boolean
}

export interface StartChargeLiveInput {
  provider: string
  stationName: string
  displayName: string
  stationId: string
  connectorId: string
  status: ConnectorStatus | string
  elapsedMinutes?: number | null
  chargingSince?: string | null
  power?: number | null
}

type CampusLiveIslandPluginContract = {
  getStatus(): Promise<ChargeLiveIslandStatus>
  requestNotificationPermission(): Promise<ChargeLiveIslandStatus>
  setBackgroundPoll(opts: { enabled: boolean }): Promise<ChargeLiveIslandStatus>
  runBackgroundPollNow(): Promise<ChargeLiveIslandStatus>
  startChargeLive(opts: StartChargeLiveInput): Promise<ChargeLiveIslandStatus>
  stopChargeLive(): Promise<ChargeLiveIslandStatus>
  openPromotedSettings(): Promise<{ opened: boolean }>
  openNotificationSettings(): Promise<{ opened: boolean }>
}

const CampusLiveIsland = registerPlugin<CampusLiveIslandPluginContract>('CampusLiveIsland')

export const UNSUPPORTED_CHARGE_LIVE_STATUS: ChargeLiveIslandStatus = {
  supported: false,
  sdkInt: 0,
  notificationsEnabled: false,
  permissionGranted: false,
  promotedAllowed: false,
  backgroundPollEnabled: false,
  lastPollAt: 0,
  lastPollDelivered: 0,
  lastPollStatus: '',
  liveActive: false,
  liveTarget: null
}

export function isChargeLiveIslandSupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

/** 精确判断灵动岛当前监控的是否为同一插口（严格区分 '0' 与 '00'、'1' 与 '01'）。 */
export function isSameChargeLiveTarget(
  active: Pick<ChargeLiveTarget, 'provider' | 'stationId' | 'connectorId'> | null | undefined,
  candidate: Pick<ChargeLiveTarget, 'provider' | 'stationId' | 'connectorId'> | null | undefined
): boolean {
  if (!active || !candidate) return false
  return (
    String(active.provider || '').trim() === String(candidate.provider || '').trim() &&
    String(active.stationId || '').trim() === String(candidate.stationId || '').trim() &&
    String(active.connectorId ?? '').trim() === String(candidate.connectorId ?? '').trim() &&
    String(active.connectorId ?? '').trim() !== ''
  )
}

/** 与原生 ChargeLiveIslandController.compactChip / statusChip 一致的短胶囊文案（≤7 字符）。 */
export function formatChargeLiveChip(status?: string | null, elapsedMinutes?: number | null): string {
  const st = String(status || '').trim().toUpperCase()
  if (st === 'CHARGING') {
    if (elapsedMinutes === null || elapsedMinutes === undefined || (elapsedMinutes as unknown) === '') {
      return '充电中'
    }
    const n = Number(elapsedMinutes)
    if (!Number.isFinite(n) || n < 0) return '充电中'
    const m = Math.floor(n)
    if (m > CAP_MINUTES) return '超12h'
    if (m < 60) return `充${m}分`
    const h = Math.floor(m / 60)
    const rest = m % 60
    if (rest === 0) return `充${h}h`
    const text = `充${h}h${rest}m`
    return text.length <= 7 ? text : `充${h}h+`
  }
  if (st === 'AVAILABLE') return '已空闲'
  if (st === 'FAULT') return '故障'
  if (st === 'OFFLINE') return '离线'
  return '盯口中'
}

/** 生成设置页展示的灵动岛当前摘要。 */
export function formatChargeLiveSummary(target?: ChargeLiveTarget | null): string {
  if (!target) return ''
  const port = pinLabel(target.connectorId)
  const chip = formatChargeLiveChip(target.status, target.elapsedMinutes)
  return `${target.displayName || target.stationName} · ${port} 号口（${chip}）`
}

export type ChargeGuideKind = 'subscribe_bg' | 'subscribe_port' | 'live_permission' | 'live_promoted'

/**
 * 订阅空闲提醒成功后的纯函数引导决策：
 * - 非 Android 原生端返回 null（不打扰桌面/Web 用户）
 * - 订阅正在充电的单口且当前未开启该口灵动岛 -> 优先引导开启灵动岛实况（5 分钟检测 + 状态栏胶囊）
 * - 尚未开启后台 15 分钟轮询或缺少通知权限 -> 引导开启后台轮询
 * - 已全部就绪 -> 返回 null，不重复打扰
 */
export function resolvePostSubscribeGuide(
  status: Pick<ChargeLiveIslandStatus, 'supported' | 'notificationsEnabled' | 'permissionGranted' | 'backgroundPollEnabled'>,
  opts: { kind: 'station' | 'port'; portStatus?: string | null; isAlreadyLiveOnPort?: boolean }
): 'subscribe_bg' | 'subscribe_port' | null {
  if (!status?.supported) return null
  const isChargingPort = opts.kind === 'port' && String(opts.portStatus || '').toUpperCase() === 'CHARGING'
  if (isChargingPort && !opts.isAlreadyLiveOnPort) {
    return 'subscribe_port'
  }
  if (!status.backgroundPollEnabled || !status.notificationsEnabled || !status.permissionGranted) {
    return 'subscribe_bg'
  }
  return null
}

/**
 * 启动充电灵动岛前/后的纯函数权限引导决策：
 * - 缺少通知权限 -> 'live_permission'
 * - Android 16 (API 36+) 未允许实况通知（Promoted Live Updates）-> 'live_promoted'
 * - 权限完整 -> null
 */
export function resolveLiveIslandPermissionGuide(
  status: Pick<ChargeLiveIslandStatus, 'supported' | 'sdkInt' | 'notificationsEnabled' | 'permissionGranted' | 'promotedAllowed'>
): 'live_permission' | 'live_promoted' | null {
  if (!status?.supported) return null
  if (!status.notificationsEnabled || !status.permissionGranted) return 'live_permission'
  if (status.sdkInt >= 36 && !status.promotedAllowed) return 'live_promoted'
  return null
}

export async function getChargeLiveIslandStatus(): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  try {
    return await CampusLiveIsland.getStatus()
  } catch {
    return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  }
}

export async function requestChargeLivePermission(): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  return CampusLiveIsland.requestNotificationPermission()
}

export async function setChargeBackgroundPoll(enabled: boolean): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  return CampusLiveIsland.setBackgroundPoll({ enabled })
}

export async function runChargeBackgroundPollNow(): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  return CampusLiveIsland.runBackgroundPollNow()
}

export async function startChargeLiveIsland(input: StartChargeLiveInput): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) throw new Error('当前客户端不支持原生充电灵动岛')
  return CampusLiveIsland.startChargeLive(input)
}

export async function stopChargeLiveIsland(): Promise<ChargeLiveIslandStatus> {
  if (!isChargeLiveIslandSupported()) return { ...UNSUPPORTED_CHARGE_LIVE_STATUS }
  return CampusLiveIsland.stopChargeLive()
}

export async function openChargeLiveSettings(): Promise<boolean> {
  if (!isChargeLiveIslandSupported()) return false
  try {
    return Boolean((await CampusLiveIsland.openPromotedSettings()).opened)
  } catch {
    return false
  }
}

export async function openChargeNotificationSettings(): Promise<boolean> {
  if (!isChargeLiveIslandSupported()) return false
  try {
    return Boolean((await CampusLiveIsland.openNotificationSettings()).opened)
  } catch {
    return false
  }
}
