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

let version = 0
let tokenRequest
let cachedToken = ''
let cachedTokenAt = 0
const metaCache = new Map()
const dayCache = new Map()
const inFlight = new Map()

function resetClassroomCache() {
  version += 1
  tokenRequest = undefined
  inFlight.clear()
  cachedToken = ''
  cachedTokenAt = 0
  metaCache.clear()
  dayCache.clear()
}

const READ_TOKEN_JS = `(() => {
  const url = location.href || '';
  const q = new URLSearchParams(location.search);
  const classroom = location.origin === 'https://idle-classroom.haust.edu.cn';
  let tok = classroom ? q.get('token') || q.get('idToken') || '' : '';
  if (classroom && !tok) {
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

function checkVersion(expected) {
  if (expected !== version) throw new Error('空闲教室会话已重置，请重试')
}

const isLoginUrl = (url) => /cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn|authserver\/login|(?:web)?vpn\.haust\.edu\.cn/i.test(url || '')
const noSession = () => Object.assign(new Error('空闲教室认证已过期，请重新登录'), { code: 'NO_SESSION' })

function ensureToken(engine, rejectedToken) {
  if (cachedToken && cachedToken !== rejectedToken && Date.now() - cachedTokenAt < TOKEN_TTL_MS) {
    return Promise.resolve(cachedToken)
  }
  if (tokenRequest) return tokenRequest
  if (cachedToken === rejectedToken) cachedToken = ''
  const expected = version
  const request = (async () => {
    const landed = await engine.load(IDLE_CLASSROOM_H5_URL, 15000)
    checkVersion(expected)
    if (!landed || landed.startsWith('load-error:')) throw new Error('空闲教室页面加载失败')
    if (isLoginUrl(landed)) throw noSession()
    const raw = await engine.waitFor("(() => { const raw = " + READ_TOKEN_JS + "; const data = JSON.parse(raw); " +
      'return data.token || data.isLogin ? raw : false; })()', 12000)
    checkVersion(expected)
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (parsed?.isLogin) throw noSession()
    const token = String(parsed?.token || '').trim()
    if (!token) throw new Error('空闲教室页面未返回访问令牌')
    cachedTokenAt = Date.now()
    cachedToken = token
    return token
  })()
  tokenRequest = request
  const clear = () => { if (tokenRequest === request) tokenRequest = undefined }
  void request.then(clear, clear)
  return request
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

async function apiGet(engine, pathWithQuery) {
  const expected = version
  const request = async (token) => {
    checkVersion(expected)
    let res
    if (typeof engine.requestClassroom === 'function') {
      res = await engine.requestClassroom(IDLE_CLASSROOM_ORIGIN + pathWithQuery, token)
    } else {
      const read = async () => JSON.parse(await engine.run(buildSyncXhrJs(pathWithQuery, token)))
      res = await read()
      if (res.__wrongOrigin) {
        checkVersion(expected)
        await engine.load(IDLE_CLASSROOM_H5_URL, 15000)
        checkVersion(expected)
        res = await read()
      }
    }
    checkVersion(expected)
    const status = Number(res.status || 0)
    if (status === 401 || status === 403 || (status >= 300 && status < 400 && isLoginUrl(res.location))) {
      return { authError: true }
    }
    if (status < 200 || status >= 300) {
      throw new Error(res.error || '空闲教室接口请求失败（HTTP ' + status + '）')
    }
    const parsed = unwrapPayload(JSON.parse(res.text))
    if (!parsed.ok && !parsed.authError) throw new Error(parsed.message || '空闲教室接口返回异常')
    return parsed
  }

  const token = await ensureToken(engine)
  let parsed = await request(token)
  if (parsed.authError) {
    const replacement = await ensureToken(engine, token)
    parsed = await request(replacement)
    if (parsed.authError) {
      if (cachedToken === replacement) cachedToken = ''
      throw noSession()
    }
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

async function loadClassroomMeta(engine, requestedCampus) {
  const expected = version
  const cacheKey = requestedCampus || '__default__'
  const hit = metaCache.get(cacheKey)
  if (hit && Date.now() - hit.at < META_TTL_MS) return hit.data

  const campusesRaw = await apiGet(engine, '/api/idleclassroom/campus')
  if (!Array.isArray(campusesRaw)) throw new Error('空闲教室校区列表格式异常')
  const campuses = campusesRaw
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
    const [bRaw, wRaw, uRaw] = await Promise.all(['building', 'week', 'unit'].map(
      (kind) => apiGet(engine, '/api/idleclassroom/' + kind + '/' + enc)
    ))
    if (![bRaw, wRaw, uRaw].every(Array.isArray)) throw new Error('空闲教室楼栋、教学周或时段格式异常')
    buildings = bRaw.map((b) => String(b || '').trim()).filter(Boolean)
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
  checkVersion(expected)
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
  if (!Array.isArray(first?.records)) throw new Error('空闲教室时段数据格式异常')
  const list = [...first.records]
  const totalPages = Math.min(Number((first && first.pages) || 1), 5)
  for (let p = 2; p <= totalPages; p++) {
    const next = await fetchPage(p)
    if (!Array.isArray(next?.records)) throw new Error('空闲教室分页数据格式异常')
    list.push(...next.records)
  }
  return list
}

async function loadClassroomFreeDay(engine, params) {
  const expected = version
  const key = `${params.campus}|${params.building}|${params.date}`
  const hit = dayCache.get(key)
  if (!params.force && hit && Date.now() - hit.at < DAY_TTL_MS) return hit.data

  const slotLists = await Promise.all(CLASSROOM_SLOTS.map((slot) =>
    fetchSlotRecords(engine, {
      campus: params.campus,
      building: params.building,
      weekOfSemester: params.weekOfSemester,
      weekday: params.weekday,
      startDateOfWeek: params.startDateOfWeek,
      endDateOfWeek: params.endDateOfWeek,
      startUnit: slot.startUnit,
      endUnit: slot.endUnit
    })
  ))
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
  checkVersion(expected)
  dayCache.set(key, { at: Date.now(), data: result })
  return result
}

function single(key, run) {
  const pending = inFlight.get(key)
  if (pending) return pending
  const request = run()
  inFlight.set(key, request)
  const clear = () => { if (inFlight.get(key) === request) inFlight.delete(key) }
  void request.then(clear, clear)
  return request
}

function fetchClassroomMeta(engine, campus) {
  return single(JSON.stringify(['meta', campus]), () => loadClassroomMeta(engine, campus))
}

function fetchClassroomFreeDay(engine, params) {
  const { campus, building, date, weekOfSemester, weekday, startDateOfWeek, endDateOfWeek, force } = params
  const key = JSON.stringify(['day', campus, building, date, weekOfSemester, weekday, startDateOfWeek, endDateOfWeek, !!force])
  return single(key, () => loadClassroomFreeDay(engine, params))
}

module.exports = { fetchClassroomMeta, fetchClassroomFreeDay, resetClassroomCache }
