/**
 * 纯本机学期使用统计（零上传，仅存于本机 localStorage，用于开屏学期年度报告展示）
 */

export type UsageFeatureKey =
  | 'schedule'
  | 'chaoxing'
  | 'hekehui'
  | 'map'
  | 'chargers'
  | 'parcels'
  | 'classrooms'
  | 'notices'
  | 'ai'
  | 'grades'
  | 'food'
  | 'scan'

export const USAGE_FEATURE_META: Record<
  UsageFeatureKey,
  { label: string; desc: string; tone: 'blue' | 'indigo' | 'teal' | 'amber' | 'violet' | 'rose' }
> = {
  schedule: { label: '查课表', desc: '早八打卡与教室日程', tone: 'blue' },
  chaoxing: { label: '学习通 DDL', desc: '盯紧作业与章节测验', tone: 'rose' },
  hekehui: { label: '河科汇资料', desc: '找真题、讲义与笔记', tone: 'indigo' },
  map: { label: '3D 校园地图', desc: '找教学楼、驿站与澡堂', tone: 'teal' },
  chargers: { label: '校园充电桩', desc: '实时查空闲插口', tone: 'teal' },
  parcels: { label: '顺路取快递', desc: '识别取件码下课顺路拿', tone: 'amber' },
  classrooms: { label: '查空教室', desc: '快速锁定安静自习位', tone: 'blue' },
  notices: { label: '校园通知', desc: '自动屏蔽教工杂讯', tone: 'indigo' },
  ai: { label: '问科小喵 AI', desc: '小气泡查课答疑整理重点', tone: 'violet' },
  grades: { label: '成绩与绩点', desc: '学分绩点与 GPA 试算', tone: 'blue' },
  food: { label: '今天吃啥', desc: '拯救食堂选择困难症', tone: 'amber' },
  scan: { label: 'U净 / 胖哒快捷', desc: '西苑一键直达 U净小程序与胖哒扫码', tone: 'teal' }
}

export type MaterialActivityRecord = {
  title: string
  fileType: string
  action: 'download' | 'preview'
  at: string
}

export type UsageStatsSnapshot = {
  openCount: number
  firstOpenDay: string
  activeDays: string[]
  featureCounts: Partial<Record<UsageFeatureKey, number>>
  materialDownloadCount: number
  materialPreviewCount: number
  recentMaterials: MaterialActivityRecord[]
  ddlRescuedCount: number
  parcelsPickedCount: number
  aiAskedCount: number
}

export const USAGE_STATS_KEY = 'haust.usage.stats.v1'
export const TERM_REPORT_SEEN_DAY_KEY = 'haust-term-report-seen-day'

function formatLocalDay(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function emptyStats(now = new Date()): UsageStatsSnapshot {
  const today = formatLocalDay(now)
  return {
    openCount: 0,
    firstOpenDay: today,
    activeDays: [],
    featureCounts: {},
    materialDownloadCount: 0,
    materialPreviewCount: 0,
    recentMaterials: [],
    ddlRescuedCount: 0,
    parcelsPickedCount: 0,
    aiAskedCount: 0
  }
}

export function readUsageStats(now = new Date()): UsageStatsSnapshot {
  try {
    const raw = localStorage.getItem(USAGE_STATS_KEY)
    if (!raw) return emptyStats(now)
    const parsed = JSON.parse(raw) as Partial<UsageStatsSnapshot>
    return {
      openCount: Math.max(0, Number(parsed.openCount) || 0),
      firstOpenDay: typeof parsed.firstOpenDay === 'string' && parsed.firstOpenDay ? parsed.firstOpenDay : formatLocalDay(now),
      activeDays: Array.isArray(parsed.activeDays)
        ? parsed.activeDays.filter((x): x is string => typeof x === 'string').slice(-180)
        : [],
      featureCounts:
        parsed.featureCounts && typeof parsed.featureCounts === 'object' ? { ...parsed.featureCounts } : {},
      materialDownloadCount: Math.max(0, Number(parsed.materialDownloadCount) || 0),
      materialPreviewCount: Math.max(0, Number(parsed.materialPreviewCount) || 0),
      recentMaterials: Array.isArray(parsed.recentMaterials)
        ? parsed.recentMaterials
            .filter((m): m is MaterialActivityRecord => Boolean(m && typeof m.title === 'string'))
            .slice(0, 8)
        : [],
      ddlRescuedCount: Math.max(0, Number(parsed.ddlRescuedCount) || 0),
      parcelsPickedCount: Math.max(0, Number(parsed.parcelsPickedCount) || 0),
      aiAskedCount: Math.max(0, Number(parsed.aiAskedCount) || 0)
    }
  } catch {
    return emptyStats(now)
  }
}

function writeUsageStats(stats: UsageStatsSnapshot): UsageStatsSnapshot {
  try {
    localStorage.setItem(USAGE_STATS_KEY, JSON.stringify(stats))
  } catch {
    /* ignore storage errors */
  }
  return stats
}

export function recordAppOpen(now = new Date()): UsageStatsSnapshot {
  const stats = readUsageStats(now)
  const day = formatLocalDay(now)
  stats.openCount += 1
  if (!stats.firstOpenDay) stats.firstOpenDay = day
  if (!stats.activeDays.includes(day)) {
    stats.activeDays = [...stats.activeDays, day].slice(-180)
  }
  return writeUsageStats(stats)
}

export function recordFeatureUse(feature: UsageFeatureKey, now = new Date()): UsageStatsSnapshot {
  const stats = readUsageStats(now)
  stats.featureCounts[feature] = (stats.featureCounts[feature] || 0) + 1
  if (feature === 'ai') stats.aiAskedCount += 1
  return writeUsageStats(stats)
}

export function recordMaterialActivity(
  title: string,
  fileType: string,
  action: 'download' | 'preview',
  now = new Date()
): UsageStatsSnapshot {
  const cleanTitle = String(title || '').trim().slice(0, 48)
  const stats = readUsageStats(now)
  if (action === 'download') {
    stats.materialDownloadCount += 1
  } else {
    stats.materialPreviewCount += 1
  }
  stats.featureCounts.hekehui = (stats.featureCounts.hekehui || 0) + 1
  if (cleanTitle) {
    const dedup = stats.recentMaterials.filter((m) => m.title !== cleanTitle)
    stats.recentMaterials = [
      { title: cleanTitle, fileType: String(fileType || 'doc').toUpperCase(), action, at: formatLocalDay(now) },
      ...dedup
    ].slice(0, 8)
  }
  return writeUsageStats(stats)
}

export function recordDdlRescued(now = new Date()): UsageStatsSnapshot {
  const stats = readUsageStats(now)
  stats.ddlRescuedCount += 1
  stats.featureCounts.chaoxing = (stats.featureCounts.chaoxing || 0) + 1
  return writeUsageStats(stats)
}

export function recordParcelPicked(now = new Date()): UsageStatsSnapshot {
  const stats = readUsageStats(now)
  stats.parcelsPickedCount += 1
  stats.featureCounts.parcels = (stats.featureCounts.parcels || 0) + 1
  return writeUsageStats(stats)
}

export function clearUsageStats(): void {
  try {
    localStorage.removeItem(USAGE_STATS_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * 期末与跨年窗口（2026-12-25 至 2027-01-15）开屏自动打开一次学期年度报告
 */
export function isTermReportAutoWindow(now = new Date()): boolean {
  const start = new Date(2026, 11, 25, 0, 0, 0, 0).getTime()
  const end = new Date(2027, 0, 15, 23, 59, 59, 999).getTime()
  const t = now.getTime()
  return t >= start && t <= end
}

export function shouldAutoShowTermReport(now = new Date()): boolean {
  if (!isTermReportAutoWindow(now)) return false
  try {
    return localStorage.getItem(TERM_REPORT_SEEN_DAY_KEY) !== formatLocalDay(now)
  } catch {
    return true
  }
}

export function markTermReportSeen(now = new Date()): void {
  try {
    localStorage.setItem(TERM_REPORT_SEEN_DAY_KEY, formatLocalDay(now))
  } catch {
    /* ignore */
  }
}
