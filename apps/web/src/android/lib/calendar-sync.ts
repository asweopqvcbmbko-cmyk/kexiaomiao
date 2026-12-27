import { Capacitor, registerPlugin } from '@capacitor/core'
import { buildIcsContent, type CalendarEventInput } from '../../lib/calendar-export'

interface CalendarSyncPluginInterface {
  syncEvents(options: {
    events: Array<{
      title: string
      description: string
      location: string
      startMs: number
      endMs: number
      reminderMinutes: number
    }>
    calendarName?: string
  }): Promise<{ ok: boolean; calendarId?: number; inserted: number }>
  clearCalendar(): Promise<{ ok: boolean; deleted: number }>
  setSystemAlarm(options: {
    hour: number
    minute: number
    message: string
    days?: number[]
    skipUi?: boolean
  }): Promise<{ ok: boolean }>
  shareIcsFile(options: {
    fileName: string
    content: string
  }): Promise<{ ok: boolean; fileName?: string }>
}

const CalendarSync = registerPlugin<CalendarSyncPluginInterface>('CalendarSync')

export function isNativeCalendarSyncSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function syncEventsToSystemCalendar(
  events: CalendarEventInput[],
  calendarName = '科小喵课表与待办'
): Promise<{ ok: boolean; inserted: number; message: string }> {
  if (!events.length) {
    return { ok: false, inserted: 0, message: '当前没有可同步的课表或待办日程' }
  }
  if (!isNativeCalendarSyncSupported()) {
    return { ok: false, inserted: 0, message: '仅 Android 客户端支持直写系统日历，请使用 .ics 导出' }
  }
  const res = await CalendarSync.syncEvents({
    calendarName,
    events: events.map((e) => ({
      title: e.title,
      description: e.description,
      location: e.location,
      startMs: e.startMs,
      endMs: e.endMs,
      reminderMinutes: e.reminderMinutes
    }))
  })
  return {
    ok: Boolean(res?.ok),
    inserted: res?.inserted ?? 0,
    message: `已同步 ${res?.inserted ?? 0} 条日程到系统日历「${calendarName}」`
  }
}

export async function clearSystemCalendar(): Promise<{ ok: boolean; deleted: number; message: string }> {
  if (!isNativeCalendarSyncSupported()) {
    return { ok: false, deleted: 0, message: '仅 Android 客户端支持清理系统日历' }
  }
  const res = await CalendarSync.clearCalendar()
  return {
    ok: Boolean(res?.ok),
    deleted: res?.deleted ?? 0,
    message: res?.deleted ? `已从系统日历清理 ${res.deleted} 条科小喵日程` : '系统日历中暂无科小喵日程'
  }
}

/**
 * 将「周一=1..周日=7」转为 Android Calendar.SUNDAY(1)..SATURDAY(7)
 */
function weekdayToJavaCalendarDay(weekday: number): number {
  return weekday === 7 ? 1 : weekday + 1
}

export async function openSystemAlarmForCourse(opts: {
  courseName: string
  startClock: string // HH:MM
  leadMinutes?: number
  weekday?: number // 1..7
  skipUi?: boolean
}): Promise<{ ok: boolean; message: string }> {
  const [hh, mm] = opts.startClock.split(':').map((x) => Number(x) || 0)
  const lead = opts.leadMinutes ?? 20
  let total = hh * 60 + mm - lead
  if (total < 0) total += 24 * 60
  const hour = Math.floor(total / 60) % 24
  const minute = total % 60
  const label = `${opts.courseName}（${opts.startClock}上课）`

  if (!isNativeCalendarSyncSupported()) {
    return {
      ok: false,
      message: `桌面端暂不支持唤起手机闹钟，建议设定 ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} 的闹钟`
    }
  }
  await CalendarSync.setSystemAlarm({
    hour,
    minute,
    message: label,
    days: opts.weekday ? [weekdayToJavaCalendarDay(opts.weekday)] : undefined,
    skipUi: Boolean(opts.skipUi)
  })
  return {
    ok: true,
    message: `已写入系统闹钟（${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}）`
  }
}

export async function exportEventsAsIcs(
  events: CalendarEventInput[],
  fileName = 'kexiaomiao-schedule.ics'
): Promise<{ ok: boolean; message: string }> {
  if (!events.length) {
    return { ok: false, message: '当前没有可导出的日程' }
  }
  const content = buildIcsContent(events)
  if (isNativeCalendarSyncSupported()) {
    await CalendarSync.shareIcsFile({ fileName, content })
    return { ok: true, message: `已生成 ${events.length} 条日程的 .ics 文件` }
  }
  // Web / Electron 直接下载 .ics
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  return { ok: true, message: `已下载 ${fileName}（共 ${events.length} 条日程）` }
}
