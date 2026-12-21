import { periodTime, sessionsForWeek } from '../adapters.ts'
import type { CourseTable, Exam } from '../types.ts'

export type CalendarTodoInput = {
  id: string
  title: string
  course?: string
  state?: string
  dueAt?: string | null
  leftTime?: string
}

export type CalendarEventInput = {
  uid: string
  title: string
  description: string
  location: string
  startMs: number
  endMs: number
  reminderMinutes: number
}

export type WeekAnchorLike = {
  monday: string // YYYY-MM-DD
  week: number
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function formatIcsUtc(ms: number): string {
  const d = new Date(ms)
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

function parseClockToMs(baseDate: Date, hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map((x) => Number(x) || 0)
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), hh, mm, 0, 0)
  return d.getTime()
}

function parseTodoDueMs(todo: CalendarTodoInput): number {
  if (todo.dueAt) {
    const ms = Date.parse(todo.dueAt)
    if (Number.isFinite(ms)) return ms
  }
  const text = todo.leftTime || ''
  if (!text) return NaN
  const days = /(\d+)\s*天/.exec(text)?.[1]
  const hours = /(\d+)\s*小时/.exec(text)?.[1]
  const mins = /(\d+)\s*分钟/.exec(text)?.[1]
  if (!days && !hours && !mins) return NaN
  const offsetMs =
    (Number(days || 0) * 24 * 60 + Number(hours || 0) * 60 + Number(mins || 0)) * 60 * 1000
  return offsetMs > 0 ? Date.now() + offsetMs : NaN
}

/**
 * 将课表（指定周范围）、考试安排、学习通未完成待办统一展开为日历事件数组。
 */
export function buildCalendarEvents(opts: {
  table: CourseTable | null
  anchor: WeekAnchorLike
  fromWeek?: number
  toWeek?: number
  exams?: Exam[]
  todos?: CalendarTodoInput[]
  reminderMinutes?: number
}): CalendarEventInput[] {
  const events: CalendarEventInput[] = []
  const reminderMinutes = opts.reminderMinutes ?? 15
  const fromWeek = Math.max(1, opts.fromWeek ?? 1)
  const toWeek = Math.min(24, opts.toWeek ?? 20)

  const anchorMonday = new Date(`${opts.anchor.monday}T00:00:00`)
  const validAnchor = !Number.isNaN(anchorMonday.getTime())

  if (opts.table && validAnchor) {
    for (let w = fromWeek; w <= toWeek; w += 1) {
      const weekSessions = sessionsForWeek(opts.table, w)
      for (const s of weekSessions) {
        const dayDate = new Date(anchorMonday)
        dayDate.setDate(anchorMonday.getDate() + (w - opts.anchor.week) * 7 + (s.day - 1))
        const [startClock] = periodTime(s.start, dayDate)
        const [, endClock] = periodTime(s.end, dayDate)
        const startMs = parseClockToMs(dayDate, startClock)
        const endMs = parseClockToMs(dayDate, endClock)
        if (endMs <= startMs) continue
        events.push({
          uid: `course-w${w}-${s.id}@kexiaomiao`,
          title: s.name,
          location: s.room || '',
          description: [
            `第 ${w} 周 · 第 ${s.start}${s.end > s.start ? `-${s.end}` : ''} 节`,
            s.teacher ? `教师/备注：${s.teacher}` : '',
            s.weeks ? `周次：${s.weeks}` : ''
          ]
            .filter(Boolean)
            .join('\n'),
          startMs,
          endMs,
          reminderMinutes
        })
      }
    }
  }

  for (const ex of opts.exams || []) {
    if (!ex.date) continue
    const timeMatch = /(\d{1,2}:\d{2})\s*[-~～至]\s*(\d{1,2}:\d{2})/.exec(ex.time || '')
    const startClock = timeMatch?.[1] || /(\d{1,2}:\d{2})/.exec(ex.time || '')?.[1] || '08:30'
    const endClock = timeMatch?.[2] || ''
    const base = new Date(`${ex.date}T00:00:00`)
    if (Number.isNaN(base.getTime())) continue
    const startMs = parseClockToMs(base, startClock)
    const endMs = endClock ? parseClockToMs(base, endClock) : startMs + 2 * 60 * 60 * 1000
    events.push({
      uid: `exam-${ex.code || ex.name}-${ex.date}@kexiaomiao`,
      title: `【考试】${ex.name}`,
      location: [ex.room, ex.seat ? `${ex.seat}座` : ''].filter(Boolean).join(' '),
      description: [ex.type ? `考试类型：${ex.type}` : '', ex.time ? `时间：${ex.time}` : ''].filter(Boolean).join('\n'),
      startMs,
      endMs: endMs > startMs ? endMs : startMs + 2 * 60 * 60 * 1000,
      reminderMinutes: 60
    })
  }

  for (const todo of opts.todos || []) {
    const dueMs = parseTodoDueMs(todo)
    if (!Number.isFinite(dueMs)) continue
    const startMs = dueMs - 30 * 60 * 1000
    events.push({
      uid: `todo-${todo.id}@kexiaomiao`,
      title: `【截止】${todo.title}`,
      location: todo.course || '学习通',
      description: `课程：${todo.course || '未知'}\n状态：${todo.state || '待提交'}`,
      startMs,
      endMs: dueMs,
      reminderMinutes: 60
    })
  }

  return events.sort((a, b) => a.startMs - b.startMs)
}

/**
 * 生成标准 RFC 5545 `.ics` 日历文本（支持 iOS / Android / Windows / macOS 日历导入）。
 */
export function buildIcsContent(events: CalendarEventInput[], calendarName = '科小喵课表与待办'): string {
  const dtstamp = formatIcsUtc(Date.now())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KeXiaoMiao//HAUST Campus Assistant//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Shanghai'
  ]

  for (const ev of events) {
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${escapeIcsText(ev.uid)}`)
    lines.push(`DTSTAMP:${dtstamp}`)
    lines.push(`DTSTART:${formatIcsUtc(ev.startMs)}`)
    lines.push(`DTEND:${formatIcsUtc(ev.endMs)}`)
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`)
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`)
    if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`)
    if (ev.reminderMinutes >= 0) {
      lines.push('BEGIN:VALARM')
      lines.push('ACTION:DISPLAY')
      lines.push(`DESCRIPTION:${escapeIcsText(ev.title)}`)
      lines.push(`TRIGGER:-PT${Math.max(0, Math.round(ev.reminderMinutes))}M`)
      lines.push('END:VALARM')
    }
    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
