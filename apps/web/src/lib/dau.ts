import { Capacitor, CapacitorHttp } from '@capacitor/core'

/**
 * 科小喵 · 匿名日活（DAU）+ 核心功能热度客户端统计（Umami Cloud）
 *
 * 隐私边界：
 * - 仅上报匿名页面路径、白名单功能名、版本号 tag 与屏幕尺寸
 * - 绝不采集学号、姓名、Cookie、GPS 坐标、搜索词或设备硬件号
 * - 受「我的 → 关于应用 → 隐私许可 → 匿名使用统计」开关统一控制，关闭后零请求
 */
export const UMAMI_ENDPOINT = 'https://cloud.umami.is/api/send'
export const UMAMI_WEBSITE_ID = 'ff2f33c4-5a34-4789-b055-b695148e5eb8'
export const UMAMI_HOSTNAME = 'kexiaomiao.app'

export type AppEventName =
  | 'tab_home'
  | 'tab_dashboard'
  | 'tab_resources'
  | 'tab_chargers'
  | 'tab_profile'
  | 'open_fastcode'
  | 'open_classrooms'
  | 'open_schedule'
  | 'open_notices'
  | 'open_exam'
  | 'open_card'
  | 'open_mentors'
  | 'hk_preview'
  | 'hk_ai'
  | 'hk_gpa'
  | 'hk_ugc_submit'

const EVENT_META: Record<AppEventName, { url: string; title: string; customEvent?: string }> = {
  tab_home: { url: '/home', title: '首页地图' },
  tab_dashboard: { url: '/dashboard', title: '学习通' },
  tab_resources: { url: '/resources', title: '河科汇资料' },
  tab_chargers: { url: '/chargers', title: '充电桩' },
  tab_profile: { url: '/profile', title: '我的' },
  open_fastcode: { url: '/tool/fastcode', title: '取件快码', customEvent: '取件快码' },
  open_classrooms: { url: '/tool/classrooms', title: '空闲教室', customEvent: '空闲教室' },
  open_schedule: { url: '/tool/schedule', title: '课程表', customEvent: '课程表' },
  open_notices: { url: '/tool/notices', title: '校园通知', customEvent: '校园通知' },
  open_exam: { url: '/tool/exam', title: '考试安排', customEvent: '考试安排' },
  open_card: { url: '/tool/card', title: '校园卡', customEvent: '校园卡' },
  open_mentors: { url: '/tool/mentors', title: '导师查询', customEvent: '导师查询' },
  hk_preview: { url: '/resources/preview', title: '资料在线预览', customEvent: '资料在线预览' },
  hk_ai: { url: '/resources/ai', title: 'AI 专区', customEvent: 'AI 专区' },
  hk_gpa: { url: '/resources/gpa', title: 'GPA 计算器', customEvent: 'GPA 计算器' },
  hk_ugc_submit: { url: '/resources/ugc', title: '资料投稿', customEvent: '资料投稿' }
}

const DAU_LAST_DAY_KEY = 'haust:dau_last_day_v2'
const DAU_ENABLED_KEY = 'haust:dau_enabled_v1'
const DAU_EVENTS_DAY_KEY = 'haust:dau_events_day_v1'
const DAU_CACHE_TOKEN_KEY = 'haust:dau_umami_cache_v1'
const CHARGE_VISITOR_ID_KEY = 'haust.charge.visitor.v1'
const CHARGE_TRACK_QUEUE_KEY = 'haust.charge.track.queue.v1'
const RETRY_COOLDOWN_MS = 60 * 1000
const REQUEST_TIMEOUT_MS = 8000

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'

let activeVersion = 'unknown'
let umamiCacheToken = ''
let umamiCacheDay = ''
let inFlightPing: Promise<boolean> | null = null
let lastPingAttemptAt = 0
let trackedEventsDay = ''
const trackedEventsInSession = new Set<AppEventName>()
const eventFailCooldown = new Map<AppEventName, number>()
const enabledListeners = new Set<(enabled: boolean) => void>()

export function setDauAppVersion(version: string): void {
  const clean = String(version || '').trim()
  if (clean && clean !== 'unknown') activeVersion = clean
}

function readDailyCacheToken(day: string): string {
  if (umamiCacheToken && umamiCacheDay === day) return umamiCacheToken
  try {
    if (typeof localStorage === 'undefined') return ''
    const raw = localStorage.getItem(DAU_CACHE_TOKEN_KEY)
    if (!raw) return ''
    const parsed = JSON.parse(raw) as { day?: string; token?: string } | null
    if (parsed?.day === day && typeof parsed.token === 'string' && parsed.token) {
      umamiCacheDay = day
      umamiCacheToken = parsed.token
      return parsed.token
    }
    localStorage.removeItem(DAU_CACHE_TOKEN_KEY)
  } catch {
    // ignore
  }
  umamiCacheDay = day
  umamiCacheToken = ''
  return ''
}

function writeDailyCacheToken(day: string, token: string): void {
  if (!token) return
  umamiCacheDay = day
  umamiCacheToken = token
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DAU_CACHE_TOKEN_KEY, JSON.stringify({ day, token }))
    }
  } catch {
    // ignore
  }
}

function readDailyTrackedEvents(day: string): Set<AppEventName> {
  const out = new Set<AppEventName>()
  try {
    if (typeof localStorage === 'undefined') return out
    const raw = localStorage.getItem(DAU_EVENTS_DAY_KEY)
    if (!raw) return out
    const parsed = JSON.parse(raw) as { day?: string; events?: string[] } | null
    if (parsed?.day === day && Array.isArray(parsed.events)) {
      for (const item of parsed.events) {
        if (item in EVENT_META) out.add(item as AppEventName)
      }
      return out
    }
    localStorage.removeItem(DAU_EVENTS_DAY_KEY)
  } catch {
    // ignore
  }
  return out
}

function persistDailyTrackedEvent(day: string, name: AppEventName): void {
  try {
    if (typeof localStorage === 'undefined') return
    const current = readDailyTrackedEvents(day)
    current.add(name)
    localStorage.setItem(DAU_EVENTS_DAY_KEY, JSON.stringify({ day, events: [...current] }))
  } catch {
    // ignore
  }
}

function todayLocal(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getScreenSize(): string {
  try {
    if (typeof window !== 'undefined' && window.screen) {
      return `${window.screen.width}x${window.screen.height}`
    }
  } catch {
    // ignore
  }
  return '390x844'
}

export function readDauEnabled(): boolean {
  try {
    return localStorage.getItem(DAU_ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeDauEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DAU_ENABLED_KEY, enabled ? '1' : '0')
    if (!enabled) {
      localStorage.removeItem(DAU_LAST_DAY_KEY)
      localStorage.removeItem(DAU_CACHE_TOKEN_KEY)
      localStorage.removeItem(DAU_EVENTS_DAY_KEY)
      localStorage.removeItem(CHARGE_VISITOR_ID_KEY)
      localStorage.removeItem(CHARGE_TRACK_QUEUE_KEY)
      umamiCacheToken = ''
      umamiCacheDay = ''
      trackedEventsInSession.clear()
      eventFailCooldown.clear()
    }
  } catch {
    // ignore
  }
  enabledListeners.forEach((fn) => {
    try {
      fn(enabled)
    } catch {
      // ignore
    }
  })
}

export function subscribeDauEnabled(cb: (enabled: boolean) => void): () => void {
  enabledListeners.add(cb)
  return () => {
    enabledListeners.delete(cb)
  }
}

async function sendUmami(payload: {
  url: string
  title: string
  name?: string
}): Promise<boolean> {
  if (!UMAMI_WEBSITE_ID || !readDauEnabled()) return false
  const day = todayLocal()
  const cacheToken = readDailyCacheToken(day)

  const body = {
    type: 'event',
    payload: {
      website: UMAMI_WEBSITE_ID,
      hostname: UMAMI_HOSTNAME,
      language: 'zh-CN',
      screen: getScreenSize(),
      url: payload.url,
      title: payload.title,
      tag: `v${String(activeVersion || 'unknown').replace(/^v/i, '').slice(0, 20)}`,
      ...(payload.name ? { name: payload.name } : {})
    }
  }

  try {
    if (Capacitor.isNativePlatform()) {
      const ua = typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : MOBILE_UA
      const res = await CapacitorHttp.post({
        url: UMAMI_ENDPOINT,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': ua,
          ...(cacheToken ? { 'x-umami-cache': cacheToken } : {})
        },
        data: body,
        connectTimeout: REQUEST_TIMEOUT_MS,
        readTimeout: REQUEST_TIMEOUT_MS
      })
      if (res.status >= 200 && res.status < 300) {
        if (!readDauEnabled()) return false
        const d = typeof res.data === 'string' ? (() => { try { return JSON.parse(res.data) } catch { return null } })() : res.data
        if (d && typeof d.cache === 'string' && d.cache) writeDailyCacheToken(day, d.cache)
        return true
      }
      return false
    }
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(UMAMI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cacheToken ? { 'x-umami-cache': cacheToken } : {})
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      })
      if (res.ok) {
        if (!readDauEnabled()) return false
        const d = await res.json().catch(() => null)
        if (d && typeof d.cache === 'string' && d.cache) writeDailyCacheToken(day, d.cache)
        return true
      }
      return false
    } finally {
      window.clearTimeout(timer)
    }
  } catch {
    return false
  }
}

/** 记录一次白名单页面浏览或功能点击（按日持久化去重，冷重启不重复消耗额度，失败自动释放允许重试） */
export function trackAppEvent(name: AppEventName): void {
  if (!readDauEnabled()) return
  const meta = EVENT_META[name]
  if (!meta) return
  const day = todayLocal()
  if (trackedEventsDay !== day) {
    trackedEventsDay = day
    trackedEventsInSession.clear()
    for (const item of readDailyTrackedEvents(day)) {
      trackedEventsInSession.add(item)
    }
  }
  if (trackedEventsInSession.has(name)) return
  const failedAt = eventFailCooldown.get(name) || 0
  if (failedAt && Date.now() - failedAt < RETRY_COOLDOWN_MS) return
  trackedEventsInSession.add(name)
  void sendUmami({
    url: meta.url,
    title: meta.title,
    name: meta.customEvent
  }).then((ok) => {
    if (ok && readDauEnabled()) {
      eventFailCooldown.delete(name)
      persistDailyTrackedEvent(day, name)
    } else {
      trackedEventsInSession.delete(name)
      if (!ok) eventFailCooldown.set(name, Date.now())
    }
  })
}

/** 每日启动心跳（失败带 60s 退避，联网/回前台自动补报，绝不阻塞 UI） */
export async function reportDailyActive(appVersion: string): Promise<boolean> {
  activeVersion = appVersion || activeVersion
  if (!readDauEnabled()) return false

  const day = todayLocal()
  try {
    if (localStorage.getItem(DAU_LAST_DAY_KEY) === day) return false
  } catch {
    return false
  }

  if (inFlightPing) return inFlightPing
  const now = Date.now()
  if (now - lastPingAttemptAt < RETRY_COOLDOWN_MS) return false
  lastPingAttemptAt = now

  const run = (async () => {
    try {
      const ok = await sendUmami({
        url: '/launch',
        title: '应用启动',
        name: '应用启动'
      })
      if (ok && readDauEnabled()) {
        try {
          localStorage.setItem(DAU_LAST_DAY_KEY, day)
        } catch {
          // ignore
        }
      }
      return ok
    } finally {
      inFlightPing = null
    }
  })()

  inFlightPing = run
  return run
}

/** 挂载日活自动补报：启动 2.5s / 断网恢复 / 切回前台时静默检测补报 */
export function startDailyActiveReporter(appVersion: string): () => void {
  activeVersion = appVersion || activeVersion
  const triggerPing = () => {
    void reportDailyActive(activeVersion)
  }
  const initTimer = window.setTimeout(triggerPing, 2500)
  const onOnline = () => triggerPing()
  const onVisibility = () => {
    if (document.visibilityState === 'visible') triggerPing()
  }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    window.clearTimeout(initTimer)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
