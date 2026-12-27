import { periodTime, sessionsForWeek } from '../adapters.ts'
import type { CourseTable, Exam } from '../types.ts'

const HOUR_MS = 3_600_000

/** 解析单场考试的本地起止时间戳（支持区间/单时刻/仅日期）。 */
function parseExamWindow(ex: Exam): { startMs: number; endMs: number } | null {
  const dateMatch = String(ex.date || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!dateMatch) return null
  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2]) - 1
  const day = Number(dateMatch[3])

  const timeRaw = String(ex.time || '').normalize('NFKC').trim()
  const rangeMatch = timeRaw.match(/(\d{1,2}):(\d{2})\s*[-~–—至]\s*(\d{1,2}):(\d{2})/)
  if (rangeMatch) {
    const startMs = new Date(year, month, day, Number(rangeMatch[1]), Number(rangeMatch[2]), 0, 0).getTime()
    let endMs = new Date(year, month, day, Number(rangeMatch[3]), Number(rangeMatch[4]), 0, 0).getTime()
    if (endMs <= startMs) endMs = startMs + 2 * HOUR_MS
    return { startMs, endMs }
  }

  const singleMatch = timeRaw.match(/(\d{1,2}):(\d{2})/)
  if (singleMatch) {
    const startMs = new Date(year, month, day, Number(singleMatch[1]), Number(singleMatch[2]), 0, 0).getTime()
    return { startMs, endMs: startMs + 2 * HOUR_MS }
  }

  const startMs = new Date(year, month, day, 8, 30, 0, 0).getTime()
  const endMs = new Date(year, month, day, 23, 59, 59, 999).getTime()
  return { startMs, endMs }
}

export const COURSE_ALARM_PREFS_KEY = 'haust.settings.course-alarm.v1'

export type CourseAlarmMode = 'first-class' | 'morning-only' | 'every-class'

export interface CourseAlarmPrefs {
  /** 是否开启每日课表自动真响铃闹钟 */
  enabled: boolean
  /** 触发模式：每天首节课 / 仅上午课 / 每段课 */
  mode: CourseAlarmMode
  /** 早八（09:00 前开课）提前响铃分钟数 */
  earlyLeadMinutes: number
  /** 其他时段课程提前响铃分钟数 */
  normalLeadMinutes: number
  /** 期末考试日自动按考前 earlyLeadMinutes 叫醒 */
  includeExams: boolean
  /** 贪睡再响间隔（分钟） */
  snoozeMinutes: number
  /** 周末有课时是否跳过响铃 */
  skipWeekends: boolean
}

export interface CourseAlarmEntry {
  key: string
  triggerAt: number
  alarmClock: string
  dayKey: string
  weekday: number
  weekdayLabel: string
  courseName: string
  startClock: string
  room: string
  isExam: boolean
  leadMinutes: number
  snoozeMinutes: number
  title: string
  body: string
}

export interface CourseAlarmDayPreview {
  dayKey: string
  dateLabel: string
  weekdayLabel: string
  isToday: boolean
  isTomorrow: boolean
  alarm: CourseAlarmEntry | null
  alarmCount: number
}

export const DEFAULT_COURSE_ALARM_PREFS: CourseAlarmPrefs = {
  enabled: false,
  mode: 'first-class',
  earlyLeadMinutes: 40,
  normalLeadMinutes: 30,
  includeExams: true,
  snoozeMinutes: 5,
  skipWeekends: false
}

const WEEKDAY_LABELS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']
const DAY_MS = 86_400_000

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

export function sanitizeCourseAlarmPrefs(raw: Partial<CourseAlarmPrefs> | null | undefined): CourseAlarmPrefs {
  const src = raw && typeof raw === 'object' ? raw : {}
  const mode: CourseAlarmMode =
    src.mode === 'morning-only' || src.mode === 'every-class' || src.mode === 'first-class'
      ? src.mode
      : DEFAULT_COURSE_ALARM_PREFS.mode
  return {
    enabled: Boolean(src.enabled),
    mode,
    earlyLeadMinutes: clampInt(src.earlyLeadMinutes, 5, 120, DEFAULT_COURSE_ALARM_PREFS.earlyLeadMinutes),
    normalLeadMinutes: clampInt(src.normalLeadMinutes, 5, 120, DEFAULT_COURSE_ALARM_PREFS.normalLeadMinutes),
    includeExams: src.includeExams !== false,
    snoozeMinutes: clampInt(src.snoozeMinutes, 3, 30, DEFAULT_COURSE_ALARM_PREFS.snoozeMinutes),
    skipWeekends: Boolean(src.skipWeekends)
  }
}

export function readCourseAlarmPrefs(): CourseAlarmPrefs {
  try {
    const raw = localStorage.getItem(COURSE_ALARM_PREFS_KEY)
    if (!raw) return { ...DEFAULT_COURSE_ALARM_PREFS }
    return sanitizeCourseAlarmPrefs(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_COURSE_ALARM_PREFS }
  }
}

export function writeCourseAlarmPrefs(next: Partial<CourseAlarmPrefs>): CourseAlarmPrefs {
  const clean = sanitizeCourseAlarmPrefs(next)
  try {
    localStorage.setItem(COURSE_ALARM_PREFS_KEY, JSON.stringify(clean))
  } catch {
    /* ignore storage errors */
  }
  return clean
}

export function clearCourseAlarmPrefs(): void {
  try {
    localStorage.removeItem(COURSE_ALARM_PREFS_KEY)
  } catch {
    /* ignore */
  }
}

function formatDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatClock(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function parseClockMinutes(clock: string): [number, number] | null {
  const m = String(clock || '').trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return [hh, mm]
}

interface DayCandidate {
  startAt: number
  startClock: string
  courseName: string
  room: string
  isExam: boolean
  isEarly: boolean
}

/**
 * 根据未来 N 天课表（自动处理单双周、起止周、自定义改课）与考试表，
 * 计算应由手机自动真响铃的课表起床/上课闹钟列表。
 */
export function buildCourseAlarmSchedules(opts: {
  table: CourseTable | null
  currentWeek: number
  exams?: Exam[]
  prefs: CourseAlarmPrefs
  nowMs?: number
  daysAhead?: number
  ignoreEnabled?: boolean
}): CourseAlarmEntry[] {
  const prefs = sanitizeCourseAlarmPrefs(opts.prefs)
  if (!opts.ignoreEnabled && !prefs.enabled) return []

  const nowMs = opts.nowMs ?? Date.now()
  const minTrigger = nowMs + 10_000
  const daysAhead = clampInt(opts.daysAhead, 1, 21, 14)
  const today = new Date(nowMs)
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const todayWeekday = today.getDay() === 0 ? 7 : today.getDay()
  const thisWeekMondayMs = todayMidnight.getTime() - (todayWeekday - 1) * DAY_MS

  // 预解析教务考试并按本地日期分组
  const examsByDay = new Map<string, DayCandidate[]>()
  if (prefs.includeExams && Array.isArray(opts.exams)) {
    for (const ex of opts.exams) {
      const win = parseExamWindow(ex)
      if (!win || win.startMs <= nowMs) continue
      const d = new Date(win.startMs)
      const dayKey = formatDayKey(d)
      const startClock = formatClock(win.startMs)
      const list = examsByDay.get(dayKey) ?? []
      list.push({
        startAt: win.startMs,
        startClock,
        courseName: ex.name,
        room: [ex.room, ex.seat ? `${ex.seat}座` : ''].filter(Boolean).join(' '),
        isExam: true,
        isEarly: d.getHours() < 9
      })
      examsByDay.set(dayKey, list)
    }
  }

  const results: CourseAlarmEntry[] = []

  for (let offset = 0; offset < daysAhead; offset++) {
    const dayDate = new Date(todayMidnight.getTime() + offset * DAY_MS)
    const weekday = dayDate.getDay() === 0 ? 7 : dayDate.getDay()
    const dayKey = formatDayKey(dayDate)
    const weekDelta = Math.floor((dayDate.getTime() - thisWeekMondayMs) / (7 * DAY_MS))
    const weekNum = opts.currentWeek + weekDelta

    if (prefs.skipWeekends && (weekday === 6 || weekday === 7)) {
      // 周末若用户选择跳过，仅当当天有考试且开启了考试日叫醒时仍保留考试闹钟
      if (!examsByDay.has(dayKey)) continue
    }

    const candidates: DayCandidate[] = []

    if (!(prefs.skipWeekends && (weekday === 6 || weekday === 7)) && opts.table?.courses?.length && weekNum >= 1 && weekNum <= 30) {
      const weekSessions = sessionsForWeek(opts.table, weekNum)
        .filter((s) => s.day === weekday)
        .sort((a, b) => a.start - b.start)

      // 合并同时段撞课（同一天同一节次只响一次）
      const seenStart = new Set<number>()
      for (const s of weekSessions) {
        if (seenStart.has(s.start)) continue
        seenStart.add(s.start)
        const [startClock] = periodTime(s.start, dayDate)
        const hm = parseClockMinutes(startClock)
        if (!hm) continue
        const startAt = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          hm[0],
          hm[1],
          0,
          0
        ).getTime()
        candidates.push({
          startAt,
          startClock,
          courseName: s.name,
          room: s.room || '',
          isExam: false,
          isEarly: hm[0] < 9
        })
      }
    }

    const dayExams = examsByDay.get(dayKey) || []
    for (const ex of dayExams) {
      candidates.push(ex)
    }

    if (!candidates.length) continue
    candidates.sort((a, b) => a.startAt - b.startAt || (a.isExam ? -1 : 1))

    let picked: DayCandidate[]
    if (prefs.mode === 'first-class') {
      picked = [candidates[0]]
    } else if (prefs.mode === 'morning-only') {
      const morning = candidates.filter((c) => new Date(c.startAt).getHours() < 12 || c.isExam)
      if (!morning.length) continue
      // 上午仅取最早一节（若另有非同时段的考试也一并叫醒）
      const first = morning[0]
      picked = [first]
      for (const c of morning.slice(1)) {
        if (c.isExam && Math.abs(c.startAt - first.startAt) >= 45 * 60_000) {
          picked.push(c)
        }
      }
    } else {
      // every-class：去重间隔 < 30 分钟的重复时间点
      picked = []
      for (const c of candidates) {
        const prev = picked[picked.length - 1]
        if (!prev || c.startAt - prev.startAt >= 30 * 60_000) {
          picked.push(c)
        }
      }
    }

    for (const item of picked) {
      const leadMinutes = item.isExam || item.isEarly ? prefs.earlyLeadMinutes : prefs.normalLeadMinutes
      const triggerAt = item.startAt - leadMinutes * 60_000
      if (triggerAt <= minTrigger) continue

      const alarmClock = formatClock(triggerAt)
      const weekdayLabel = WEEKDAY_LABELS[weekday] || ''
      const tag = item.isExam ? '考试叫醒' : '课表闹钟'
      const place = item.room ? ` · ${item.room}` : ''
      const title = `${alarmClock} ${tag} · ${item.courseName}`
      const body = `${item.startClock} ${item.isExam ? '开考' : '开课'}${place}（提前 ${leadMinutes} 分钟）`

      results.push({
        key: `wakeup:${dayKey}:${item.startClock}:${item.isExam ? 'exam' : 'cls'}`,
        triggerAt,
        alarmClock,
        dayKey,
        weekday,
        weekdayLabel,
        courseName: item.courseName,
        startClock: item.startClock,
        room: item.room,
        isExam: item.isExam,
        leadMinutes,
        snoozeMinutes: prefs.snoozeMinutes,
        title,
        body
      })
    }
  }

  results.sort((a, b) => a.triggerAt - b.triggerAt)
  return results
}

/** 生成未来 7 天课表自动闹钟可视化预览（包含无课休眠日，让用户一目了然） */
export function buildNext7DaysAlarmPreview(opts: {
  table: CourseTable | null
  currentWeek: number
  exams?: Exam[]
  prefs: CourseAlarmPrefs
  nowMs?: number
}): CourseAlarmDayPreview[] {
  const nowMs = opts.nowMs ?? Date.now()
  const entries = buildCourseAlarmSchedules({
    ...opts,
    nowMs,
    daysAhead: 8,
    ignoreEnabled: true
  })
  const byDay = new Map<string, CourseAlarmEntry[]>()
  for (const e of entries) {
    const arr = byDay.get(e.dayKey) ?? []
    arr.push(e)
    byDay.set(e.dayKey, arr)
  }

  const today = new Date(nowMs)
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const preview: CourseAlarmDayPreview[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(todayMidnight.getTime() + i * DAY_MS)
    const dayKey = formatDayKey(d)
    const weekday = d.getDay() === 0 ? 7 : d.getDay()
    const list = byDay.get(dayKey) ?? []
    preview.push({
      dayKey,
      dateLabel: `${d.getMonth() + 1}/${d.getDate()}`,
      weekdayLabel: WEEKDAY_LABELS[weekday] || '',
      isToday: i === 0,
      isTomorrow: i === 1,
      alarm: list[0] ?? null,
      alarmCount: list.length
    })
  }
  return preview
}
