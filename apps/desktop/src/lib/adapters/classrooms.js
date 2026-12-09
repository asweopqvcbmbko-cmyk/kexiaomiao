/**
 * 桌面端空闲教室适配器（https://idle-classroom.haust.edu.cn）
 * 与 Android 端 apps/web/src/android/lib/classrooms.ts 保持完全一致的数据结构与鉴权协议。
 */

const IDLE_CLASSROOM_ORIGIN = 'https://idle-classroom.haust.edu.cn'
const IDLE_CLASSROOM_H5_URL = `${IDLE_CLASSROOM_ORIGIN}/h5/`

const CLASSROOM_SLOTS = [
  { index: 0, startUnit: 1, endUnit: 2 },
  { index: 1, startUnit: 3, endUnit: 4 },
  { index: 2, startUnit: 5, endUnit: 6 },
  { index: 3, startUnit: 7, endUnit: 8 },
  { index: 4, startUnit: 9, endUnit: 10 }
]

const TOKEN_TTL_MS = 25 * 60 * 1000
const META_TTL_MS = 60 * 60 * 1000
const DAY_TTL_MS = 15 * 60 * 1000

let cachedToken = ''
let cachedTokenAt = 0
const metaCache = new Map()
const dayCache = new Map()

function resetClassroomCache() {
  cachedToken = ''
  cachedTokenAt = 0
  metaCache.clear()
  dayCache.clear()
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

function buildSyncXhrJs(pathWithQuery, token) {
  return `(() => {
    try {
      if (location.origin !== ${JSON.stringify(IDLE_CLASSROOM_ORIGIN)}) {
        return JSON.stringify({ __wrongOrigin: true, origin: location.origin });
      }
      var xhr = new XMLHttpRequest();
      xhr.open('GET', ${JSON.stringify(pathWithQuery)}, false);
      xhr.setRequestHeader('X-Id-Token', ${JSON.stringify(token)});
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.send(null);
      return JSON.stringify({ status: xhr.status, text: xhr.responseText || '' });
    } catch (e) {
      return JSON.stringify({ status: 0, error: String(e && e.message || e) });
    }
  })()`
}

async function ensureToken(engine, forceRefresh = false) {
  if (!forceRefresh && cachedToken && Date.now() - cachedTokenAt < TOKEN_TTL_MS) {
    return cachedToken
  }
  await engine.load(IDLE_CLASSROOM_H5_URL)
  await engine.waitFor(WAIT_TOKEN_JS, 12000)

  for (let i = 0; i < 4; i++) {
    const raw = await engine.run(READ_TOKEN_JS)
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {})
    const tok = String(parsed.token || '').trim()
    if (tok) {
      cachedToken = tok
      cachedTokenAt = Date.now()
      return tok
    }
    if (parsed.isLogin) {
      const err = new Error('需要登录统一身份认证后才能查询空闲教室')
      err.code = 'NO_SESSION'
      throw err
    }
    await new Promise((r) => setTimeout(r, 800))
  }
  const err = new Error('未能获取空闲教室访问令牌，请重新登录后重试')
  err.code = 'NO_SESSION'
  throw err
}

function unwrapPayload(raw) {
  if (raw == null) return { ok: false, authError: false, data: null }
  if (Array.isArray(raw)) return { ok: true, authError: false, data: raw }
  if (typeof raw === 'object') {
    if ('code' in raw) {
      const code = Number(raw.code)
      const msg = String(raw.msg || raw.message || '')
      if (code === 0 || code === 200) return { ok: true, authError: false, data: raw.data ?? null }
      const authError = code === 401 || code === 403 || /token|登录|认证|失效|unauthorized/i.test(msg)
      return { ok: false, authError, data: null, message: msg || `错误码 ${code}` }
    }
    return { ok: true, authError: false, data: raw }
  }
  return { ok: false, authError: false, data: null }
}

async function apiGet(engine, pathWithQuery, retryAuth = true) {
  const token = await ensureToken(engine, false)
  let raw = await engine.run(buildSyncXhrJs(pathWithQuery, token))
  let res = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {})
  if (res.__wrongOrigin) {
    await engine.load(IDLE_CLASSROOM_H5_URL)
    await engine.waitFor(WAIT_TOKEN_JS, 8000)
    const fresh = await ensureToken(engine, false)
    raw = await engine.run(buildSyncXhrJs(pathWithQuery, fresh))
    res = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {})
  }
  const status = Number(res.status || 0)
  if (status === 401 || status === 403) {
    if (retryAuth) {
      cachedToken = ''
      cachedTokenAt = 0
      await ensureToken(engine, true)
      return apiGet(engine, pathWithQuery, false)
    }
    const err = new Error('空闲教室认证已过期，请重新登录')
    err.code = 'NO_SESSION'
    throw err
  }
  if (status < 200 || status >= 300) {
    throw new Error(res.error ? `空闲教室请求失败：${res.error}` : `空闲教室接口请求失败（HTTP ${status}）`)
  }
  const parsed = unwrapPayload(JSON.parse(String(res.text || 'null')))
  if (!parsed.ok) {
    if (parsed.authError && retryAuth) {
      cachedToken = ''
      cachedTokenAt = 0
      await ensureToken(engine, true)
      return apiGet(engine, pathWithQuery, false)
    }
    const err = new Error(parsed.message || '空闲教室接口返回异常')
    if (parsed.authError) err.code = 'NO_SESSION'
    throw err
  }
  return parsed.data
}

function mergeClassroomDaySlots(slotLists, fallbackCampus = '', fallbackBuilding = '') {
  const map = new Map()
  for (let slotIdx = 0; slotIdx < CLASSROOM_SLOTS.length; slotIdx++) {
    const records = Array.isArray(slotLists[slotIdx]) ? slotLists[slotIdx] : []
    for (const rec of records) {
      const classroom = String((rec && rec.classroom) || '').trim()
      if (!classroom) continue
      const building = String((rec && rec.building) || fallbackBuilding || '').trim()
      const key = `${building}::${classroom}`
      let item = map.get(key)
      if (!item) {
        item = {
          building,
          classroom,
          campus: String((rec && rec.campus) || fallbackCampus || '').trim(),
          roomType: String((rec && rec.roomType) || '').trim(),
          seat: Number(rec && rec.seat) || 0,
          freeSlots: [false, false, false, false, false]
        }
        map.set(key, item)
      }
      item.freeSlots[slotIdx] = true
      if (!item.roomType && rec && rec.roomType) item.roomType = String(rec.roomType).trim()
      if (!item.seat && Number(rec && rec.seat) > 0) item.seat = Number(rec.seat)
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.classroom.localeCompare(b.classroom, 'zh-CN', { numeric: true, sensitivity: 'base' })
  )
}

async function fetchClassroomMeta(engine, requestedCampus) {
  const cacheKey = requestedCampus || '__default__'
  const hit = metaCache.get(cacheKey)
  if (hit && Date.now() - hit.at < META_TTL_MS) return hit.data

  const campusesRaw = await apiGet(engine, '/api/idleclassroom/campus')
  const campuses = (Array.isArray(campusesRaw) ? campusesRaw : [])
    .map((c) => String(c || '').trim())
    .filter(Boolean)
  const campus =
    (requestedCampus && campuses.includes(requestedCampus) ? requestedCampus : '') ||
    campuses.find((c) => c.includes('开元')) ||
    campuses[0] ||
    ''

  let buildings = []
  let weeks = []
  let units = []
  if (campus) {
    const enc = encodeURIComponent(campus)
    const bRaw = await apiGet(engine, `/api/idleclassroom/building/${enc}`).catch(() => [])
    const wRaw = await apiGet(engine, `/api/idleclassroom/week/${enc}`).catch(() => [])
    const uRaw = await apiGet(engine, `/api/idleclassroom/unit/${enc}`).catch(() => [])
    buildings = (Array.isArray(bRaw) ? bRaw : []).map((b) => String(b || '').trim()).filter(Boolean)
    const normDate = (val) => {
      if (val == null) return ''
      if (typeof val === 'number' && Number.isFinite(val)) {
        const d = new Date(val < 1e12 ? val * 1000 : val)
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      }
      const s = String(val).trim()
      if (/^\d{10,13}$/.test(s)) {
        const n = Number(s)
        const d = new Date(n < 1e12 ? n * 1000 : n)
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      }
      return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''
    }
    weeks = (Array.isArray(wRaw) ? wRaw : [])
      .map((w) => ({
        weekOfSemester: String((w && w.weekOfSemester) ?? ''),
        startDay: normDate(w && w.startDay),
        endDay: normDate(w && w.endDay)
      }))
      .filter((w) => w.weekOfSemester && w.startDay && w.endDay)
    units = (Array.isArray(uRaw) ? uRaw : []).map((u) => String(u || '').trim()).filter(Boolean)
  }

  const result = {
    fetchedAt: new Date().toISOString(),
    campus,
    campuses,
    buildings,
    weeks,
    units
  }
  metaCache.set(cacheKey, { at: Date.now(), data: result })
  if (campus) metaCache.set(campus, { at: Date.now(), data: result })
  return result
}

async function fetchSlotRecords(engine, params) {
  const fetchPage = async (page) => {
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
    return apiGet(engine, `/api/idleclassroom/detail?${qs.toString()}`)
  }
  const first = await fetchPage(1)
  const list = Array.isArray(first && first.records) ? [...first.records] : []
  const totalPages = Math.min(Number((first && first.pages) || 1), 5)
  for (let p = 2; p <= totalPages; p++) {
    const next = await fetchPage(p)
    if (Array.isArray(next && next.records)) list.push(...next.records)
  }
  return list
}

async function fetchClassroomFreeDay(engine, params) {
  const key = `${params.campus}|${params.building}|${params.date}`
  const hit = dayCache.get(key)
  if (!params.force && hit && Date.now() - hit.at < DAY_TTL_MS) return hit.data

  await ensureToken(engine, false)
  const slotLists = []
  for (const slot of CLASSROOM_SLOTS) {
    const records = await fetchSlotRecords(engine, {
      campus: params.campus,
      building: params.building,
      weekOfSemester: params.weekOfSemester,
      weekday: params.weekday,
      startDateOfWeek: params.startDateOfWeek,
      endDateOfWeek: params.endDateOfWeek,
      startUnit: slot.startUnit,
      endUnit: slot.endUnit
    })
    slotLists.push(records)
  }
  const rooms = mergeClassroomDaySlots(slotLists, params.campus, params.building)
  const result = {
    fetchedAt: new Date().toISOString(),
    campus: params.campus,
    building: params.building,
    date: params.date,
    weekOfSemester: params.weekOfSemester,
    weekday: params.weekday,
    rooms
  }
  dayCache.set(key, { at: Date.now(), data: result })
  return result
}

module.exports = { fetchClassroomMeta, fetchClassroomFreeDay, resetClassroomCache }
