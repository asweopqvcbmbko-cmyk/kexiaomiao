/**
 * 空闲教室适配器（https://idle-classroom.haust.edu.cn）
 *
 * 性能与鉴权设计：
 * - 服务公网直连可达，不依赖 WebVPN。
 * - X-Id-Token 持久化到 localStorage（6 小时有效）；命中时直接走原生 HTTP 真并发
 *   （CapacitorHttp，零 CORS、不占隐藏 WebView 锁），切楼栋 0.3~0.6s 级响应。
 * - 仅在无 token 或服务端返回 401/403 时，才通过隐藏 WebView 走一次 CAS 无感换票。
 * - 校区/教学楼/教学周字典与最近查询的楼栋日历均落盘 localStorage，支持 SWR 秒开。
 */
import type { ClassroomMeta, ClassroomQueryResult, ClassroomSlotItem, ClassroomWeek } from '../../types'

export const IDLE_CLASSROOM_ORIGIN = 'https://idle-classroom.haust.edu.cn'
export const IDLE_CLASSROOM_H5_URL = `${IDLE_CLASSROOM_ORIGIN}/h5/`

export type ClassroomSlotDef = {
  index: number
  label: string
  shortLabel: string
  startUnit: number
  endUnit: number
  startTime: string
  endTime: string
  endMinutes: number
}

export const CLASSROOM_SLOTS: readonly ClassroomSlotDef[] = [
  { index: 0, label: '第 1–2 节', shortLabel: '1–2', startUnit: 1, endUnit: 2, startTime: '08:00', endTime: '09:40', endMinutes: 9 * 60 + 40 },
  { index: 1, label: '第 3–4 节', shortLabel: '3–4', startUnit: 3, endUnit: 4, startTime: '10:10', endTime: '11:50', endMinutes: 11 * 60 + 50 },
  { index: 2, label: '第 5–6 节', shortLabel: '5–6', startUnit: 5, endUnit: 6, startTime: '14:00', endTime: '15:40', endMinutes: 15 * 60 + 40 },
  { index: 3, label: '第 7–8 节', shortLabel: '7–8', startUnit: 7, endUnit: 8, startTime: '16:00', endTime: '17:40', endMinutes: 17 * 60 + 40 },
  { index: 4, label: '第 9–10 节', shortLabel: '9–10', startUnit: 9, endUnit: 10, startTime: '19:00', endTime: '20:40', endMinutes: 20 * 60 + 40 }
]

export type RawClassroomRecord = {
  building?: string
  classroom?: string
  campus?: string
  roomType?: string
  seat?: number | string
}

export type ClassroomHttpGet = (
  url: string,
  headers: Record<string, string>
) => Promise<{ status: number; text: string; error?: string }>

export type EngineLike = {
  load: (url: string) => Promise<string>
  waitFor: (js: string, timeoutMs?: number) => Promise<boolean>
  run: (js: string) => Promise<unknown>
}

export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 将后端返回的毫秒时间戳或日期字符串统一转为 YYYY-MM-DD */
export function normalizeApiDate(val: unknown): string {
  if (val == null) return ''
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val < 1e12 ? val * 1000 : val
    return formatLocalDate(new Date(ms))
  }
  const s = String(val).trim()
  if (!s) return ''
  if (/^\d{10,13}$/.test(s)) {
    const num = Number(s)
    const ms = num < 1e12 ? num * 1000 : num
    return formatLocalDate(new Date(ms))
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10)
  }
  const parsed = new Date(s)
  return Number.isNaN(parsed.getTime()) ? '' : formatLocalDate(parsed)
}

export function weekdayOfDate(dateStr: string): number {
  const parts = dateStr.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 1
  const dt = new Date(parts[0], parts[1] - 1, parts[2])
  const d = dt.getDay()
  return d === 0 ? 7 : d
}

export function getDefaultSlotIndex(now: Date = new Date()): number {
  const mins = now.getHours() * 60 + now.getMinutes()
  for (const slot of CLASSROOM_SLOTS) {
    if (mins < slot.endMinutes - 10) return slot.index
  }
  return 0
}

export function findWeekForDate(
  weeks: ClassroomWeek[],
  dateStr: string
): { weekOfSemester: string; startDay: string; endDay: string; weekday: number } | null {
  if (!weeks.length) return null
  const weekday = weekdayOfDate(dateStr)
  for (const w of weeks) {
    const start = String(w.startDay || '').slice(0, 10)
    const end = String(w.endDay || '').slice(0, 10)
    if (start && end && dateStr >= start && dateStr <= end) {
      return { weekOfSemester: String(w.weekOfSemester), startDay: start, endDay: end, weekday }
    }
  }
  const first = weeks[0]
  return {
    weekOfSemester: String(first.weekOfSemester),
    startDay: String(first.startDay || dateStr).slice(0, 10),
    endDay: String(first.endDay || dateStr).slice(0, 10),
    weekday
  }
}

/** 从教室名称提取楼层编号与展示标题（如 公教1-305 -> 3 楼，B102 -> 地下） */
export function extractClassroomFloor(classroom: string): { order: number; label: string } {
  const s = String(classroom || '').trim()
  if (/B\d{2,3}/i.test(s) || /地下/.test(s)) return { order: 0, label: '地下层' }
  // 匹配末尾 3-4 位房间号（如 1-305 / 305 / 1204 / 201多媒体）
  const m = s.match(/(?:[-－—\s]|^|[A-Za-z\u4e00-\u9fa5])(\d{3,4})(?=\D*$)/)
  if (m) {
    const digits = m[1]
    const floor = digits.length === 4 ? Number(digits.slice(0, 2)) : Number(digits[0])
    if (floor >= 1 && floor <= 20) return { order: floor, label: `${floor} 楼` }
  }
  return { order: 99, label: '其他教室' }
}

/** 去掉教室名中与楼栋重复的前缀和末尾重复的「多媒体*」，让展示干净利落 */
export function compactClassroomName(building: string, classroom: string): string {
  const b = String(building || '').trim()
  let c = String(classroom || '').trim()
  if (!c) return ''
  c = c.replace(/^开元|^西苑|^景华/, '').trim()
  const bShort = b.replace(/^开元|^西苑|^景华/, '').replace(/号楼$|教学楼$|楼$/, '').trim()
  if (b && c.startsWith(b)) {
    const rest = c.slice(b.length).replace(/^[-－—\s]+/, '').trim()
    if (rest) c = rest
  } else if (bShort && c.startsWith(bShort)) {
    const rest = c.slice(bShort.length).replace(/^[-－—\s]+/, '').trim()
    if (rest) c = rest
  }
  const cleaned = c.replace(/(?:多媒体|智慧教室|语音室|阶梯)\*?$/g, '').replace(/\*+$/g, '').trim()
  return cleaned || c
}

/** 将教学楼按学生高频顺序（公教 -> 工科 -> 文科 -> 图书馆 -> 农医 -> 其他）+ 数字自然排序 */
export function sortBuildings(buildings: string[]): string[] {
  const rank = (name: string) => {
    if (/公教/.test(name)) return 0
    if (/工科/.test(name)) return 1
    if (/文科/.test(name)) return 2
    if (/图书馆/.test(name)) return 3
    if (/农医|农学|医学/.test(name)) return 4
    return 5
  }
  return [...buildings].sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    if (ra !== rb) return ra - rb
    return a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })
}

export function mergeClassroomDaySlots(
  slotLists: RawClassroomRecord[][],
  fallbackCampus = '',
  fallbackBuilding = ''
): ClassroomSlotItem[] {
  const map = new Map<string, ClassroomSlotItem>()
  for (let slotIdx = 0; slotIdx < CLASSROOM_SLOTS.length; slotIdx++) {
    const records = Array.isArray(slotLists[slotIdx]) ? slotLists[slotIdx] : []
    for (const rec of records) {
      const classroom = String(rec?.classroom || '').trim()
      if (!classroom) continue
      const building = String(rec?.building || fallbackBuilding || '').trim()
      const key = `${building}::${classroom}`
      let item = map.get(key)
      if (!item) {
        item = {
          building,
          classroom,
          campus: String(rec?.campus || fallbackCampus || '').trim(),
          roomType: String(rec?.roomType || '').trim(),
          seat: Number(rec?.seat) || 0,
          freeSlots: [false, false, false, false, false]
        }
        map.set(key, item)
      }
      item.freeSlots[slotIdx] = true
      if (!item.roomType && rec?.roomType) item.roomType = String(rec.roomType).trim()
      if (!item.seat && Number(rec?.seat) > 0) item.seat = Number(rec.seat)
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.classroom.localeCompare(b.classroom, 'zh-CN', { numeric: true, sensitivity: 'base' })
  )
}

export function describeFreeRun(
  freeSlots: [boolean, boolean, boolean, boolean, boolean],
  anchorIndex: number
): { label: string; shortLabel: string; spanCount: number; isAllDay: boolean } {
  const freeCount = freeSlots.filter(Boolean).length
  if (freeCount === 5) {
    return { label: '全天空闲', shortLabel: '全天空', spanCount: 5, isAllDay: true }
  }
  if (freeCount === 0) {
    return { label: '今日无空节', shortLabel: '已满', spanCount: 0, isAllDay: false }
  }
  let idx = Math.max(0, Math.min(4, anchorIndex))
  if (!freeSlots[idx]) {
    const nextIdx = freeSlots.findIndex((v, i) => i >= idx && v)
    idx = nextIdx >= 0 ? nextIdx : freeSlots.findIndex(Boolean)
  }
  let start = idx
  while (start > 0 && freeSlots[start - 1]) start--
  let end = idx
  while (end < 4 && freeSlots[end + 1]) end++
  const spanCount = end - start + 1
  const startUnit = CLASSROOM_SLOTS[start].startUnit
  const endUnit = CLASSROOM_SLOTS[end].endUnit
  const endTime = CLASSROOM_SLOTS[end].endTime
  if (spanCount >= 2) {
    return {
      label: `第 ${startUnit}–${endUnit} 节连空 · 至 ${endTime}`,
      shortLabel: `连空至 ${endTime}`,
      spanCount,
      isAllDay: false
    }
  }
  return {
    label: `第 ${startUnit}–${endUnit} 节空闲 · 至 ${endTime}`,
    shortLabel: `空至 ${endTime}`,
    spanCount: 1,
    isAllDay: false
  }
}

export function matchBuildingOption(buildings: string[], targetName: string): string | null {
  if (!targetName || !buildings.length) return null
  const clean = (s: string) =>
    s.replace(/开元|西苑|景华|校区|教学楼|实验楼|楼|号/g, '').replace(/\s+/g, '').toLowerCase()
  const exact = buildings.find((b) => b === targetName)
  if (exact) return exact
  const tc = clean(targetName)
  if (!tc) return null
  const includesMatch = buildings.find((b) => {
    const bc = clean(b)
    return bc === tc || bc.includes(tc) || tc.includes(bc)
  })
  return includesMatch ?? null
}

// ── 持久化与内存缓存（账号切换 / 清除缓存时清空） ─────────────────────────
const TOKEN_STORAGE_KEY = 'haust.idle_classroom.token.v1'
const META_STORAGE_KEY = 'haust.idle_classroom.meta.v3'
const DAY_STORAGE_KEY = 'haust.idle_classroom.day.v3'

const TOKEN_TTL_MS = 6 * 60 * 60 * 1000
const META_TTL_MS = 2 * 60 * 60 * 1000
const DAY_TTL_MS = 15 * 60 * 1000

let cachedToken = ''
let cachedTokenAt = 0
const metaCache = new Map<string, { at: number; data: ClassroomMeta }>()
const dayCache = new Map<string, { at: number; data: ClassroomQueryResult }>()

function lsRead<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function lsWrite(key: string, value: unknown) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

function lsRemove(key: string) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(key)
  } catch {}
}

export function readCachedClassroomToken(): string {
  if (cachedToken && Date.now() - cachedTokenAt < TOKEN_TTL_MS) return cachedToken
  const saved = lsRead<{ token?: string; at?: number }>(TOKEN_STORAGE_KEY)
  if (saved?.token && saved.at && Date.now() - saved.at < TOKEN_TTL_MS) {
    cachedToken = saved.token
    cachedTokenAt = saved.at
    return cachedToken
  }
  return ''
}

function saveCachedClassroomToken(tok: string) {
  cachedToken = tok
  cachedTokenAt = Date.now()
  lsWrite(TOKEN_STORAGE_KEY, { token: tok, at: cachedTokenAt })
}

export function readCachedClassroomMeta(campus?: string): ClassroomMeta | null {
  const key = campus || '__default__'
  const mem = metaCache.get(key)
  if (mem) return mem.data
  const store = lsRead<Record<string, { at: number; data: ClassroomMeta }>>(META_STORAGE_KEY)
  const hit = store?.[key]
  if (hit?.data) {
    metaCache.set(key, hit)
    return hit.data
  }
  return null
}

function writeCachedClassroomMeta(key: string, data: ClassroomMeta) {
  const entry = { at: Date.now(), data }
  metaCache.set(key, entry)
  if (data.campus) metaCache.set(data.campus, entry)
  const store = lsRead<Record<string, { at: number; data: ClassroomMeta }>>(META_STORAGE_KEY) || {}
  store[key] = entry
  if (data.campus) store[data.campus] = entry
  lsWrite(META_STORAGE_KEY, store)
}

export function readCachedClassroomDay(campus: string, building: string, date: string): ClassroomQueryResult | null {
  const key = `${campus}|${building}|${date}`
  const mem = dayCache.get(key)
  if (mem) return mem.data
  const store = lsRead<Record<string, { at: number; data: ClassroomQueryResult }>>(DAY_STORAGE_KEY)
  const hit = store?.[key]
  if (hit?.data) {
    dayCache.set(key, hit)
    return hit.data
  }
  return null
}

function writeCachedClassroomDay(key: string, data: ClassroomQueryResult) {
  const entry = { at: Date.now(), data }
  dayCache.set(key, entry)
  const store = lsRead<Record<string, { at: number; data: ClassroomQueryResult }>>(DAY_STORAGE_KEY) || {}
  store[key] = entry
  const keys = Object.keys(store)
  if (keys.length > 8) {
    keys
      .sort((a, b) => (store[a]?.at || 0) - (store[b]?.at || 0))
      .slice(0, keys.length - 8)
      .forEach((k) => delete store[k])
  }
  lsWrite(DAY_STORAGE_KEY, store)
}

export function resetClassroomCache() {
  cachedToken = ''
  cachedTokenAt = 0
  metaCache.clear()
  dayCache.clear()
  lsRemove(TOKEN_STORAGE_KEY)
  lsRemove(META_STORAGE_KEY)
  lsRemove(DAY_STORAGE_KEY)
}

function isLoginPageUrl(url: string): boolean {
  return /cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn|authserver\/login|vpn\.haust\.edu\.cn/i.test(url || '')
}

const WAIT_TOKEN_JS = `(() => {
  const url = location.href || '';
  if (/cas(?:-haust-edu-cn-s)?\\.haust\\.edu\\.cn|authserver\\/login/i.test(url)) {
    const body = document.body ? (document.body.innerText || '') : '';
    if (/统一身份认证|账号登录|请输入学号|忘记密码/.test(body)) return true;
  }
  if (location.hostname === 'idle-classroom.haust.edu.cn') {
    const q = new URLSearchParams(location.search);
    if (q.get('token') || q.get('idToken')) return true;
    try {
      if (localStorage.getItem('X-Id-Token') || localStorage.getItem('userToken')) return true;
    } catch (_) {}
  }
  return false;
})()`

const READ_TOKEN_JS = `(() => {
  const url = location.href || '';
  const q = new URLSearchParams(location.search);
  let tok = q.get('token') || q.get('idToken') || '';
  if (!tok) {
    try {
      tok = localStorage.getItem('X-Id-Token') || localStorage.getItem('userToken') || '';
    } catch (_) {}
  }
  const text = document.body ? (document.body.innerText || '') : '';
  const isLogin = /cas(?:-haust-edu-cn-s)?\\.haust\\.edu\\.cn|authserver\\/login/i.test(url) || /统一身份认证|账号登录/.test(text);
  return JSON.stringify({ token: tok, url, isLogin });
})()`

export async function acquireClassroomTokenViaEngine(engine: EngineLike): Promise<string> {
  const landed = await engine.load(IDLE_CLASSROOM_H5_URL)
  if (!landed || String(landed).startsWith('load-error')) {
    throw new Error('空闲教室服务连接失败，请检查网络')
  }
  await engine.waitFor(WAIT_TOKEN_JS, 12000)

  for (let i = 0; i < 4; i++) {
    const raw = await engine.run(READ_TOKEN_JS)
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw as Record<string, unknown>)
    const tok = String(parsed?.token || '').trim()
    if (tok) {
      saveCachedClassroomToken(tok)
      return tok
    }
    if (parsed?.isLogin || isLoginPageUrl(String(parsed?.url || ''))) {
      const err = new Error('需要登录统一身份认证后才能查询空闲教室') as Error & { code?: string }
      err.code = 'NO_SESSION'
      throw err
    }
    await new Promise((r) => setTimeout(r, 600))
  }
  const err = new Error('未能获取空闲教室访问令牌，请重新登录后重试') as Error & { code?: string }
  err.code = 'NO_SESSION'
  throw err
}

function unwrapPayload<T>(raw: unknown): { ok: boolean; authError: boolean; data: T | null; message?: string } {
  if (raw == null) return { ok: false, authError: false, data: null }
  if (Array.isArray(raw)) return { ok: true, authError: false, data: raw as T }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    if ('code' in obj) {
      const code = Number(obj.code)
      const msg = String(obj.msg || obj.message || '')
      if (code === 0 || code === 200) {
        return { ok: true, authError: false, data: (obj.data as T) ?? null }
      }
      const authError = code === 401 || code === 403 || /token|登录|认证|失效|unauthorized/i.test(msg)
      return { ok: false, authError, data: null, message: msg || `错误码 ${code}` }
    }
    return { ok: true, authError: false, data: raw as T }
  }
  return { ok: false, authError: false, data: null }
}

export type ClassroomTransport = {
  getToken: (forceRefresh?: boolean) => Promise<string>
  httpGet: ClassroomHttpGet
}

async function apiGet<T>(transport: ClassroomTransport, pathWithQuery: string, retryAuth = true): Promise<T> {
  const token = await transport.getToken(false)
  const url = `${IDLE_CLASSROOM_ORIGIN}${pathWithQuery}`
  const res = await transport.httpGet(url, {
    'X-Id-Token': token,
    Accept: 'application/json'
  })

  if (res.status === 401 || res.status === 403) {
    if (retryAuth) {
      cachedToken = ''
      cachedTokenAt = 0
      lsRemove(TOKEN_STORAGE_KEY)
      await transport.getToken(true)
      return apiGet<T>(transport, pathWithQuery, false)
    }
    const err = new Error('空闲教室认证已过期，请重新登录') as Error & { code?: string }
    err.code = 'NO_SESSION'
    throw err
  }
  if (res.status < 200 || res.status >= 300) {
    let serverMsg = ''
    try {
      const body = JSON.parse(String(res.text || 'null'))
      serverMsg = String(body?.msg || body?.message || '').trim()
    } catch {}
    throw new Error(
      res.error
        ? `空闲教室请求失败：${res.error}`
        : serverMsg
          ? `空闲教室请求失败（HTTP ${res.status}：${serverMsg}）`
          : `空闲教室接口请求失败（HTTP ${res.status}）`
    )
  }
  let json: unknown = null
  try {
    json = JSON.parse(String(res.text || 'null'))
  } catch {
    throw new Error('空闲教室返回数据解析失败')
  }
  const parsed = unwrapPayload<T>(json)
  if (!parsed.ok) {
    if (parsed.authError && retryAuth) {
      cachedToken = ''
      cachedTokenAt = 0
      lsRemove(TOKEN_STORAGE_KEY)
      await transport.getToken(true)
      return apiGet<T>(transport, pathWithQuery, false)
    }
    const err = new Error(parsed.message || '空闲教室接口返回异常') as Error & { code?: string }
    if (parsed.authError) err.code = 'NO_SESSION'
    throw err
  }
  return parsed.data as T
}

export async function fetchClassroomMetaFast(
  transport: ClassroomTransport,
  requestedCampus?: string
): Promise<ClassroomMeta> {
  const cacheKey = requestedCampus || '__default__'
  const hit = metaCache.get(cacheKey)
  if (hit && Date.now() - hit.at < META_TTL_MS) {
    return hit.data
  }
  const campusesRaw = await apiGet<unknown>(transport, '/api/idleclassroom/campus')
  const campuses = (Array.isArray(campusesRaw) ? campusesRaw : [])
    .map((c) => String(c || '').trim())
    .filter(Boolean)

  const campus =
    (requestedCampus && campuses.includes(requestedCampus) ? requestedCampus : '') ||
    campuses.find((c) => c.includes('开元')) ||
    campuses[0] ||
    ''

  let buildings: string[] = []
  let weeks: ClassroomWeek[] = []

  if (campus) {
    const enc = encodeURIComponent(campus)
    const [bRaw, wRaw] = await Promise.all([
      apiGet<unknown>(transport, `/api/idleclassroom/building/${enc}`).catch(() => []),
      apiGet<unknown>(transport, `/api/idleclassroom/week/${enc}`).catch(() => [])
    ])
    buildings = sortBuildings(
      (Array.isArray(bRaw) ? bRaw : []).map((b) => String(b || '').trim()).filter(Boolean)
    )
    weeks = (Array.isArray(wRaw) ? wRaw : [])
      .map((w: any) => ({
        weekOfSemester: String(w?.weekOfSemester ?? ''),
        startDay: normalizeApiDate(w?.startDay),
        endDay: normalizeApiDate(w?.endDay)
      }))
      .filter((w) => w.weekOfSemester && w.startDay && w.endDay)
  }

  const result: ClassroomMeta = {
    fetchedAt: new Date().toISOString(),
    campus,
    campuses,
    buildings,
    weeks,
    units: CLASSROOM_SLOTS.map((s) => `${s.startUnit}-${s.endUnit}`)
  }
  writeCachedClassroomMeta(cacheKey, result)
  return result
}

async function fetchSlotRecordsFast(
  transport: ClassroomTransport,
  params: {
    campus: string
    building: string
    weekOfSemester: string
    weekday: number
    startDateOfWeek: string
    endDateOfWeek: string
    startUnit: number
    endUnit: number
  }
): Promise<RawClassroomRecord[]> {
  const fetchPage = async (page: number) => {
    const qs = new URLSearchParams({
      current: String(page),
      size: '200',
      campus: params.campus,
      building: params.building,
      roomType: '-2',
      classroom: '-2',
      seatCode: '-2',
      weekOfSemester: params.weekOfSemester,
      weekday: String(params.weekday),
      startUnit: String(params.startUnit),
      endUnit: String(params.endUnit),
      startDateOfWeek: params.startDateOfWeek,
      endDateOfWeek: params.endDateOfWeek
    })
    return apiGet<{ records?: RawClassroomRecord[]; pages?: number }>(
      transport,
      `/api/idleclassroom/detail?${qs.toString()}`
    )
  }

  const first = await fetchPage(1)
  const list: RawClassroomRecord[] = Array.isArray(first?.records) ? [...first.records] : []
  const totalPages = Math.min(Number(first?.pages || 1), 6)
  if (totalPages > 1) {
    const restPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => fetchPage(i + 2))
    )
    for (const next of restPages) {
      if (Array.isArray(next?.records)) list.push(...next.records)
    }
  }
  return list
}

export async function fetchClassroomFreeDayFast(
  transport: ClassroomTransport,
  params: {
    campus: string
    building: string
    date: string
    weekOfSemester: string
    startDateOfWeek: string
    endDateOfWeek: string
    weekday: number
    force?: boolean
  }
): Promise<ClassroomQueryResult> {
  const key = `${params.campus}|${params.building}|${params.date}`
  const hit = dayCache.get(key)
  if (!params.force && hit && Date.now() - hit.at < DAY_TTL_MS) {
    return hit.data
  }

  // 先确保已有有效 token，然后 5 个大节走原生 HTTP 真正并发请求
  await transport.getToken(false)
  const slotLists = await Promise.all(
    CLASSROOM_SLOTS.map((slot) =>
      fetchSlotRecordsFast(transport, {
        campus: params.campus,
        building: params.building,
        weekOfSemester: params.weekOfSemester,
        weekday: params.weekday,
        startDateOfWeek: params.startDateOfWeek,
        endDateOfWeek: params.endDateOfWeek,
        startUnit: slot.startUnit,
        endUnit: slot.endUnit
      })
    )
  )

  const rooms = mergeClassroomDaySlots(slotLists, params.campus, params.building)
  const result: ClassroomQueryResult = {
    fetchedAt: new Date().toISOString(),
    campus: params.campus,
    building: params.building,
    date: params.date,
    weekOfSemester: params.weekOfSemester,
    weekday: params.weekday,
    rooms
  }
  writeCachedClassroomDay(key, result)
  return result
}
