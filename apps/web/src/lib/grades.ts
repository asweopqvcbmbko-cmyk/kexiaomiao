import type { FitnessMetric, FitnessRecord, FitnessResult, GradeRecord, GradesResult } from '../types.ts'

const LEVEL_SCORE_MAP: Record<string, number> = {
  优秀: 95,
  优: 95,
  良好: 85,
  良: 85,
  中等: 75,
  中: 75,
  及格: 65,
  合格: 75,
  通过: 75,
  免修: 85,
  不及格: 0,
  不合格: 0,
  未通过: 0,
  旷考: 0,
  缺考: 0,
  作弊: 0,
  违纪: 0
}

/** 河科大 5.0 制单科绩点折算（>=60 分：(score-50)/10，不及格 0） */
export function gradeScoreToGpa5(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  return Math.min(5, Math.max(1, Number(((score - 50) / 10).toFixed(2))))
}

/** 标准 4.0 制单科绩点折算 */
export function gradeScoreToGpa4(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  if (score >= 90) return 4.0
  if (score >= 85) return 3.7
  if (score >= 82) return 3.3
  if (score >= 78) return 3.0
  if (score >= 75) return 2.7
  if (score >= 72) return 2.3
  if (score >= 68) return 2.0
  if (score >= 64) return 1.5
  return 1.0
}

export function parseScoreText(raw: string): { scoreText: string; scoreNum: number | null; passed: boolean } {
  const s = (raw || '').replace(/\s+/g, ' ').trim()
  if (!s || s === '--' || s === '-') {
    return { scoreText: s || '—', scoreNum: null, passed: true }
  }
  const num = Number(s)
  if (Number.isFinite(num) && /^-?\d+(?:\.\d+)?$/.test(s)) {
    return { scoreText: s, scoreNum: num, passed: num >= 60 }
  }
  for (const [k, v] of Object.entries(LEVEL_SCORE_MAP)) {
    if (s === k || s.includes(k)) {
      return { scoreText: s, scoreNum: v, passed: v >= 60 }
    }
  }
  return { scoreText: s, scoreNum: null, passed: !/不及格|不合格|未通过|缺考|旷考|挂科/.test(s) }
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function extractTableRows(tableHtml: string): string[][] {
  const rows: string[][] = []
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  let trMatch: RegExpExecArray | null
  while ((trMatch = trRe.exec(tableHtml)) !== null) {
    const cells: string[] = []
    const cellRe = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellRe.exec(trMatch[1])) !== null) {
      cells.push(stripTags(cellMatch[1]))
    }
    if (cells.length) rows.push(cells)
  }
  return rows
}

/**
 * 纯函数解析树维 EAMS 历年/学期成绩 HTML（兼容 Node 离线单测 + Android WebView）
 */
export function parseEamsGradesHtml(
  html: string,
  pageUrl = ''
): { grades: GradeRecord[]; recognized: boolean; login: boolean; fetchedAt: string; pageUrl: string } {
  const raw = String(html || '')
  const plainText = stripTags(raw)
  const login =
    /请(?:先|重新)登录|登录已(?:失效|过期)|统一身份认证/.test(plainText) ||
    /<input[^>]+type=["']?password["']?/i.test(raw)

  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi
  let tableMatch: RegExpExecArray | null
  let bestRows: string[][] | null = null
  let headerIdx = -1

  while ((tableMatch = tableRe.exec(raw)) !== null) {
    const rows = extractTableRows(tableMatch[1])
    for (let i = 0; i < Math.min(rows.length, 3); i++) {
      const joined = rows[i].join('|')
      if (/课程名称|课程名/.test(joined) && /学分/.test(joined) && /成绩|总评|最终|绩点/.test(joined)) {
        bestRows = rows
        headerIdx = i
        break
      }
    }
    if (bestRows) break
  }

  if (!bestRows || headerIdx < 0) {
    const emptyMatched = /暂无成绩|没有找到|无成绩记录|共\s*0\s*条/.test(plainText)
    return {
      grades: [],
      recognized: emptyMatched,
      login,
      fetchedAt: new Date().toISOString(),
      pageUrl
    }
  }

  const headers = bestRows[headerIdx]
  const findCol = (re: RegExp) => headers.findIndex((h) => re.test(h))
  const idxTerm = findCol(/学年学期|学期/)
  const idxCode = findCol(/课程代码|代码/)
  const idxName = findCol(/课程名称|课程名/)
  const idxCat = findCol(/课程类别|类别|性质/)
  const idxCredits = findCol(/^学分$|学分/)
  const idxFinal = findCol(/^最终$|最终成绩/)
  const idxTotal = findCol(/总评成绩|总评|^成绩$/)
  const idxMakeup = findCol(/补考|重修/)
  const idxGpa = findCol(/绩点|GPA/i)

  const grades: GradeRecord[] = []
  const seen = new Set<string>()

  for (let r = headerIdx + 1; r < bestRows.length; r++) {
    const row = bestRows[r]
    if (row.length < 4) continue
    const name = (idxName >= 0 ? row[idxName] : '').trim()
    if (!name || /合计|总计|平均|暂无/.test(name)) continue

    const term = (idxTerm >= 0 ? row[idxTerm] : '').trim()
    const code = (idxCode >= 0 ? row[idxCode] : '').trim()
    const category = (idxCat >= 0 ? row[idxCat] : '').trim()
    const creditsRaw = idxCredits >= 0 ? Number(row[idxCredits]) : NaN
    const credits = Number.isFinite(creditsRaw) && creditsRaw >= 0 ? creditsRaw : 0

    const finalRaw = idxFinal >= 0 ? (row[idxFinal] || '').trim() : ''
    const totalRaw = idxTotal >= 0 ? (row[idxTotal] || '').trim() : ''
    const chosenScoreRaw = finalRaw && finalRaw !== '--' ? finalRaw : totalRaw
    const { scoreText, scoreNum, passed } = parseScoreText(chosenScoreRaw)

    const gpaRaw = idxGpa >= 0 ? Number(row[idxGpa]) : NaN
    const gpa = Number.isFinite(gpaRaw) && gpaRaw >= 0 ? Number(gpaRaw.toFixed(2)) : null
    const makeupRaw = idxMakeup >= 0 ? (row[idxMakeup] || '').trim() : ''
    const makeup = Boolean(makeupRaw && makeupRaw !== '--' && makeupRaw !== '-')

    const id = `${term || 'term'}::${code || name}::${r}`
    if (seen.has(id)) continue
    seen.add(id)

    grades.push({
      id,
      term,
      code,
      name,
      category,
      credits,
      scoreText,
      scoreNum,
      gpa,
      passed,
      makeup
    })
  }

  return {
    grades,
    recognized: true,
    login,
    fetchedAt: new Date().toISOString(),
    pageUrl
  }
}

export type ProjectedCourseInput = {
  id: string
  name: string
  credits: number
  score: number
  factor: 1 | 1.2
  enabled?: boolean
}

export type GradeSummary = {
  count: number
  passedCount: number
  failedCount: number
  totalCredits: number
  earnedCredits: number
  totalCreditPoints: number
  termSummaries: { term: string; totalCredits: number; haustGpa: number }[]
  haustGpa: number
  weightedScore: number
  gpa5: number
  gpa4: number
}

/** 河科大课程类别系数识别：选修及公选子类按 ×1.0，其余必修/实践/专业核心按 ×1.2 */
export function isElectiveCategory(category?: string): boolean {
  const s = String(category || '').trim()
  if (!s) return false
  return /选修|公选|任选|限选|通识|人文社科|人文社会科学|自然科学|艺体教育|艺术教育|艺术体育|艺体类|就业指导|创新创业|心理健康/.test(s)
}

export function getCourseWeightFactor(category?: string, override?: 1 | 1.2): 1 | 1.2 {
  if (override === 1 || override === 1.2) return override
  return isElectiveCategory(category) ? 1 : 1.2
}

/** 按河科大学分加权规则汇总成绩与 GPA（主指标含必修 ×1.2 / 选修 ×1.0，支持期末成绩推算） */
export function summarizeGrades(
  records: GradeRecord[],
  opts?: {
    term?: string
    excludedIds?: Set<string>
    factorOverrides?: Record<string, 1 | 1.2>
    projectedCourses?: ProjectedCourseInput[]
  }
): GradeSummary {
  const termFilter = opts?.term && opts.term !== 'all' ? opts.term : ''
  const excluded = opts?.excludedIds
  const overrides = opts?.factorOverrides
  let count = 0
  let passedCount = 0
  let failedCount = 0
  let totalCredits = 0
  let earnedCredits = 0
  let weightedScoreCredits = 0
  let weightedScoreSum = 0
  let totalCreditPoints = 0
  let weightedGpa5Sum = 0
  let weightedGpa4Sum = 0
  const terms = new Map<string, { credits: number; points: number }>()
  function addCourse(term: string, credits: number, points: number) {
    const bucket = terms.get(term) ?? { credits: 0, points: 0 }
    bucket.credits += credits
    bucket.points += points
    terms.set(term, bucket)
    totalCredits += credits
    totalCreditPoints += points
  }

  for (const g of records) {
    if (termFilter && g.term !== termFilter) continue
    if (excluded && excluded.has(g.id)) continue
    count += 1
    if (g.passed) {
      passedCount += 1
      earnedCredits += g.credits
    } else {
      failedCount += 1
    }
    if (g.credits <= 0) continue

    const effectiveGpa5 =
      g.gpa != null ? g.gpa : g.scoreNum != null ? gradeScoreToGpa5(g.scoreNum) : null
    const effectiveGpa4 =
      g.scoreNum != null
        ? gradeScoreToGpa4(g.scoreNum)
        : g.gpa != null
          ? Math.min(4, Math.max(0, Number(((g.gpa / 5) * 4).toFixed(2))))
          : null

    if (effectiveGpa5 != null) {
      const factor = getCourseWeightFactor(g.category, overrides?.[g.id])
      addCourse(g.term, g.credits, g.credits * effectiveGpa5 * factor)
      weightedGpa5Sum += effectiveGpa5 * g.credits
      if (effectiveGpa4 != null) weightedGpa4Sum += effectiveGpa4 * g.credits
    }
    if (g.scoreNum != null) {
      weightedScoreCredits += g.credits
      weightedScoreSum += g.scoreNum * g.credits
    }
  }

  // 合并本学期预计期末成绩（用于推算新累计 GPA）
  if (opts?.projectedCourses?.length) {
    for (const p of opts.projectedCourses) {
      if (p.enabled === false) continue
      if (!Number.isFinite(p.credits) || p.credits <= 0) continue
      if (!Number.isFinite(p.score) || p.score < 0) continue
      const score = Math.min(100, Math.max(0, p.score))
      const passed = score >= 60
      count += 1
      if (passed) {
        passedCount += 1
        earnedCredits += p.credits
      } else {
        failedCount += 1
      }
      const g5 = gradeScoreToGpa5(score)
      const g4 = gradeScoreToGpa4(score)
      addCourse(termFilter || '预计学期', p.credits, p.credits * g5 * p.factor)
      weightedGpa5Sum += g5 * p.credits
      weightedGpa4Sum += g4 * p.credits
      weightedScoreCredits += p.credits
      weightedScoreSum += score * p.credits
    }
  }

  // 总学分绩点保留逐课合计，累计 GPA 则以已舍入的学期 GPA 加权。
  const roundGpa = (value: number) => Number((value + 1e-9).toFixed(2))
  const termSummaries = Array.from(terms, ([term, { credits, points }]) => ({
    term, totalCredits: credits, haustGpa: roundGpa(points / credits)
  }))
  const termPoints = termSummaries.reduce((sum, t) => sum + t.haustGpa * t.totalCredits, 0)

  return {
    termSummaries,
    count,
    passedCount,
    failedCount,
    totalCredits: Number((totalCredits + 1e-9).toFixed(2)),
    earnedCredits: Number((earnedCredits + 1e-9).toFixed(2)),
    totalCreditPoints: Number((totalCreditPoints + 1e-9).toFixed(2)),
    haustGpa: totalCredits > 0 ? roundGpa(termPoints / totalCredits) : 0,
    weightedScore: weightedScoreCredits > 0 ? Number((weightedScoreSum / weightedScoreCredits + 1e-9).toFixed(2)) : 0,
    gpa5: totalCredits > 0 ? roundGpa(weightedGpa5Sum / totalCredits) : 0,
    gpa4: totalCredits > 0 ? roundGpa(weightedGpa4Sum / totalCredits) : 0
  }
}

/** 河科大校园跑体测加分计算器（常规年级年度累计 / 大一新生学期累计） */
export function calcCampusRunBonus(
  runs: number,
  mode: 'regular' | 'freshman'
): { bonus: number; nextTarget: number | null; needMore: number } {
  const n = Math.max(0, Math.floor(Number(runs) || 0))
  const tiers =
    mode === 'freshman'
      ? [
          { min: 50, bonus: 1 },
          { min: 61, bonus: 2 },
          { min: 71, bonus: 3 },
          { min: 81, bonus: 4 },
          { min: 91, bonus: 5 }
        ]
      : [
          { min: 100, bonus: 1 },
          { min: 121, bonus: 2 },
          { min: 141, bonus: 3 },
          { min: 161, bonus: 4 },
          { min: 181, bonus: 5 }
        ]
  let bonus = 0
  let nextTarget: number | null = null
  for (const t of tiers) {
    if (n >= t.min) {
      bonus = t.bonus
    } else if (nextTarget === null) {
      nextTarget = t.min
    }
  }
  return {
    bonus,
    nextTarget,
    needMore: nextTarget !== null ? Math.max(0, nextTarget - n) : 0
  }
}

/** 河科大毕业体测总分测算：前3年平均×50% + 最后一年×50%（≥50分达标） */
export function calcGraduationFitnessScore(scores: {
  y1?: number | null
  y2?: number | null
  y3?: number | null
  y4?: number | null
}): { total: number | null; passed: boolean; firstThreeAvg: number | null } {
  const first3 = [scores.y1, scores.y2, scores.y3].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
  const firstThreeAvg = first3.length > 0 ? Number((first3.reduce((a, b) => a + b, 0) / first3.length + 1e-9).toFixed(2)) : null
  const y4 = typeof scores.y4 === 'number' && Number.isFinite(scores.y4) && scores.y4 >= 0 ? scores.y4 : null
  if (firstThreeAvg == null || y4 == null) {
    return { total: null, passed: false, firstThreeAvg }
  }
  const total = Number((firstThreeAvg * 0.5 + y4 * 0.5 + 1e-9).toFixed(2))
  return { total, passed: total >= 50, firstThreeAvg }
}

const fitnessUnitRe = /[(（]\s*(cm|厘米|m|米|kg|公斤|千克|kg\/m[²2]|ml|毫升|s|秒|次|个|分秒|分)\s*[)）]/i
const fitnessDefaults: Record<string, string> = {
  身高: 'cm', 体重: 'kg', BMI: 'kg/m²', 体重指数: 'kg/m²', 肺活量: 'ml',
  '50米跑': '秒', 坐位体前屈: 'cm', 立定跳远: 'cm', 引体向上: '个', 仰卧起坐: '个',
  '800米跑': '秒', '1000米跑': '秒', 附加分: '分'
}

export function normalizeFitnessRawValue(name: string, rawValue: string, headerUnit?: string): string {
  const raw = String(rawValue ?? '').trim()
  const key = name.replace(fitnessUnitRe, '').replace(/\s/g, '').replace(/^(?:1分钟|一分钟)/, '')
    .replace(/^(50|800|1000)米$/, '$1米跑').toUpperCase()
  const match = raw.match(/^(-?\d+(?:\.\d+)?)\s*(cm|厘米|m|米|kg|公斤|千克|kg\/m[²2]|ml|毫升|s|秒|次|个|分)?$/i)
  if (!match || !Object.hasOwn(fitnessDefaults, key)) return raw
  const [, digits, suffix] = match
  const value = Number(digits)
  const unit = suffix || headerUnit || name.match(fitnessUnitRe)?.[1]
  if (key === '立定跳远' || key === '身高') {
    const likelyMeters = key === '身高' ? value >= 1 && value <= 2.5 : value >= 0.8 && value <= 3.5
    if (unit ? /^(m|米)$/i.test(unit) : likelyMeters) return String(Number((value * 100).toFixed(2))) + ' cm'
    if (!unit || /^(cm|厘米)$/i.test(unit)) return digits + ' cm'
  }
  if (key === '800米跑' || key === '1000米跑') {
    const clock = digits.match(/^(\d{1,2})\.([0-5]\d)$/)
    if (clock && Number(clock[1]) < 16 && (!unit || unit === '分秒')) return clock[1] + ':' + clock[2]
  }
  return digits + ' ' + (unit || fitnessDefaults[key])
}

function fitnessMetric(label: string, value: string, score = '', level = '', header = ''): FitnessMetric {
  const headerUnit = label.match(fitnessUnitRe)?.[1] || header.match(fitnessUnitRe)?.[1]
  const name = label.replace(fitnessUnitRe, '').trim()
  return { name, headerUnit, rawValue: normalizeFitnessRawValue(name, value, headerUnit), score, level }
}

/**
 * 解析河科大体质测试系统（tzcs.haust.edu.cn）页面 HTML 中的学年总分与各体测单项
 */
export function parseFitnessHtml(html: string, pageUrl = ''): FitnessResult {
  const raw = String(html || '')
  const plainText = stripTags(raw)
  const records: FitnessRecord[] = []

  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi
  let m: RegExpExecArray | null
  while ((m = tableRe.exec(raw)) !== null) {
    const rows = extractTableRows(m[1])
    if (!rows.length) continue
    const header = rows[0].join('|')

    // 形态 A：单项明细表（项目名称 / 测试成绩 / 得分 / 等级）
    if (/项目|测试项|指标/.test(header) && /成绩|实测|原始|数值|得分|等级/.test(header)) {
      const idxItem = rows[0].findIndex((h) => /项目|测试项|指标/.test(h))
      const idxRaw = rows[0].findIndex((h) => /测试成绩|实测|原始|数值|成绩/.test(h))
      const idxScore = rows[0].findIndex((h) => /得分|分数|标准分/.test(h))
      const idxLevel = rows[0].findIndex((h) => /等级|评定/.test(h))
      const metrics: FitnessMetric[] = []
      let totalScore = ''
      let level = ''
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i]
        const name = (row[idxItem >= 0 ? idxItem : 0] || '').trim()
        if (!name) continue
        const rawValue = (row[idxRaw >= 0 ? idxRaw : 1] || '').trim()
        const score = (row[idxScore >= 0 ? idxScore : 2] || '').trim()
        const lv = (row[idxLevel >= 0 ? idxLevel : 3] || '').trim()
        if (/总分|综合评定|总评/.test(name)) {
          totalScore = score || rawValue
          level = lv
        } else {
          metrics.push(fitnessMetric(name, rawValue, score, lv, rows[0][idxRaw]))
        }
      }
      if (metrics.length || totalScore) {
        const yearMatch = plainText.match(/20\d\d\s*[-—~]\s*20\d\d\s*学年|20\d\d\s*年/)
        records.push({
          year: yearMatch ? yearMatch[0].replace(/\s+/g, '') : '最新体测',
          totalScore: totalScore || '—',
          level: level || '',
          metrics
        })
      }
      continue
    }

    // 形态 B：学年汇总表（学年 / 总分 / 等级 / 肺活量 / 50米 / ...）
    if (/学年|年度|学期|年级/.test(header) && /总分|综合|等级|肺活量|50米|跳远/.test(header)) {
      const headers = rows[0]
      const idxYear = headers.findIndex((h) => /学年|年度|学期|年级/.test(h))
      const idxTotal = headers.findIndex((h) => /总分|综合分|总成绩|标准分/.test(h))
      const idxLevel = headers.findIndex((h) => /等级|评定/.test(h))
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i]
        const year = (row[idxYear] || '').trim()
        if (!year || (!/20\d\d|大[一二三四]|第[一二三四]/.test(year) && row.every((c) => !/\d/.test(c)))) continue
        const metrics: FitnessMetric[] = []
        for (let c = 0; c < headers.length; c++) {
          if (c === idxYear || c === idxTotal || c === idxLevel) continue
          const val = (row[c] || '').trim()
          if (val && val !== '--' && val !== '-') {
            metrics.push(fitnessMetric(headers[c], val))
          }
        }
        records.push({
          year,
          totalScore: (row[idxTotal] || '').trim() || '—',
          level: (row[idxLevel] || '').trim(),
          metrics
        })
      }
      continue
    }

    // 形态 C：键值对明细表（如 身高|175|体重|65 或 肺活量|4300）
    const metricKeyRe = /^(身高|体重|BMI|体重指数|肺活量|50米跑?|立定跳远|坐位体前屈|引体向上|(?:1分钟|一分钟)?仰卧起坐|800米跑?|1000米跑?|总分|标准分|附加分|总成绩|综合评定|等级)[:：]?$/i
    const kvMetrics: FitnessMetric[] = []
    let kvTotal = ''
    let kvLevel = ''
    for (const row of rows) {
      for (let c = 0; c < row.length - 1; c++) {
        const key = (row[c] || '').replace(/[:：]/g, '').trim()
        const val = (row[c + 1] || '').trim()
        if (!key || !val || !metricKeyRe.test(key.replace(fitnessUnitRe, '').trim())) continue
        if (/总分|标准分|总成绩/.test(key)) {
          if (!kvTotal) kvTotal = val
        } else if (/综合评定|等级/.test(key)) {
          if (!kvLevel) kvLevel = val
        } else {
          if (!/^-?\d/.test(val)) continue
          kvMetrics.push(fitnessMetric(key, val))
        }
        c += 1
      }
    }
    if (kvMetrics.length >= 2 || (kvMetrics.length && kvTotal)) {
      const yearMatch = plainText.match(/20\d\d\s*[-—~]\s*20\d\d\s*学年|20\d\d\s*年度?/)
      records.push({
        year: yearMatch ? yearMatch[0].replace(/\s+/g, '') : '体测成绩',
        totalScore: kvTotal || '—',
        level: kvLevel,
        metrics: kvMetrics
      })
    }
  }

  // 形态 D：非表格（div 卡片 / 列表 / 纯文本行）通用兜底解析
  if (records.length === 0) {
    const rawLines = raw
      .replace(/<script[\s\S]*?<\/script>/gi, '\n')
      .replace(/<style[\s\S]*?<\/style>/gi, '\n')
      .replace(/<\/?(?:tr|div|p|li|dd|dt|h\d|br|section|article|td|th)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .split(/\r?\n/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean)

    // 同行和跨行使用同一组标签与完整数值，禁止从小数点后重新起匹配。
    const distance = /(?<![\d.])\d{1,3}(?:\.\d+)?(?![\d.])(?:\s*(?:cm|厘米|m|米))?/i
    const endurance = /(?<![\d.])(?:\d{1,2}[:：'′分.]\d{1,2}["″秒]?|\d{3}(?:\.\d+)?(?:\s*(?:s|秒))?)(?![\d.])/i
    const labelDefs: [string, RegExp, RegExp][] = [
      ['身高', /^身高/, distance],
      ['体重', /^体重(?!指数)/, /(?<![\d.])\d{2,3}(?:\.\d+)?(?![\d.])(?:\s*(?:kg|公斤|千克))?/i],
      ['BMI', /^(?:BMI|体重指数)/i, /(?<![\d.])\d{1,2}(?:\.\d+)?(?![\d.])(?:\s*kg\/m[²2])?/i],
      ['肺活量', /^肺活量/, /(?<![\d.])\d{3,5}(?![\d.])(?:\s*(?:ml|毫升))?/i],
      ['50米跑', /^50\s*米跑?/, /(?<![\d.])\d{1,2}(?:\.\d+)?(?![\d.])(?:\s*(?:s|秒))?/i],
      ['坐位体前屈', /^坐位体前屈/, /(?<![\d.])-?\d{1,2}(?:\.\d+)?(?![\d.])(?:\s*(?:cm|厘米))?/i],
      ['立定跳远', /^立定跳远/, distance],
      ['引体向上', /^引体向上/, /(?<![\d.])\d{1,2}(?![\d.])(?:\s*(?:个|次))?/],
      ['仰卧起坐', /^(?:一分钟|1分钟)?仰卧起坐/, /(?<![\d.])\d{1,2}(?![\d.])(?:\s*(?:个|次))?/],
      ['800米跑', /^800\s*米跑?/, endurance],
      ['1000米跑', /^1000\s*米跑?/, endurance]
    ]

    const foundMetrics: FitnessMetric[] = []
    const seenMetric = new Set<string>()
    let fallbackTotal = ''
    let fallbackLevel = ''

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i]
      const next = rawLines[i + 1] || ''

      if (!fallbackTotal) {
        const tm = line.match(/(?:总分|标准分|总成绩|体测总分|学年总分)\s*[:：]?\s*(?<![\d.])(\d{1,3}(?:\.\d+)?)(?![\d.])/)
        if (tm) fallbackTotal = tm[1]
        else if (/^(?:总分|标准分|总成绩|体测总分|学年总分)[:：]?$/.test(line) && /^\d{1,3}(?:\.\d+)?$/.test(next)) {
          fallbackTotal = next
        }
      }
      if (!fallbackLevel) {
        const lm = line.match(/(?:等级|综合评定|评定等级)\s*[:：]?\s*(优秀|良好|及格|不及格)/)
        if (lm) fallbackLevel = lm[1]
        else if (/^(?:等级|综合评定|评定等级)[:：]?$/.test(line) && /^(优秀|良好|及格|不及格)$/.test(next)) {
          fallbackLevel = next
        }
      }

      for (const [name, labelRe, valueRe] of labelDefs) {
        const label = line.match(labelRe)
        if (!label || seenMetric.has(name)) continue
        const rest = line.slice(label[0].length).trim()
        const annotation = rest.match(/^[(（][^）)]*[)）]/)?.[0] ?? ''
        const inline = rest.slice(annotation.length).replace(/^\s*[:：]?\s*/, '')
        if (!inline && /^(?:50|800|1000)\s*米跑?/.test(next)) continue
        const value = (inline || next).match(valueRe)
        if (!value || value.index !== 0) continue
        const after = inline ? inline.slice(value[0].length) : rawLines[i + 2] || ''
        const score = inline
          ? after.match(/(?<![\d.])(\d{1,3}(?:\.\d+)?)(?![\d.])\s*分/)
          : after.match(/^(\d{1,3}(?:\.\d+)?)\s*分?$/)
        const level = after.match(/优秀|良好|不及格|及格/)?.[0] ?? ''
        foundMetrics.push(fitnessMetric(name, value[0], score && Number(score[1]) <= 120 ? score[1] : '', level, annotation))
        seenMetric.add(name)
      }
    }

    if (foundMetrics.length >= 2 || (foundMetrics.length >= 1 && fallbackTotal)) {
      const yearMatch = plainText.match(/20\d\d\s*[-—~]\s*20\d\d\s*学年|20\d\d\s*年度?/)
      records.push({
        year: yearMatch ? yearMatch[0].replace(/\s+/g, '') : '最新体测',
        totalScore: fallbackTotal || '—',
        level: fallbackLevel,
        metrics: foundMetrics
      })
    }
  }

  return {
    fetchedAt: new Date().toISOString(),
    pageUrl,
    records
  }
}

const FITNESS_CACHE_KEY = 'haust:fitness:v1'

export function readCachedFitness(): FitnessResult | null {
  try {
    const raw = localStorage.getItem(FITNESS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FitnessResult
    return parsed && Array.isArray(parsed.records) ? parsed : null
  } catch {
    return null
  }
}

export function writeCachedFitness(data: FitnessResult): void {
  try {
    localStorage.setItem(FITNESS_CACHE_KEY, JSON.stringify(data))
  } catch {
    // ignore
  }
}

export function clearCachedFitness(): void {
  try {
    localStorage.removeItem(FITNESS_CACHE_KEY)
    localStorage.removeItem('haust:fitness:lastUrl')
  } catch {
    // ignore
  }
}

export type { GradesResult }
