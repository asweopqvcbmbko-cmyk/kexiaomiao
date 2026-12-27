import { CAMPUS_SHORT_LABEL, type MapCampusId } from '../campus-map.ts'
import {
  USAGE_FEATURE_META,
  type MaterialActivityRecord,
  type UsageFeatureKey,
  type UsageStatsSnapshot
} from './usage-stats.ts'
import type { ChaoxingDashboard, CourseTable, Exam, NoticeItem } from '../types'

function evaluateSprintMode(exams: Exam[], _mode: 'auto' | 'on' | 'off', nowMs = Date.now()) {
  const all = (exams || [])
    .map((ex) => {
      const m = String(ex.date || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
      if (!m) return null
      const t = String(ex.time || '').normalize('NFKC').match(/(\d{1,2}):(\d{2})/)
      const startMs = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), t ? Number(t[1]) : 8, t ? Number(t[2]) : 30).getTime()
      const endMs = startMs + 2 * 3_600_000
      return {
        exam: ex,
        startMs,
        endMs,
        daysLeft: Math.max(0, Math.ceil((startMs - nowMs) / 86_400_000))
      }
    })
    .filter((x): x is { exam: Exam; startMs: number; endMs: number; daysLeft: number } => Boolean(x))
    .sort((a, b) => a.startMs - b.startMs)
  const remainingExams = all.filter((x) => x.endMs > nowMs)
  const completedCount = all.length - remainingExams.length
  const next = remainingExams[0]
  return {
    totalCount: all.length,
    completedCount,
    remainingExams,
    nextExam: next ?? null,
    autoTriggered: Boolean(next && next.daysLeft <= 7)
  }
}

export type TermTopFeature = {
  key: UsageFeatureKey
  label: string
  desc: string
  tone: 'blue' | 'indigo' | 'teal' | 'amber' | 'violet' | 'rose'
  count: number
  sharePct: number
  isStarter?: boolean
}

export type TermReportData = {
  termTitle: string
  studentLabel: string
  campusLabel: string
  currentWeek: number
  // 本机使用足迹
  openCount: number
  activeDaysCount: number
  firstOpenDay: string
  topFeatures: TermTopFeature[]
  hasRealFeatureClicks: boolean
  materialDownloadCount: number
  materialPreviewCount: number
  recentMaterials: MaterialActivityRecord[]
  ddlRescuedCount: number
  parcelsPickedCount: number
  aiAskedCount: number
  // 学业与校园数据
  courseCount: number
  totalCredits: number
  totalHours: number
  weeklyClassSlots: number
  weekdayLoad: [number, number, number, number, number, number, number]
  busiestDayLabel: string
  topVenue: string
  examTotal: number
  examCompleted: number
  examRemaining: number
  nextExamName: string | null
  nextExamDays: number | null
  chaoxingSubmitted: number
  chaoxingTodo: number
  readNoticesCount: number
  favoriteResourcesCount: number
  dormLabel: string
  personaTitle: string
  personaSubtitle: string
  newYearWish: string
  newYearLines: string[]
}

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '日']

function extractVenueName(room: string): string {
  const s = String(room || '').trim()
  if (!s) return ''
  const clean = s.replace(/[-－—]\d.*$/, '').replace(/\d{3,}$/, '').trim()
  return clean || s
}

function buildTopFeatures(
  stats: UsageStatsSnapshot | undefined,
  hints: {
    courseCount: number
    chaoxingTotal: number
    favoriteResourcesCount: number
    campusId: MapCampusId
  }
): { items: TermTopFeature[]; hasReal: boolean } {
  const rawEntries = Object.entries(stats?.featureCounts || {})
    .filter((pair): pair is [UsageFeatureKey, number] => pair[0] in USAGE_FEATURE_META && Number(pair[1]) > 0)
    .sort((a, b) => b[1] - a[1])

  if (rawEntries.length > 0) {
    const total = rawEntries.reduce((sum, [, c]) => sum + c, 0)
    const top4 = rawEntries.slice(0, 4).map(([key, count]) => {
      const meta = USAGE_FEATURE_META[key]
      return {
        key,
        label: meta.label,
        desc: meta.desc,
        tone: meta.tone,
        count,
        sharePct: Math.max(12, Math.round((count / Math.max(1, total)) * 100))
      }
    })
    return { items: top4, hasReal: true }
  }

  // 首次安装打开时给出结合当前校区与数据的优雅预览项，并标注持续累计中
  const fallbackKeys: UsageFeatureKey[] =
    hints.campusId === 'xiyuan'
      ? ['schedule', 'hekehui', 'chaoxing', 'scan']
      : ['schedule', 'hekehui', 'chaoxing', 'map']
  const weights = [
    Math.max(4, hints.courseCount),
    Math.max(3, hints.favoriteResourcesCount + 2),
    Math.max(3, hints.chaoxingTotal + 1),
    2
  ]
  const total = weights.reduce((a, b) => a + b, 0)
  return {
    hasReal: false,
    items: fallbackKeys.map((key, idx) => {
      const meta = USAGE_FEATURE_META[key]
      return {
        key,
        label: meta.label,
        desc: meta.desc,
        tone: meta.tone,
        count: weights[idx],
        sharePct: Math.round((weights[idx] / total) * 100),
        isStarter: true
      }
    })
  }
}

export function buildTermReport(input: {
  studentName?: string | null
  campusId: MapCampusId
  currentWeek: number
  table: CourseTable | null
  exams: Exam[]
  chaoxingDash: ChaoxingDashboard | null
  notices: NoticeItem[]
  readNoticeIds: string[]
  favoriteResourcesCount: number
  dormLabel?: string
  usageStats?: UsageStatsSnapshot
  nowMs?: number
}): TermReportData {
  const courses = input.table?.courses || []
  const courseCount = courses.length
  let totalCredits = 0
  let totalHours = 0
  let weeklyClassSlots = 0
  const weekdayLoad: [number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0]
  const venueCounts = new Map<string, number>()

  for (const c of courses) {
    const cr = Number(c.credits)
    if (Number.isFinite(cr) && cr > 0) totalCredits += cr
    const hr = Number(c.hours)
    if (Number.isFinite(hr) && hr > 0) totalHours += hr
    for (const slot of c.slots || []) {
      const periods = Array.isArray(slot.periods) ? slot.periods.length : 0
      const wd = Number(slot.weekday)
      if (wd >= 1 && wd <= 7) {
        weekdayLoad[wd - 1] += Math.max(1, Math.ceil(periods / 2))
      }
      weeklyClassSlots += Math.max(1, periods)
      const venue = extractVenueName(slot.room || '')
      if (venue) venueCounts.set(venue, (venueCounts.get(venue) || 0) + 1)
    }
  }

  let busiestIdx = 0
  for (let i = 1; i < 7; i++) {
    if (weekdayLoad[i] > weekdayLoad[busiestIdx]) busiestIdx = i
  }
  const busiestDayLabel = weekdayLoad[busiestIdx] > 0 ? `${WEEKDAY_NAMES[busiestIdx]}最满` : '弹性排课'

  let topVenue = `${CAMPUS_SHORT_LABEL[input.campusId]}教学楼`
  let topVenueCount = 0
  for (const [venue, count] of venueCounts.entries()) {
    if (count > topVenueCount) {
      topVenue = venue
      topVenueCount = count
    }
  }

  const sprint = evaluateSprintMode(input.exams, 'auto', input.nowMs)
  const works = input.chaoxingDash?.works || []
  const cxExams = input.chaoxingDash?.exams || []
  const chaoxingSubmitted =
    works.filter((w) => !w.uncommitted).length + cxExams.filter((e) => e.finished).length
  const chaoxingTodo =
    works.filter((w) => w.uncommitted).length + cxExams.filter((e) => !e.finished && !e.expired).length

  const readSet = new Set(input.readNoticeIds)
  const readNoticesCount = input.notices.filter((n) => readSet.has(`${n.source}:${n.id}`)).length

  const stats = input.usageStats
  const openCount = Math.max(1, stats?.openCount || 1)
  const activeDaysCount = Math.max(1, stats?.activeDays?.length || 1)
  const firstOpenDay = stats?.firstOpenDay || '2026-12-26'
  const materialDownloadCount = stats?.materialDownloadCount || 0
  const materialPreviewCount = stats?.materialPreviewCount || 0
  const recentMaterials = stats?.recentMaterials || []
  const ddlRescuedCount = stats?.ddlRescuedCount || 0
  const parcelsPickedCount = stats?.parcelsPickedCount || 0
  const aiAskedCount = stats?.aiAskedCount || 0

  const topFeat = buildTopFeatures(stats, {
    courseCount,
    chaoxingTotal: chaoxingSubmitted + chaoxingTodo,
    favoriteResourcesCount: input.favoriteResourcesCount,
    campusId: input.campusId
  })

  let personaTitle = '踏实河科人'
  let personaSubtitle = '步履不停，把每一周都过得井井有条。'
  if (sprint.autoTriggered && sprint.remainingExams.length > 0) {
    personaTitle = '考前突击选手'
    personaSubtitle = `距离下一场考试仅剩 ${sprint.nextExam?.daysLeft ?? 0} 天，稳住节奏就是胜利。`
  } else if (materialDownloadCount >= 3 || input.favoriteResourcesCount >= 3 || chaoxingSubmitted >= 5) {
    personaTitle = '高效学霸流'
    personaSubtitle = '资料在手、作业清零，把每一节自习都用在刀刃上。'
  } else if (totalCredits >= 18 || weeklyClassSlots >= 24) {
    personaTitle = '满课铁人'
    personaSubtitle = `${totalCredits.toFixed(1).replace(/\.0$/, '')} 学分高能拉满，常驻 ${topVenue}。`
  }

  const campusLabel = `${CAMPUS_SHORT_LABEL[input.campusId]}校区`
  const landmarkName = input.campusId === 'xiyuan' ? '西苑 1 号楼与法国梧桐' : '开元图书馆与琴湖灯火'
  return {
    termTitle: input.table?.term || '2026–2027 学年第一学期',
    studentLabel: input.studentName || '河科同学',
    campusLabel,
    currentWeek: input.currentWeek,
    openCount,
    activeDaysCount,
    firstOpenDay,
    topFeatures: topFeat.items,
    hasRealFeatureClicks: topFeat.hasReal,
    materialDownloadCount,
    materialPreviewCount,
    recentMaterials,
    ddlRescuedCount,
    parcelsPickedCount,
    aiAskedCount,
    courseCount,
    totalCredits: Number(totalCredits.toFixed(1)),
    totalHours: Math.round(totalHours),
    weeklyClassSlots,
    weekdayLoad,
    busiestDayLabel,
    topVenue,
    examTotal: sprint.totalCount,
    examCompleted: sprint.completedCount,
    examRemaining: sprint.remainingExams.length,
    nextExamName: sprint.nextExam?.exam.name ?? null,
    nextExamDays: sprint.nextExam?.daysLeft ?? null,
    chaoxingSubmitted,
    chaoxingTodo,
    readNoticesCount,
    favoriteResourcesCount: input.favoriteResourcesCount,
    dormLabel: input.dormLabel || `${campusLabel}宿舍`,
    personaTitle,
    personaSubtitle,
    newYearWish: '2027 新岁启封 · 期末逢考必过，高绩点稳稳拿下 ✨',
    newYearLines: [
      `这一学期，${landmarkName}见证了你每一次早八奔赴与挑灯夜战。`,
      '愿你在 2027 年：作业零逾期、考场全会写、快递永远顺路、充电桩永远有空位。',
      '河科汇与科小喵，新的一年继续陪你把校园日常过得从容闪亮！'
    ]
  }
}

export function formatTermReportText(r: TermReportData): string {
  const topFeatNames = r.topFeatures.slice(0, 3).map((f) => f.label).join('、')
  const lines = [
    `✨ 河科大 ${r.termTitle} · 我的学期年度报告`,
    `校区：${r.campusLabel} · 第 ${r.currentWeek} 周 · 称号「${r.personaTitle}」`,
    `陪伴记录：本机累计打开 ${r.openCount} 次（活跃 ${r.activeDaysCount} 天）· 最常用：${topFeatNames}`,
    `学习资料：下载 ${r.materialDownloadCount} 次 · 查阅 ${r.materialPreviewCount} 次 · 收藏 ${r.favoriteResourcesCount} 份`,
    `课表考期：共 ${r.courseCount} 门课 / ${r.totalCredits} 学分（常驻 ${r.topVenue}），待考 ${r.examRemaining} 场`,
    r.newYearWish
  ]
  return lines.join('\n')
}
