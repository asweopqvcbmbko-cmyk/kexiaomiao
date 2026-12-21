import type { ChaoxingCourse, ChaoxingExam, Course, Exam } from '../types'
import type { ResourceItem } from './hekehui'

export type ExamMatchSource = 'eams-exam' | 'eams+chaoxing' | 'chaoxing-exam'

export interface MatchedResource {
  resource: ResourceItem
  score: number
  reason: '手动绑定' | '课程代码匹配' | '课程名精确匹配' | '课程别名匹配' | '关键词匹配' | '标题匹配'
  manual: boolean
}

export interface ExamRecommendationGroup {
  key: string
  courseName: string
  normalizedName: string
  courseCode?: string
  source: ExamMatchSource
  sourceLabel: string
  examDateText: string
  examPlace?: string
  examTs: number | null
  daysLeft: number | null
  chaoxingCourse?: ChaoxingCourse
  chaoxingExamUrl?: string
  matches: MatchedResource[]
  hasManualBinding: boolean
}

export interface BuildExamRecommendationInput {
  exams: Exam[]
  chaoxingExams?: ChaoxingExam[]
  chaoxingCourses?: ChaoxingCourse[]
  timetableCourses?: Course[]
  resources: ResourceItem[]
  dismissedKeys?: string[]
  manualBindings?: Record<string, string[]>
  nowMs?: number
}

const DISMISSED_RECS_KEY = 'hekehui:examRec:dismissed:v1'
const MANUAL_BINDINGS_KEY = 'hekehui:examRec:bindings:v1'

/** 泛化停用词：禁止仅凭这些词触发模糊包含匹配，防止误伤 */
const GENERIC_STOP_TERMS = new Set([
  '大学',
  '基础',
  '导论',
  '概论',
  '原理',
  '技术',
  '实验',
  '实践',
  '设计',
  '工程',
  '系统',
  '课程',
  '综合',
  '专题',
  '通识',
  '选修',
  '必修',
  '上',
  '下',
  '一',
  '二',
  '三',
  '四'
])

/**
 * 河科大高频公共课/专业基础课同义词族（纯本地静态字典，零外传）
 * 每组内任意一项命中，即可归为同一课程族。
 */
const COURSE_SYNONYM_FAMILIES: ReadonlyArray<{ family: string; terms: readonly string[] }> = [
  { family: 'calculus', terms: ['高等数学', '高数', '微积分', '工科数学分析'] },
  { family: 'linear-algebra', terms: ['线性代数', '线代', '工程数学线性代数'] },
  { family: 'probability', terms: ['概率论与数理统计', '概率论', '概率统计', '数理统计'] },
  { family: 'college-physics', terms: ['大学物理', '大物', '普通物理'] },
  { family: 'college-english', terms: ['大学英语', '大英', '大学英语四六级', '大学英语四级', '大学英语六级', '英语四级', '英语六级', 'cet4', 'cet6', '四六级'] },
  { family: 'engineering-drawing', terms: ['工程制图', '画法几何及工程制图', '画法几何与工程制图', '画法几何', '机械制图', '工图', '工程图学'] },
  { family: 'c-programming', terms: ['c语言程序设计', 'c语言', '程序设计基础', '高级语言程序设计'] },
  { family: 'data-structure', terms: ['数据结构', '数据结构与算法'] },
  { family: 'computer-org', terms: ['计算机组成原理', '计组', '计算机组成与结构'] },
  { family: 'os', terms: ['操作系统', '计算机操作系统'] },
  { family: 'computer-network', terms: ['计算机网络', '计网'] },
  { family: 'database', terms: ['数据库原理', '数据库系统原理', '数据库系统概论', '数据库'] },
  { family: 'circuit', terms: ['电路原理', '电路分析', '电路', '电工电子技术', '电工学'] },
  { family: 'analog-elec', terms: ['模拟电子技术', '模电', '模拟电路'] },
  { family: 'digital-elec', terms: ['数字电子技术', '数电', '数字逻辑', '数字电路'] },
  { family: 'theoretical-mechanics', terms: ['理论力学', '理力'] },
  { family: 'mechanics-materials', terms: ['材料力学', '材力'] },
  { family: 'mechanical-principle', terms: ['机械原理', '机原'] },
  { family: 'mechanical-design', terms: ['机械设计', '机设', '机械设计基础'] },
  { family: 'marxism', terms: ['马克思主义基本原理', '马克思主义基本原理概论', '马原'] },
  { family: 'modern-history', terms: ['中国近现代史纲要', '近现代史纲要', '近代史', '史纲'] },
  { family: 'maogai', terms: ['毛泽东思想和中国特色社会主义理论体系概论', '毛概'] },
  { family: 'xigai', terms: ['习近平新时代中国特色社会主义思想概论', '习概', '习思'] },
  { family: 'ethics-law', terms: ['思想道德与法治', '思想道德修养与法律基础', '思修'] },
  { family: 'discrete-math', terms: ['离散数学', '离散'] }
]

/** 全角 ASCII 转半角，清理标点与括号/学期/分册后缀 */
export function normalizeCourseName(raw: string): string {
  if (!raw) return ''
  // 1. 全角转半角
  let s = raw.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  s = s.replace(/\u3000/g, ' ').trim()

  // 2. 去掉括号及内部标注：如 (一)、（双语）、[实验]、【重修】
  s = s.replace(/\([^)]*\)/g, ' ')
  s = s.replace(/（[^）]*）/g, ' ')
  s = s.replace(/\[[^\]]*\]/g, ' ')
  s = s.replace(/【[^】]*】/g, ' ')

  // 3. 去掉学期/年份标记：如 2025-2026-1、2026秋、第1学期
  s = s.replace(/\b20\d{2}\s*[-/~—–]\s*20\d{2}(?:\s*[-/~—–]\s*[123])?\b/g, ' ')
  s = s.replace(/\b20\d{2}\s*(?:春|秋|夏|冬|上|下)?(?:学期)?\b/g, ' ')
  s = s.replace(/第[一二三四1234]学期/g, ' ')

  // 4. 清理分隔符并转小写
  s = s.replace(/[-_·•:：、，,。/\\]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

  // 5. 循环剥离末尾常见分册/等级后缀（仅在保留主体 ≥ 2 字符时剥离，避免破坏 "c语言"、"python"、"cad"）
  // 使用普通捕获组替代正则后行断言 (?<=...)，确保老旧 WebView / Safari 100% 兼容
  const suffixRules: Array<{ pattern: RegExp; replacement: string }> = [
    { pattern: /(?:\s*(?:ⅰ|ⅱ|ⅲ|ⅳ|ⅴ|ⅵ|iv|iii|ii|i))$/i, replacement: '' },
    { pattern: /(?:\s*[（(]?[一二三四五六上中下][）)]?)$/, replacement: '' },
    { pattern: /([\u4e00-\u9fa5])\s*[abcd][1-4]?$/i, replacement: '$1' },
    { pattern: /([\u4e00-\u9fa5])\s*[1-6]$/, replacement: '$1' }
  ]

  let changed = true
  let guard = 0
  while (changed && guard < 6) {
    changed = false
    guard += 1
    for (const rule of suffixRules) {
      const next = s.replace(rule.pattern, rule.replacement).trim()
      const compactNext = next.replace(/\s+/g, '')
      if (next !== s && compactNext.length >= 2) {
        s = next
        changed = true
      }
    }
  }

  return s.replace(/\s+/g, '')
}

/** 根据归一化名反查内置同义词族 */
export function resolveCourseFamily(normalized: string): string | null {
  if (!normalized) return null
  for (const group of COURSE_SYNONYM_FAMILIES) {
    if (group.terms.includes(normalized)) return group.family
  }
  // 次级判定：如果包含完整专业别名词（长度 ≥ 4），也归入该族
  for (const group of COURSE_SYNONYM_FAMILIES) {
    for (const term of group.terms) {
      if (term.length >= 4 && (normalized.includes(term) || term.includes(normalized))) {
        return group.family
      }
    }
  }
  return null
}

function normalizeCourseCode(code?: string): string {
  return String(code || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
}

function isStrongSubstringMatch(a: string, b: string): boolean {
  if (!a || !b) return false
  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a
  if (shorter.length < 2) return false
  if (GENERIC_STOP_TERMS.has(shorter)) return false
  if (!longer.includes(shorter)) return false
  // 防止类似 "数学" 误命中完全不同的 10 字课程，要求覆盖比例或短词 ≥ 3 字
  if (shorter.length >= 3) return true
  return shorter.length / longer.length >= 0.45
}

/** 针对单门课程在本地资料库中打分匹配，返回按相关性降序排列的结果 */
export function matchResourcesForCourse(
  target: { courseName: string; courseCode?: string; manualResourceIds?: string[] },
  resources: ResourceItem[]
): MatchedResource[] {
  const targetNorm = normalizeCourseName(target.courseName)
  const targetFamily = resolveCourseFamily(targetNorm)
  const targetCode = normalizeCourseCode(target.courseCode)
  const manualSet = new Set(target.manualResourceIds || [])

  const matched: MatchedResource[] = []

  for (const res of resources) {
    const isManual = manualSet.has(res.id)
    let baseScore = 0
    let reason: MatchedResource['reason'] = '关键词匹配'

    if (isManual) {
      baseScore = 120
      reason = '手动绑定'
    } else {
      const resCode = normalizeCourseCode(res.courseCode)
      const resCourseNorm = normalizeCourseName(res.course)
      const aliasNorms = (res.aliases || []).map(normalizeCourseName).filter(Boolean)
      const resTitleNorm = normalizeCourseName(res.title)

      if (targetCode && resCode && targetCode === resCode) {
        baseScore = 100
        reason = '课程代码匹配'
      } else if (targetNorm && (targetNorm === resCourseNorm || aliasNorms.includes(targetNorm))) {
        baseScore = 92
        reason = targetNorm === resCourseNorm ? '课程名精确匹配' : '课程别名匹配'
      } else {
        const resFamilies = new Set<string>()
        const mainFam = resolveCourseFamily(resCourseNorm)
        if (mainFam) resFamilies.add(mainFam)
        for (const alias of aliasNorms) {
          const fam = resolveCourseFamily(alias)
          if (fam) resFamilies.add(fam)
        }

        if (targetFamily && resFamilies.has(targetFamily)) {
          baseScore = 86
          reason = '课程别名匹配'
        } else if (
          targetNorm &&
          (isStrongSubstringMatch(targetNorm, resCourseNorm) ||
            aliasNorms.some((alias) => isStrongSubstringMatch(targetNorm, alias)))
        ) {
          baseScore = 76
          reason = '关键词匹配'
        } else if (targetNorm.length >= 3 && !GENERIC_STOP_TERMS.has(targetNorm) && resTitleNorm.includes(targetNorm)) {
          baseScore = 68
          reason = '标题匹配'
        }
      }
    }

    if (baseScore <= 0) continue

    const examBonus =
      (res.examRelevant ? 4 : 0) +
      (/期末|真题|重点|复习/.test(res.materialType || '') ? 3 : 0)

    matched.push({
      resource: res,
      score: baseScore + examBonus,
      reason,
      manual: isManual
    })
  }

  return matched.sort((a, b) => {
    if (a.manual !== b.manual) return a.manual ? -1 : 1
    if (b.score !== a.score) return b.score - a.score
    return (b.resource.publishedAt || '').localeCompare(a.resource.publishedAt || '')
  })
}

/** 解析教务考试日期时间为时间戳（兼容 YYYY-MM-DD / YYYY/MM/DD） */
export function parseEamsExamTimestamp(exam: Exam): number | null {
  const combined = `${exam.date || ''} ${exam.time || ''}`
  const m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(combined)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const tm = /(\d{1,2})[:：](\d{2})/.exec(String(exam.time || ''))
  const hh = tm ? Number(tm[1]) : 9
  const mm = tm ? Number(tm[2]) : 0
  const ts = new Date(y, mo - 1, d, hh, mm, 0, 0).getTime()
  return Number.isFinite(ts) ? ts : null
}

/** 计算距考试天数（按自然日差：0=今天，1=明天，负数=已过去） */
export function calcCalendarDaysLeft(examTs: number, nowMs: number): number {
  const now = new Date(nowMs)
  const ex = new Date(examTs)
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startExam = new Date(ex.getFullYear(), ex.getMonth(), ex.getDate()).getTime()
  return Math.round((startExam - startToday) / 86_400_000)
}

/** 在学习通课程列表中本地匹配对应的课程（用于双向快捷跳转） */
export function findMatchingChaoxingCourse(
  courseName: string,
  chaoxingCourses: ChaoxingCourse[]
): ChaoxingCourse | undefined {
  if (!chaoxingCourses.length) return undefined
  const targetNorm = normalizeCourseName(courseName)
  const targetFamily = resolveCourseFamily(targetNorm)
  if (!targetNorm) return undefined

  let fallback: ChaoxingCourse | undefined
  for (const cx of chaoxingCourses) {
    const cxNorm = normalizeCourseName(cx.courseName)
    if (!cxNorm) continue
    if (cxNorm === targetNorm) return cx
    const cxFamily = resolveCourseFamily(cxNorm)
    if (targetFamily && cxFamily && targetFamily === cxFamily) {
      fallback = fallback || cx
    } else if (isStrongSubstringMatch(targetNorm, cxNorm)) {
      fallback = fallback || cx
    }
  }
  return fallback
}

/** 构造按考试时间由近到远排序的考前推荐分组（100% 纯本地计算） */
export function buildExamResourceRecommendations(
  input: BuildExamRecommendationInput
): ExamRecommendationGroup[] {
  const nowMs = input.nowMs ?? Date.now()
  const dismissed = new Set(input.dismissedKeys || [])
  const bindings = input.manualBindings || {}
  const chaoxingCourses = input.chaoxingCourses || []

  const groups: ExamRecommendationGroup[] = []
  const seenNormalized = new Set<string>()

  // 1. 主来源：教务考试安排（过滤已结束超过 1 天的历史考试）
  const sortedEams = [...(input.exams || [])]
    .map((exam) => {
      const ts = parseEamsExamTimestamp(exam)
      const daysLeft = ts != null ? calcCalendarDaysLeft(ts, nowMs) : null
      return { exam, ts, daysLeft }
    })
    .filter((row) => row.daysLeft === null || row.daysLeft >= 0)
    .sort((a, b) => {
      if (a.ts != null && b.ts != null) return a.ts - b.ts
      if (a.ts != null) return -1
      if (b.ts != null) return 1
      return (a.exam.name || '').localeCompare(b.exam.name || '', 'zh-CN')
    })

  for (const { exam, ts, daysLeft } of sortedEams) {
    const courseName = (exam.name || '').trim()
    if (!courseName) continue
    const norm = normalizeCourseName(courseName)
    const key = `eams:${normalizeCourseCode(exam.code) || norm || courseName}`
    if (dismissed.has(key)) continue
    if (norm) seenNormalized.add(norm)

    const cxCourse = findMatchingChaoxingCourse(courseName, chaoxingCourses)
    const manualIds = bindings[key] || []
    const matches = matchResourcesForCourse(
      { courseName, courseCode: exam.code, manualResourceIds: manualIds },
      input.resources
    )
    const place = [exam.room, exam.seat ? `${exam.seat}座` : ''].filter(Boolean).join(' · ') || undefined

    groups.push({
      key,
      courseName,
      normalizedName: norm,
      courseCode: exam.code || undefined,
      source: cxCourse ? 'eams+chaoxing' : 'eams-exam',
      sourceLabel: cxCourse ? '教务 + 学习通' : '教务考试匹配',
      examDateText: [exam.date, exam.time].filter(Boolean).join(' ') || '考期未公布',
      examPlace: place,
      examTs: ts,
      daysLeft,
      chaoxingCourse: cxCourse,
      matches,
      hasManualBinding: manualIds.length > 0
    })
  }

  // 2. 补充来源：学习通未过期/未完成的在线考试（若教务考表中尚未包含该门课）
  for (const cxExam of input.chaoxingExams || []) {
    if (cxExam.finished || cxExam.expired) continue
    const courseName = (cxExam.course || cxExam.title || '').trim()
    if (!courseName) continue
    const norm = normalizeCourseName(courseName)
    if (norm && seenNormalized.has(norm)) continue
    const key = `cx:${cxExam.courseId || norm || courseName}`
    if (dismissed.has(key)) continue
    if (norm) seenNormalized.add(norm)

    const cxCourse =
      chaoxingCourses.find((c) => c.courseId === cxExam.courseId) ||
      findMatchingChaoxingCourse(courseName, chaoxingCourses)
    const manualIds = bindings[key] || []
    const matches = matchResourcesForCourse(
      { courseName, manualResourceIds: manualIds },
      input.resources
    )

    groups.push({
      key,
      courseName,
      normalizedName: norm,
      source: 'chaoxing-exam',
      sourceLabel: '学习通考试',
      examDateText: cxExam.timeLeft || cxExam.status || '待完成考试',
      examTs: null,
      daysLeft: null,
      chaoxingCourse: cxCourse,
      chaoxingExamUrl: cxExam.url || undefined,
      matches,
      hasManualBinding: manualIds.length > 0
    })
  }

  return groups
}

export function formatExamCountdownBadge(daysLeft: number | null): {
  text: string
  tone: 'urgent' | 'soon' | 'normal'
} {
  if (daysLeft === null) return { text: '待考', tone: 'normal' }
  if (daysLeft <= 0) return { text: '今天开考', tone: 'urgent' }
  if (daysLeft === 1) return { text: '明天开考', tone: 'urgent' }
  if (daysLeft <= 3) return { text: `${daysLeft} 天后开考`, tone: 'urgent' }
  if (daysLeft <= 7) return { text: `${daysLeft} 天后开考`, tone: 'soon' }
  return { text: `${daysLeft} 天后`, tone: 'normal' }
}

export function readDismissedExamRecs(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_RECS_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function writeDismissedExamRecs(keys: string[]): string[] {
  const unique = [...new Set(keys)]
  try {
    localStorage.setItem(DISMISSED_RECS_KEY, JSON.stringify(unique))
  } catch {
    // ignore
  }
  return unique
}

export function readManualExamBindings(): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(MANUAL_BINDINGS_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const clean: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(raw)) {
      if (Array.isArray(v)) {
        const ids = v.filter((id): id is string => typeof id === 'string')
        if (ids.length) clean[k] = [...new Set(ids)]
      }
    }
    return clean
  } catch {
    return {}
  }
}

export function writeManualExamBindings(map: Record<string, string[]>): Record<string, string[]> {
  try {
    localStorage.setItem(MANUAL_BINDINGS_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
  return map
}

export function clearExamResourcePrefs(): void {
  try {
    localStorage.removeItem(DISMISSED_RECS_KEY)
    localStorage.removeItem(MANUAL_BINDINGS_KEY)
  } catch {
    // ignore
  }
}
