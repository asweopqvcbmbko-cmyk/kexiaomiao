/**
 * 适配层：把主进程抓到的真实数据（教务课表 / 考试 / 通知 / 充电桩 / 校园卡 / 学习通任务）
 * 映射成科小喵原型需要的视图模型。这里不做任何"补数据"——缺什么就让它空着，由界面显示暂无。
 */
import type { CardInfo, ChargerData, Course, CourseTable, Exam, NoticeItem, TaskData } from './types'

export type Cat = 'math' | 'mech' | 'elec' | 'polit' | 'sport' | 'lab'

/** 一节课的"一次上"（同一天、连续节次合并后的一条） */
export type Sess = {
  id: string
  no: string
  name: string
  teacher: string
  room: string
  cat: Cat
  day: number
  start: number
  end: number
  weeks: string
  conflictIds: string[]
  kind?: 'course' | 'lab'
  labCourse?: string
  labProject?: string
  labBatch?: string
  note?: string
}

export type ScheduleExtraItem = {
  id: string
  kind: 'lab' | 'practice'
  title: string
  courseName: string
  projectName: string
  teacher: string
  room: string
  weeks: string
  timeText: string
  batch: string
  note: string
  scheduled: boolean
  activeInWeek: boolean
}

export type TaskVM = {
  id: string
  key: string
  title: string
  course: string
  kind: 'work' | 'exam' | 'message'
  state: string
  sourceCompleted?: boolean
  dueAt: string | null
  bucket: 'today' | 'soon' | 'none'
  dueLabel: string
  overdue: boolean
  url: string
  activeTypeLabel: string
  sender?: string
  publishedAt?: string | null
}

export type DoneRec = TaskVM & { at: number }

function normalizeTaskPart(value: unknown): string {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}

/** Remove changing Chaoxing signatures so a refreshed assignment keeps its local completion mark. */
function stableTaskUrl(value: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    for (const key of [...url.searchParams.keys()]) {
      if (/^(enc|workenc|openc|token|sign|signature|timestamp|_t|random)$/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    return `${url.origin}${url.pathname}${url.search}`
  } catch {
    return value.split('#')[0]
  }
}

/** Stable identity used to reconcile local completion marks with refreshed task rows. */
export function taskIdentityKey(task: Pick<TaskVM, 'kind' | 'course' | 'title' | 'url'>): string {
  const course = normalizeTaskPart(task.course)
  const url = stableTaskUrl(task.url)
  const subject = url || normalizeTaskPart(task.title)
  return `${task.kind}|${course}|${subject}`
}

/**
 * 作息时间：教务课表只给「第几节」，不给钟点。这里用学校官方作息表补上。
 * 学校分两套（按日期自动切换）：
 *   第一套 夏季 05-01 ~ 09-30；第二套 冬季 10-01 ~ 04-30
 * 每套 12 节 + 一节「课间操」（id=0 / isBreak），钟点按校方公布的来。
 */
export type BellPeriod = {
  id: number
  name: string
  section: '上午' | '下午' | '晚上'
  start: string
  end: string
  isBreak?: boolean
}

export type BellTable = {
  key: 'summer' | 'winter'
  name: string
  season: string
  startDate: string
  endDate: string
  periods: BellPeriod[]
}

const period = (
  id: number,
  section: BellPeriod['section'],
  start: string,
  end: string
): BellPeriod => ({ id, name: `第${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][id - 1] || id}节`, section, start, end })

export const BELL_TABLES: Record<'summer' | 'winter', BellTable> = {
  summer: {
    key: 'summer',
    name: '第一套',
    season: '夏季',
    startDate: '05-01',
    endDate: '09-30',
    periods: [
      period(1, '上午', '08:00', '08:45'),
      period(2, '上午', '08:55', '09:40'),
      { id: 0, name: '课间操', section: '上午', start: '09:40', end: '10:00', isBreak: true },
      period(3, '上午', '10:00', '10:45'),
      period(4, '上午', '10:55', '11:40'),
      period(5, '下午', '14:30', '15:15'),
      period(6, '下午', '15:20', '16:05'),
      period(7, '下午', '16:25', '17:10'),
      period(8, '下午', '17:20', '18:05'),
      period(9, '下午', '18:10', '18:55'),
      period(10, '晚上', '19:30', '20:15'),
      period(11, '晚上', '20:20', '21:05'),
      period(12, '晚上', '21:10', '21:55')
    ]
  },
  winter: {
    key: 'winter',
    name: '第二套',
    season: '冬季',
    startDate: '10-01',
    endDate: '04-30',
    periods: [
      period(1, '上午', '08:00', '08:45'),
      period(2, '上午', '08:55', '09:40'),
      { id: 0, name: '课间操', section: '上午', start: '09:40', end: '10:00', isBreak: true },
      period(3, '上午', '10:00', '10:45'),
      period(4, '上午', '10:55', '11:40'),
      period(5, '下午', '14:00', '14:45'),
      period(6, '下午', '14:50', '15:35'),
      period(7, '下午', '15:55', '16:40'),
      period(8, '下午', '16:50', '17:35'),
      period(9, '下午', '17:40', '18:25'),
      period(10, '晚上', '19:00', '19:45'),
      period(11, '晚上', '19:50', '20:35'),
      period(12, '晚上', '20:40', '21:25')
    ]
  }
}

const md = (d: Date) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 今天该用哪一套：05-01 ~ 09-30 用夏季（第一套），其余用冬季（第二套） */
export function bellTable(date: Date = new Date()): BellTable {
  const t = md(date)
  return t >= '05-01' && t <= '09-30' ? BELL_TABLES.summer : BELL_TABLES.winter
}

/** 作息表名字，给页面注明用：「第二套 · 冬季 10/1–4/30」 */
export function bellTableLabel(date: Date = new Date()): string {
  const t = bellTable(date)
  return `${t.name} · ${t.season} ${t.startDate.replace('-', '/')}–${t.endDate.replace('-', '/')}`
}

/** 第 p 节的起止钟点（p 从 1 开始；找不到就退回第一节） */
export function periodTime(p: number, date: Date = new Date()): [string, string] {
  const list = bellTable(date).periods.filter((x) => !x.isBreak)
  const slot = list[Math.max(0, Math.min(list.length - 1, Math.round(p) - 1))]
  return slot ? [slot.start, slot.end] : ['--:--', '--:--']
}

/** 第 p 节属于上午/下午/晚上 */
export function periodSection(p: number, date: Date = new Date()): string {
  const list = bellTable(date).periods.filter((x) => !x.isBreak)
  const slot = list[Math.max(0, Math.min(list.length - 1, Math.round(p) - 1))]
  return slot ? slot.section : ''
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
export const weekdayName = (d: number) => `周${WEEKDAYS[Math.max(0, Math.min(6, d - 1))]}`

export type WeekAnchor = { week: number; monday: string }

/** 本地时区下某天所在周的周一日期 YYYY-MM-DD */
export function localMondayString(date: Date = new Date()): string {
  const x = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const wd = x.getDay() === 0 ? 7 : x.getDay()
  x.setDate(x.getDate() - (wd - 1))
  return [x.getFullYear(), x.getMonth() + 1, x.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

/**
 * 从教务会话生成周次锚点：必须使用 status.checkedAt 所在周的周一（绝不用当前时间），
 * 防止跨周加载上周缓存的 currentWeek 时把旧周次错误绑定到新一周的周一。
 */
export function anchorFromSession(
  status: { currentWeek?: number | null; checkedAt?: string; verified?: boolean } | null | undefined
): WeekAnchor | null {
  if (!status || status.verified === false) return null
  const cw = Number(status.currentWeek)
  if (!Number.isInteger(cw) || cw < 1 || cw > 25) return null
  if (!status.checkedAt) return null
  const checkedDate = new Date(status.checkedAt)
  if (!Number.isFinite(checkedDate.getTime())) return null
  return { week: cw, monday: localMondayString(checkedDate) }
}

/** 按锚点与当前本地日期推算真实教学周（跨周一零点自动推进） */
export function computeCurrentWeek(anchor: WeekAnchor, now: Date = new Date()): number {
  const currentMonday = new Date(`${localMondayString(now)}T00:00:00`)
  const anchorMonday = new Date(`${anchor.monday}T00:00:00`)
  if (!Number.isFinite(anchorMonday.getTime())) return Math.max(1, Math.min(20, anchor.week || 1))
  const weeksFromAnchor = Math.round((currentMonday.getTime() - anchorMonday.getTime()) / 604_800_000)
  return Math.max(1, Math.min(20, anchor.week + weeksFromAnchor))
}

function parseWeekParts(weeks: string): Array<{ from: number; to: number; parity: 'all' | 'odd' | 'even' }> {
  const normalized = String(weeks || '').normalize('NFKC').trim()
  if (!normalized) return []
  const out: Array<{ from: number; to: number; parity: 'all' | 'odd' | 'even' }> = []
  for (const rawPart of normalized.split(/[,，、;；]+/)) {
    const part = rawPart.trim()
    if (!part) continue
    const odd = /单/.test(part)
    const even = /双/.test(part)
    const parity: 'all' | 'odd' | 'even' = odd && !even ? 'odd' : even && !odd ? 'even' : 'all'
    const cleaned = part
      .replace(/[第周单双[\]()（）【】]/g, ' ')
      .replace(/[~～—–至]/g, '-')
      .replace(/\s*-\s*/g, '-')
      .trim()
    if (!cleaned) continue
    for (const token of cleaned.split(/\s+/)) {
      if (!token) continue
      const m = token.match(/^(\d+)-(\d+)$/)
      if (m) {
        const from = Number(m[1])
        const to = Number(m[2])
        if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 30) {
          out.push({ from, to, parity })
        }
        continue
      }
      if (/^\d+$/.test(token)) {
        const n = Number(token)
        if (Number.isFinite(n) && n > 0 && n <= 30) out.push({ from: n, to: n, parity })
      }
    }
  }
  return out
}

export function weeksInclude(weeks: string, w: number): boolean {
  const raw = String(weeks || '').trim()
  if (!raw) return true
  if (/全周|每周/.test(raw)) return true
  const parts = parseWeekParts(raw)
  if (!parts.length) return false
  for (const part of parts) {
    if (w < part.from || w > part.to) continue
    if (part.parity === 'odd' && w % 2 === 0) continue
    if (part.parity === 'even' && w % 2 === 1) continue
    return true
  }
  return false
}

/** 从 "6-18" / "[2-6],[8-13]" / "第13周" / "1-15(单)" 里取最小与最大周，仅用于详情里展示起止 */
export function weekRange(weeks: string): [number, number] | null {
  let min = Infinity
  let max = -Infinity
  for (const part of parseWeekParts(weeks)) {
    min = Math.min(min, part.from)
    max = Math.max(max, part.to)
  }
  return Number.isFinite(min) ? [min, max] : null
}

/** 课程分类色：按课名关键词归类，归不进去的按教务的 category 兜底 */
export function categoryOf(c: Course): Cat {
  const n = c.name || ''
  if (/体育|足球|篮球|排球|乒乓|羽毛|网球|游泳|田径/.test(n)) return 'sport'
  if (/电工|电子|电路|编程|程序设计|C语言|计算机|软件|算法|人工智能/.test(n)) return 'elec'
  if (/力学|图学|制图|机械|材料|工程|测量|公差/.test(n)) return 'mech'
  if (/马克思|毛泽东|思想|政治|形势|政策|历史|哲学|法治/.test(n)) return 'polit'
  if (/数学|代数|高数|英语|物理|化学|概率|统计|分析/.test(n)) return 'math'
  const cat = c.category || ''
  if (/体育/.test(cat)) return 'sport'
  if (/思政|思想/.test(cat)) return 'polit'
  if (/基础|自然/.test(cat)) return 'math'
  return 'math'
}

function runs(periods: number[]): Array<[number, number]> {
  const ps = Array.from(new Set(periods.filter((p) => Number.isFinite(p)))).sort((a, b) => a - b)
  const out: Array<[number, number]> = []
  let start = ps[0]
  let prev = ps[0]
  for (let i = 1; i <= ps.length; i++) {
    const p = ps[i]
    if (p === prev + 1) {
      prev = p
      continue
    }
    if (start !== undefined) out.push([start, prev])
    start = p
    prev = p
  }
  return out
}

function pickRowField(row: Record<string, string>, patterns: RegExp[]): string {
  const entries = Object.entries(row || {})
  for (const re of patterns) {
    for (const [k, v] of entries) {
      const val = String(v || '').trim()
      if (val && re.test(k.trim())) return val
    }
  }
  return ''
}

function parseWeekdayToken(raw: string): number {
  const s = String(raw || '').normalize('NFKC').trim()
  if (!s) return 0
  const m = s.match(/(?:星期|周|礼拜)?([一二三四五六日天1-7])/)
  if (!m) return 0
  const ch = m[1]
  if (/^[1-7]$/.test(ch)) return Number(ch)
  if (ch === '天') return 7
  const idx = '一二三四五六日'.indexOf(ch)
  return idx >= 0 ? idx + 1 : 0
}

function parsePeriodNumbers(raw: string): number[] {
  const cleaned = String(raw || '')
    .normalize('NFKC')
    .replace(/[第节[\]()（）【】]/g, ' ')
    .replace(/[~～—–至]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .trim()
  if (!cleaned) return []
  const out: number[] = []
  for (const part of cleaned.split(/[,，、\s]+/)) {
    if (!part) continue
    const m = part.match(/^(\d+)-(\d+)$/)
    if (m) {
      const from = Number(m[1])
      const to = Number(m[2])
      if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 20) {
        for (let i = from; i <= to; i++) out.push(i)
      }
      continue
    }
    if (/^\d+$/.test(part)) {
      const n = Number(part)
      if (Number.isFinite(n) && n > 0 && n <= 20) out.push(n)
    }
  }
  return out
}

function extractInlineWeeks(raw: string): string {
  const s = String(raw || '').normalize('NFKC')
  const patterns = [
    /(?:第\s*)?(?:[单双]\s*)?\d+(?:\s*[-~～—–至,，、]\s*\d+)*\s*周(?:\s*[(\[（【]?[单双][)\]）】]?)?/,
    /(?:第\s*)?\d+(?:\s*[-~～—–至,，、]\s*\d+)*\s*[(\[（【][单双][)\]）】]/,
    /[单双]周?\s*\d+(?:\s*[-~～—–至,，、]\s*\d+)*/
  ]
  for (const re of patterns) {
    const m = s.match(re)
    if (m) return m[0].trim()
  }
  return ''
}

type ParsedExtraSlot = { weeks: string; weekday: number; periods: number[]; room: string }

function parseExtraRowSlots(row: Record<string, string>): ParsedExtraSlot[] {
  const weeksField = pickRowField(row, [/^周次$/, /^实验周次$/, /^上课周次$/, /周次/, /起止周/])
  const weekdayField = pickRowField(row, [/^星期$/, /^上课星期$/, /^实验星期$/, /星期/])
  const periodField = pickRowField(row, [/^节次$/, /^实验节次$/, /^上课节次$/, /节次/])
  const timeField = pickRowField(row, [/^实验时间$/, /^上课时间$/, /^排课时间$/, /^时间$/, /时间|安排/])
  const roomField = pickRowField(row, [/^实验地点$/, /^实验室$/, /^上课地点$/, /^地点$/, /^教室$/, /地点|实验室|教室/])

  const slots: ParsedExtraSlot[] = []
  const seen = new Set<string>()
  const pushSlot = (weeks: string, weekday: number, periods: number[], room: string) => {
    if (!weekday || !periods.length) return
    const key = `${weeks}|${weekday}|${periods.join(',')}|${room}`
    if (seen.has(key)) return
    seen.add(key)
    slots.push({ weeks, weekday, periods, room })
  }

  // 1) Separate weekday + period columns
  if (weekdayField && periodField) {
    const wd = parseWeekdayToken(weekdayField)
    const ps = parsePeriodNumbers(periodField)
    if (wd && ps.length) {
      pushSlot(weeksField || extractInlineWeeks(timeField), wd, ps, roomField)
    }
  }

  // 2) Combined time text (in timeField or any column value as fallback)
  const candidates = timeField ? [timeField] : Object.values(row || {}).map((v) => String(v || '').trim()).filter(Boolean)
  for (const text of candidates) {
    for (const seg of text.split(/[;；\n]+/)) {
      const part = seg.trim()
      if (!part) continue
      const segWeeks = extractInlineWeeks(part) || weeksField
      const patterns = [
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*[\[【(（]\s*([^\]】)）]+?)\s*节?\s*[\]】)）]/g,
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*(?:第\s*)?(\d+(?:\s*[-~～—–至,，、]\s*\d+)*)\s*节/g,
        /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]+(\d+(?:\s*[-~～—–至,，、]\s*\d+)+)(?!\s*周)/g
      ]
      let matched = false
      for (const re of patterns) {
        let m: RegExpExecArray | null
        while ((m = re.exec(part)) !== null) {
          const wd = parseWeekdayToken(m[1])
          const ps = parsePeriodNumbers(m[2])
          if (wd && ps.length) {
            pushSlot(segWeeks, wd, ps, roomField)
            matched = true
          }
        }
        if (matched) break
      }
    }
  }

  return slots
}

function normalizeExtraRow(row: Record<string, string>, kind: 'lab' | 'practice', index: number) {
  const rawCourse = pickRowField(row, [/^课程名称$/, /^实验课程$/, /^所属课程$/, /课程名/]).replace(/^\[[^\]]+\]/, '').trim()
  const projectName = pickRowField(row, [/^实验项目$/, /^实验名称$/, /^项目名称$/, /项目/])
  const teacher = pickRowField(row, [/^指导教师$/, /^实验教师$/, /^任课教师$/, /教师/])
  const room = pickRowField(row, [/^实验地点$/, /^实验室$/, /^上课地点$/, /^地点$/, /^教室$/, /地点|实验室|教室/])
  const weeks = pickRowField(row, [/^周次$/, /^实验周次$/, /^起止周$/, /周次|起止周/])
  const timeText = pickRowField(row, [/^实验时间$/, /^上课时间$/, /^排课时间$/, /^时间$/, /时间|安排/])
  const weekdayText = pickRowField(row, [/^星期$/, /星期/])
  const periodText = pickRowField(row, [/^节次$/, /节次/])
  const batch = pickRowField(row, [/^批号$/, /^实验批次$/, /^批次$/, /^组号$/, /批|组/])
  const note = pickRowField(row, [/^备注$/, /^说明$/, /备注|说明/])
  const no = pickRowField(row, [/^课程序号$/, /^课程代码$/, /^序号$/]) || `${kind}-${index + 1}`

  const title =
    projectName && rawCourse && !projectName.includes(rawCourse)
      ? `${rawCourse} · ${projectName}`
      : projectName || rawCourse || (kind === 'lab' ? '实验课' : '实践课')
  const combinedTime = timeText || [weeks, weekdayText, periodText].filter(Boolean).join(' ')
  const slots = parseExtraRowSlots(row)
  const effectiveWeeks = weeks || extractInlineWeeks(combinedTime)

  return {
    id: `${kind}|${index}|${no}`,
    no,
    kind,
    title,
    courseName: rawCourse,
    projectName,
    teacher,
    room,
    weeks: effectiveWeeks,
    timeText: combinedTime,
    batch,
    note,
    slots
  }
}

/** 实验课与实践安排清单（含已排入课表的实验与无固定节次的集中实践） */
export function scheduleExtras(table: CourseTable | null, week: number): ScheduleExtraItem[] {
  const out: ScheduleExtraItem[] = []
  const pushRows = (rows: Array<Record<string, string>> | undefined, kind: 'lab' | 'practice') => {
    ;(rows || []).forEach((row, index) => {
      const item = normalizeExtraRow(row, kind, index)
      if (!item.title && !item.room && !item.timeText) return
      const activeInWeek = item.slots.length
        ? item.slots.some((slot) => weeksInclude(slot.weeks, week))
        : item.weeks
          ? weeksInclude(item.weeks, week)
          : true
      out.push({
        id: item.id,
        kind,
        title: item.title,
        courseName: item.courseName,
        projectName: item.projectName,
        teacher: item.teacher,
        room: item.room,
        weeks: item.weeks,
        timeText: item.timeText,
        batch: item.batch,
        note: item.note,
        scheduled: item.slots.length > 0,
        activeInWeek
      })
    })
  }
  pushRows(table?.labs, 'lab')
  pushRows(table?.practice, 'practice')
  return out
}

/** 某一周的课程安排（含理论课 + 有明确节次的实验/实践课，连续节次已合并），并标注同一时段的重叠冲突 */
export function sessionsForWeek(table: CourseTable | null, week: number): Sess[] {
  const list: Sess[] = []
  for (const c of table?.courses || []) {
    for (const slot of c.slots || []) {
      if (!slot.weekday || !weeksInclude(slot.weeks, week)) continue
      for (const [start, end] of runs(slot.periods || [])) {
        list.push({
          id: `${c.no}|${slot.weekday}|${start}`,
          no: c.no,
          name: c.name,
          teacher: c.teacher || '',
          room: slot.room || '',
          cat: categoryOf(c),
          day: slot.weekday,
          start,
          end,
          weeks: slot.weeks || c.weeks || '',
          conflictIds: [],
          kind: 'course'
        })
      }
    }
  }
  const appendExtraSessions = (rows: Array<Record<string, string>> | undefined, kind: 'lab' | 'practice') => {
    ;(rows || []).forEach((row, index) => {
      const item = normalizeExtraRow(row, kind, index)
      for (const slot of item.slots) {
        if (!slot.weekday || !weeksInclude(slot.weeks, week)) continue
        for (const [start, end] of runs(slot.periods)) {
          const id = `${kind}|${index}|${slot.weekday}|${start}`
          if (list.some((existing) => existing.id === id)) continue
          list.push({
            id,
            no: item.no,
            name: item.title,
            teacher: item.teacher,
            room: slot.room || item.room,
            cat: 'lab',
            day: slot.weekday,
            start,
            end,
            weeks: slot.weeks || item.weeks,
            conflictIds: [],
            kind: 'lab',
            labCourse: item.courseName,
            labProject: item.projectName,
            labBatch: item.batch,
            note: item.note
          })
        }
      }
    })
  }
  appendExtraSessions(table?.labs, 'lab')
  appendExtraSessions(table?.practice, 'practice')

  // 同一时段重叠 → 互相记冲突（同一门课的不同 slot 不算）
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]
      const b = list[j]
      if (a.day !== b.day || a.name === b.name) continue
      if (a.start <= b.end && b.start <= a.end) {
        a.conflictIds.push(b.id)
        b.conflictIds.push(a.id)
      }
    }
  }
  return list.sort((a, b) => a.day - b.day || a.start - b.start)
}

/** 本周概览：真正上几门课、几组冲突（同一组重叠只算一次） */
export function weekSummary(sessions: Sess[]) {
  const names = new Set(sessions.map((s) => s.name))
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const groups = new Set<string>()
  for (const s of sessions) {
    for (const cid of s.conflictIds) {
      const o = byId.get(cid)
      if (!o) continue
      const day = s.day
      const from = Math.min(s.start, o.start)
      const to = Math.max(s.end, o.end)
      groups.add(`${day}|${from}|${to}`)
    }
  }
  return { courses: names.size, conflicts: groups.size }
}

/** 冲突分组：把互相重叠的课并成一组，供「课程冲突」弹窗使用 */
export type ConflictGroup = { day: number; start: number; end: number; items: Sess[] }

export function conflictGroups(sessions: Sess[]): ConflictGroup[] {
  const out: ConflictGroup[] = []
  for (const s of sessions) {
    if (!s.conflictIds.length) continue
    const g = out.find((x) => x.day === s.day && s.start <= x.end && x.start <= s.end)
    if (g) {
      if (!g.items.some((it) => it.id === s.id)) g.items.push(s)
      g.start = Math.min(g.start, s.start)
      g.end = Math.max(g.end, s.end)
    } else {
      out.push({ day: s.day, start: s.start, end: s.end, items: [s] })
    }
  }
  return out.filter((g) => g.items.length > 1).sort((a, b) => a.day - b.day || a.start - b.start)
}

export function tasksFrom(_data: TaskData | null): TaskVM[] {
  return []
}

export function examsSorted(exams: Exam[]): Exam[] {
  return [...exams].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

export function daysUntil(ex: Exam, from = Date.now()): number | null {
  if (!ex.date) return null
  const time = (ex.time || '08:00').slice(0, 5)
  const t = new Date(`${ex.date}T${time}:00`).getTime()
  if (!Number.isFinite(t)) return null
  return Math.ceil((t - from) / 86400000)
}

export function openAtLabel(ex: Exam): string {
  const d = ex.date || ''
  const md = d.match(/^\d{4}-(\d{2})-(\d{2})$/)
  return md ? `${Number(md[1])}月${Number(md[2])}日` : d
}

export function chargerView(c: ChargerData | null) {
  if (!c) return null
  const free = c.totals?.free ?? 0
  const total = c.totals?.total ?? 0
  const charging = (c.rows || []).reduce((acc, r) => acc + (Number(r.charging) || 0), 0)
  return {
    free,
    total,
    charging,
    points: c.totals?.points ?? (c.rows?.length || 0),
    devices: c.totals?.devices ?? 0,
    ageSec: c.ageSec ?? null,
    providers: c.providers ?? [],
    rows: (c.rows || []).map((r) => ({
      name: r.display || r.area,
      key: r.key || '',
      provider: r.provider || '',
      providerName: r.providerName || '',
      areaId: r.areaId || '',
      // 详情接口按后端原名查询；卡片标题用 name（短名）
      stationName: r.stationName || r.raw || r.display || r.area,
      zoneLabel: r.zoneLabel,
      stationIds: r.stationIds || [],
      free: r.free,
      total: r.total,
      charging: r.charging,
      devices: r.deviceCount,
      distance: r.distanceMeters ?? r.distance ?? null,
      maxElapsedMinutes: r.maxElapsedMinutes ?? null,
      full: Boolean(r.full),
      connectors: r.connectors || [],
      jump: r.jump ?? null,
      lat: r.lat ?? null,
      lng: r.lng ?? null,
      percent: r.total ? Math.round((r.free / r.total) * 100) : 0
    })),
    at: c.fetchedAt,
    stale: !!c.stale,
    localCache: !!c.localCache,
    error: c.error
  }
}

export function cardView(c: CardInfo | null) {
  if (!c) return null
  return { balance: c.balance, at: c.fetchedAt, stale: !!c.stale }
}

export function noticeKey(n: NoticeItem) {
  return `${n.source}:${n.id}`
}

export function noticeDate(n: NoticeItem) {
  const m = String(n.date || '').match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${Number(m[2])}月${Number(m[3])}日`
  return n.date || ''
}
