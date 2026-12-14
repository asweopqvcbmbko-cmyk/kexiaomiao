/**
 * 充电空闲提醒的前台轮询（Stage 2）。
 *
 * 语义（CONTRACT §8）：服务端检测「忙→闲」边沿生成事件；客户端只负责
 * 「拉待处理 → 本地通知展示 → 回执 ack」。
 *
 * 纪律：
 * - 只在 document.visibilityState === 'visible' 时轮询；切后台立即停表。
 * - 回到前台立即补一次，不等下一个 60s。
 * - 只在 Capacitor 原生平台发本地通知；Web 预览不申请权限、不弹窗。
 */
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

export type ChargeEventLike = {
  id: number
  title?: string
  body?: string
  stationName?: string
  connectorId?: string | null
}

export type PollHooks = {
  poll(): Promise<ChargeEventLike[]>
  ack(ids: number[]): Promise<void>
  /** 只返回原生通知插件确认投递的服务端事件 ID。 */
  notify(events: ChargeEventLike[]): Promise<number[]>
  onError?(error: unknown): void
}

export function createChargeNotifyPoller(options: {
  intervalMs?: number
  hooks: PollHooks
  visibility?: () => boolean
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
}) {
  const intervalMs = options.intervalMs ?? 60_000
  const hooks = options.hooks
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : null)
  const visible = options.visibility ?? (() => (doc ? doc.visibilityState === 'visible' : true))

  let timer: ReturnType<typeof setInterval> | null = null
  let running = false
  let generation = 0
  let inFlight: number | null = null
  let disposed = false

  const tick = async () => {
    if (disposed || inFlight === generation || !visible()) return
    const current = generation
    inFlight = current
    try {
      const events = await hooks.poll()
      if (current !== generation || !visible()) return
      const batch = events.filter((e) => Number.isSafeInteger(e.id) && e.id > 0).slice(0, 5)
      if (!batch.length) return
      const delivered = await hooks.notify(batch)
      if (current !== generation) return
      const sent = new Set(batch.map((e) => e.id))
      const ids = [...new Set(delivered)].filter((id) => sent.has(id))
      if (ids.length) await hooks.ack(ids)
    } catch (error) {
      if (current === generation) hooks.onError?.(error)
    } finally {
      if (inFlight === current) inFlight = null
    }
  }

  const startTimer = () => {
    if (timer !== null) return
    timer = setInterval(() => void tick(), intervalMs)
  }
  const stopTimer = () => {
    if (timer === null) return
    clearInterval(timer)
    timer = null
  }

  const onVisibility = () => {
    if (!running) return
    if (visible()) {
      // 回前台立即补一次，避免后台期间积累的事件等一个整周期
      void tick()
      startTimer()
    } else {
      stopTimer()
    }
  }

  return {
    start() {
      if (running || disposed) return
      running = true
      doc?.addEventListener('visibilitychange', onVisibility)
      void tick()
      if (visible()) startTimer()
    },
    stop() {
      running = false
      generation++
      stopTimer()
      doc?.removeEventListener('visibilitychange', onVisibility)
    },
    dispose() {
      this.stop()
      disposed = true
    },
    /** 测试用：立刻跑一次 */
    tick
  }
}

/** 原生本地通知通道；非原生平台返回空实现。 */
export function createNativeNotifier(
  plugin: Pick<typeof LocalNotifications, 'checkPermissions' | 'requestPermissions' | 'schedule'> = LocalNotifications,
  native = Capacitor.isNativePlatform()
) {
  return {
    async ensurePermission(): Promise<boolean> {
      if (!native) return false
      try {
        const status = await plugin.checkPermissions()
        if (status.display === 'granted') return true
        if (status.display === 'denied') return false
        const next = await plugin.requestPermissions()
        return next.display === 'granted'
      } catch (_) {
        return false
      }
    },
    async notify(events: ChargeEventLike[]): Promise<number[]> {
      if (!native || !events.length) return []
      // 校园提醒 stablePushId 占用 20 亿以下的正数。充电通知另用一段 32 位 ID，
      // 同批取模冲突的事件留给下一轮，不能一并确认。
      const byId = new Map<number, ChargeEventLike>()
      for (const event of events) {
        const id = 2_000_000_000 + (event.id % 100_000_000)
        if (!byId.has(id)) byId.set(id, event)
      }
      const result = await plugin.schedule({
        notifications: Array.from(byId, ([id, event]) => ({
          id,
          // 默认渠道即时通知。插件 8.3 即使没有定时参数也会默认申请精确闹钟权限。
          isExactNotification: false,
          title: event.title || '有插口空出来了',
          body:
            event.body ||
            `${event.stationName || '充电桩'}${event.connectorId ? ` ${event.connectorId} 号口` : ''} 现在空闲`
        }))
      })
      const accepted = new Set(result.notifications.map(({ id }) => id))
      return Array.from(byId).filter(([id]) => accepted.has(id)).map(([, event]) => event.id)
    }
  }
}
