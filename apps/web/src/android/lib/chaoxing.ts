import type {
  ChaoxingActivitiesResult, ChaoxingActivity, ChaoxingCourse, ChaoxingCourseMaterialItem,
  ChaoxingCourseMaterialsResult, ChaoxingDashboard, ChaoxingDownloadRecord, ChaoxingExam,
  ChaoxingProgressResult, ChaoxingTodo, ChaoxingWork
} from '../../types'

const ORIGIN = 'https://mooc1-api.chaoxing.com'
const MOOC1_ORIGIN = 'https://mooc1.chaoxing.com'
const MOOC2_ORIGIN = 'https://mooc2-ans.chaoxing.com'
export const CHAOXING_LOGIN_URL = 'https://passport2.chaoxing.com/login?fid=&newversion=true&refer=https%3A%2F%2Fi.chaoxing.com'
export const CHAOXING_WORK_URL = ORIGIN + '/work/stu-work'
export const CHAOXING_EXAM_URL = ORIGIN + '/exam-ans/exam/phone/examcode'
const EXAM_TABLE_URL = 'https://mooc1.chaoxing.com/exam-ans/exam/test/examcode/examlist?edition=1&nohead=0&fid='
const MOBILE_ORIGIN = 'https://mobilelearn.chaoxing.com'
const STATS_ORIGIN = 'https://stat2-ans.chaoxing.com'

export function mergeChaoxingExams(primary: ChaoxingExam[], secondary: ChaoxingExam[]): ChaoxingExam[] {
  const unique = new Map<string, ChaoxingExam>()
  for (const exam of [...primary, ...secondary]) {
    const key = exam.examId || exam.title
    const previous = unique.get(key)
    unique.set(key, previous ? {
      ...previous,
      course: previous.course || exam.course,
      courseId: previous.courseId || exam.courseId,
      classId: previous.classId || exam.classId,
      url: previous.url === CHAOXING_EXAM_URL ? exam.url : previous.url
    } : exam)
  }
  return [...unique.values()]
}

const normalizeCourseName = (name = '') => name.normalize('NFKC').replace(/[《》〈〉]/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase()
const courseNamePrefix = (name: string) => name.replace(/\.{3,}$/, '').trim()

export function filterByIgnoredCourses<T>(
  items: T[], ignoredCourses: string[], getCourse: (item: T) => string | (string | undefined)[]
): T[] {
  const ignored = ignoredCourses.map(normalizeCourseName).filter(Boolean)
  return items.filter((item) => {
    const names = getCourse(item)
    return ![names].flat().map(normalizeCourseName).filter(Boolean).some((name) => {
      const prefix = courseNamePrefix(name)
      return ignored.some((entry) => {
        if (entry === name) return true
        const ignoredPrefix = courseNamePrefix(entry)
        return (ignoredPrefix && ignoredPrefix !== entry && name.startsWith(ignoredPrefix)) ||
          (prefix && prefix !== name && entry.startsWith(prefix))
      })
    })
  })
}

const field = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''

type CourseNames = Pick<ChaoxingCourse, 'courseName'> & { fullCourseName?: string }
const getCourseNames = (course: CourseNames) => [course.courseName, course.fullCourseName]

export function filterCachedCourseRows<T extends Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'courseName'>>(
  rows: T[], courses: ChaoxingCourse[], ignoredCourses: string[]
): T[] {
  const aliases = new Map(courses.map((course: ChaoxingCourse & CourseNames) => [
    course.courseId + '_' + course.clazzId, getCourseNames(course)
  ]))
  return filterByIgnoredCourses(rows, ignoredCourses,
    (row) => [row.courseName, ...(aliases.get(row.courseId + '_' + row.clazzId) || [])])
}

export function parseCourseListJson(raw: any): (ChaoxingCourse & CourseNames)[] {
  const courses = new Map<string, ChaoxingCourse & CourseNames>()
  if (!Array.isArray(raw?.channelList)) return []
  for (const channel of raw.channelList) {
    if (channel?.cataid !== '100000002') continue
    const content = channel.content
    const list = content?.course?.data
    if (!Array.isArray(list)) continue
    const clazz = content.clazz?.data?.[0]
    const clazzId = field(clazz?.id ?? content.clazzId ?? content.id ?? channel.key)
    for (const item of list) {
      const courseId = field(item?.id ?? item?.courseId)
      const alternateName = field(item?.courseName)
      const fullCourseName = field(item?.fullCourseName)
      const courseName = field(item?.name) || alternateName || fullCourseName
      if (!courseId || !clazzId || !courseName) continue
      const key = courseId + '_' + clazzId
      const alias = [fullCourseName, alternateName].find((name) => name && name !== courseName)
      if (!courses.has(key)) courses.set(key, {
        courseId, clazzId, courseName,
        ...(alias ? { fullCourseName: alias } : {}),
        cpi: field(content.cpi ?? clazz?.cpi ?? item.cpi),
        teacherName: field(item.teacherfactor ?? item.teacherName),
        enc: field(content.enc ?? clazz?.enc ?? item.enc) || undefined,
        pEnc: field(content.pEnc ?? clazz?.pEnc ?? item.pEnc) || undefined
      })
    }
  }
  return [...courses.values()]
}

export function isChaoxingLoginUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return /^https?:$/.test(parsed.protocol) && parsed.hostname === 'passport2.chaoxing.com'
  } catch {
    return false
  }
}

export function parseLeftTimeMinutes(text: string): number | null {
  const duration = text.replace(/\s+/g, '').replace(/^剩余[：:]?/, '')
  const parts = /^(?:(\d+)天)?(?:(\d+)(?:个?小时))?(?:(\d+)分钟?)?$/.exec(duration)
  if (!parts || !duration) return null
  const [, days = '0', hours = '0', minutes = '0'] = parts
  const total = Number(days) * 1440 + Number(hours) * 60 + Number(minutes)
  return Number.isSafeInteger(total) ? total : null
}

const EXPIRED_WORK_RE = /已过期|已截止|已结束|超时|逾期|无法提交|不能提交/

export function isChaoxingWorkExpired(
  work: Pick<ChaoxingWork, 'status' | 'leftTime' | 'uncommitted' | 'expired'>
): boolean {
  if (!work.uncommitted) return false
  if (work.expired) return true
  const status = String(work.status || '').trim()
  const leftTime = String(work.leftTime || '').trim()
  if (EXPIRED_WORK_RE.test(status) || EXPIRED_WORK_RE.test(leftTime)) return true
  if (/(?:天|小时|分钟|分)/.test(leftTime)) {
    const mins = parseLeftTimeMinutes(leftTime)
    if (mins !== null && mins <= 0) return true
  }
  return false
}

export function isChaoxingExamExpired(
  exam: Pick<ChaoxingExam, 'status' | 'timeLeft' | 'finished' | 'expired'>,
  now = Date.now()
): boolean {
  if (exam.expired) return true
  const status = String(exam.status || '').trim()
  const timeLeft = String(exam.timeLeft || '').trim()
  if (EXPIRED_WORK_RE.test(status) || EXPIRED_WORK_RE.test(timeLeft)) return true
  const windowMs = parseExamWindowMs(timeLeft)
  if (windowMs?.endMs != null && now > windowMs.endMs) return true
  return false
}

export function buildChaoxingTodos(works: ChaoxingWork[], exams: ChaoxingExam[], now = Date.now()): ChaoxingTodo[] {
  const pending = [
    ...works.filter((work) => work.uncommitted && !isChaoxingWorkExpired(work)).map((work) => ({ ...work, kind: 'work' as const })),
    ...exams.filter((exam) => !exam.finished && !isChaoxingExamExpired(exam, now)).map((exam) => ({ ...exam, kind: 'exam' as const }))
  ]
  return pending.map((item) => {
    let minutes = parseLeftTimeMinutes(item.kind === 'work' ? item.leftTime : item.timeLeft)
    let urgent = minutes != null && minutes <= 24 * 60
    if (minutes == null && item.kind === 'exam') {
      const windowMs = parseExamWindowMs(item.timeLeft)
      if (windowMs) {
        if (now < windowMs.startMs) {
          minutes = Math.max(1, Math.ceil((windowMs.startMs - now) / 60_000))
          urgent = minutes <= 24 * 60
        } else if (windowMs.endMs != null) {
          minutes = Math.max(0, Math.ceil((windowMs.endMs - now) / 60_000))
          urgent = minutes <= 24 * 60
        }
      }
    }
    return { ...item, minutes, urgent }
  }).sort((a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity))
}

export const CHAOXING_MANUAL_DONE_KEY = 'haust:chaoxing_manual_done_v1'
export const CHAOXING_MANUAL_DONE_CLEARED_EVENT = 'haust:chaoxing-manual-done-cleared'
export const CHAOXING_TODO_FILTER_EVENT = 'haust:chaoxing-todo-filter-changed'
export const CHAOXING_MANUAL_DONE_TTL_MS = 180 * 24 * 60 * 60 * 1000

export function notifyChaoxingTodoFilterChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHAOXING_TODO_FILTER_EVENT))
  } catch { /* Non-browser environment. */ }
}

export function readChaoxingIgnoredCourses(): string[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const stored = JSON.parse(localStorage.getItem('haust:chaoxing_settings_v1') || 'null')
    return Array.isArray(stored?.ignoredCourses)
      ? stored.ignoredCourses.filter((name: unknown): name is string => typeof name === 'string')
      : []
  } catch {
    return []
  }
}

export function getChaoxingWorkKey(work: Pick<ChaoxingWork, 'courseId' | 'workId' | 'title'>): string {
  return `work:${work.courseId}:${work.workId || work.title.trim()}`
}

export function getChaoxingExamKey(exam: Pick<ChaoxingExam, 'courseId' | 'examId' | 'title'>): string {
  return `exam:${exam.courseId}:${exam.examId || exam.title.trim()}`
}

export function getChaoxingActivityKey(activity: Pick<ChaoxingActivity, 'courseId' | 'activeId' | 'title'>): string {
  return `activity:${activity.courseId}:${activity.activeId || activity.title.trim()}`
}

export function getChaoxingTodoKey(todo: ChaoxingTodo): string {
  if (todo.kind === 'work') return getChaoxingWorkKey(todo)
  if (todo.kind === 'exam') return getChaoxingExamKey(todo)
  return getChaoxingActivityKey(todo)
}

export function pruneChaoxingManualDone(raw: unknown, now = Date.now()): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key !== 'string' || !key.trim()) continue
    const ts = Number(value)
    if (!Number.isFinite(ts) || ts <= 0) continue
    if (now - ts > CHAOXING_MANUAL_DONE_TTL_MS) continue
    out[key] = ts
  }
  return out
}

export function readChaoxingManualDone(): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined') return {}
    const parsed = JSON.parse(localStorage.getItem(CHAOXING_MANUAL_DONE_KEY) || 'null')
    return pruneChaoxingManualDone(parsed)
  } catch {
    return {}
  }
}

export function writeChaoxingManualDone(map: Record<string, number>): void {
  try {
    if (typeof localStorage === 'undefined') return
    const cleaned = pruneChaoxingManualDone(map)
    if (Object.keys(cleaned).length === 0) localStorage.removeItem(CHAOXING_MANUAL_DONE_KEY)
    else localStorage.setItem(CHAOXING_MANUAL_DONE_KEY, JSON.stringify(cleaned))
    notifyChaoxingTodoFilterChanged()
  } catch { /* Storage may be disabled. */ }
}

export function clearChaoxingManualDone(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(CHAOXING_MANUAL_DONE_KEY)
  } catch { /* Storage may be disabled. */ }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(CHAOXING_MANUAL_DONE_CLEARED_EVENT))
      window.dispatchEvent(new Event(CHAOXING_TODO_FILTER_EVENT))
    }
  } catch { /* Non-browser environment. */ }
}

export const CHAOXING_DOWNLOAD_HISTORY_KEY = 'haust:chaoxing_download_history_v1'
export const CHAOXING_DOWNLOAD_HISTORY_EVENT = 'haust:chaoxing-download-history-changed'
const MAX_DOWNLOAD_HISTORY = 50

export function normalizeChaoxingDownloadHistory(raw: unknown): ChaoxingDownloadRecord[] {
  if (!Array.isArray(raw)) return []
  const out: ChaoxingDownloadRecord[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const fileName = field(r.fileName)
    const uri = field(r.uri)
    if (!fileName || !uri) continue
    out.push({
      id: field(r.id) || `${uri}:${Number(r.savedAt) || 0}`,
      fileName,
      courseName: field(r.courseName),
      size: Math.max(0, Number(r.size) || 0),
      uri,
      mimeType: field(r.mimeType) || undefined,
      path: field(r.path) || undefined,
      savedAt: Number(r.savedAt) || Date.now()
    })
  }
  return out.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_DOWNLOAD_HISTORY)
}

export function readChaoxingDownloadHistory(): ChaoxingDownloadRecord[] {
  try {
    if (typeof localStorage === 'undefined') return []
    return normalizeChaoxingDownloadHistory(JSON.parse(localStorage.getItem(CHAOXING_DOWNLOAD_HISTORY_KEY) || '[]'))
  } catch {
    return []
  }
}

function writeChaoxingDownloadHistory(list: ChaoxingDownloadRecord[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      const cleaned = normalizeChaoxingDownloadHistory(list)
      if (cleaned.length === 0) localStorage.removeItem(CHAOXING_DOWNLOAD_HISTORY_KEY)
      else localStorage.setItem(CHAOXING_DOWNLOAD_HISTORY_KEY, JSON.stringify(cleaned))
    }
  } catch { /* Storage may be disabled. */ }
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHAOXING_DOWNLOAD_HISTORY_EVENT))
  } catch { /* Non-browser environment. */ }
}

export function addChaoxingDownloadHistory(entry: Omit<ChaoxingDownloadRecord, 'id'>): ChaoxingDownloadRecord[] {
  const prev = readChaoxingDownloadHistory()
  const record: ChaoxingDownloadRecord = {
    ...entry,
    id: `${entry.uri}:${entry.savedAt}`
  }
  const deduped = prev.filter((item) => item.uri !== entry.uri)
  const next = [record, ...deduped].slice(0, MAX_DOWNLOAD_HISTORY)
  writeChaoxingDownloadHistory(next)
  return next
}

export function removeChaoxingDownloadHistory(id: string): ChaoxingDownloadRecord[] {
  const next = readChaoxingDownloadHistory().filter((item) => item.id !== id)
  writeChaoxingDownloadHistory(next)
  return next
}

export function clearChaoxingDownloadHistory(): void {
  writeChaoxingDownloadHistory([])
}

export const CHAOXING_EXAM_SAFE_KEY = 'haust:chaoxing_exam_safe_v1'
export const CHAOXING_EXAM_SAFE_EVENT = 'haust:chaoxing-exam-safe-changed'

export function readChaoxingExamSafeMode(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CHAOXING_EXAM_SAFE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeChaoxingExamSafeMode(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (enabled) localStorage.setItem(CHAOXING_EXAM_SAFE_KEY, '1')
      else localStorage.removeItem(CHAOXING_EXAM_SAFE_KEY)
    }
  } catch { /* Storage may be disabled. */ }
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHAOXING_EXAM_SAFE_EVENT))
  } catch { /* Non-browser environment. */ }
}

const EXAM_NOT_STARTED_RE = /未开始|尚未开始|待开始|未开考|距(?:离)?(?:开考|开始)/
const EXAM_IN_PROGRESS_RE = /进行中|答题中|考试中/

function parseLocalDateTimeMs(datePart: string, timePart: string): number | null {
  const d = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(datePart)
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timePart)
  if (!d || !t) return null
  const ms = new Date(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(t[1]),
    Number(t[2]),
    Number(t[3] || '0')
  ).getTime()
  return Number.isFinite(ms) ? ms : null
}

export function parseExamWindowMs(text: string): { startMs: number; endMs: number | null } | null {
  const fullMatches = [...text.matchAll(/(\d{4}[-/]\d{1,2}[-/]\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?)/g)]
  if (!fullMatches.length) return null
  const startMs = parseLocalDateTimeMs(fullMatches[0][1], fullMatches[0][2])
  if (startMs === null) return null
  if (fullMatches.length >= 2) {
    const endMs = parseLocalDateTimeMs(fullMatches[1][1], fullMatches[1][2])
    return { startMs, endMs }
  }
  // 支持同日简写：2026-12-10 09:00 ~ 11:00 或 2026-12-10 09:00-11:00
  const afterFirst = text.slice((fullMatches[0].index ?? 0) + fullMatches[0][0].length)
  const sameDayEnd = /^\s*(?:[-~～至到])\s*(\d{1,2}:\d{2}(?::\d{2})?)/.exec(afterFirst)
  const endMs = sameDayEnd ? parseLocalDateTimeMs(fullMatches[0][1], sameDayEnd[1]) : null
  return { startMs, endMs }
}

/** 仅当短窗口限时考试进入「开考前 30 分钟 ～ 考试结束」（总时长 ≤ 6 小时或距截止 ≤ 3 小时）时返回 true；长达数天的开放测评/未开始考试不触发 */
export function isChaoxingExamInProgress(
  exam: Pick<ChaoxingExam, 'status' | 'timeLeft' | 'finished' | 'expired'>,
  now = Date.now()
): boolean {
  if (exam.finished || exam.expired) return false
  const status = String(exam.status || '').trim()
  const timeLeft = String(exam.timeLeft || '').trim()
  const combined = `${status} ${timeLeft}`

  const windowMs = parseExamWindowMs(timeLeft)
  if (windowMs) {
    const preWindowStart = windowMs.startMs - 30 * 60 * 1000
    if (now < preWindowStart) return false
    if (windowMs.endMs !== null) {
      if (now > windowMs.endMs) return false
      const durationMs = windowMs.endMs - windowMs.startMs
      const remainingMs = windowMs.endMs - now
      // 开放窗口超过 6 小时且距离截止仍超过 3 小时，视为长周期测评/随堂测，不误判为正在机考
      if (durationMs > 6 * 60 * 60 * 1000 && remainingMs > 3 * 60 * 60 * 1000) return false
    }
    return true
  }

  const untilStart = /(?:距(?:离)?(?:开考|开始)(?:还有)?)\s*([^\s,，。]+)/.exec(combined)
  if (untilStart) {
    const mins = parseLeftTimeMinutes(untilStart[1])
    return mins !== null && mins <= 30
  }

  if (EXAM_NOT_STARTED_RE.test(combined)) return false
  if (EXAM_IN_PROGRESS_RE.test(status) || /剩余/.test(timeLeft)) {
    const leftMins = parseLeftTimeMinutes(timeLeft)
    if (leftMins !== null && leftMins > 180) return false
    return true
  }
  return false
}

export function hasActiveChaoxingExam(
  dash?: Pick<ChaoxingDashboard, 'exams'> | null,
  now = Date.now(),
  manualDone?: Record<string, number>
): boolean {
  return Boolean(dash?.exams?.some((exam) => {
    if (manualDone && manualDone[getChaoxingExamKey(exam)]) return false
    return isChaoxingExamInProgress(exam, now)
  }))
}

export function shouldBlockChaoxingSilentRelogin(opts: {
  examSafeMode: boolean
  dash?: Pick<ChaoxingDashboard, 'exams'> | null
  now?: number
  manualDone?: Record<string, number>
}): 'exam_safe' | 'active_exam' | null {
  if (opts.examSafeMode) return 'exam_safe'
  if (hasActiveChaoxingExam(opts.dash, opts.now, opts.manualDone)) return 'active_exam'
  return null
}

type Engine = {
  load(url: string, timeoutMs?: number): Promise<string>
  run(js: string): Promise<unknown>
}

type Page<T> = {
  url: string
  login: boolean
  recognized: boolean
  items: T[]
}

type ListKind = 'work' | 'exam' | 'exam-table'

// Shared by inert HTTP markup and the live WebView. Keep these functions self-contained
// so their production bundle source can run in the isolated page, like the notice parser.
function readExamTable(root: ParentNode, href: string, empty: boolean) {
  const base = new URL(href).origin
  const table = root.querySelector('table.dataTable')
  const rawRows = Array.from(table?.querySelectorAll('tr.dataTr') || [])
  const rows = rawRows.filter((row) => {
    const cells = row.querySelectorAll('td')
    if (cells.length === 1 && /(?:暂无|没有|无)(?:相关|未完成|任何)?(?:考试|数据|记录)/.test(row.textContent || '')) return false
    return true
  })
  const items = rows.flatMap((row) => {
    const cells = row.querySelectorAll('td')
    const title = cells[1]?.textContent?.trim()
    if (cells.length < 6 || !title) return []
    const examStatus = cells[4].textContent.trim()
    const answerStatus = cells[5].textContent.trim()
    const onclick = cells[cells.length - 1].querySelector('[onclick]')?.getAttribute('onclick') || cells[cells.length - 1].getAttribute('onclick') || ''
    const raw = /\bgo\(\s*(['"])(.*?)\1\s*\)/.exec(onclick)?.[2]
    let url = href
    let params = new URLSearchParams()
    let refer = new URLSearchParams()
    try {
      const target = new URL(raw || url, base)
      if (/^https?:$/.test(target.protocol) && target.hostname.endsWith('.chaoxing.com') && !target.username && !target.password) {
        target.protocol = 'https:'
        url = target.href
        params = target.searchParams
        refer = new URL(params.get('refer') || '/', base).searchParams
      }
    } catch (_) {}
    const param = (...names: string[]) => names.map((name) => refer.get(name) || params.get(name)).find(Boolean) || ''
    return [{
      title, url, examId: param('examId'), courseId: param('courseId', 'courseid', 'moocId'),
      classId: param('classId', 'clazzId', 'clazzid'),
      course: row.getAttribute('data-course-name') || param('courseName'),
      status: answerStatus || examStatus,
      timeLeft: cells[2].textContent.trim(),
      finished: /已完成|待批阅|已提交|已批阅/.test(answerStatus),
      expired: /已结束|已过期/.test(examStatus)
    }]
  })
  return { items, recognized: rows.length ? items.length === rows.length : Boolean(empty || table) }
}

function readList(root: ParentNode, href: string, kind: ListKind, parseTable: typeof readExamTable) {
  const base = new URL(href).origin
  const work = kind === 'work'
  const norm = (s?: string | null) => String(s || '').replace(/\s+/g, ' ').trim()
  const text = (parent: Element, css: string) => norm(parent.querySelector(css)?.textContent)
  const body = norm(root.querySelector('body')?.innerText ?? root.textContent)
  const login = /登录学习通|学习通登录|超星(?:用户)?登录|超星通行证|请先登录|登录后(?:查看|访问)|登录(?:已)?过期|请重新登录|手机号\/超星号/.test(body)
    || (/登录/.test(norm(root.querySelector('title')?.textContent)) && !!root.querySelector('input[type="password"]'))
  const empty = work
    ? /(?:暂无|没有)(?:相关|待交|未完成|任何|待提交)?作业|暂无数据/.test(body)
    : /(?:暂无|没有|无)(?:相关|未完成|进行中|任何)?(?:考试|记录)|暂无数据|空空如也|当前无考试/.test(body)
  if (kind === 'exam-table') return { url: href, login, ...parseTable(root, href, empty) }

  const lists = Array.from(root.querySelectorAll(work ? 'ul.nav' : 'ul.ks_list'))
  const list = lists.find(el => el.querySelector('li[data], li[data-url], [role="option"], .ks_state')) || lists[0]
  const rows = Array.from(list?.querySelectorAll(':scope > li') || []).filter(row => {
    if (row.hasAttribute('data') || row.hasAttribute('data-url') || row.querySelector('[role="option"], .ks_state')) return true
    return !!norm(row.textContent) && !row.matches('.loading, .loadmore, .placeholder, .empty, .no-data, .nodata, .zw_box, .empty-box')
  })
  const items: (ChaoxingWork | ChaoxingExam)[] = []
  for (const row of rows) {
    const raw = (row.getAttribute('data') || row.getAttribute('data-url') || row.querySelector('a[href]')?.getAttribute('href') || '').trim()
    let href = ''
    let params = new URLSearchParams()
    if (raw) {
      try {
        const u = new URL(raw, base)
        if (/^https?:$/.test(u.protocol) && u.hostname.endsWith('.chaoxing.com') && !u.username && !u.password) {
          u.protocol = 'https:'
          href = u.href
          params = u.searchParams
        }
      } catch (_) {}
    }
    const courseId = params.get('courseId') || params.get('courseid') || ''
    const id = params.get('taskrefId') || params.get('workId') || params.get('examId') || ''
    if (work) {
      const option = row.querySelector('div[role="option"]') || row
      const title = text(option, 'p') || text(option, '.tit') || text(option, 'h3')
      if (!title || (!raw && option === row && !option.querySelector('span'))) continue
      const stateEl = option.querySelector('span.status, span[class*="status"]') || option.querySelector('span:nth-of-type(1)')
      const status = norm(stateEl ? stateEl.textContent : '')
      const cls = String((stateEl && stateEl.className) || '')
      const course = text(option, 'span:nth-of-type(2)')
      const leftTime = text(option, '.fr') || text(option, '.time')
      const expired = /已过期|已截止|已结束|超时|逾期|无法提交|不能提交/.test(status + ' ' + leftTime)
        || /expired|overdue|timeout/i.test(cls + ' ' + String(row.className || ''))
      const uncommitted = !/已提交|已完成|待批阅|已批阅|已互评/.test(status) &&
        (cls.includes('status') || /未交|未提交|待提交|待完成|未完成|重做/.test(status))
      items.push({
        title,
        courseId,
        url: href || (base + '/work/stu-work'),
        workId: id,
        clazzId: params.get('clazzId') || params.get('classId') || '',
        status: status || (expired ? '已过期' : uncommitted ? '待提交' : '已提交'),
        uncommitted,
        expired,
        course,
        leftTime
      })
    } else {
      const title = text(row, 'dl > dt') || text(row, 'p') || text(row, '.tit')
      if (!title || (!raw && !row.querySelector('dl, .ks_state, .status'))) continue
      const status = text(row, 'span.ks_state') || text(row, '.status')
      const img = row.querySelector('div.ks_pic > img')
      const src = String((img && img.getAttribute('src')) || '')
      const finished = /已完成|待批阅|已提交|已批阅/.test(status)
      const expired = src.includes('ks_02') || /已过期|已结束/.test(status)
      items.push({
        title,
        courseId,
        url: href || (base + '/exam-ans/exam/phone/examcode'),
        examId: id,
        classId: params.get('classId') || params.get('clazzId') || '',
        status: status || (finished ? '已完成' : expired ? '已过期' : '进行中'),
        finished,
        expired,
        course: row.getAttribute('data-course-name') || text(row, '.course-name') || params.get('courseName') || '',
        timeLeft: text(row, 'dl > dd') || text(row, '.fr')
      })
    }
  }
  return { url: href, login, items, recognized: rows.length ? items.length === rows.length : Boolean(empty || (!work && list)) }
}

export class ChaoxingParseError extends Error {}
export class ChaoxingAuthError extends Error {}
export class ChaoxingRiskError extends Error {
  readonly status: 403 | 429
  constructor(status: 403 | 429) {
    super(`Chaoxing rejected the request (HTTP ${status})`)
    this.status = status
  }
}

export type ChaoxingHttpResponse = { status: number; url: string; data: string }
export type ChaoxingHttpClient = {
  get(url: string, opts?: { headers?: Record<string, string>; timeoutMs?: number }): Promise<ChaoxingHttpResponse>
  getCookies?(url: string): Promise<string>
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function fetchPage<T>(engine: Engine, url: string, kind: ListKind): Promise<T[] | null> {
  const landed = await engine.load(url, kind === 'exam-table' ? 5000 : 8000)
  if (isChaoxingLoginUrl(landed)) return null
  if (landed.startsWith('load-error:') || new URL(landed).origin !== new URL(url).origin) {
    throw new Error('Unable to load Chaoxing')
  }

  const js = `JSON.stringify((${readList})(document, location.href, ${JSON.stringify(kind)}, (${readExamTable})))`
  const deadline = Date.now() + (kind === 'exam-table' ? 1100 : 3500)
  let sawEmpty = false
  do {
    const result = await engine.run(js)
    let page: Page<T> | undefined
    try {
      if (typeof result === 'string') page = JSON.parse(result)
    } catch {
      // The page may be navigating between two polls.
    }
    if (page && (page.login || isChaoxingLoginUrl(page.url))) return null
    if (page?.recognized && Array.isArray(page.items) && new URL(page.url).origin === new URL(url).origin) {
      if (page.items.length || sawEmpty) return page.items
      sawEmpty = true
    } else {
      sawEmpty = false
    }
    await sleep(250)
  } while (Date.now() < deadline)
  throw new ChaoxingParseError('Unexpected Chaoxing list markup')
}

type DashboardTransport = {
  http: ChaoxingHttpClient
  onWorks?: (works: ChaoxingWork[]) => void
  withWebView: <T>(read: () => Promise<T>) => Promise<T>
}

async function readDashboardPage<T>(engine: Engine, url: string, kind: ListKind, fast?: DashboardTransport): Promise<T[] | null> {
  if (!fast) return fetchPage<T>(engine, url, kind)
  try {
    const html = await getChaoxingText(fast.http, url)
    // Template content is inert. Never attach remote nodes, scripts or images to the app.
    const template = document.createElement('template')
    template.innerHTML = html
    const root = template.content
    root.querySelectorAll('script,style,noscript,[hidden]').forEach(node => node.remove())
    const page = readList(root, url, kind, readExamTable)
    if (page.login) return null
    if (page.recognized && page.items.length) return page.items as T[]
    // Empty placeholders can be replaced by client-side rendering. Verify them in the WebView.
  } catch (error) {
    if (error instanceof ChaoxingAuthError) return null
    throw error
  }
  return fast.withWebView(() => fetchPage<T>(engine, url, kind))
}

export async function fetchChaoxingDashboard(engine: Engine, enrich = true, fast?: DashboardTransport): Promise<ChaoxingDashboard> {
  const authRequired = (): ChaoxingDashboard => ({
    loggedIn: false, authRequired: true, works: [], exams: [], fetchedAt: new Date().toISOString()
  })
  // The native HTTP requests are independent. Only the single shared WebView must serialize.
  const workPage = async () => {
    const works = await readDashboardPage<ChaoxingWork>(engine, CHAOXING_WORK_URL, 'work', fast)
    if (works) fast?.onWorks?.(works)
    return works
  }
  const examPage = () => readDashboardPage<ChaoxingExam>(engine, CHAOXING_EXAM_URL, 'exam', fast)
  const examTable = () => readDashboardPage<ChaoxingExam>(engine, EXAM_TABLE_URL, 'exam-table', fast)
  const results = fast ? await Promise.allSettled([workPage(), examPage(), examTable()]) : null
  const [work] = results ?? await Promise.allSettled([workPage()])
  if (work.status === 'fulfilled' && work.value === null) return authRequired()
  const exam = results?.[1] ?? (await Promise.allSettled([examPage()]))[0]
  const table = results?.[2] ?? (await Promise.allSettled([examTable()]))[0]

  const works = work.status === 'fulfilled' ? work.value : undefined
  const primary = exam.status === 'fulfilled' ? exam.value : undefined
  const secondary = table.status === 'fulfilled' ? table.value : undefined
  if (primary === null && secondary === null) return authRequired()
  const exams = primary || secondary ? mergeChaoxingExams(primary || [], secondary || []) : undefined
  const workErr = work.status === 'rejected' ? work.reason : undefined
  const examErr = exam.status === 'rejected' ? exam.reason : table.status === 'rejected' ? table.reason : undefined
  if (!works && !exams) throw workErr || examErr || new ChaoxingParseError('Unable to read dashboard')
  const failure = !works ? workErr : !exams ? examErr : undefined
  const dashboard: ChaoxingDashboard = {
    loggedIn: true,
    error: failure ? failure instanceof ChaoxingParseError ? 'parse' : 'network' : undefined,
    failedSection: !works ? 'works' : !exams ? 'exams' : undefined,
    works: works || [],
    exams: exams || [],
    fetchedAt: new Date().toISOString()
  }
  return enrichChaoxingDashboard(dashboard, enrich ? () => fetchChaoxingCourses(engine) : undefined)
}

export function mergeDashboardCache(result: ChaoxingDashboard, cached: ChaoxingDashboard | null): ChaoxingDashboard {
  const failed = result.failedSection
  if (!failed || !cached) return result
  const cachedAt = cached.failedSection === failed ? cached.cachedSectionAt : cached.fetchedAt
  if (!cachedAt) return result
  return { ...result, [failed]: cached[failed], cachedSectionAt: cachedAt, stale: true }
}

export async function enrichChaoxingDashboard(
  dashboard: ChaoxingDashboard,
  loadCourses?: () => Promise<Pick<ChaoxingCourse, 'courseId' | 'courseName'>[]>
): Promise<ChaoxingDashboard> {
  const needsName = (name: string) => !name || /(?:\.{3}|…)[》〉]?$/.test(name)
  const names = new Map(dashboard.works.filter(item => item.courseId && !needsName(item.course))
    .map(item => [item.courseId, item.course]))
  if (loadCourses && [...dashboard.works, ...dashboard.exams].some(
    item => item.courseId && needsName(item.course || '') && !names.has(item.courseId)
  )) {
    try {
      for (const course of await loadCourses()) names.set(course.courseId, course.courseName)
    } catch {
      // Names are optional enrichment. The work and exam results already stand on their own.
    }
  }
  return {
    ...dashboard,
    works: dashboard.works.map(item => ({ ...item, course: names.get(item.courseId) || item.course })),
    exams: dashboard.exams.map(item => ({
      ...item, course: needsName(item.course || '') ? names.get(item.courseId) || item.course || '' : item.course
    }))
  }
}

async function loadCoursePage(engine: Engine, url: string) {
  const landed = await engine.load(url, 10000)
  if (isChaoxingLoginUrl(landed)) throw new ChaoxingAuthError()
  if (landed.startsWith('load-error:') || new URL(landed).origin !== new URL(url).origin) {
    throw new Error('Unable to load Chaoxing course page')
  }
}

async function fetchCourseJson(engine: Engine, url: string): Promise<any> {
  await engine.run(`(() => {
    const result = window.__haustCourseFetch = {};
    fetch(${JSON.stringify(url)}, { credentials: 'include' })
      .then(async (response) => {
        if (response.status === 401 || /passport2\\.chaoxing\\.com/.test(response.url)) {
          result.value = { error: 'auth' };
        } else if (!response.ok) {
          result.value = { error: 'network' };
        } else {
          const body = await response.text();
          try { result.value = { data: JSON.parse(body) }; }
          catch (_) {
            result.value = { error: /请先登录|登录已过期|请重新登录|超星通行证/.test(body) ? 'auth' : 'parse' };
          }
        }
      }).catch(() => { result.value = { error: 'network' }; });
    return true;
  })()`)
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    const result = await engine.run('JSON.stringify(window.__haustCourseFetch?.value ?? null)')
    if (typeof result === 'string' && result !== 'null') {
      const { data, error } = JSON.parse(result)
      if (error === 'auth' || /请先登录|登录已过期|请重新登录|未登录/.test(field(data?.msg ?? data?.message))) {
        throw new ChaoxingAuthError()
      }
      if (error === 'parse') throw new ChaoxingParseError('Expected course JSON')
      if (error) throw new Error('Chaoxing course request failed')
      return data
    }
    await sleep(150)
  }
  throw new Error('Chaoxing course request timed out')
}

export async function fetchChaoxingCourses(engine: Engine): Promise<(ChaoxingCourse & CourseNames)[]> {
  await loadCoursePage(engine, CHAOXING_WORK_URL)
  const raw = await fetchCourseJson(engine, ORIGIN + '/mycourse/backclazzdata?view=json&mcode=')
  return readCourseList(raw)
}

function readCourseList(raw: any) {
  const courses = parseCourseListJson(raw)
  if (!Array.isArray(raw?.channelList) || raw.success === false ||
      (!courses.length && raw.channelList.some((channel: any) => channel?.cataid === '100000002'))) {
    throw new ChaoxingParseError('Unexpected Chaoxing course list')
  }
  return courses
}

function courseUrl(origin: string, path: string, params: Record<string, string>) {
  return origin + path + '?' + new URLSearchParams(params)
}

const activityTypes: Record<string, string> = {
  2: '签到',
  4: '抢答',
  5: '主题讨论',
  11: '选人',
  14: '问卷',
  17: '直播',
  35: '分组任务',
  42: '随堂测验',
  43: '投票',
  45: '通知',
  48: '资料',
  57: '测验',
  77: '练习'
}

const NON_TASK_ACTIVITY_CODES = new Set(['2', '4', '11', '17', '43', '45', '48'])
const NON_TASK_ACTIVITY_LABELS = new Set(['签到', '抢答', '选人', '直播', '投票', '通知', '资料'])

export function isNonTaskChaoxingActivity(activity: Pick<ChaoxingActivity, 'activeType' | 'type'>): boolean {
  const code = field(activity.activeType)
  if (code) return NON_TASK_ACTIVITY_CODES.has(code)
  return NON_TASK_ACTIVITY_LABELS.has(field(activity.type))
}

function activityListUrl({ courseId, clazzId }: ChaoxingCourse, params?: Record<string, string>) {
  return courseUrl(MOBILE_ORIGIN, '/v2/apis/active/student/activelist', {
    fid: '0', courseId, classId: clazzId, showNotStartedActive: '0', ...params
  })
}

export function activityPageUrl({ courseId, clazzId }: Pick<ChaoxingCourse, 'courseId' | 'clazzId'>) {
  return courseUrl(MOBILE_ORIGIN, '/widget/pcpick/stu/index', {
    courseId, jclassId: clazzId
  })
}

export function sanitizeChaoxingActivityUrl(
  rawUrl: string,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId'>
): string {
  const fallback = activityPageUrl(course)
  const candidate = field(rawUrl)
  if (!candidate) return fallback
  try {
    const target = new URL(candidate, MOBILE_ORIGIN)
    if (
      /^https?:$/.test(target.protocol) &&
      target.hostname.endsWith('.chaoxing.com') &&
      !target.port &&
      !target.username &&
      !target.password &&
      !/\/(?:v\d+\/)?apis?(?:\/|$)/i.test(target.pathname)
    ) {
      target.protocol = 'https:'
      return target.href
    }
  } catch { /* Fall back to the interactive student activity H5 page. */ }
  return fallback
}

function readCourseActivities(raw: any, course: ChaoxingCourse): ChaoxingActivity[] {
  const { courseId, clazzId, courseName } = course
  const list = [raw?.data?.activeList, raw?.data?.list, raw?.data?.data, raw?.activeList, raw?.data, raw].find(Array.isArray)
  if (!list || raw?.result === false || raw?.success === false) {
    throw new ChaoxingParseError('Unexpected Chaoxing activity list')
  }
  return list.map((item) => {
    const activeId = field(item?.id ?? item?.activeId)
    const title = field(item?.nameOne ?? item?.name ?? item?.title)
    if (!activeId || !title) throw new ChaoxingParseError('Invalid Chaoxing activity')
    const ongoing = Number(item.status) === 1
    const finished = Number(item.status) === 2
    const href = sanitizeChaoxingActivityUrl(field(item.url), course)
    const activeType = field(item.activeType)
    return {
      activeId,
      ...(activeType ? { activeType } : {}),
      title, courseId, clazzId, courseName, ongoing, finished,
      type: activityTypes[activeType] || '课堂活动',
      status: ongoing ? '进行中' : finished ? '已结束' : '未开始',
      endTime: field(item.endTime ?? item.endTimeStamp) || undefined,
      url: href
    }
  })
}

export async function fetchChaoxingActivities(engine: Engine, ignoredCourses: string[] = [], delayMs = 500): Promise<ChaoxingActivitiesResult> {
  const courses = await fetchChaoxingCourses(engine)
  const selected = filterByIgnoredCourses(courses, ignoredCourses, getCourseNames)
  const activities: ChaoxingActivity[] = []
  if (selected.length) await loadCoursePage(engine, MOBILE_ORIGIN + '/')
  for (const [index, course] of selected.entries()) {
    if (index > 0) await sleep(delayMs)
    const url = activityListUrl(course, { _: String(Date.now()) })
    const raw = await fetchCourseJson(engine, url)
    for (const activity of readCourseActivities(raw, course)) activities.push(activity)
  }
  return { loggedIn: true, courses, activities, fetchedAt: new Date().toISOString() }
}

const READ_PROGRESS_JS = String.raw`(() => {
  const text = document.body?.innerText || '';
  const counts = /(?:已完成|任务点完成数)\s*[：:]?\s*(\d+)\s*(?:个)?\s*[/／]\s*(\d+)/.exec(text);
  const pEnc = document.querySelector('#pEnc, input[name="pEnc"]')?.value || window.pEnc ||
    /\bpEnc\s*[:=]\s*['"]([^'"]+)['"]/.exec(document.documentElement.innerHTML)?.[1];
  return JSON.stringify({ counts: counts?.slice(1), pEnc,
    login: /请先登录|请重新登录|登录已过期/.test(text) });
})()`

export async function fetchChaoxingProgress(engine: Engine, ignoredCourses: string[] = [], delayMs = 500): Promise<ChaoxingProgressResult> {
  const courses = await fetchChaoxingCourses(engine)
  const selected = filterByIgnoredCourses(courses, ignoredCourses, getCourseNames)
  const progress: ChaoxingProgressResult['progress'] = []
  for (const [index, course] of selected.entries()) {
    if (index > 0) await sleep(delayMs)
    const params = progressParams(course)
    const url = courseUrl(STATS_ORIGIN, '/study-data/index', course.enc ? { ...params, stuenc: course.enc } : params)
    await loadCoursePage(engine, url)
    const result = await engine.run(READ_PROGRESS_JS)
    const page = typeof result === 'string' ? JSON.parse(result) : null
    if (page?.login) throw new ChaoxingAuthError()
    let counts = page?.counts
    const pEnc = field(page?.pEnc) || course.pEnc
    if (!counts && pEnc) {
      const raw = await fetchCourseJson(engine, courseUrl(STATS_ORIGIN, '/stat2/study-data/job', { ...params, pEnc }))
      counts = readJobCounts(raw)
    }
    progress.push(normalizeProgress(course, url, counts))
  }
  return { loggedIn: true, courses, progress, fetchedAt: new Date().toISOString() }
}

function progressParams({ courseId, clazzId, cpi }: ChaoxingCourse) {
  return { courseid: courseId, clazzid: clazzId, cpi, ut: 's' }
}

function readJobCounts(raw: any): unknown[] | undefined {
  if (raw?.status && raw.data) return [raw.data.job, raw.data.publishJobNum]
}

function normalizeProgress(course: ChaoxingCourse, url: string, counts?: unknown[]): ChaoxingProgressResult['progress'][number] {
  const { courseId, clazzId, courseName, teacherName } = course
  const completedTasks = Number(field(counts?.[0]) || NaN)
  const totalTasks = Number(field(counts?.[1]) || NaN)
  if (!Number.isSafeInteger(completedTasks) || !Number.isSafeInteger(totalTasks) ||
      completedTasks < 0 || completedTasks > totalTasks) {
    throw new ChaoxingParseError('Unexpected Chaoxing task counts')
  }
  return {
    courseId, clazzId, courseName, teacherName, completedTasks, totalTasks, url,
    percent: totalTasks > 0 ? Math.round(completedTasks / totalTasks * 100) : null
  }
}

type CourseBatchOptions = {
  concurrency?: number
  delayMs?: number
  loadCourses?: () => ReturnType<typeof fetchChaoxingCoursesFast>
}

const PENC_CACHE_KEY = 'haust.cache.chaoxing.penc.v1'
const PENC_TTL_MS = 6 * 60 * 60 * 1000
const RISK_COOLDOWN_MS = 5 * 60 * 1000
let chaoxingRiskCoolUntil = 0

function readPencCache(): Record<string, { value: string; at: number }> {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(PENC_CACHE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function getCachedPenc(courseId: string, clazzId: string): string {
  const key = `${courseId}:${clazzId}`
  const hit = readPencCache()[key]
  if (hit?.value && hit.at && Date.now() - hit.at < PENC_TTL_MS) return hit.value
  return ''
}

function setCachedPenc(courseId: string, clazzId: string, value: string) {
  try {
    if (typeof localStorage === 'undefined' || !value) return
    const store = readPencCache()
    store[`${courseId}:${clazzId}`] = { value, at: Date.now() }
    localStorage.setItem(PENC_CACHE_KEY, JSON.stringify(store))
  } catch {}
}

function deleteCachedPenc(courseId: string, clazzId: string) {
  try {
    if (typeof localStorage === 'undefined') return
    const store = readPencCache()
    const key = `${courseId}:${clazzId}`
    if (key in store) {
      delete store[key]
      localStorage.setItem(PENC_CACHE_KEY, JSON.stringify(store))
    }
  } catch {}
}

export function clearChaoxingPencCache() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(PENC_CACHE_KEY)
  } catch {}
}

async function runConcurrentBatches<T, R>(
  items: T[], run: (item: T, checkActive: () => void) => Promise<R>,
  { concurrency = 3, delayMs: stepDelayMs = 80 }: CourseBatchOptions = {}
): Promise<R[]> {
  if (!items.length) return []
  const riskCooling = Date.now() < chaoxingRiskCoolUntil
  const workerCount = riskCooling ? 1 : Math.max(1, Math.min(4, Math.floor(concurrency), items.length))
  const effectiveDelay = riskCooling ? Math.max(stepDelayMs, 300) : Math.max(0, stepDelayMs)
  const results = new Array<R>(items.length)
  let nextIndex = 0
  let failure: { error: unknown } | undefined
  const checkActive = () => {
    if (failure) throw failure.error
  }
  const worker = async (workerId: number) => {
    if (workerId > 0 && effectiveDelay > 0) await sleep(Math.min(effectiveDelay, 60) * workerId)
    let handled = 0
    while (true) {
      if (failure) return
      const index = nextIndex++
      if (index >= items.length) return
      if (handled > 0 && effectiveDelay > 0) await sleep(effectiveDelay)
      if (failure) return
      try {
        results[index] = await run(items[index], checkActive)
        handled += 1
      } catch (error) {
        if (error instanceof ChaoxingRiskError) {
          chaoxingRiskCoolUntil = Date.now() + RISK_COOLDOWN_MS
        }
        failure ??= { error }
        return
      }
    }
  }
  await Promise.all(Array.from({ length: workerCount }, (_, i) => worker(i)))
  if (failure) throw failure.error
  return results
}

const loginMessage = /请先登录|登录已过期|请重新登录|未登录/
const loginPage = /请先登录|登录已过期|请重新登录|超星通行证/

async function getChaoxingText(http: ChaoxingHttpClient, url: string, cookie?: string, referer?: string) {
  const headers: Record<string, string> = {}
  if (cookie) headers.Cookie = cookie
  if (referer) headers.Referer = referer
  const response = await http.get(url, { headers, timeoutMs: 8000 })
  const { status } = response
  if (status === 403 || status === 429) throw new ChaoxingRiskError(status)
  if (status === 401 || (status >= 300 && status < 400) || isChaoxingLoginUrl(response.url)) {
    throw new ChaoxingAuthError()
  }
  if (status < 200 || status >= 300 || (response.url && new URL(response.url).origin !== new URL(url).origin)) {
    throw new Error('Chaoxing HTTP request failed')
  }
  return response.data
}

async function getChaoxingJson(http: ChaoxingHttpClient, url: string, cookie?: string, referer?: string) {
  const body = await getChaoxingText(http, url, cookie, referer)
  let raw: any
  try {
    raw = JSON.parse(body)
  } catch {
    if (loginPage.test(body)) throw new ChaoxingAuthError()
    throw new ChaoxingParseError('Expected course JSON')
  }
  if (loginMessage.test(field(raw?.msg ?? raw?.message))) throw new ChaoxingAuthError()
  return raw
}

export async function fetchChaoxingCoursesFast(http: ChaoxingHttpClient): Promise<(ChaoxingCourse & CourseNames)[]> {
  const cookie = await http.getCookies?.(ORIGIN + '/')
  const raw = await getChaoxingJson(http, ORIGIN + '/mycourse/backclazzdata?view=json&mcode=', cookie, CHAOXING_WORK_URL)
  return readCourseList(raw)
}

export function createChaoxingCourseLoader(http: ChaoxingHttpClient) {
  type Courses = Awaited<ReturnType<typeof fetchChaoxingCoursesFast>>
  let pending: Promise<Courses> | undefined
  let cached: { data: Courses; at: number } | undefined
  return {
    load() {
      if (cached && Date.now() - cached.at < 15000) return Promise.resolve(cached.data)
      if (pending) return pending
      const request = fetchChaoxingCoursesFast(http)
      pending = request
      void request.then(data => {
        if (pending !== request) return
        cached = { data, at: Date.now() }
        pending = undefined
      }, () => {
        if (pending === request) pending = undefined
      })
      return request
    },
    reset() {
      cached = undefined
      pending = undefined
    }
  }
}

export async function fetchChaoxingActivitiesFast(
  http: ChaoxingHttpClient, ignoredCourses: string[] = [], options?: CourseBatchOptions
): Promise<ChaoxingActivitiesResult> {
  const courses = await (options?.loadCourses?.() ?? fetchChaoxingCoursesFast(http))
  const selected = filterByIgnoredCourses(courses, ignoredCourses, getCourseNames)
  const cookie = selected.length ? await http.getCookies?.(MOBILE_ORIGIN + '/') : undefined
  const batches = await runConcurrentBatches(selected, async (course) => {
    const url = activityListUrl(course, { _: String(Date.now()) })
    const raw = await getChaoxingJson(http, url, cookie, MOBILE_ORIGIN + '/')
    return readCourseActivities(raw, course)
  }, options)
  return { loggedIn: true, courses, activities: batches.flat(), fetchedAt: new Date().toISOString() }
}

function readProgressPage(html: string) {
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/gi, ' ')
  if (loginPage.test(text)) throw new ChaoxingAuthError()
  const counts = /(?:已完成|任务点完成数)\s*[：:]?\s*(\d+)\s*(?:个)?\s*[/／]\s*(\d+)/.exec(text)
  if (counts) return { counts: counts.slice(1) }

  const input = html.match(/<input\b(?=[^>]*\s(?:id|name)\s*=\s*(?:"pEnc"|'pEnc'|pEnc(?=[\s>])))[^>]*>/i)?.[0]
  const value = input?.match(/\svalue\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
  const assignment = /\bpEnc['"]?\s*[:=]\s*['"]([^'"]+)['"]/.exec(html)
  return { pEnc: field(value?.[1] ?? value?.[2] ?? value?.[3]) || field(assignment?.[1]) }
}

export async function fetchChaoxingProgressFast(
  http: ChaoxingHttpClient, ignoredCourses: string[] = [], options?: CourseBatchOptions
): Promise<ChaoxingProgressResult> {
  const courses = await (options?.loadCourses?.() ?? fetchChaoxingCoursesFast(http))
  const selected = filterByIgnoredCourses(courses, ignoredCourses, getCourseNames)
  const cookie = selected.length ? await http.getCookies?.(STATS_ORIGIN + '/') : undefined
  const progress = await runConcurrentBatches(selected, async (course, checkActive) => {
    const params = progressParams(course)
    const url = courseUrl(STATS_ORIGIN, '/study-data/index', course.enc ? { ...params, stuenc: course.enc } : params)
    const fetchFreshPenc = async () => {
      const page = readProgressPage(await getChaoxingText(http, url, cookie))
      if (page.counts) return { counts: page.counts, pEnc: '' }
      if (page.pEnc) setCachedPenc(course.courseId, course.clazzId, page.pEnc)
      return { counts: undefined, pEnc: page.pEnc || '' }
    }
    let pEnc = course.pEnc || getCachedPenc(course.courseId, course.clazzId)
    const usedCachedPenc = !course.pEnc && !!pEnc
    if (!pEnc) {
      const fresh = await fetchFreshPenc()
      if (fresh.counts) return normalizeProgress(course, url, fresh.counts)
      pEnc = fresh.pEnc
    }
    if (!pEnc) throw new ChaoxingParseError('Missing Chaoxing task counts or pEnc')
    checkActive()
    const jobUrl = (enc: string) => courseUrl(STATS_ORIGIN, '/stat2/study-data/job', { ...params, pEnc: enc })
    try {
      return normalizeProgress(course, url, readJobCounts(await getChaoxingJson(http, jobUrl(pEnc), cookie, url)))
    } catch (error) {
      if (!usedCachedPenc || error instanceof ChaoxingAuthError || error instanceof ChaoxingRiskError) throw error
      deleteCachedPenc(course.courseId, course.clazzId)
      checkActive()
      const fresh = await fetchFreshPenc()
      if (fresh.counts) return normalizeProgress(course, url, fresh.counts)
      if (!fresh.pEnc) throw error
      checkActive()
      return normalizeProgress(course, url, readJobCounts(await getChaoxingJson(http, jobUrl(fresh.pEnc), cookie, url)))
    }
  }, options)
  return { loggedIn: true, courses, progress, fetchedAt: new Date().toISOString() }
}

/** 归一化课程名用于「学习通课程 <-> 本学期教务课表」模糊匹配 */
function stripCourseTermDecorations(name = ''): string {
  return name
    .normalize('NFKC')
    .replace(/[《》〈〉【】\[\]()（）]/g, ' ')
    .replace(/\b20\d{2}\s*[-—~]\s*20\d{2}\s*[-—]?\s*[12]\b/g, ' ')
    .replace(/\b20\d{2}级\b/g, ' ')
    .replace(/(?:第?[一二三四1234]学期|上学期|下学期|秋季|春季)/g, ' ')
    .replace(/[\s·\-_—]+/g, '')
    .trim()
    .toLowerCase()
}

export function matchChaoxingCourseToTimetable(chaoxingName: string, timetableNames: string[]): boolean {
  const target = stripCourseTermDecorations(chaoxingName)
  if (target.length < 2) return false
  for (const raw of timetableNames) {
    const candidate = stripCourseTermDecorations(raw)
    if (candidate.length < 2) continue
    if (target === candidate) return true
    if (target.length >= 3 && candidate.length >= 3 && (target.includes(candidate) || candidate.includes(target))) {
      return true
    }
  }
  return false
}

export function courseMaterialsUrl(
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi'>,
  folderId = '',
  folderEnc = ''
): string {
  const params: Record<string, string> = {
    courseid: course.courseId,
    clazzid: course.clazzId,
    cpi: course.cpi || '',
    ut: 's'
  }
  if (folderId) params.dataId = folderId
  if (folderEnc) params.enc = folderEnc
  return courseUrl(MOOC2_ORIGIN, '/mooc2-ans/coursedata/stu-datalist', params)
}

export function courseMaterialDownloadUrl(
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi'>,
  dataId: string
): string {
  return courseUrl(MOOC1_ORIGIN, '/coursedata/downloadData', {
    dataId,
    classId: course.clazzId,
    cpi: course.cpi || '',
    courseId: course.courseId,
    ut: 's'
  })
}

function decodeBasicHtml(text: string): string {
  return text
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function stripTags(html: string): string {
  return decodeBasicHtml(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' '))
}

function extractFileExt(name: string): string | undefined {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name.trim())
  return m ? m[1].toLowerCase() : undefined
}

function attrVal(tag: string, attr: string): string {
  const m = new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return decodeBasicHtml(m?.[1] ?? m?.[2] ?? m?.[3] ?? '')
}

function extractBalancedBlock(html: string, openIndex: number, tagName: string): string {
  const tagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'gi')
  tagRe.lastIndex = openIndex
  let depth = 0
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(html)) !== null) {
    if (m[1] === '/') {
      depth -= 1
      if (depth <= 0) return html.slice(openIndex, m.index + m[0].length)
    } else if (!m[0].endsWith('/>')) {
      depth += 1
    }
    if (m.index - openIndex > 20000) break
  }
  return html.slice(openIndex, Math.min(html.length, openIndex + 4000))
}

export function parseChaoxingMaterialsPage(
  html: string,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi'>
): { items: ChaoxingCourseMaterialItem[]; recognized: boolean } {
  const trimmed = String(html || '').trim()
  // 兼容少数接口直接返回 JSON 列表的情况
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed)
      const list = [json?.data?.list, json?.data?.dataList, json?.data, json?.list, json].find(Array.isArray)
      if (Array.isArray(list)) {
        const items: ChaoxingCourseMaterialItem[] = []
        for (const row of list) {
          const dataId = field(row?.id ?? row?.dataId ?? row?.fileId)
          const objectId = field(row?.objectId ?? row?.objectid)
          const name = field(row?.name ?? row?.dataName ?? row?.fileName ?? row?.title)
          if (!name || (!dataId && !objectId)) continue
          const kind: 'folder' | 'file' =
            row?.isFolder === true || String(row?.type || '').toLowerCase() === 'afolder' || Number(row?.type) === 1
              ? 'folder'
              : 'file'
          items.push({
            dataId: dataId || objectId,
            ...(objectId ? { objectId } : {}),
            name,
            kind,
            ext: kind === 'folder' ? undefined : extractFileExt(name),
            sizeText: field(row?.size ?? row?.fileSize) || undefined,
            dateText: field(row?.createTime ?? row?.uploadTime ?? row?.date) || undefined,
            previewUrl: kind === 'folder' ? courseMaterialsUrl(course, dataId) : courseMaterialsUrl(course),
            ...(kind === 'folder' || !dataId ? {} : { downloadUrl: courseMaterialDownloadUrl(course, dataId) })
          })
        }
        items.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh-CN') : a.kind === 'folder' ? -1 : 1))
        return { items, recognized: true }
      }
    } catch { /* fall through to HTML parsing */ }
  }

  const plain = stripTags(html)
  if (loginPage.test(plain) && !/dataid|stu-datalist|coursedata|dataBody|toOpen/i.test(html)) {
    throw new ChaoxingAuthError()
  }
  const items: ChaoxingCourseMaterialItem[] = []
  const seen = new Set<string>()
  const pushItem = (item: ChaoxingCourseMaterialItem) => {
    const dedupeKey = `${item.kind === 'folder' ? 'd' : 'f'}:${item.dataId}:${item.name}`
    if (seen.has(dedupeKey)) return
    seen.add(dedupeKey)
    items.push(item)
  }

  // 通道 1：外层带 dataBody_td / dataid / objectid / id="data_*" 的行容器
  const rowOpenRe = /<(div|tr|li)\b([^>]*(?:\bdataBody_td\b|\b(?:dataid|data-id|objectid|data-objectid)\s*=|\bid\s*=\s*["']data_?\d+)[^>]*)>/gi
  let match: RegExpExecArray | null
  while ((match = rowOpenRe.exec(html)) !== null) {
    const tagName = match[1].toLowerCase()
    const attrs = match[2] || ''
    const block = extractBalancedBlock(html, match.index, tagName)
    const inner = block.slice(match[0].length)
    const dataId =
      attrVal(attrs, 'dataid') ||
      attrVal(attrs, 'data-id') ||
      attrVal(attrs, 'id').replace(/^data_?/i, '') ||
      /\b(?:dataid|data-id)\s*=\s*['"]?([0-9a-zA-Z_-]{3,})/.exec(inner)?.[1] ||
      /\b(?:toOpen|downloadData|openFolder|toFolder)\s*\(\s*['"]?([0-9a-zA-Z_-]{3,})/.exec(inner)?.[1] ||
      ''
    const objectId =
      attrVal(attrs, 'objectid') ||
      attrVal(attrs, 'data-objectid') ||
      /\bobjectid\s*=\s*['"]?([a-f0-9]{16,40})/i.exec(inner)?.[1] ||
      ''
    const rawType = (
      attrVal(attrs, 'type') ||
      attrVal(attrs, 'data-type') ||
      attrVal(attrs, 'datatype') ||
      /\btype\s*=\s*['"]?(afolder|folder|file)/i.exec(inner)?.[1] ||
      ''
    ).toLowerCase()
    const isFolder =
      rawType === 'afolder' ||
      rawType === 'folder' ||
      rawType === '1' ||
      /icon_folder|folder_icon|openFolder|toFolder|folderName|icon-wjj|wjj\.png|folder\.png/i.test(attrs + ' ' + inner)
    const nameAttr =
      attrVal(attrs, 'dataname') ||
      attrVal(attrs, 'data-name') ||
      attrVal(attrs, 'title') ||
      /\b(?:dataname|data-name)\s*=\s*["']([^"']+)["']/i.exec(inner)?.[1] ||
      ''
    const titleMatch =
      /<(?:a|span|p|div)\b[^>]*class="[^"]*(?:dataName|fileName|name|title|folder|overHidden)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span|p|div)>/i.exec(inner) ||
      /<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(inner)
    const name = decodeBasicHtml(nameAttr || (titleMatch ? stripTags(titleMatch[1]) : ''))
    if (!name || (!dataId && !objectId)) continue
    const innerPlain = stripTags(inner)
    const sizeMatch = /\b(\d+(?:\.\d+)?\s*(?:B|KB|MB|GB|K|M|G))\b/i.exec(innerPlain)
    const dateMatch = /\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}(?:\s+\d{1,2}:\d{2})?)\b/.exec(innerPlain)
    const folderEnc =
      attrVal(attrs, 'enc') ||
      attrVal(attrs, 'data-enc') ||
      /[?&]enc=([a-z0-9]+)/i.exec(inner)?.[1] ||
      undefined
    const hrefMatch = /href\s*=\s*["']([^"']+)["']/i.exec(inner)?.[1]
    let previewUrl: string | undefined
    if (hrefMatch && !/^javascript:/i.test(hrefMatch)) {
      try {
        const u = new URL(hrefMatch, MOOC2_ORIGIN)
        if (/^https?:$/.test(u.protocol) && u.hostname.endsWith('.chaoxing.com')) {
          u.protocol = 'https:'
          previewUrl = u.href
        }
      } catch { /* ignore */ }
    }
    if (!previewUrl) {
      previewUrl = isFolder
        ? courseMaterialsUrl(course, dataId, folderEnc)
        : courseMaterialsUrl(course)
    }
    pushItem({
      dataId: dataId || objectId,
      ...(objectId ? { objectId } : {}),
      name,
      kind: isFolder ? 'folder' : 'file',
      ext: isFolder ? undefined : extractFileExt(name),
      sizeText: sizeMatch?.[1],
      dateText: dateMatch?.[1],
      ...(folderEnc ? { folderEnc } : {}),
      previewUrl,
      ...(isFolder || !dataId ? {} : { downloadUrl: courseMaterialDownloadUrl(course, dataId) })
    })
  }

  // 通道 2：通用扫描所有含 toOpen(...) / openFolder(...) / downloadData / stu-datalist?dataId= 的交互元素
  if (items.length === 0) {
    const actionRe = /<(a|div|span|li|tr)\b([^>]*(?:toOpen\s*\(|openFolder\s*\(|toFolder\s*\(|downloadData|stu-datalist[^"']*dataId=|objectid=)[^>]*)>([\s\S]*?)<\/\1>/gi
    while ((match = actionRe.exec(html)) !== null) {
      const attrs = match[2] || ''
      const inner = match[3] || ''
      const onclick = attrVal(attrs, 'onclick')
      const href = attrVal(attrs, 'href')
      const combined = `${attrs} ${onclick} ${href}`
      const fnMatch = /\b(?:toOpen|openFolder|toFolder|downloadData|download)\s*\(([^)]*)\)/i.exec(combined)
      const fnArgs = fnMatch
        ? fnMatch[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        : []
      const dataId =
        attrVal(attrs, 'dataid') ||
        attrVal(attrs, 'data-id') ||
        /[?&]dataId=([0-9a-zA-Z_-]+)/i.exec(combined)?.[1] ||
        fnArgs.find((arg) => /^\d{4,}$/.test(arg)) ||
        ''
      const objectId =
        attrVal(attrs, 'objectid') ||
        attrVal(attrs, 'data-objectid') ||
        /[?&]objectid=([a-f0-9]{16,40})/i.exec(combined)?.[1] ||
        fnArgs.find((arg) => /^[a-f0-9]{16,40}$/i.test(arg)) ||
        ''
      const rawName = attrVal(attrs, 'title') || attrVal(attrs, 'dataname') || stripTags(inner)
      const name = decodeBasicHtml(rawName)
      if (!name || name.length > 160 || /^(?:下载|预览|打开|查看|删除|更多|返回|根目录)$/.test(name)) continue
      if (!dataId && !objectId) continue
      const isFolder =
        /openFolder|toFolder|afolder|folder|stu-datalist/i.test(combined) ||
        fnArgs.some((arg) => /^(?:afolder|folder|1)$/i.test(arg))
      const folderEnc = /[?&]enc=([a-z0-9]+)/i.exec(combined)?.[1] || undefined
      let previewUrl = isFolder ? courseMaterialsUrl(course, dataId, folderEnc) : courseMaterialsUrl(course)
      if (href && !/^javascript:/i.test(href)) {
        try {
          const u = new URL(href, MOOC2_ORIGIN)
          if (/^https?:$/.test(u.protocol) && u.hostname.endsWith('.chaoxing.com')) {
            u.protocol = 'https:'
            previewUrl = u.href
          }
        } catch { /* ignore */ }
      }
      pushItem({
        dataId: dataId || objectId,
        ...(objectId ? { objectId } : {}),
        name,
        kind: isFolder ? 'folder' : 'file',
        ext: isFolder ? undefined : extractFileExt(name),
        ...(folderEnc ? { folderEnc } : {}),
        previewUrl,
        ...(isFolder || !dataId ? {} : { downloadUrl: courseMaterialDownloadUrl(course, dataId) })
      })
    }
  }

  items.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh-CN') : a.kind === 'folder' ? -1 : 1))
  const recognized = items.length > 0 || /dataBody|stu-datalist|emptyData|暂无资料|暂无数据|课程资料|downloadData|toOpen/i.test(html)
  return { items, recognized }
}

export function parseChaoxingMaterialsHtml(
  html: string,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi'>
): ChaoxingCourseMaterialItem[] {
  return parseChaoxingMaterialsPage(html, course).items
}

export async function fetchChaoxingCourseMaterialsFast(
  http: ChaoxingHttpClient,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'enc'>,
  folderId = '',
  folderEnc = ''
): Promise<ChaoxingCourseMaterialsResult & { recognized: boolean; htmlLen: number }> {
  const url = courseMaterialsUrl(course, folderId, folderEnc || course.enc || '')
  const cookie = await http.getCookies?.(MOOC2_ORIGIN + '/')
  const html = await getChaoxingText(http, url, cookie, MOOC2_ORIGIN + '/')
  const { items, recognized } = parseChaoxingMaterialsPage(html, course)
  return {
    loggedIn: true,
    courseId: course.courseId,
    clazzId: course.clazzId,
    folderId,
    items,
    recognized,
    htmlLen: html.length,
    fetchedAt: new Date().toISOString()
  }
}

const READ_COURSE_MATERIALS_JS = String.raw`(() => {
  const body = (document.body?.innerText || '').trim();
  const login = /请先登录|登录已过期|请重新登录|超星通行证/.test(body)
    || /passport2\.chaoxing\.com/i.test(location.hostname || '');
  if (login) return JSON.stringify({ login: true, html: '' });
  return JSON.stringify({
    login: false,
    ready: !!document.querySelector('.dataBody_td,[dataid],[data-id],[objectid],.dataBody,.emptyData,.empty'),
    html: document.documentElement?.outerHTML || ''
  });
})()`

export async function fetchChaoxingCourseMaterials(
  engine: Engine,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'enc'>,
  folderId = '',
  folderEnc = ''
): Promise<ChaoxingCourseMaterialsResult> {
  const url = courseMaterialsUrl(course, folderId, folderEnc || course.enc || '')
  const landed = await engine.load(url, 4500)
  if (isChaoxingLoginUrl(landed)) throw new ChaoxingAuthError()
  let html = ''
  const deadline = Date.now() + 1400
  while (Date.now() < deadline) {
    const raw = await engine.run(READ_COURSE_MATERIALS_JS)
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : null
    if (parsed?.login) throw new ChaoxingAuthError()
    html = String(parsed?.html || '')
    if (parsed?.ready) break
    await sleep(250)
  }
  const items = parseChaoxingMaterialsHtml(html, course)
  return {
    loggedIn: true,
    courseId: course.courseId,
    clazzId: course.clazzId,
    folderId,
    items,
    fetchedAt: new Date().toISOString()
  }
}

export async function resolveChaoxingMaterialDownload(
  http: ChaoxingHttpClient,
  course: Pick<ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi'>,
  item: Pick<ChaoxingCourseMaterialItem, 'dataId' | 'objectId' | 'name' | 'downloadUrl'>
): Promise<{ url: string; fileName: string; referer: string }> {
  if (item.objectId) {
    try {
      const statusUrl = `https://mooc1-1.chaoxing.com/ananas/status/${encodeURIComponent(item.objectId)}?flag=normal`
      const cookie = await http.getCookies?.(MOOC1_ORIGIN + '/')
      const raw = await getChaoxingJson(http, statusUrl, cookie, MOOC2_ORIGIN + '/')
      const direct = field(raw?.download || raw?.pdf || raw?.http)
      if (/^https?:\/\//i.test(direct)) {
        return {
          url: direct.replace(/^http:\/\//i, 'https://'),
          fileName: field(raw?.filename) || item.name,
          referer: 'https://pan-yz.chaoxing.com/'
        }
      }
    } catch {
      // Fall through to coursedata/downloadData
    }
  }
  const fallback = item.downloadUrl || courseMaterialDownloadUrl(course, item.dataId)
  return {
    url: fallback,
    fileName: item.name,
    referer: MOOC2_ORIGIN + '/'
  }
}
