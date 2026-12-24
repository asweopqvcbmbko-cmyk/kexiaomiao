/**
 * 自建充电后端客户端（https://charge.qianze.top/api/v1）
 *
 * 鉴权：ADR-006 匿名设备凭证 `cc_dev_...`，只发给 charge.qianze.top。
 * - 首次无令牌 → POST /devices/register（无需鉴权头）
 * - 401 DEVICE_TOKEN_REQUIRED / DEVICE_INVALID → 清令牌重注册，至多重试 1 次
 * - 401 / 403 DEVICE_REVOKED → 持久化吊销终态，此后不再发任何请求
 * - 429 → 读取 Retry-After 抛冷却错误
 *
 * 请求传输用 CapacitorHttp（WebView 有 CORS 限制），通过构造参数注入，
 * 便于离线单测；生产默认实现见底部 createCapacitorChargeHttp。
 */
import type { Connector, SiteDetail, StationItem, StationList } from './charge-core'
import type { ChargeSponsorEntry } from '../../types'
import type { ChargeTrackBatchPayload } from './charge-track'

export const CHARGE_API_BASE = 'https://charge.qianze.top/api/v1'
const STATION_READ_URLS = new Set([
  'https://charge-read-1160.qianze.top/v1/stations',
  'https://charge-read-1101.qianze.top/v1/stations',
  'https://charge-read-1307.qianze.top/v1/stations',
  'https://charge-read-9028.qianze.top/v1/stations'
])

export type ChargeFavorite = {
  key: string
  provider: string
  providerName?: string | null
  name: string
  areaId?: string | null
  stationIds?: string[] | null
  addedAt?: string | null
  lastFreePorts?: number | null
  lastTotalPorts?: number | null
}

export type NotifySub = {
  id: number
  favKey: string
  provider: string
  name: string
  areaId?: string | null
  kind: string
  stationId?: string | null
  connectorId?: string | null
  stationIds?: string[] | null
  threshold: number
  status: string
  delivery?: string
  remaining?: number
  lastFree?: number | null
  createdAt?: string
  updatedAt?: string
}

export type ChargeEvent = {
  id: number
  subId: number
  favKey: string
  kind: string
  title: string
  body: string
  stationName: string
  connectorId?: string | null
  freePorts?: number | null
  createdAt: string
}

export type NotifySubPayload = {
  key: string
  provider: string
  name: string
  areaId: string
  kind?: 'station' | 'port'
  stationId?: string
  connectorId?: string
  stationIds?: string[]
  threshold?: number
}

export type DeviceState = {
  activated: boolean
  revoked: boolean
  userId: number | null
  expiresAt?: string | null
}

export type ChargeHttpRequest = {
  url: string
  method: 'GET' | 'POST' | 'DELETE'
  headers: Record<string, string>
  body?: unknown
  timeoutMs?: number
}

export type ChargeHttpResponse = {
  status: number
  headers: Record<string, string>
  data: unknown
}

export type ChargeHttp = (req: ChargeHttpRequest) => Promise<ChargeHttpResponse>

type Credential = { token: string; uid: string; userId: number | null; expiresAt?: string | null }
type StoredDevice = Credential | { revoked: true }

export type DeviceStore = {
  load(): Promise<StoredDevice | null>
  save(value: StoredDevice): Promise<void>
  clear(): Promise<void>
}

/** 后端固定错误体：{code, error}，code 为字符串（TASK.md §2.2）。 */
export class ChargeApiError extends Error {
  status: number
  code: string
  retryAfterSec?: number
  constructor(message: string, status: number, code: string, retryAfterSec?: number) {
    super(message)
    this.name = 'ChargeApiError'
    this.status = status
    this.code = code
    this.retryAfterSec = retryAfterSec
  }
}

const REREGISTER_CODES = new Set(['DEVICE_TOKEN_REQUIRED', 'DEVICE_INVALID'])

function invalidResponse(label: string): never {
  throw new ChargeApiError(`${label}数据格式异常，请稍后重试`, 502, 'INVALID_RESPONSE')
}

function readList<T>(items: unknown, label: string, valid: (item: T) => boolean): T[] {
  if (!Array.isArray(items) || !items.every(item => item != null && valid(item))) invalidResponse(label)
  return items
}

const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function isUuid4(value: string): boolean {
  return UUID4.test(String(value || '').toLowerCase())
}

export function makeDeviceUid(): string {
  const c = (globalThis as any).crypto
  if (c && typeof c.randomUUID === 'function') return String(c.randomUUID()).toLowerCase()
  // 兜底：不用 Math.random 以外的手段，仅在极老 WebView 上触发
  const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0')
  const variant = (8 + Math.floor(Math.random() * 4)).toString(16)
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${variant}${hex().slice(1)}-${hex()}${hex()}${hex()}`.toLowerCase()
}

function joinUrl(path: string): string {
  return `${CHARGE_API_BASE}${path.startsWith('/') ? path : `/${path}`}`
}

function parseBody(data: unknown): any {
  if (data == null) return null
  if (typeof data === 'string') {
    if (!data) return null
    try {
      return JSON.parse(data)
    } catch (_) {
      return data
    }
  }
  return data
}

function headerValue(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) return undefined
  const lower = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key]
  }
  return undefined
}

export type ChargeBackendOptions = {
  http: ChargeHttp
  stationReadHttp?: ChargeHttp
  store: DeviceStore
  platform?: 'android' | 'ios' | 'harmony'
  deviceModel?: string
  appVersion?: string
  clientSource?: string
  visitorId?: string | (() => string)
  now?: () => number
}

export type ChargeBackend = ReturnType<typeof createChargeBackend>

export type ChargeAdVisit = {
  campaignId: number
  slot: number
  visitId: string
  stage: 'served' | 'viewed' | 'clicked'
}

export function createChargeBackend(options: ChargeBackendOptions) {
  const { http, store } = options
  const platform = options.platform || 'android'
  const deviceModel = (options.deviceModel || 'unknown').slice(0, 128)
  const appVersion = (options.appVersion || '0.0.0').slice(0, 32)
  const clientSource = (options.clientSource || `kexiaomiao-${platform}`).slice(0, 32)
  const platformLabel = platform === 'ios' ? 'iOS' : platform === 'harmony' ? 'HarmonyOS' : 'Android'
  const clientUA = `KeXiaoMiao/${appVersion} (${platformLabel})`
  const resolveVisitorId = () => {
    try {
      const raw = typeof options.visitorId === 'function' ? options.visitorId() : options.visitorId
      return typeof raw === 'string' ? raw.trim().slice(0, 64) : ''
    } catch (_) {
      return ''
    }
  }

  let credential: Credential | null = null
  let revoked = false
  let loading: Promise<void> | null = null
  let pending: Promise<void> | null = null
  let cooldownUntil = 0
  const etagCache = new Map<string, { etag: string; list: StationList }>()

  // 首次拉站点、轮询与个人页可能并发，必须等同一次原生读取完成再判断是否注册。
  const load = () => {
    loading ??= store.load().then(saved => {
      if (saved && 'revoked' in saved) revoked = true
      else credential = saved
    }).catch(error => {
      loading = null
      throw error
    })
    return loading
  }

  const checkState = () => {
    if (revoked) throw new ChargeApiError('设备授权已被吊销', 401, 'DEVICE_REVOKED')
    if (cooldownUntil && Date.now() < cooldownUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000))
      throw new ChargeApiError(`请求过于频繁，请 ${retryAfterSec} 秒后再试`, 429, 'DEVICE_RATE_LIMITED', retryAfterSec)
    }
  }

  // 注册、轮换、注销共用一次变更；业务请求等变更结束再使用凭证。
  const change = (operation: () => Promise<void>) => {
    if (pending) throw new Error('设备操作进行中，请稍后再试')
    pending = operation().finally(() => { pending = null })
    return pending
  }

  const requestMeta = async (
    method: ChargeHttpRequest['method'],
    path: string,
    opts: {
      body?: unknown
      auth?: boolean
      query?: Record<string, string | number | boolean | undefined | null>
      headers?: Record<string, string>
      timeoutMs?: number
      allow304?: boolean
    } = {}
  ): Promise<{ status: number; headers: Record<string, string>; data: any }> => {
    checkState()
    const sent = credential
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': clientUA,
      'X-Client-Source': clientSource
    }
    const visitorId = resolveVisitorId()
    if (visitorId) headers['X-Visitor'] = visitorId
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        if (v !== undefined && v !== '') headers[k] = v
      }
    }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    if (opts.auth !== false) {
      if (!sent) throw new ChargeApiError('设备尚未激活', 401, 'DEVICE_TOKEN_REQUIRED')
      headers.Authorization = `Bearer ${sent.token}`
    }
    let url = joinUrl(path)
    if (opts.query) {
      const qs = new URLSearchParams()
      for (const [k, v] of Object.entries(opts.query)) {
        if (v === undefined || v === null || v === '') continue
        qs.append(k, String(v))
      }
      const query = qs.toString()
      if (query) url += `?${query}`
    }
    const res = await http({ url, method, headers, body: opts.body, timeoutMs: opts.timeoutMs || 20000 })
    const data = parseBody(res.data)
    if ((res.status >= 200 && res.status < 300) || (opts.allow304 && res.status === 304)) {
      if (sent !== credential || revoked) throw new Error('充电设备状态已变更，请刷新')
      return { status: res.status, headers: res.headers || {}, data }
    }
    const code = typeof data?.code === 'string' ? data.code : ''
    const message = typeof data?.error === 'string' && data.error ? data.error : `请求失败（HTTP ${res.status}）`
    let retryAfter: number | undefined
    if (res.status === 429 && path !== '/ads/visits') {
      const raw = headerValue(res.headers, 'retry-after')
      const parsed = Number(raw)
      retryAfter = Number.isFinite(parsed) && parsed > 0 ? parsed : 60
      cooldownUntil = Date.now() + retryAfter * 1000
    }
    // 轮换后，旧令牌晚到的响应不能吊销新凭证。
    if ((res.status === 401 || res.status === 403) && code === 'DEVICE_REVOKED' &&
        !revoked && (!credential || credential === sent)) {
      revoked = true
      credential = null
      etagCache.clear()
      // 只留终态标记，避免重启后被当成新设备静默注册。
      await store.save({ revoked: true })
    }
    throw new ChargeApiError(message, res.status, code, retryAfter)
  }

  const request = async (
    method: ChargeHttpRequest['method'],
    path: string,
    opts: {
      body?: unknown
      auth?: boolean
      query?: Record<string, string | number | boolean | undefined | null>
      headers?: Record<string, string>
      timeoutMs?: number
    } = {}
  ): Promise<any> => {
    const res = await requestMeta(method, path, opts)
    return res.data
  }

  const saveCredential = async (uid: string, data: any) => {
    if (typeof data?.deviceToken !== 'string' || !data.deviceToken) invalidResponse('设备凭证')
    const next: Credential = {
      uid,
      token: data.deviceToken,
      userId: Number.isFinite(data.userId) ? data.userId : credential?.userId ?? null,
      expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : credential?.expiresAt ?? null
    }
    await store.save(next)
    if (revoked) {
      await store.save({ revoked: true })
      throw new ChargeApiError('设备授权已被吊销', 401, 'DEVICE_REVOKED')
    }
    credential = next
  }

  const register = async (): Promise<void> => {
    const uid = makeDeviceUid()
    const data = await request('POST', '/devices/register', {
      auth: false,
      body: { deviceUid: uid, platform, deviceModel, appVersion }
    })
    await saveCredential(uid, data)
  }

  /** 统一鉴权请求：DEVICE_TOKEN_REQUIRED / DEVICE_INVALID 清令牌重注册，至多 1 次。 */
  const authed = async <T>(run: () => Promise<T>, retried = false): Promise<T> => {
    await load()
    checkState()
    if (pending) await pending
    else if (!credential) await change(register)
    const sent = credential
    try {
      return await run()
    } catch (error) {
      if (retried || revoked || !(error instanceof ChargeApiError) ||
          error.status !== 401 || !REREGISTER_CODES.has(error.code)) throw error
      // 只有当前凭证的首个 401 才能发起换发。晚到的旧 401 不能清掉新凭证。
      if (!pending && sent === credential) {
        await change(async () => {
          credential = null
          await store.clear()
          await register()
        })
      }
      return authed(run, true)
    }
  }

  const parseStationList = (data: any): StationList => ({
    ageSec: Number.isFinite(Number(data?.ageSec)) ? Number(data.ageSec) : null,
    cachedAt: data?.cachedAt ?? null,
    chargingPorts: Number(data?.chargingPorts) || 0,
    freePorts: Number(data?.freePorts) || 0,
    items: readList<StationItem>(data?.items, '站点', item => Boolean(item.stationId)),
    stale: Boolean(data?.stale),
    syncedAt: data?.syncedAt ?? null,
    total: Number(data?.total) || 0,
    totalPorts: Number(data?.totalPorts) || 0
  })

  const STATION_READ_MAX_AGE_SEC = 240

  const stationCacheKey = (opts: { slim?: boolean; onlyFree?: boolean; provider?: string }) =>
    `stations|slim=${Boolean(opts.slim)}|free=${Boolean(opts.onlyFree)}|p=${String(opts.provider || '').toLowerCase()}`

  const withAge = (list: StationList, headers: Record<string, string>): StationList => {
    const rawAge = headerValue(headers, 'x-data-age')
    if (rawAge === undefined || rawAge === '') return list
    const parsed = Number(rawAge)
    return Number.isFinite(parsed) && parsed >= 0 ? { ...list, ageSec: parsed } : list
  }

  const fetchDistributedStations = async (opts: { slim?: boolean; provider?: string; poll?: boolean }): Promise<StationList | null> => {
    const transport = options.stationReadHttp
    const sent = credential
    if (!transport || !sent) return null
    const unchanged = () => sent === credential && !revoked && !pending
    const cacheKey = stationCacheKey({ slim: opts.slim, onlyFree: false, provider: opts.provider })
    const cached = etagCache.get(cacheKey)
    try {
      const query: Record<string, string | number | undefined> = {}
      if (opts.slim) query.slim = 1
      if (opts.provider) query.provider = opts.provider
      const route = await request('GET', '/station-read/route', {
        query: Object.keys(query).length ? query : undefined,
        headers: opts.poll ? { 'X-Poll': '1' } : undefined,
        timeoutMs: 3000
      })
      if (!unchanged() || typeof route?.url !== 'string' || !STATION_READ_URLS.has(route.url) ||
          typeof route?.ticket !== 'string' || route.ticket.length > 640) return null
      const edgeHeaders: Record<string, string> = { Accept: 'application/json', 'X-Station-Read-Grant': route.ticket }
      if (cached?.etag) edgeHeaders['If-None-Match'] = cached.etag
      const response = await transport({
        method: 'GET',
        url: route.url,
        headers: edgeHeaders,
        timeoutMs: 3500
      })
      if (!unchanged()) return null
      if (response.status === 304 && cached) {
        const updated = withAge(cached.list, response.headers)
        if (updated.ageSec != null && updated.ageSec >= STATION_READ_MAX_AGE_SEC) return null
        return updated
      }
      if (response.status !== 200) return null
      const data = parseBody(response.data)
      if (!Number.isFinite(data?.ageSec) || data.ageSec < 0 || data.ageSec >= STATION_READ_MAX_AGE_SEC) return null
      const parsed = parseStationList(data)
      const etag = headerValue(response.headers, 'etag')
      if (etag) etagCache.set(cacheKey, { etag, list: parsed })
      return parsed
    } catch (error) {
      if (revoked || (error instanceof ChargeApiError && error.status === 429)) throw error
      return null
    }
  }

  return {
    async fetchStations(opts: { slim?: boolean; onlyFree?: boolean; provider?: string; poll?: boolean } = {}): Promise<StationList> {
      return authed(async () => {
        const sent = credential
        if (!opts.onlyFree) {
          const regional = await fetchDistributedStations({
            slim: opts.slim,
            provider: opts.provider,
            poll: opts.poll
          })
          if (sent !== credential || revoked || pending) throw new Error('充电设备状态已变更，请刷新')
          if (regional) return regional
        }
        const cacheKey = stationCacheKey(opts)
        const cached = etagCache.get(cacheKey)
        const headers: Record<string, string> = {}
        if (opts.poll) headers['X-Poll'] = '1'
        if (cached?.etag) headers['If-None-Match'] = cached.etag
        const res = await requestMeta('GET', '/stations', {
          query: {
            slim: opts.slim ? 1 : undefined,
            onlyFree: opts.onlyFree ? 'true' : undefined,
            provider: opts.provider,
            poll: opts.poll ? 1 : undefined
          },
          headers: Object.keys(headers).length ? headers : undefined,
          allow304: Boolean(cached)
        })
        if (res.status === 304 && cached) {
          return withAge(cached.list, res.headers)
        }
        const parsed = parseStationList(res.data)
        const etag = headerValue(res.headers, 'etag')
        if (etag) etagCache.set(cacheKey, { etag, list: parsed })
        return parsed
      })
    },

    async fetchSiteDetail(name: string, provider: string, opts: { poll?: boolean } = {}): Promise<SiteDetail> {
      return authed(async () => {
        const data = await request('GET', '/site', {
          query: { name, provider, poll: opts.poll ? 1 : undefined },
          headers: opts.poll ? { 'X-Poll': '1' } : undefined
        })
        const devices = readList<StationItem>(data?.devices, '设备', device => Boolean(device.stationId))
        return {
          name: data?.name ?? name,
          provider: data?.provider ?? provider,
          totalPorts: Number(data?.totalPorts) || 0,
          freePorts: Number(data?.freePorts) || 0,
          chargingPorts: Number(data?.chargingPorts) || 0,
          generatedAt: data?.generatedAt ?? null,
          devices: devices.map(device => ({
            ...device,
            // 大功率设备可能省略 connectors 或返回 null，非数组的异常响应不能伪装成空网格。
            connectors: readList<Connector>(
              device.connectors ?? [], '插口', connector => connector.connectorId != null
            )
          }))
        }
      })
    },

    async listFavorites(): Promise<ChargeFavorite[]> {
      return authed(async () => {
        const data = await request('GET', '/favorites')
        return readList<ChargeFavorite>(data?.items, '收藏', item => Boolean(item.key))
      })
    },

    async addFavorite(fav: ChargeFavorite): Promise<boolean> {
      return authed(async () => {
        const data = await request('POST', '/favorites', {
          body: {
            key: fav.key,
            provider: fav.provider,
            providerName: fav.providerName ?? '',
            name: fav.name,
            areaId: fav.areaId ?? '',
            stationIds: fav.stationIds ?? []
          }
        })
        return Boolean(data?.ok)
      })
    },

    async removeFavorite(favKey: string): Promise<boolean> {
      return authed(async () => {
        const data = await request('DELETE', '/favorites', { query: { key: favKey } })
        return Boolean(data?.ok)
      })
    },

    async listNotifySubs(): Promise<NotifySub[]> {
      return authed(async () => {
        const data = await request('GET', '/notify/subscriptions')
        return readList<NotifySub>(data?.items, '提醒订阅', item => Boolean(item.favKey))
      })
    },

    async addNotifySub(sub: NotifySubPayload): Promise<NotifySub> {
      return authed(async () => {
        const data = await request('POST', '/notify/subscriptions', {
          body: {
            Key: sub.key,
            Provider: sub.provider,
            Name: sub.name,
            AreaID: sub.areaId,
            Kind: sub.kind || 'station',
            StationID: sub.stationId || '',
            ConnectorID: sub.connectorId || '',
            StationIDs: sub.stationIds || [],
            Threshold: sub.threshold ?? 1
          }
        })
        return data?.item as NotifySub
      })
    },

    async removeNotifySub(favKey: string): Promise<boolean> {
      return authed(async () => {
        const data = await request('DELETE', '/notify/subscriptions', { query: { key: favKey } })
        return Boolean(data?.ok)
      })
    },

    async pollNotifyPending(): Promise<ChargeEvent[]> {
      return authed(async () => {
        const data = await request('GET', '/notify/pending')
        return readList<ChargeEvent>(data?.items, '待处理提醒', item => Number.isInteger(item.id) && item.id > 0)
      })
    },

    async ackNotifyEvents(ids: number[]): Promise<void> {
      const clean = (ids || []).map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(0, 100)
      if (!clean.length) return
      await authed(async () => {
        await request('POST', '/notify/pending/ack', { body: { ids: clean } })
      })
    },

    async rotateDeviceToken(): Promise<void> {
      await load()
      await change(async () => {
        checkState()
        if (!credential) throw new Error('设备尚未激活')
        const { uid } = credential
        const data = await request('POST', '/devices/refresh', { body: {} })
        await saveCredential(uid, data)
      })
    },

    async revokeDevice(): Promise<void> {
      await load()
      await change(async () => {
        // 只注销用户确认的现有设备，失败时保留本地凭证，不重注册其他设备再注销。
        const result = await request('DELETE', '/devices/current')
        if (result != null && (typeof result !== 'object' || Array.isArray(result) || result.ok === false)) {
          throw new Error('设备注销失败，请稍后重试')
        }
        credential = null
        revoked = true
        etagCache.clear()
        await store.clear()
      })
    },

    async deviceState(): Promise<DeviceState> {
      await load()
      if (pending) await pending
      return {
        activated: Boolean(credential) && !revoked,
        revoked,
        userId: credential?.userId ?? null,
        expiresAt: credential?.expiresAt ?? null
      }
    },

    async appConfig(): Promise<any> {
      return authed(async () => request('GET', '/app/config'))
    },

    async appSponsors(): Promise<ChargeSponsorEntry[]> {
      return authed(async () => {
        const { items, entries } = await request('GET', '/app/sponsors') ?? {}
        const invalid = () => new ChargeApiError('赞助名单响应格式异常', 0, 'INVALID_RESPONSE')
        if (entries === undefined) {
          if (!Array.isArray(items) || items.some((name) => typeof name !== 'string' || !name.trim())) {
            throw invalid()
          }
          return items.map((name: string) => ({ name, amount: null }))
        }
        if (!Array.isArray(entries)) throw invalid()
        return entries.map((entry) => {
          if (!entry || typeof entry.displayName !== 'string' || !entry.displayName.trim() ||
              typeof entry.amountText !== 'string' || !/^\d+\.\d{2}$/.test(entry.amountText) ||
              typeof entry.paidAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.paidAt) ||
              (entry.note !== undefined && typeof entry.note !== 'string')) {
            throw invalid()
          }
          const amount = Number(entry.amountText)
          if (!Number.isFinite(amount) || amount <= 0) throw invalid()
          return { name: entry.displayName, amount, date: entry.paidAt, note: entry.note }
        })
      })
    },

    async trackEvents(payload: ChargeTrackBatchPayload): Promise<{ ok: boolean; accepted?: number; skipped?: boolean }> {
      return authed(async () => {
        const data = await request('POST', '/events', {
          body: payload,
          timeoutMs: 8000
        })
        return {
          ok: Boolean(data?.ok),
          accepted: Number.isFinite(Number(data?.accepted)) ? Number(data.accepted) : undefined,
          skipped: Boolean(data?.skipped)
        }
      })
    },

    async recordAdVisit(visit: ChargeAdVisit): Promise<{ url?: string }> {
      return authed(async () => {
        const data = await request('POST', '/ads/visits', { body: visit, timeoutMs: 1500 })
        if (data?.ok !== true) invalidResponse('广告访问')
        return { url: typeof data.url === 'string' ? data.url : undefined }
      })
    },

    /** 测试用：重置内存态（不触碰持久化）。 */
    _resetForTest() {
      loading = null
      credential = null
      revoked = false
      pending = null
      cooldownUntil = 0
      etagCache.clear()
    }
  }
}

/* ------------------------------------------------------------------ */
/* 生产环境的 HTTP / 存储实现（Capacitor 原生）                        */
/* ------------------------------------------------------------------ */

/**
 * CapacitorHttp 适配：WebView 内不受 CORS 限制。
 * 注意：响应 data 可能是对象、字符串或 base64（responseType 不同），这里统一按 json 解析。
 */
export function createCapacitorChargeHttp(CapacitorHttp: {
  request(options: {
    url: string
    method: string
    headers: Record<string, string>
    data?: unknown
    // 与 @capacitor/core 的 HttpResponseType 对齐，避免调用方类型不兼容
    responseType?: 'arraybuffer' | 'blob' | 'json' | 'text' | 'document'
    connectTimeout?: number
    readTimeout?: number
    disableRedirects?: boolean
  }): Promise<{ status: number; headers?: Record<string, string>; data?: unknown }>
}, mode: 'primary' | 'station-read' = 'primary'): ChargeHttp {
  return async (req) => {
    if (mode === 'station-read') {
      if (req.method !== 'GET' || !STATION_READ_URLS.has(req.url) || req.body !== undefined ||
          !req.headers['X-Station-Read-Grant'] ||
          Object.keys(req.headers).some(key => key !== 'Accept' && key !== 'X-Station-Read-Grant' && key !== 'If-None-Match')) {
        throw new Error('站点读取地址或凭证不受信任')
      }
    } else if (new URL(req.url).origin !== new URL(CHARGE_API_BASE).origin) {
      throw new Error('充电服务地址不受信任')
    }
    const response = await CapacitorHttp.request({
      url: req.url,
      method: req.method,
      headers: req.headers,
      data: req.body === undefined ? undefined : req.body,
      responseType: 'json',
      connectTimeout: req.timeoutMs || 20000,
      readTimeout: req.timeoutMs || 20000,
      disableRedirects: true
    })
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(response.headers || {})) {
      headers[k.toLowerCase()] = String(v)
    }
    return { status: response.status, headers, data: response.data }
  }
}

/**
 * 设备凭证安全存储：走原生 DeviceAuth 插件（Android Keystore + AES-GCM）。
 * 插件不可用时显式报错，不把凭证写入 Web 存储。
 */
export function createDeviceStore(plugin: {
  load(options: { key: string }): Promise<{ value?: string | null }>
  save(options: { key: string; value: string }): Promise<void>
  clear(): Promise<void>
} | null, key = 'haust.charge.device.v1'): DeviceStore {
  const unavailable = () => new Error('充电设备安全存储不可用，请稍后重试')
  return {
    async load() {
      if (!plugin) throw unavailable()
      try {
        const { value: raw } = await plugin.load({ key })
        if (raw == null) return null
        const parsed = JSON.parse(raw)
        if (parsed?.revoked === true) return { revoked: true }
        if (typeof parsed?.token !== 'string' || !parsed.token || !isUuid4(parsed.uid)) throw unavailable()
        return {
          token: parsed.token,
          uid: parsed.uid,
          userId: Number.isFinite(parsed.userId) ? parsed.userId : null,
          expiresAt: parsed.expiresAt ?? null
        }
      } catch (_) {
        throw unavailable()
      }
    },
    async save(value) {
      if (!plugin) throw unavailable()
      await plugin.save({ key, value: JSON.stringify(value) })
    },
    async clear() {
      if (!plugin) throw unavailable()
      await plugin.clear()
    }
  }
}
