import { Capacitor, registerPlugin } from '@capacitor/core'
import { periodTime, sessionsForWeek } from '../../adapters.ts'
import { parseLeftTimeMinutes } from './chaoxing.ts'
import { matchResourcesForCourse } from '../../lib/exam-resource-match.ts'
import { buildDdlStrongAlertSchedules, type DdlRescuePrefs } from '../../lib/chaoxing-ddl.ts'
import { buildCourseAlarmSchedules, readCourseAlarmPrefs, type CourseAlarmPrefs } from '../../lib/course-alarm.ts'
import { buildParcelDismissalSchedules, type ParcelItem, type ParcelPrefs, type ResolvedDormLocation } from '../../lib/parcels.ts'
import type { MapCampusId } from '../../campus-map.ts'
import type { ResourceItem } from '../../lib/hekehui.ts'
import type { ChaoxingDashboard, CourseTable, Exam } from '../../types.ts'
import type { AirconElectricityResult } from '../../types/aircon-electricity.ts'
import type { DormElectricityResult } from '../../types/dorm-electricity.ts'

export type NativePushChannel = 'haust_course' | 'haust_exam' | 'haust_power' | 'haust_digest' | 'haust_parcel' | 'haust_ddl' | 'haust_wakeup_alarm'
export type NativePushRoute = 'home' | 'schedule' | 'exam' | 'dashboard' | 'resources' | 'notices' | 'chargers' | 'parcels' | 'ddl-alert'
export type LiveChipMode = 'countdown' | 'room' | 'course'

export interface NativePushScheduleItem {
  id: number
  triggerAt: number
  channel: NativePushChannel
  title: string
  body: string
  route: NativePushRoute
  ongoing?: boolean
  snoozeMinutes?: number
}

export interface LiveCourseSessionItem {
  name: string
  room: string
  timeText: string
  remindAt: number
  startAt: number
  endAt: number
  muteKey: string
  segments?: Array<{ startAt: number; endAt: number }>
}

export interface NativePushPrefs {
  enabled: boolean
  course: boolean
  courseLeadMinutes: number
  liveCourse: boolean
  liveChipMode: LiveChipMode
  autoDnd: boolean
  autoMuteMedia: boolean
  soundMode: 'silent' | 'vibrate'
  quietLeadMinutes: number
  quietDelayRestoreMinutes: number
  showLiveActions: boolean
  duringClassLive: boolean
  breakLive: boolean
  bedtime: boolean
  bedtimeTime: string
  exam: boolean
  chaoxing: boolean
  power: boolean
  powerThresholdKwh: number
  digest: boolean
  digestTime: string
  noticeDigest: boolean
  noticeDigestTime: string
}

export interface NativePushStatus {
  supported: boolean
  notificationsEnabled: boolean
  permissionGranted: boolean
  exactAlarmAllowed: boolean
  canDrawOverlays?: boolean
  canUseFullScreenIntent?: boolean
  liveUpdatesAllowed: boolean
  dndAccessGranted: boolean
  ignoringBatteryOptimizations: boolean
  hideFromRecents?: boolean
  liveSessionCount: number
  scheduledCount: number
  sdkInt: number
  isXiaomiDevice?: boolean
  manufacturer?: string
}

export interface NativePushSyncInput {
  table: CourseTable | null
  currentWeek: number
  exams: Exam[]
  chaoxingDash: ChaoxingDashboard | null
  dormElectricity: DormElectricityResult | null
  airconElectricity: AirconElectricityResult | null
  notices?: Array<{ source: string; sourceName: string; id: string; title: string; date: string }>
  subscribedColleges?: Array<{ id: string; shortName: string; listUrl: string }>
  hekehuiResources?: ResourceItem[]
  ddlAlertPrefs?: DdlRescuePrefs
  chaoxingIgnoredCourses?: string[]
  chaoxingManualDone?: Record<string, number>
  courseAlarmPrefs?: CourseAlarmPrefs
  parcels?: ParcelItem[]
  parcelPrefs?: ParcelPrefs
  campusId?: MapCampusId
  dormOrigin?: ResolvedDormLocation
}

type NativePushPluginContract = {
  getStatus(): Promise<NativePushStatus>
  requestPermission(): Promise<NativePushStatus>
  openNotificationSettings(opts?: { promoted?: boolean }): Promise<{ opened: boolean }>
  openExactAlarmSettings(): Promise<{ opened: boolean }>
  openOverlaySettings?(): Promise<{ opened: boolean }>
  openFullScreenIntentSettings?(): Promise<{ opened: boolean }>
  scheduleDdlPopupTest?(opts?: { delaySeconds?: number; title?: string; body?: string }): Promise<{ scheduled: boolean; exact?: boolean; triggerAt?: number; canDrawOverlays?: boolean }>
  openDndSettings(): Promise<{ opened: boolean }>
  openBatterySettings(): Promise<{ opened: boolean }>
  setHideFromRecents(opts: { enabled: boolean }): Promise<{ enabled: boolean }>
  sendLivePreview(): Promise<{ started: boolean }>
  sendNoticeDigestTest(): Promise<{ sent: boolean; count: number }>
  scheduleDelayedTest(opts?: { delaySeconds?: number }): Promise<{ scheduled: boolean; exact: boolean; triggerAt?: number }>
  scheduleWakeupAlarmTest?(opts?: {
    delaySeconds?: number
    title?: string
    body?: string
    snoozeMinutes?: number
  }): Promise<{ scheduled: boolean; exact?: boolean; triggerAt?: number }>
  syncSchedules(opts: {
    items: NativePushScheduleItem[]
    liveSessions: LiveCourseSessionItem[]
    liveConfig: {
      enabled: boolean
      chipMode: LiveChipMode
      autoDnd: boolean
      autoMuteMedia: boolean
      soundMode: NativePushPrefs['soundMode']
      quietLeadMinutes: number
      quietDelayRestoreMinutes: number
      showActions: boolean
      duringClass: boolean
      breakStatus: boolean
    }
    bedtimeConfig: { enabled: boolean; time: string }
    noticeDigestConfig: { enabled: boolean; time: string }
    noticeDigestColleges: Array<{ id: string; shortName: string; listUrl: string }>
    noticeDigestFallback: Array<{ key: string; sourceName: string; title: string; date: string }>
  }): Promise<{ scheduled: number; exact: boolean; liveCount?: number }>
  notifyNow(opts: {
    id: number
    channel: NativePushChannel
    title: string
    body: string
    route: NativePushRoute
  }): Promise<{ sent: boolean }>
  cancelAll(opts?: { clearDelivered?: boolean }): Promise<{ ok: boolean }>
  consumePendingRoute(): Promise<{ route: string }>
  addListener?(eventName: 'pushRoute', cb: (data: { route?: string }) => void): Promise<{ remove: () => Promise<void> }>
}

const NativePush = registerPlugin<NativePushPluginContract>('NativePush')

export const NATIVE_PUSH_PREFS_KEY = 'haust.settings.native-push.v1'
const POWER_ALERT_STATE_KEY = 'haust.native-push.power-alert.v1'
const POWER_ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000

export const DEFAULT_NATIVE_PUSH_PREFS: NativePushPrefs = {
  enabled: false,
  course: true,
  courseLeadMinutes: 15,
  liveCourse: true,
  liveChipMode: 'countdown',
  autoDnd: false,
  autoMuteMedia: false,
  soundMode: 'silent',
  quietLeadMinutes: 0,
  quietDelayRestoreMinutes: 0,
  showLiveActions: true,
  duringClassLive: true,
  breakLive: true,
  bedtime: false,
  bedtimeTime: '22:00',
  exam: true,
  chaoxing: true,
  power: true,
  powerThresholdKwh: 10,
  digest: true,
  digestTime: '07:30',
  noticeDigest: false,
  noticeDigestTime: '12:00'
}

export function isAndroidNativePushSupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

export function readNativePushPrefs(): NativePushPrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_NATIVE_PUSH_PREFS }
    const raw = localStorage.getItem(NATIVE_PUSH_PREFS_KEY)
    if (!raw) return { ...DEFAULT_NATIVE_PUSH_PREFS }
    const parsed = JSON.parse(raw) as Partial<NativePushPrefs>
    const lead = Number(parsed.courseLeadMinutes)
    const threshold = Number(parsed.powerThresholdKwh)
    const digestTime = typeof parsed.digestTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.digestTime)
      ? parsed.digestTime
      : DEFAULT_NATIVE_PUSH_PREFS.digestTime
    const noticeDigestTime = typeof parsed.noticeDigestTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.noticeDigestTime)
      ? parsed.noticeDigestTime
      : DEFAULT_NATIVE_PUSH_PREFS.noticeDigestTime
    const liveChipMode: LiveChipMode =
      parsed.liveChipMode === 'room' || parsed.liveChipMode === 'course' ? parsed.liveChipMode : 'countdown'
    return {
      enabled: Boolean(parsed.enabled),
      course: parsed.course !== false,
      courseLeadMinutes: Number.isFinite(lead) && lead >= 5 && lead <= 60 ? Math.round(lead) : DEFAULT_NATIVE_PUSH_PREFS.courseLeadMinutes,
      liveCourse: parsed.liveCourse !== false,
      liveChipMode,
      autoDnd: Boolean(parsed.autoDnd),
      autoMuteMedia: parsed.autoMuteMedia === true,
      soundMode: parsed.soundMode === 'vibrate' ? 'vibrate' : 'silent',
      quietLeadMinutes: quietMinutes(parsed.quietLeadMinutes),
      quietDelayRestoreMinutes: quietMinutes(parsed.quietDelayRestoreMinutes),
      showLiveActions: parsed.showLiveActions !== false,
      duringClassLive: parsed.duringClassLive !== false,
      breakLive: parsed.breakLive !== false,
      bedtime: parsed.bedtime === true,
      bedtimeTime: typeof parsed.bedtimeTime === 'string' && parseHm(parsed.bedtimeTime)
        ? parsed.bedtimeTime
        : DEFAULT_NATIVE_PUSH_PREFS.bedtimeTime,
      exam: parsed.exam !== false,
      chaoxing: parsed.chaoxing !== false,
      power: parsed.power !== false,
      powerThresholdKwh: Number.isFinite(threshold) && threshold >= 1 && threshold <= 100 ? Math.round(threshold) : DEFAULT_NATIVE_PUSH_PREFS.powerThresholdKwh,
      digest: parsed.digest !== false,
      digestTime,
      noticeDigest: parsed.noticeDigest === true,
      noticeDigestTime
    }
  } catch {
    return { ...DEFAULT_NATIVE_PUSH_PREFS }
  }
}

export function writeNativePushPrefs(next: NativePushPrefs): NativePushPrefs {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NATIVE_PUSH_PREFS_KEY, JSON.stringify(next))
    }
  } catch {}
  return next
}

/** 稳定 31 位正整数哈希，避免冲突且不溢出 Android PendingIntent requestCode */
export function stablePushId(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const positive = (h >>> 0) % 2_000_000_000
  return positive > 0 ? positive : 1
}

function parseHm(hm: string): [number, number] | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return [h, min]
}

function quietMinutes(value: unknown): number {
  return value === 5 || value === 10 ? value : 0
}

function parseExamTimestamp(ex: Exam): number | null {
  const dateMatch = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(String(ex.date || '') + ' ' + String(ex.time || ''))
  if (!dateMatch) return null
  const y = Number(dateMatch[1])
  const mo = Number(dateMatch[2])
  const d = Number(dateMatch[3])
  const timeMatch = /(\d{1,2})[:：](\d{2})/.exec(String(ex.time || ''))
  const hh = timeMatch ? Number(timeMatch[1]) : 9
  const mm = timeMatch ? Number(timeMatch[2]) : 0
  const dt = new Date(y, mo - 1, d, hh, mm, 0, 0)
  const ts = dt.getTime()
  return Number.isFinite(ts) ? ts : null
}

function parseFlexibleDateTime(raw?: string, fallbackLeft?: string, baseMs = Date.now()): number | null {
  const text = String(raw || '').trim()
  if (text) {
    const full = /(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})[日\sT]+(\d{1,2})[:：](\d{2})/.exec(text)
    if (full) {
      const dt = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5]), 0, 0)
      if (!Number.isNaN(dt.getTime())) return dt.getTime()
    }
    const short = /(\d{1,2})[-/.月](\d{1,2})[日\s]+(\d{1,2})[:：](\d{2})/.exec(text)
    if (short) {
      const base = new Date(baseMs)
      const dt = new Date(base.getFullYear(), Number(short[1]) - 1, Number(short[2]), Number(short[3]), Number(short[4]), 0, 0)
      if (!Number.isNaN(dt.getTime())) return dt.getTime()
    }
    const iso = Date.parse(text.replace(/-/g, '/'))
    if (Number.isFinite(iso)) return iso
  }
  const mins = parseLeftTimeMinutes(fallbackLeft || '')
  if (mins != null && mins > 0) {
    return baseMs + mins * 60_000
  }
  return null
}

function weekday1To7(date: Date): number {
  const d = date.getDay()
  return d === 0 ? 7 : d
}

function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatShortTime(ts: number): string {
  const dt = new Date(ts)
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
}

/**
 * 纯函数：根据当前课表、考试、学习通数据与用户偏好，计算未来所有待触发的本地通知排程。
 */
export function buildNativePushSchedules(
  input: Omit<NativePushSyncInput, 'dormElectricity' | 'airconElectricity'>,
  prefs: NativePushPrefs,
  nowMs: number
): NativePushScheduleItem[] {
  const ddlEnabled = Boolean(input.ddlAlertPrefs?.strongAlert3h && input.chaoxingDash?.loggedIn)
  const parcelEnabled = Boolean(input.parcelPrefs?.autoAfterClassNotify && input.parcels?.length)
  const alarmPrefsEarly = input.courseAlarmPrefs ?? readCourseAlarmPrefs()
  const alarmEnabled = Boolean(alarmPrefsEarly.enabled && (input.table?.courses?.length || (alarmPrefsEarly.includeExams && input.exams?.length)))
  if (!prefs.enabled && !ddlEnabled && !parcelEnabled && !alarmEnabled) return []
  const items: NativePushScheduleItem[] = []
  const minTrigger = nowMs + 15_000
  const nowDate = new Date(nowMs)
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 0, 0, 0, 0)
  const todayWeekday = weekday1To7(todayStart)
  const mondayStartMs = todayStart.getTime() - (todayWeekday - 1) * 86_400_000

  const upcomingExams = (prefs.enabled ? (input.exams || []) : [])
    .map((ex) => ({ ex, ts: parseExamTimestamp(ex) }))
    .filter((row): row is { ex: Exam; ts: number } => row.ts != null && row.ts > nowMs)
    .sort((a, b) => a.ts - b.ts)

  // 1. 未来 7 天上课提醒 & 每日早报
  const digestHm = parseHm(prefs.digestTime) || [7, 30]
  if (input.table?.courses?.length || prefs.digest) {
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const dayDate = new Date(todayStart.getTime() + dayOffset * 86_400_000)
      const dayKey = formatDateKey(dayDate)
      const weekday = weekday1To7(dayDate)
      const weekDelta = Math.floor((dayDate.getTime() - mondayStartMs) / (7 * 86_400_000))
      const weekNum = Math.max(1, (input.currentWeek || 1) + weekDelta)
      const daySessions = input.table?.courses?.length
        ? sessionsForWeek(input.table, weekNum)
            .filter((s) => s.day === weekday)
            .sort((a, b) => a.start - b.start)
        : []

      // 开启全程实况胶囊时，上课提醒由 LiveCourseController 统一管理，避免和普通提醒重复弹出
      if (prefs.course && !prefs.liveCourse && daySessions.length) {
        const seenSlot = new Set<string>()
        for (const sess of daySessions) {
          const slotKey = `${dayKey}:${sess.start}:${sess.name}`
          if (seenSlot.has(slotKey)) continue
          seenSlot.add(slotKey)
          const [startStr] = periodTime(sess.start, dayDate)
          const hm = parseHm(startStr)
          if (!hm) continue
          const classStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), hm[0], hm[1], 0, 0).getTime()
          const triggerAt = classStart - prefs.courseLeadMinutes * 60_000
          if (triggerAt <= minTrigger) continue
          const roomLabel = sess.room ? ` · ${sess.room}` : ''
          items.push({
            id: stablePushId(`course:${dayKey}:${sess.start}:${sess.name}`),
            triggerAt,
            channel: 'haust_course',
            title: `即将上课 · ${sess.name}`,
            body: `${startStr} 开课（第 ${sess.start}-${sess.end} 节）${roomLabel}`,
            route: 'schedule'
          })
        }
      }

      if (prefs.digest) {
        const digestAt = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          digestHm[0],
          digestHm[1],
          0,
          0
        ).getTime()
        if (digestAt > minTrigger) {
          const parts: string[] = []
          if (daySessions.length) {
            const first = daySessions[0]
            const [firstStart] = periodTime(first.start, dayDate)
            parts.push(`今日 ${daySessions.length} 节课，首节 ${firstStart} ${first.name}${first.room ? `（${first.room}）` : ''}`)
          } else if (input.table?.courses?.length) {
            parts.push('今日无课，可自由安排自习或休息')
          }
          const nearExam = upcomingExams.find((row) => row.ts - digestAt <= 7 * 86_400_000 && row.ts > digestAt)
          if (nearExam) {
            const days = Math.max(0, Math.ceil((nearExam.ts - digestAt) / 86_400_000))
            parts.push(days <= 0 ? `今日考试：${nearExam.ex.name}` : `近期考试：${nearExam.ex.name}（${days} 天后）`)
          }
          if (parts.length) {
            items.push({
              id: stablePushId(`digest:${dayKey}`),
              triggerAt: digestAt,
              channel: 'haust_digest',
              title: `科小喵早报 · 第 ${weekNum} 周`,
              body: parts.join('；'),
              route: 'schedule'
            })
          }
        }
      }
    }
  }

  // 2. 考试倒计时（未来 30 天：教务考试 + 学习通考试）
  if (prefs.exam) {
    const horizon = nowMs + 30 * 86_400_000
    for (const { ex, ts } of upcomingExams) {
      if (ts > horizon) continue
      const place = [ex.room, ex.seat ? `${ex.seat}座` : ''].filter(Boolean).join(' ')
      const milestones: Array<{ leadMs: number; tag: string; label: string }> = [
        { leadMs: 24 * 3600_000, tag: '24h', label: '明天即将开考' },
        { leadMs: 60 * 60_000, tag: '1h', label: '1 小时后开考' }
      ]
      for (const m of milestones) {
        const triggerAt = ts - m.leadMs
        if (triggerAt <= minTrigger) continue
        items.push({
          id: stablePushId(`exam:${ex.name}:${ex.date}:${m.tag}`),
          triggerAt,
          channel: 'haust_exam',
          title: `考试提醒 · ${ex.name}`,
          body: `${m.label}（${ex.date} ${ex.time || formatShortTime(ts)}）${place ? ` · ${place}` : ''}`,
          route: 'exam'
        })
      }

      // 2b. 考前 7 天 / 3 天（09:00）本地复习资料匹配提醒，点击直达学习页
      if (input.hekehuiResources?.length) {
        const matched = matchResourcesForCourse(
          { courseName: ex.name, courseCode: ex.code },
          input.hekehuiResources
        )
        if (matched.length > 0) {
          const examDay = new Date(ts)
          const topTitle = matched[0].resource.title
          for (const leadDays of [7, 3] as const) {
            const remindDay = new Date(
              examDay.getFullYear(),
              examDay.getMonth(),
              examDay.getDate() - leadDays,
              9,
              0,
              0,
              0
            ).getTime()
            if (remindDay <= minTrigger || remindDay >= ts) continue
            items.push({
              id: stablePushId(`exam-study:${ex.name}:${ex.date}:${leadDays}d`),
              triggerAt: remindDay,
              channel: 'haust_exam',
              title: `考前复习资料 · ${ex.name}`,
              body: `距考试还有 ${leadDays} 天，已为你本地匹配 ${matched.length} 份复习资料（《${topTitle}》${matched.length > 1 ? '等' : ''}），点击直达复习`,
              route: 'resources'
            })
          }
        }
      }
    }

    const cxFetchedAt = input.chaoxingDash?.fetchedAt ? Date.parse(input.chaoxingDash.fetchedAt) || nowMs : nowMs
    for (const ex of input.chaoxingDash?.exams || []) {
      if (ex.finished || ex.expired) continue
      const ts = parseFlexibleDateTime('', ex.timeLeft, cxFetchedAt)
      if (!ts || ts <= nowMs || ts > horizon) continue
      const milestones = [
        { leadMs: 24 * 3600_000, tag: '24h', label: '距离学习通考试截止还有 24 小时' },
        { leadMs: 2 * 3600_000, tag: '2h', label: '距离学习通考试截止还有 2 小时' }
      ]
      for (const m of milestones) {
        const triggerAt = ts - m.leadMs
        if (triggerAt <= minTrigger) continue
        items.push({
          id: stablePushId(`cx-exam:${ex.courseId}:${ex.examId || ex.title}:${m.tag}`),
          triggerAt,
          channel: 'haust_exam',
          title: `学习通考试 · ${ex.title}`,
          body: `${ex.course ? `${ex.course} · ` : ''}${m.label}`,
          route: 'dashboard'
        })
      }
    }
  }

  // 3. 学习通作业截止提醒（未来 14 天）
  if (prefs.chaoxing && input.chaoxingDash?.loggedIn) {
    const horizon = nowMs + 14 * 86_400_000
    const cxFetchedAt = input.chaoxingDash.fetchedAt ? Date.parse(input.chaoxingDash.fetchedAt) || nowMs : nowMs
    for (const work of input.chaoxingDash.works || []) {
      if (!work.uncommitted || work.expired) continue
      const ts = parseFlexibleDateTime('', work.leftTime, cxFetchedAt)
      if (!ts || ts <= nowMs || ts > horizon) continue
      const milestones = [
        { leadMs: 24 * 3600_000, tag: '24h', label: '还有 24 小时截止，记得及时提交' },
        { leadMs: 2 * 3600_000, tag: '2h', label: '还有 2 小时截止，请尽快完成提交' }
      ]
      for (const m of milestones) {
        const triggerAt = ts - m.leadMs
        if (triggerAt <= minTrigger) continue
        items.push({
          id: stablePushId(`cx-work:${work.courseId}:${work.workId || work.title}:${m.tag}`),
          triggerAt,
          channel: 'haust_exam',
          title: `作业即将截止 · ${work.title}`,
          body: `${work.course ? `${work.course} · ` : ''}${m.label}`,
          route: 'dashboard'
        })
      }
    }
  }

  // 4. 学习通截止前 3h / 1h 手机级原生强提醒弹窗（haust_ddl_v2）
  if (input.chaoxingDash?.loggedIn && input.ddlAlertPrefs?.strongAlert3h) {
    const ddlAlerts = buildDdlStrongAlertSchedules({
      dashboard: input.chaoxingDash,
      ignoredCourses: input.chaoxingIgnoredCourses,
      manualDone: input.chaoxingManualDone,
      prefs: input.ddlAlertPrefs,
      nowMs
    })
    for (const a of ddlAlerts) {
      items.push({
        id: stablePushId(a.key),
        triggerAt: a.triggerAt,
        channel: 'haust_ddl',
        title: a.title,
        body: a.body,
        route: 'ddl-alert',
        ongoing: true
      })
    }
  }

  // 5. 每日课表自动真响铃闹钟（独立于常规通知总开关：按未来 14 天单双周课表与考表自动排程）
  const alarmPrefs = input.courseAlarmPrefs ?? readCourseAlarmPrefs()
  if (alarmPrefs.enabled && (input.table?.courses?.length || (alarmPrefs.includeExams && input.exams?.length))) {
    const alarmSchedules = buildCourseAlarmSchedules({
      table: input.table,
      currentWeek: input.currentWeek,
      exams: input.exams,
      prefs: alarmPrefs,
      nowMs,
      daysAhead: 14
    })
    for (const a of alarmSchedules) {
      items.push({
        id: stablePushId(a.key),
        triggerAt: a.triggerAt,
        channel: 'haust_wakeup_alarm',
        title: a.title,
        body: a.body,
        route: 'schedule',
        snoozeMinutes: a.snoozeMinutes
      })
    }
  }

  // 5. 下课前 3 分钟顺路取件常驻置顶提醒（haust_parcel）
  if (input.parcelPrefs?.autoAfterClassNotify && input.parcels?.length && input.table && input.dormOrigin) {
    const parcelAlerts = buildParcelDismissalSchedules({
      table: input.table,
      currentWeek: input.currentWeek,
      parcels: input.parcels,
      prefs: input.parcelPrefs,
      campusId: input.campusId ?? 'kaiyuan',
      dormOrigin: input.dormOrigin,
      nowMs
    })
    for (const p of parcelAlerts) {
      items.push({
        id: stablePushId(p.key),
        triggerAt: p.triggerAt,
        channel: 'haust_parcel',
        title: p.title,
        body: p.body,
        route: 'parcels',
        ongoing: p.ongoing
      })
    }
  }

  items.sort((a, b) => a.triggerAt - b.triggerAt)
  return items.slice(0, 120)
}

/**
 * 纯函数：生成未来 7 天的课程实况会话列表（供 Android LiveCourseController 驱动课前倒计时 → 上课中进度条 → 自动勿扰）。
 */
export function buildLiveCourseSessions(
  input: Pick<NativePushSyncInput, 'table' | 'currentWeek'>,
  prefs: NativePushPrefs,
  nowMs: number
): LiveCourseSessionItem[] {
  const quietEnabled = prefs.autoDnd || prefs.autoMuteMedia
  if (!prefs.enabled || !(prefs.course && prefs.liveCourse || quietEnabled || prefs.bedtime)) return []
  if (!input.table) return []
  const nowDate = new Date(nowMs)
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 0, 0, 0, 0)
  const todayWeekday = weekday1To7(todayStart)
  const out: LiveCourseSessionItem[] = []
  const restoreDelayMs = quietEnabled ? quietMinutes(prefs.quietDelayRestoreMinutes) * 60_000 : 0

  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const dayDate = new Date(todayStart)
    dayDate.setDate(dayDate.getDate() + dayOffset)
    const dayKey = formatDateKey(dayDate)
    const weekday = weekday1To7(dayDate)
    const weekDelta = Math.floor((todayWeekday - 1 + dayOffset) / 7)
    const weekNum = Math.max(1, (input.currentWeek || 1) + weekDelta)
    const daySessions = sessionsForWeek(input.table, weekNum)
      .filter((s) => s.day === weekday)
      .sort((a, b) => a.start - b.start)
    const seen = new Set<string>()
    let previousCourse = ''
    let current: (LiveCourseSessionItem & { segments: NonNullable<LiveCourseSessionItem['segments']> }) | undefined
    for (const sess of daySessions) {
      const slotKey = `${dayKey}:${sess.start}:${sess.name}`
      if (seen.has(slotKey)) continue
      seen.add(slotKey)
      const course = JSON.stringify([sess.kind, sess.no, sess.name])
      for (let period = sess.start; period <= sess.end; period++) {
        const [startStr, endStr] = periodTime(period, dayDate)
        const startHm = parseHm(startStr)
        const endHm = parseHm(endStr)
        if (!startHm || !endHm) continue
        const start = new Date(dayDate)
        const end = new Date(dayDate)
        const startAt = start.setHours(startHm[0], startHm[1], 0, 0)
        const endAt = end.setHours(endHm[0], endHm[1], 0, 0)
        if (endAt <= startAt) continue
        const segment = { startAt, endAt }
        const gap = current ? startAt - current.endAt : -1
        if (current && previousCourse === course && gap >= 0 && gap <= 30 * 60_000) {
          current.segments.push(segment)
          current.endAt = endAt
          current.timeText = `${formatShortTime(current.startAt)}-${endStr}`
          current.room ||= sess.room || ''
        } else {
          current = {
            name: sess.name,
            room: sess.room || '',
            timeText: `${startStr}-${endStr}`,
            remindAt: startAt - prefs.courseLeadMinutes * 60_000,
            startAt,
            endAt,
            muteKey: `${dayKey}:${period}:${sess.name}`,
            segments: [segment]
          }
          out.push(current)
        }
        previousCourse = course
      }
    }
  }
  out.sort((a, b) => a.startAt - b.startAt)
  return out.filter((s) => s.endAt + restoreDelayMs > nowMs).slice(0, 60)
}

function readPowerAlertMap(): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(POWER_ALERT_STATE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writePowerAlertMap(map: Record<string, number>) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(POWER_ALERT_STATE_KEY, JSON.stringify(map))
    }
  } catch {}
}

/**
 * 检查宿舍/空调电费是否跌破阈值，满足条件且不在 24 小时冷却期时立即弹出原生低电量预警。
 */
export async function checkAndNotifyLowPower(
  input: Pick<NativePushSyncInput, 'dormElectricity' | 'airconElectricity'>,
  prefs: NativePushPrefs,
  nowMs: number = Date.now(),
  notifyFn?: (opts: { id: number; channel: NativePushChannel; title: string; body: string; route: NativePushRoute }) => Promise<unknown>
): Promise<number> {
  if (!prefs.enabled || !prefs.power) return 0
  const alerts = readPowerAlertMap()
  let changed = false
  let sentCount = 0

  const candidates: Array<{ key: string; label: string; roomName: string; remainingKwh: number }> = []
  if (input.dormElectricity?.status === 'ok' && input.dormElectricity.reading) {
    const r = input.dormElectricity.reading
    candidates.push({
      key: `dorm:${r.room.areaId}:${r.room.buildId}:${r.room.roomId}`,
      label: '宿舍照明电费',
      roomName: r.room.displayName || `${r.room.buildName} ${r.room.roomName}`,
      remainingKwh: r.remainingKwh
    })
  }
  if (input.airconElectricity?.status === 'ok' && input.airconElectricity.reading && typeof input.airconElectricity.reading.remainingKwh === 'number') {
    const r = input.airconElectricity.reading
    const kwh = r.remainingKwh
    if (kwh !== null) {
      candidates.push({
        key: `aircon:${r.room.roomVerify || r.room.roomName}`,
        label: '宿舍空调电费',
        roomName: `${r.room.buildName} ${r.room.roomName}`.trim(),
        remainingKwh: kwh
      })
    }
  }

  for (const c of candidates) {
    if (c.remainingKwh >= prefs.powerThresholdKwh) {
      if (c.key in alerts) {
        delete alerts[c.key]
        changed = true
      }
      continue
    }
    const lastSent = Number(alerts[c.key]) || 0
    if (nowMs - lastSent < POWER_ALERT_COOLDOWN_MS) continue
    const payload = {
      id: stablePushId(`power:${c.key}`),
      channel: 'haust_power' as const,
      title: `低电量预警 · ${c.label}`,
      body: `${c.roomName} 当前剩余 ${c.remainingKwh.toFixed(1)} 度，已低于 ${prefs.powerThresholdKwh} 度预警线，请及时充值`,
      route: 'home' as const
    }
    try {
      if (notifyFn) {
        await notifyFn(payload)
      } else if (isAndroidNativePushSupported()) {
        await NativePush.notifyNow(payload)
      } else {
        continue
      }
      alerts[c.key] = nowMs
      changed = true
      sentCount += 1
    } catch {}
  }

  if (changed) writePowerAlertMap(alerts)
  return sentCount
}

export async function getNativePushStatus(): Promise<NativePushStatus> {
  if (!isAndroidNativePushSupported()) {
    return {
      supported: false,
      notificationsEnabled: false,
      permissionGranted: false,
      exactAlarmAllowed: false,
      liveUpdatesAllowed: false,
      dndAccessGranted: false,
      ignoringBatteryOptimizations: false,
      liveSessionCount: 0,
      scheduledCount: 0,
      sdkInt: 0
    }
  }
  try {
    return await NativePush.getStatus()
  } catch {
    return {
      supported: false,
      notificationsEnabled: false,
      permissionGranted: false,
      exactAlarmAllowed: false,
      liveUpdatesAllowed: false,
      dndAccessGranted: false,
      ignoringBatteryOptimizations: false,
      liveSessionCount: 0,
      scheduledCount: 0,
      sdkInt: 0
    }
  }
}

export async function requestNativePushPermission(): Promise<NativePushStatus> {
  if (!isAndroidNativePushSupported()) return getNativePushStatus()
  return NativePush.requestPermission()
}

export async function openNativeNotificationSettings(promoted = false): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.openNotificationSettings({ promoted })).opened)
  } catch {
    return false
  }
}

export async function openNativeExactAlarmSettings(): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.openExactAlarmSettings()).opened)
  } catch {
    return false
  }
}

export async function openNativeOverlaySettings(): Promise<boolean> {
  if (!isAndroidNativePushSupported() || !NativePush.openOverlaySettings) return false
  try {
    return Boolean((await NativePush.openOverlaySettings()).opened)
  } catch {
    return false
  }
}

export async function openNativeFullScreenIntentSettings(): Promise<boolean> {
  if (!isAndroidNativePushSupported() || !NativePush.openFullScreenIntentSettings) return false
  try {
    return Boolean((await NativePush.openFullScreenIntentSettings()).opened)
  } catch {
    return false
  }
}

export async function scheduleNativeDdlPopupTest(opts?: {
  delaySeconds?: number
  title?: string
  body?: string
}): Promise<{ scheduled: boolean; exact: boolean; triggerAt?: number }> {
  if (!isAndroidNativePushSupported() || !NativePush.scheduleDdlPopupTest) {
    return { scheduled: false, exact: false }
  }
  try {
    const res = await NativePush.scheduleDdlPopupTest(opts)
    return { scheduled: Boolean(res?.scheduled), exact: Boolean(res?.exact), triggerAt: res?.triggerAt }
  } catch {
    return { scheduled: false, exact: false }
  }
}

export async function openNativeDndSettings(): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.openDndSettings()).opened)
  } catch {
    return false
  }
}

export async function openNativeBatterySettings(): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.openBatterySettings()).opened)
  } catch {
    return false
  }
}

export async function setNativeHideFromRecents(enabled: boolean): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.setHideFromRecents({ enabled })).enabled)
  } catch {
    return false
  }
}

export async function sendNativeLivePreview(): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    return Boolean((await NativePush.sendLivePreview()).started)
  } catch {
    return false
  }
}

export async function sendNativeNoticeDigestTest(): Promise<{ sent: boolean; count: number }> {
  if (!isAndroidNativePushSupported()) return { sent: false, count: 0 }
  try {
    return await NativePush.sendNoticeDigestTest()
  } catch {
    return { sent: false, count: 0 }
  }
}

export async function scheduleNativeDelayedTest(
  delaySeconds = 10
): Promise<{ scheduled: boolean; exact: boolean; triggerAt?: number }> {
  if (!isAndroidNativePushSupported()) return { scheduled: false, exact: false }
  try {
    return await NativePush.scheduleDelayedTest({ delaySeconds })
  } catch {
    return { scheduled: false, exact: false }
  }
}

export async function sendNativePushTest(): Promise<boolean> {
  if (!isAndroidNativePushSupported()) return false
  try {
    const res = await NativePush.notifyNow({
      id: stablePushId('test:notification'),
      channel: 'haust_course',
      title: '科小喵原生推送测试成功',
      body: '通知渠道工作正常！上课提醒、考试倒计时、作业截止与低电量预警将准时送达。',
      route: 'schedule'
    })
    return Boolean(res.sent)
  } catch {
    return false
  }
}

function readLocalCachedResourcesForPush(): ResourceItem[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem('hekehui:catalog:data:v1')
    if (!raw) return []
    const parsed = JSON.parse(raw) as { resources?: ResourceItem[] }
    return Array.isArray(parsed?.resources) ? parsed.resources : []
  } catch {
    return []
  }
}

export async function syncNativePushSchedules(
  input: NativePushSyncInput,
  prefs: NativePushPrefs = readNativePushPrefs()
): Promise<{ scheduled: number; exact: boolean; nextItem: NativePushScheduleItem | null }> {
  const now = Date.now()
  const enrichedInput: NativePushSyncInput = input.hekehuiResources
    ? input
    : { ...input, hekehuiResources: readLocalCachedResourcesForPush() }
  const items = buildNativePushSchedules(enrichedInput, prefs, now)
  const liveSessions = buildLiveCourseSessions(input, prefs, now)
  const nextSession = prefs.course && prefs.liveCourse ? liveSessions.find((s) => s.endAt > now) : undefined
  const nextLive = nextSession
    ? {
        id: stablePushId(`live:${nextSession.muteKey}`),
        triggerAt: Math.max(now, nextSession.remindAt),
        channel: 'haust_course' as const,
        title: `实况课程 · ${nextSession.name}`,
        body: `${nextSession.timeText}${nextSession.room ? ` · ${nextSession.room}` : ''}`,
        route: 'schedule' as const
      }
    : null
  const earliest = [items[0], nextLive]
    .filter((x): x is NativePushScheduleItem => Boolean(x))
    .sort((a, b) => a.triggerAt - b.triggerAt)[0] || null

  if (!isAndroidNativePushSupported()) {
    return { scheduled: 0, exact: false, nextItem: earliest }
  }
  if (!prefs.enabled) {
    await NativePush.cancelAll({ clearDelivered: false }).catch(() => {})
    return { scheduled: 0, exact: false, nextItem: null }
  }
  try {
    const res = await NativePush.syncSchedules({
      items,
      liveSessions,
      liveConfig: {
        enabled: prefs.course && prefs.liveCourse,
        chipMode: prefs.liveChipMode,
        autoDnd: prefs.autoDnd,
        autoMuteMedia: prefs.autoMuteMedia,
        soundMode: prefs.soundMode,
        quietLeadMinutes: prefs.quietLeadMinutes,
        quietDelayRestoreMinutes: prefs.quietDelayRestoreMinutes,
        showActions: prefs.showLiveActions,
        duringClass: prefs.duringClassLive,
        breakStatus: prefs.breakLive
      },
      bedtimeConfig: {
        enabled: prefs.bedtime,
        time: prefs.bedtimeTime
      },
      noticeDigestConfig: {
        enabled: prefs.enabled && prefs.noticeDigest,
        time: prefs.noticeDigestTime
      },
      noticeDigestColleges: (input.subscribedColleges || []).slice(0, 4),
      noticeDigestFallback: (input.notices || []).slice(0, 30).map((n) => ({
        key: `${n.source}:${n.id}`,
        sourceName: n.sourceName || '校园通知',
        title: n.title || '',
        date: n.date || ''
      }))
    })
    await checkAndNotifyLowPower(input, prefs)
    return { scheduled: res.scheduled, exact: res.exact, nextItem: earliest }
  } catch {
    return { scheduled: 0, exact: false, nextItem: earliest }
  }
}

export async function cancelAllNativePush(clearDelivered = true): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(POWER_ALERT_STATE_KEY)
  } catch {}
  if (!isAndroidNativePushSupported()) return
  await NativePush.cancelAll({ clearDelivered }).catch(() => {})
}

export async function scheduleNativeWakeupAlarmTest(opts?: {
  delaySeconds?: number
  title?: string
  body?: string
  snoozeMinutes?: number
}): Promise<{ scheduled: boolean; exact: boolean; triggerAt?: number }> {
  if (!isAndroidNativePushSupported() || !NativePush.scheduleWakeupAlarmTest) {
    return { scheduled: false, exact: false }
  }
  try {
    const res = await NativePush.scheduleWakeupAlarmTest({
      delaySeconds: opts?.delaySeconds ?? 5,
      title: opts?.title ?? '07:20 课表闹钟 · 试响测试',
      body: opts?.body ?? '08:00 开课 · 开元公教2-201（独立闹钟音量通道）',
      snoozeMinutes: opts?.snoozeMinutes ?? 5
    })
    return {
      scheduled: Boolean(res?.scheduled),
      exact: Boolean(res?.exact),
      triggerAt: res?.triggerAt
    }
  } catch {
    return { scheduled: false, exact: false }
  }
}

export async function consumePendingPushRoute(): Promise<NativePushRoute | null> {
  if (!isAndroidNativePushSupported()) return null
  try {
    const { route } = await NativePush.consumePendingRoute()
    if (route === 'home' || route === 'schedule' || route === 'exam' || route === 'dashboard' || route === 'resources' || route === 'notices' || route === 'chargers') {
      return route
    }
    return null
  } catch {
    return null
  }
}

export function subscribeNativePushRoute(cb: (route: NativePushRoute) => void): () => void {
  if (!isAndroidNativePushSupported() || !NativePush.addListener) return () => {}
  let active = true
  let handle: { remove: () => Promise<void> } | null = null
  void NativePush.addListener('pushRoute', (ev) => {
    if (!active) return
    const route = ev?.route
    if (route === 'home' || route === 'schedule' || route === 'exam' || route === 'dashboard' || route === 'resources' || route === 'notices' || route === 'chargers') {
      cb(route)
    }
  }).then((h) => {
    if (!active) void h.remove().catch(() => {})
    else handle = h
  }).catch(() => {})
  return () => {
    active = false
    if (handle) void handle.remove().catch(() => {})
  }
}
