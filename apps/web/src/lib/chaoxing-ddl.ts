import {
  filterByIgnoredCourses,
  getChaoxingActivityKey,
  getChaoxingExamKey,
  getChaoxingWorkKey,
  isChaoxingExamExpired,
  isChaoxingWorkExpired,
  parseExamWindowMs,
  parseLeftTimeMinutes
} from '../android/lib/chaoxing.ts'
import type { ChaoxingActivity, ChaoxingDashboard } from '../types.ts'

export const DDL_CRITICAL_MS = 3 * 60 * 60 * 1000
export const DDL_SOON_MS = 24 * 60 * 60 * 1000
export const DDL_RESCUE_WINDOW_MS = 72 * 60 * 60 * 1000
export const DDL_SNOOZE_MS = 30 * 60 * 1000

export type DdlSeverity = 'critical' | 'soon' | 'upcoming'

export type DdlRescueItem = {
  key: string
  kind: 'work' | 'exam' | 'quiz'
  kindLabel: string
  title: string
  course: string
  url: string
  deadlineAtMs: number
  remainingMs: number
  severity: DdlSeverity
  deadlineLabel: string
  snoozed: boolean
}

export type DdlRescuePlan = {
  items: DdlRescueItem[]
  criticalItems: DdlRescueItem[]
  activeCriticalItems: DdlRescueItem[]
  primary: DdlRescueItem | null
  hasCritical: boolean
  totalWithinWindow: number
  isLateNightRescue: boolean
  rescueTag: string
}

export type DdlRescuePrefs = {
  /** 临近 3 小时开启强提醒（通知栏常驻置顶 + 顶部紧急红条） */
  strongAlert3h: boolean
  /** 单个任务「稍后提醒」截止时间戳（毫秒） */
  snoozedUntil: Record<string, number>
}

const DDL_PREFS_KEY = 'haust.chaoxing.ddl.prefs.v1'
const DEFAULT_DDL_PREFS: DdlRescuePrefs = {
  strongAlert3h: true,
  snoozedUntil: {}
}

export function readDdlRescuePrefs(nowMs = Date.now()): DdlRescuePrefs {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_DDL_PREFS, snoozedUntil: {} }
    const raw = localStorage.getItem(DDL_PREFS_KEY)
    if (!raw) return { ...DEFAULT_DDL_PREFS, snoozedUntil: {} }
    const parsed = JSON.parse(raw) as Partial<DdlRescuePrefs>
    const snoozed: Record<string, number> = {}
    if (parsed.snoozedUntil && typeof parsed.snoozedUntil === 'object') {
      for (const [k, v] of Object.entries(parsed.snoozedUntil)) {
        const ts = Number(v)
        if (Number.isFinite(ts) && ts > nowMs) snoozed[k] = ts
      }
    }
    return {
      strongAlert3h: parsed.strongAlert3h !== false,
      snoozedUntil: snoozed
    }
  } catch {
    return { ...DEFAULT_DDL_PREFS, snoozedUntil: {} }
  }
}

export function writeDdlRescuePrefs(next: DdlRescuePrefs): DdlRescuePrefs {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DDL_PREFS_KEY, JSON.stringify(next))
    }
  } catch {
    /* ignore storage errors */
  }
  return next
}

function parseAbsoluteDeadlineMs(text: string, refNowMs: number): number | null {
  const s = String(text || '').trim()
  if (!s) return null

  const win = parseExamWindowMs(s)
  if (win) {
    if (win.endMs != null) return win.endMs
    return win.startMs
  }

  // 支持完整日期时间：2026-12-27 23:59 / 2026/12/27 23:59:59
  const full = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s)
  if (full) {
    const dt = new Date(
      Number(full[1]),
      Number(full[2]) - 1,
      Number(full[3]),
      Number(full[4]),
      Number(full[5]),
      Number(full[6] || 0),
      0
    )
    if (Number.isFinite(dt.getTime())) return dt.getTime()
  }

  // 支持无年份日期：12-27 23:59 或 12月27日 23:59
  const md = /(\d{1,2})(?:[-/月])(\d{1,2})日?\s+(\d{1,2}):(\d{2})/.exec(s)
  if (md) {
    const nowDate = new Date(refNowMs)
    let dt = new Date(nowDate.getFullYear(), Number(md[1]) - 1, Number(md[2]), Number(md[3]), Number(md[4]), 0, 0)
    // 跨年兼容（12 月下旬看到 1 月初截止）
    if (dt.getTime() < refNowMs - 180 * 86_400_000) {
      dt = new Date(nowDate.getFullYear() + 1, Number(md[1]) - 1, Number(md[2]), Number(md[3]), Number(md[4]), 0, 0)
    }
    if (Number.isFinite(dt.getTime())) return dt.getTime()
  }

  return null
}

/**
 * 将学习通返回的「剩余7小时30分钟」或具体时间窗口换算为精确绝对截止时间戳，
 * 确保即使没有每秒重新抓接口，倒计时也会按真实时间精准递减。
 */
export function resolveDdlDeadlineMs(text: string, fetchedAtMs: number, nowMs: number): number | null {
  const s = String(text || '').trim()
  if (!s) return null

  const abs = parseAbsoluteDeadlineMs(s, nowMs)
  if (abs != null) return abs

  const relMins = parseLeftTimeMinutes(s)
  if (relMins != null && relMins > 0) {
    const base = Number.isFinite(fetchedAtMs) && fetchedAtMs > 0 ? fetchedAtMs : nowMs
    return base + relMins * 60_000
  }

  return null
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function formatDeadlineLabel(deadlineAtMs: number, nowMs: number): string {
  const now = new Date(nowMs)
  const dl = new Date(deadlineAtMs)
  const hh = String(dl.getHours()).padStart(2, '0')
  const mm = String(dl.getMinutes()).padStart(2, '0')
  const timeStr = `${hh}:${mm}`

  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startDl = new Date(dl.getFullYear(), dl.getMonth(), dl.getDate()).getTime()
  const dayDiff = Math.round((startDl - startToday) / 86_400_000)

  if (dayDiff === 0) {
    return dl.getHours() >= 18 ? `今晚 ${timeStr} 截止` : `今天 ${timeStr} 截止`
  }
  if (dayDiff === 1) return `明天 ${timeStr} 截止`
  if (dayDiff === 2) return `后天 ${timeStr} 截止`
  if (dayDiff > 2 && dayDiff <= 6) return `${WEEKDAY_ZH[dl.getDay()]} ${timeStr} 截止`
  return `${dl.getMonth() + 1}/${dl.getDate()} ${timeStr} 截止`
}

/**
 * 格式化 DDL 实时倒计时：
 * - ≤ 3 小时：精确到秒（`02:44:18` 或 `44:18`），配合 1s 心跳紧迫抢救
 * - 3~24 小时：`剩 X 小时 Y 分`
 * - ≥ 24 小时：`剩 X 天 Y 小时`
 */
export function formatDdlCountdown(remainingMs: number): {
  clock: string
  compact: string
  precise: boolean
} {
  const safe = Math.max(0, remainingMs)
  const totalSec = Math.ceil(safe / 1000)
  if (safe <= DDL_CRITICAL_MS) {
    const h = Math.floor(totalSec / 3600)
    const m = Math.floor((totalSec % 3600) / 60)
    const s = totalSec % 60
    const pad = (n: number) => String(n).padStart(2, '0')
    const clock = h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
    const compact = h > 0 ? `剩 ${h}h ${m}m` : `仅剩 ${Math.max(1, Math.ceil(totalSec / 60))} 分钟`
    return { clock, compact, precise: true }
  }
  const totalMin = Math.ceil(safe / 60_000)
  if (safe < DDL_SOON_MS) {
    const h = Math.floor(totalMin / 60)
    const m = totalMin % 60
    const text = m > 0 ? `${h}小时${m}分` : `${h}小时`
    return { clock: text, compact: `剩 ${text}`, precise: false }
  }
  const d = Math.floor(totalMin / 1440)
  const h = Math.floor((totalMin % 1440) / 60)
  const text = h > 0 ? `${d}天${h}小时` : `${d}天`
  return { clock: text, compact: `剩 ${text}`, precise: false }
}

function classifyQuizLabel(title: string, fallback: 'work' | 'exam' | 'quiz'): string {
  if (fallback === 'quiz') return '随堂测验'
  if (fallback === 'exam') return /章节|单元|测验|小测|测试/.test(title) ? '章节测验' : '线上测验'
  return /章节|测验|测试/.test(title) ? '章节测验' : '线上作业'
}

function isQuizLikeActivity(act: ChaoxingActivity): boolean {
  const txt = `${act.type || ''} ${act.title || ''}`
  return /测验|作业|考试|练习|答题|测试/.test(txt)
}

/**
 * 汇总学习通快截止的线上作业、章节测验与随堂测验，计算临近 3 小时强提醒与抢救排序。
 */
export function evaluateChaoxingDdl(opts: {
  dashboard: ChaoxingDashboard | null
  activities?: ChaoxingActivity[]
  ignoredCourses?: string[]
  manualDone?: Record<string, number>
  snoozedUntil?: Record<string, number>
  nowMs?: number
  windowMs?: number
}): DdlRescuePlan {
  const nowMs = opts.nowMs ?? Date.now()
  const windowMs = opts.windowMs ?? DDL_RESCUE_WINDOW_MS
  const dash = opts.dashboard
  if (!dash?.loggedIn) {
    return {
      items: [],
      criticalItems: [],
      activeCriticalItems: [],
      primary: null,
      hasCritical: false,
      totalWithinWindow: 0,
      isLateNightRescue: false,
      rescueTag: 'DDL 抢救条'
    }
  }

  const ignored = opts.ignoredCourses ?? []
  const manualDone = opts.manualDone ?? {}
  const snoozed = opts.snoozedUntil ?? {}
  const fetchedAtMs = dash.fetchedAt ? Date.parse(dash.fetchedAt) || nowMs : nowMs

  const works = filterByIgnoredCourses(dash.works || [], ignored, (w) => w.course)
  const exams = filterByIgnoredCourses(dash.exams || [], ignored, (e) => e.course)
  const acts = filterByIgnoredCourses(opts.activities || [], ignored, (a) => a.courseName)

  const seen = new Set<string>()
  const collected: DdlRescueItem[] = []

  const pushItem = (raw: {
    key: string
    kind: 'work' | 'exam' | 'quiz'
    title: string
    course: string
    url: string
    timeText: string
  }) => {
    if (seen.has(raw.key) || manualDone[raw.key]) return
    const deadlineAtMs = resolveDdlDeadlineMs(raw.timeText, fetchedAtMs, nowMs)
    if (deadlineAtMs == null) return
    const remainingMs = deadlineAtMs - nowMs
    if (remainingMs <= 0 || remainingMs > windowMs) return
    seen.add(raw.key)
    const severity: DdlSeverity =
      remainingMs <= DDL_CRITICAL_MS
        ? 'critical'
        : remainingMs <= DDL_SOON_MS
          ? 'soon'
          : 'upcoming'
    const isSnoozed = (snoozed[raw.key] ?? 0) > nowMs
    collected.push({
      key: raw.key,
      kind: raw.kind,
      kindLabel: classifyQuizLabel(raw.title, raw.kind),
      title: raw.title,
      course: raw.course || '学习通课程',
      url: raw.url,
      deadlineAtMs,
      remainingMs,
      severity,
      deadlineLabel: formatDeadlineLabel(deadlineAtMs, nowMs),
      snoozed: isSnoozed
    })
  }

  for (const w of works) {
    if (!w.uncommitted || isChaoxingWorkExpired(w)) continue
    pushItem({
      key: getChaoxingWorkKey(w),
      kind: 'work',
      title: w.title,
      course: w.course,
      url: w.url,
      timeText: w.leftTime
    })
  }

  for (const e of exams) {
    if (e.finished || isChaoxingExamExpired(e, nowMs)) continue
    pushItem({
      key: getChaoxingExamKey(e),
      kind: 'exam',
      title: e.title,
      course: e.course,
      url: e.url,
      timeText: e.timeLeft
    })
  }

  for (const a of acts) {
    if (!a.ongoing || a.finished || !a.endTime || !isQuizLikeActivity(a)) continue
    pushItem({
      key: getChaoxingActivityKey(a),
      kind: 'quiz',
      title: a.title,
      course: a.courseName,
      url: a.url,
      timeText: a.endTime
    })
  }

  collected.sort((a, b) => a.remainingMs - b.remainingMs)
  const criticalItems = collected.filter((i) => i.severity === 'critical')
  const activeCriticalItems = criticalItems.filter((i) => !i.snoozed)
  const primary = collected[0] ?? null

  const nowDate = new Date(nowMs)
  const hour = nowDate.getHours()
  const isSundayNight = nowDate.getDay() === 0 && hour >= 19
  const isLateNight = hour >= 21 || hour < 1
  const isLateNightRescue = Boolean(
    primary && (primary.severity === 'critical' || (primary.remainingMs <= 4 * 3600_000 && (isLateNight || isSundayNight)))
  )

  let rescueTag = '近期 DDL'
  if (criticalItems.length > 0) {
    rescueTag = isSundayNight ? '周日晚 3h 抢救' : isLateNight ? '睡前 3h 抢救' : '3h 紧急抢救'
  } else if (primary?.severity === 'soon') {
    rescueTag = isSundayNight ? '周日晚 DDL 预警' : '24h 内截止'
  }

  return {
    items: collected,
    criticalItems,
    activeCriticalItems,
    primary,
    hasCritical: criticalItems.length > 0,
    totalWithinWindow: collected.length,
    isLateNightRescue,
    rescueTag
  }
}

export function shouldTriggerForceDdlModal(opts: {
  plan: DdlRescuePlan
  prefs: DdlRescuePrefs
  demoMode?: boolean
  onboardingOpen?: boolean
  splashOpen?: boolean
  nowMs?: number
}): DdlRescueItem[] {
  const nowMs = opts.nowMs ?? Date.now()
  if (!opts.prefs.strongAlert3h || opts.demoMode || opts.onboardingOpen || opts.splashOpen) {
    return []
  }
  return opts.plan.activeCriticalItems.filter((item) => {
    const snoozeUntil = opts.prefs.snoozedUntil[item.key] ?? 0
    return snoozeUntil <= nowMs
  })
}

/** 生成顶在通知栏的学习通 DDL 3 小时强提醒标题与正文 */
export function formatDdlAlertNotification(items: DdlRescueItem[]): { title: string; body: string } {
  const first = items[0]
  if (!first) {
    return {
      title: '学习通 DDL 抢救提醒',
      body: '当前暂无紧急截止任务'
    }
  }
  const cd = formatDdlCountdown(first.remainingMs)
  const title =
    items.length > 1
      ? `🚨 DDL 抢救 · ${items.length} 项即将截止（最近 ${cd.compact}）`
      : `🚨 DDL 抢救 · ${cd.compact}！${first.course}`

  const lines = items.slice(0, 3).map((item) => {
    const c = formatDdlCountdown(item.remainingMs)
    return `• [${item.kindLabel}] ${item.course} · ${item.title}（${c.compact}，${item.deadlineLabel}）`
  })
  if (items.length > 3) {
    lines.push(`另有 ${items.length - 3} 项临近截止，点击直达学习通提交`)
  }
  return {
    title,
    body: lines.join('\n')
  }
}

/**
 * 为未来 14 天内的学习通待交作业与章节测验生成「临近 3 小时强提醒」与「最后 1 小时终极抢救」本地闹钟排程。
 */
export function buildDdlStrongAlertSchedules(opts: {
  dashboard: ChaoxingDashboard | null
  ignoredCourses?: string[]
  manualDone?: Record<string, number>
  prefs: DdlRescuePrefs
  nowMs: number
}): Array<{
  key: string
  triggerAt: number
  title: string
  body: string
  ongoing: boolean
}> {
  if (!opts.prefs.strongAlert3h || !opts.dashboard?.loggedIn) return []
  const plan = evaluateChaoxingDdl({
    dashboard: opts.dashboard,
    ignoredCourses: opts.ignoredCourses,
    manualDone: opts.manualDone,
    nowMs: opts.nowMs,
    windowMs: 14 * 86_400_000
  })
  if (plan.items.length === 0) return []

  const minTrigger = opts.nowMs + 15_000
  const milestones = [
    {
      leadMs: 3 * 3600_000,
      tag: '3h',
      titlePrefix: '🚨 DDL 抢救（剩 3 小时）',
      bodySuffix: '仅剩 3 小时截止，快打开学习通抢救提交！'
    },
    {
      leadMs: 1 * 3600_000,
      tag: '1h',
      titlePrefix: '🔥 最后 1 小时抢救',
      bodySuffix: '不足 1 小时就要截止，点击立即直达提交页！'
    }
  ]

  const out: Array<{ key: string; triggerAt: number; title: string; body: string; ongoing: boolean }> = []
  for (const item of plan.items) {
    for (const m of milestones) {
      const triggerAt = item.deadlineAtMs - m.leadMs
      if (triggerAt <= minTrigger) continue
      out.push({
        key: `ddl-rescue:${item.key}:${m.tag}`,
        triggerAt,
        title: `${m.titlePrefix} · ${item.title}`,
        body: `[${item.kindLabel}] ${item.course} · ${item.deadlineLabel}，${m.bodySuffix}`,
        ongoing: true
      })
    }
  }
  return out
}
