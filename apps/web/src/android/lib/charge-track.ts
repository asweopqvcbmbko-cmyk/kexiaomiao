/**
 * 科小喵充电模块行为埋点客户端（对齐小程序 track.js 口径，走 /api/v1/events）
 *
 * 隐私与安全红线：
 * - 仅上报白名单内的交互事件，绝不采集 GPS 坐标、学号、姓名、教务 Cookie 或设备硬件号。
 * - 使用本地随机匿名访客 ID（kxm-...），与校园账号完全隔离。
 * - 队列上限 80 条，15 秒或满 20 条批量上报，切后台时尝试刷一次。
 * - 若后端暂未部署 /api/v1/events（404/405）或设备已吊销（DEVICE_REVOKED），
 *   静默停用本次会话上报，绝不弹出错误提示或产生重试风暴。
 */

export const ALLOWED_CHARGE_EVENTS = new Set([
  'app_launch',
  'page_view',
  'campus_switch',
  'map_view',
  'station_view',
  'pile_view',
  'search',
  'favorite_add',
  'favorite_remove',
  'provider_jump',
  'notify_subscribe'
] as const)

export type ChargeTrackEventName =
  | 'app_launch'
  | 'page_view'
  | 'campus_switch'
  | 'map_view'
  | 'station_view'
  | 'pile_view'
  | 'search'
  | 'favorite_add'
  | 'favorite_remove'
  | 'provider_jump'
  | 'notify_subscribe'

export type ChargeTrackEvent = {
  id: string
  name: ChargeTrackEventName
  at: number
  page?: string
  campus?: string
  provider?: string
  stationId?: string
  props?: Record<string, unknown>
}

export type ChargeTrackBatchPayload = {
  deviceId: string
  device: 'android' | 'ios' | 'harmony'
  source: string
  events: ChargeTrackEvent[]
}

export type ChargeTrackStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export type ChargeTrackSendFn = (payload: ChargeTrackBatchPayload) => Promise<unknown>

export const VISITOR_ID_KEY = 'haust.charge.visitor.v1'
export const TRACK_QUEUE_KEY = 'haust.charge.track.queue.v1'

const MAX_QUEUE = 80
const BATCH_SIZE = 20
const FLUSH_INTERVAL_MS = 15_000

const FORBIDDEN_PROP_KEYS = new Set([
  'lat',
  'lng',
  'lon',
  'latitude',
  'longitude',
  'coords',
  'location',
  'studentid',
  'student_id',
  'username',
  'password',
  'cookie',
  'cookies',
  'token',
  'authorization'
])

function randomHex(bytes = 12): string {
  const c = (globalThis as any).crypto
  if (c && typeof c.getRandomValues === 'function') {
    const arr = new Uint8Array(bytes)
    c.getRandomValues(arr)
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')
  }
  let out = ''
  for (let i = 0; i < bytes; i++) {
    out += Math.floor(Math.random() * 256).toString(16).padStart(2, '0')
  }
  return out
}

export function makeTrackEventId(nowMs = Date.now()): string {
  return `ev-${nowMs.toString(36)}-${randomHex(6)}`
}

export function getOrCreateVisitorId(storage?: ChargeTrackStorage | null): string {
  try {
    const existing = storage?.getItem(VISITOR_ID_KEY)?.trim()
    if (existing && /^kxm-[a-z0-9_-]{8,48}$/i.test(existing)) return existing
  } catch (_) {}
  const fresh = `kxm-${randomHex(12)}`
  try {
    storage?.setItem(VISITOR_ID_KEY, fresh)
  } catch (_) {}
  return fresh
}

function sanitizeProps(props?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return undefined
  const clean: Record<string, unknown> = {}
  let count = 0
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === '') continue
    if (FORBIDDEN_PROP_KEYS.has(key.toLowerCase())) continue
    if (typeof value === 'string') {
      clean[key] = value.slice(0, 128)
      count++
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value
      count++
    } else if (typeof value === 'boolean') {
      clean[key] = value
      count++
    }
    if (count >= 16) break
  }
  return count > 0 ? clean : undefined
}

function readQueue(storage?: ChargeTrackStorage | null): ChargeTrackEvent[] {
  try {
    const raw = storage?.getItem(TRACK_QUEUE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is ChargeTrackEvent =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          ALLOWED_CHARGE_EVENTS.has(item.name) &&
          Number.isFinite(Number(item.at))
      )
      .slice(-MAX_QUEUE)
  } catch (_) {
    return []
  }
}

function writeQueue(storage: ChargeTrackStorage | null | undefined, list: ChargeTrackEvent[]): void {
  try {
    if (!storage) return
    if (!list.length && typeof storage.removeItem === 'function') {
      storage.removeItem(TRACK_QUEUE_KEY)
    } else {
      storage.setItem(TRACK_QUEUE_KEY, JSON.stringify(list))
    }
  } catch (_) {}
}

export type ChargeTrackerOptions = {
  send: ChargeTrackSendFn
  storage?: ChargeTrackStorage | null
  visitorId?: string
  device?: 'android' | 'ios' | 'harmony'
  source?: string
  flushIntervalMs?: number
  now?: () => number
  doc?: {
    visibilityState?: string
    addEventListener?: (type: string, listener: () => void) => void
    removeEventListener?: (type: string, listener: () => void) => void
  } | null
}

export type TrackEventOptions = {
  page?: string
  campus?: string
  provider?: string
  stationId?: string
  props?: Record<string, unknown>
}

export type ChargeTracker = ReturnType<typeof createChargeTracker>

export function createChargeTracker(options: ChargeTrackerOptions) {
  const storage = options.storage ?? null
  const visitorId = options.visitorId || getOrCreateVisitorId(storage)
  const device = options.device || 'android'
  const source = options.source || `kexiaomiao-${device}`
  const flushIntervalMs = options.flushIntervalMs ?? FLUSH_INTERVAL_MS
  const now = options.now ?? (() => Date.now())
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : null)

  let queue: ChargeTrackEvent[] = readQueue(storage)
  let timer: ReturnType<typeof setTimeout> | null = null
  let flushing = false
  let disabled = false
  let disposed = false
  let started = false

  const clearTimer = () => {
    if (timer != null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const scheduleFlush = () => {
    if (disabled || disposed || timer != null || !queue.length) return
    timer = setTimeout(() => {
      timer = null
      void flush()
    }, flushIntervalMs)
  }

  const flush = async (): Promise<void> => {
    if (disabled || disposed || flushing || !queue.length) return
    clearTimer()
    flushing = true
    const batch = queue.slice(0, BATCH_SIZE)
    try {
      await options.send({
        deviceId: visitorId,
        device,
        source,
        events: batch
      })
      const sentIds = new Set(batch.map((e) => e.id))
      queue = queue.filter((e) => !sentIds.has(e.id))
      writeQueue(storage, queue)
      if (queue.length > 0 && !disabled && !disposed) {
        scheduleFlush()
      }
    } catch (err: any) {
      const status = Number(err?.status) || 0
      const code = String(err?.code || '')
      if (status === 404 || status === 405 || code === 'DEVICE_REVOKED') {
        // 后端尚未上线 /api/v1/events 或设备已吊销：静默停用本次会话上报并清空待发队列，避免重试风暴。
        disabled = true
        queue = []
        writeQueue(storage, queue)
      } else if (status === 400) {
        // 请求体异常：丢弃这批坏数据，避免永久阻塞后续事件。
        const droppedIds = new Set(batch.map((e) => e.id))
        queue = queue.filter((e) => !droppedIds.has(e.id))
        writeQueue(storage, queue)
      } else {
        // 网络抖动 / 429 / 5xx：保留队列，等待下次触发或定时重试。
        scheduleFlush()
      }
    } finally {
      flushing = false
    }
  }

  const track = (name: ChargeTrackEventName, opts: TrackEventOptions = {}): boolean => {
    if (disabled || disposed || !ALLOWED_CHARGE_EVENTS.has(name)) return false
    const ev: ChargeTrackEvent = {
      id: makeTrackEventId(now()),
      name,
      at: now()
    }
    if (opts.page) ev.page = String(opts.page).slice(0, 255)
    if (opts.campus) ev.campus = String(opts.campus).slice(0, 64)
    if (opts.provider) ev.provider = String(opts.provider).slice(0, 64)
    if (opts.stationId) ev.stationId = String(opts.stationId).slice(0, 64)
    const cleanProps = sanitizeProps(opts.props)
    if (cleanProps) ev.props = cleanProps

    queue.push(ev)
    if (queue.length > MAX_QUEUE) {
      queue = queue.slice(-MAX_QUEUE)
    }
    writeQueue(storage, queue)

    if (queue.length >= BATCH_SIZE) {
      void flush()
    } else {
      scheduleFlush()
    }
    return true
  }

  const onVisibilityChange = () => {
    if (doc?.visibilityState === 'hidden') {
      void flush()
    }
  }

  const start = () => {
    if (started || disposed) return
    started = true
    doc?.addEventListener?.('visibilitychange', onVisibilityChange)
    if (queue.length > 0) {
      void flush()
    }
  }

  const clear = () => {
    clearTimer()
    queue = []
    writeQueue(storage, queue)
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    clearTimer()
    doc?.removeEventListener?.('visibilitychange', onVisibilityChange)
  }

  return {
    visitorId,
    source,
    track,
    flush,
    start,
    clear,
    dispose,
    pendingCount: () => queue.length,
    isDisabled: () => disabled
  }
}

/* ------------------------------------------------------------------ */
/* 应用级单实例门面（未启用端如桌面版静默空操作，零耦合）              */
/* ------------------------------------------------------------------ */

let activeTracker: ChargeTracker | null = null

export function setChargeTracker(tracker: ChargeTracker | null): void {
  activeTracker = tracker
}

export function trackChargeEvent(name: ChargeTrackEventName, opts?: TrackEventOptions): void {
  try {
    activeTracker?.track(name, opts)
  } catch (_) {}
}

export function flushChargeEvents(): void {
  try {
    void activeTracker?.flush()
  } catch (_) {}
}

export function clearChargeTrackerQueue(): void {
  try {
    activeTracker?.clear()
  } catch (_) {}
  // 即使 activeTracker 已在之前置空，也必须直接清掉持久化队列，确保关闭隐私开关后零残留
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TRACK_QUEUE_KEY)
    }
  } catch (_) {}
}
