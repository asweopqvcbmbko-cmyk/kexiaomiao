import type {
  EvaluationGapConflict,
  EvaluationPresetId,
  EvaluationRow,
  EvaluationRules,
  EvaluationValidation
} from '../types/evaluation.ts'

export const DEFAULT_EVALUATION_RULES: EvaluationRules = {
  minScore: 60,
  maxScore: 100,
  minGap: 0.2,
  highThreshold: 90,
  maxHighRatio: 0.4
}

export const EVALUATION_COMMENT_POOL: readonly string[] = [
  '老师备课充分，讲解条理清晰，重点突出。',
  '授课耐心细致，课堂氛围融洽，收获很多。',
  '内容扎实，理论联系实际，答疑及时认真。',
  '教学态度严谨负责，讲解通俗易懂。',
  '课程结构合理，案例丰富，学习体验很好。',
  '老师亲和力强，注重引导思考，值得推荐。'
]

function toScaled(value: number): number {
  return Math.round(value * 100)
}

function fmtScoreScaled(scaled: number): string {
  const fixed = (scaled / 100).toFixed(2)
  return fixed.replace(/\.?0+$/, '')
}

function fmtScoreOneDecimal(value: number): string {
  const rounded = Math.round(value * 100) / 100
  if (Number.isInteger(rounded)) return rounded.toFixed(1)
  return rounded.toFixed(2).replace(/0$/, '')
}

export function parseEvaluationRuleText(text: string): EvaluationRules {
  const normalized = (text || '').normalize('NFKC').replace(/\s+/g, ' ')
  const rangeMatch = normalized.match(/打分区间\s*(\d{1,3}(?:\.\d+)?)\s*[-~—–至]\s*(\d{1,3}(?:\.\d+)?)/)
  const gapMatch = normalized.match(/分差不能小于\s*(\d+(?:\.\d+)?)/)
  const ratioMatch = normalized.match(/(\d{1,3}(?:\.\d+)?)\s*分以上人数占比上限\s*(\d{1,3}(?:\.\d+)?)\s*%/)

  const minScore = rangeMatch ? Number(rangeMatch[1]) : DEFAULT_EVALUATION_RULES.minScore
  const maxScore = rangeMatch ? Number(rangeMatch[2]) : DEFAULT_EVALUATION_RULES.maxScore
  const minGap = gapMatch ? Number(gapMatch[1]) : DEFAULT_EVALUATION_RULES.minGap
  const highThreshold = ratioMatch ? Number(ratioMatch[1]) : DEFAULT_EVALUATION_RULES.highThreshold
  const maxHighRatio = ratioMatch ? Number(ratioMatch[2]) / 100 : DEFAULT_EVALUATION_RULES.maxHighRatio

  const safeMin = Number.isFinite(minScore) && minScore >= 0 && minScore < 100 ? minScore : DEFAULT_EVALUATION_RULES.minScore
  const safeMax = Number.isFinite(maxScore) && maxScore > safeMin && maxScore <= 150 ? maxScore : DEFAULT_EVALUATION_RULES.maxScore
  const safeGap = Number.isFinite(minGap) && minGap >= 0 && minGap <= 10 ? minGap : DEFAULT_EVALUATION_RULES.minGap
  const safeHigh = Number.isFinite(highThreshold) && highThreshold > safeMin && highThreshold < safeMax
    ? highThreshold
    : DEFAULT_EVALUATION_RULES.highThreshold
  const safeRatio = Number.isFinite(maxHighRatio) && maxHighRatio >= 0 && maxHighRatio <= 1
    ? maxHighRatio
    : DEFAULT_EVALUATION_RULES.maxHighRatio

  const snippetMatch = normalized.match(/满分[^。；\n]{0,80}(?:上限\s*\d+(?:\.\d+)?%)/)
  return {
    minScore: safeMin,
    maxScore: safeMax,
    minGap: safeGap,
    highThreshold: safeHigh,
    maxHighRatio: safeRatio,
    ...(snippetMatch ? { rawRuleText: snippetMatch[0].trim() } : {})
  }
}

export function parseScoreInput(raw: string): number | null {
  const value = (raw ?? '').trim()
  if (!value || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export function validateEvaluationDraft(
  rows: readonly EvaluationRow[],
  scores: Readonly<Record<string, string>>,
  comments: Readonly<Record<string, string>> = {},
  rules: EvaluationRules = DEFAULT_EVALUATION_RULES
): EvaluationValidation {
  const totalCount = rows.length
  const minScaled = toScaled(rules.minScore)
  const maxScaled = toScaled(rules.maxScore)
  const minGapScaled = toScaled(rules.minGap)
  const highScaled = toScaled(rules.highThreshold)
  const maxHighCount = Math.floor(totalCount * rules.maxHighRatio + 1e-9)

  const missingFields: string[] = []
  const outOfRangeFields: string[] = []
  const tooLongCommentFields: string[] = []
  const validEntries: Array<{ field: string; name: string; scaled: number }> = []
  let highCount = 0

  for (const row of rows) {
    const rawScore = scores[row.scoreField] ?? ''
    const parsed = parseScoreInput(rawScore)
    if (parsed === null) {
      missingFields.push(row.scoreField)
    } else {
      const scaled = toScaled(parsed)
      if (scaled < minScaled || scaled > maxScaled) {
        outOfRangeFields.push(row.scoreField)
      } else {
        if (scaled >= highScaled) highCount += 1
        validEntries.push({
          field: row.scoreField,
          name: `${row.courseName}（${row.teacherName}）`,
          scaled
        })
      }
    }

    const comment = comments[row.contentField] ?? ''
    const maxLen = row.maxCommentLength > 0 ? row.maxCommentLength : 200
    if (comment.length > maxLen) {
      tooLongCommentFields.push(row.contentField)
    }
  }

  const gapConflictSet = new Set<string>()
  const gapConflictPairs: EvaluationGapConflict[] = []
  if (minGapScaled > 0 && validEntries.length > 1) {
    const sorted = [...validEntries].sort((a, b) => b.scaled - a.scaled)
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        const diffScaled = sorted[i].scaled - sorted[j].scaled
        if (diffScaled < minGapScaled) {
          gapConflictSet.add(sorted[i].field)
          gapConflictSet.add(sorted[j].field)
          gapConflictPairs.push({
            aField: sorted[i].field,
            bField: sorted[j].field,
            aName: sorted[i].name,
            bName: sorted[j].name,
            diff: diffScaled / 100
          })
        } else {
          break
        }
      }
    }
  }

  const overHighQuota = highCount > maxHighCount
  const filledCount = validEntries.length
  const highRatio = totalCount > 0 ? highCount / totalCount : 0
  const issues: string[] = []

  if (totalCount === 0) issues.push('暂无可提交的评教课程')
  if (missingFields.length > 0) issues.push(`还有 ${missingFields.length} 位老师未填写有效分数`)
  if (outOfRangeFields.length > 0) {
    issues.push(`有 ${outOfRangeFields.length} 项分数不在 ${rules.minScore}-${rules.maxScore} 区间`)
  }
  if (gapConflictPairs.length > 0) {
    const first = gapConflictPairs[0]
    issues.push(
      `有 ${gapConflictSet.size} 项分差不足 ${rules.minGap}（如 ${first.aName} 与 ${first.bName} 相差 ${first.diff.toFixed(2).replace(/\.?0+$/, '') || '0'}）`
    )
  }
  if (overHighQuota) {
    issues.push(`${rules.highThreshold} 分及以上共 ${highCount} 人，超过上限 ${maxHighCount} 人（${Math.round(rules.maxHighRatio * 100)}%）`)
  }
  if (tooLongCommentFields.length > 0) {
    issues.push(`有 ${tooLongCommentFields.length} 条评语超过字数上限`)
  }

  return {
    valid: totalCount > 0 && issues.length === 0,
    filledCount,
    totalCount,
    missingFields,
    outOfRangeFields,
    tooLongCommentFields,
    gapConflictFields: [...gapConflictSet],
    gapConflictPairs,
    highCount,
    maxHighCount,
    highRatio,
    overHighQuota,
    issues
  }
}

function pickStepScaled(
  highCount: number,
  lowCount: number,
  highStartScaled: number,
  lowStartScaled: number,
  rules: EvaluationRules
): number {
  const minScaled = toScaled(rules.minScore)
  const highScaled = toScaled(rules.highThreshold)
  const minGapScaled = Math.max(1, toScaled(rules.minGap))
  const candidates = [50, 40, 30, 25, 20, minGapScaled]
    .filter((step) => step >= minGapScaled)
    .sort((a, b) => b - a)

  for (const step of candidates) {
    const highFits = highCount <= 0 || highStartScaled - (highCount - 1) * step > highScaled
    const lowFits = lowCount <= 0 || lowStartScaled - (lowCount - 1) * step >= minScaled
    const bridgeFits = highCount <= 0 || lowCount <= 0 || (highStartScaled - (highCount - 1) * step) - lowStartScaled >= minGapScaled
    if (highFits && lowFits && bridgeFits) return step
  }
  return minGapScaled
}

export function generateCompliantScores(
  rows: readonly EvaluationRow[],
  preset: EvaluationPresetId = 'high_gradient',
  rules: EvaluationRules = DEFAULT_EVALUATION_RULES
): Record<string, string> {
  const result: Record<string, string> = {}
  const n = rows.length
  if (n === 0) return result

  const minScaled = toScaled(rules.minScore)
  const maxScaled = toScaled(rules.maxScore)
  const highScaled = toScaled(rules.highThreshold)
  const minGapScaled = Math.max(1, toScaled(rules.minGap))
  const maxHigh = Math.floor(n * rules.maxHighRatio + 1e-9)

  const targetHigh = preset === 'gentle_gradient'
    ? Math.min(maxHigh, Math.floor(n * 0.2 + 1e-9))
    : maxHigh
  const highCount = Math.max(0, Math.min(maxHigh, targetHigh))
  const lowCount = n - highCount

  let highStartScaled = Math.min(maxScaled, toScaled(preset === 'high_gradient' ? 98 : preset === 'balanced_gradient' ? 95 : 93))
  let lowStartScaled = Math.min(highScaled - 1, toScaled(preset === 'high_gradient' ? 89.5 : preset === 'balanced_gradient' ? 88.5 : 87.5))

  if (highCount > 0 && lowCount > 0 && highStartScaled <= highScaled) {
    highStartScaled = Math.min(maxScaled, highScaled + minGapScaled)
  }

  let stepScaled = pickStepScaled(highCount, lowCount, highStartScaled, lowStartScaled, rules)

  // If the regular tier needs more headroom (very large N), push start closer to 89.9
  if (lowCount > 0 && lowStartScaled - (lowCount - 1) * stepScaled < minScaled) {
    const tightLowStart = highScaled - Math.max(10, Math.min(50, Math.floor(minGapScaled / 2)))
    lowStartScaled = Math.max(minScaled + (lowCount - 1) * minGapScaled, Math.min(highScaled - 1, tightLowStart))
    const maxLowStep = lowCount > 1 ? Math.floor((lowStartScaled - minScaled) / (lowCount - 1)) : stepScaled
    stepScaled = Math.max(minGapScaled, Math.min(stepScaled, maxLowStep))
  }

  // If the high tier needs more headroom, lift highStart toward maxScore and cap step
  if (highCount > 0 && highStartScaled - (highCount - 1) * stepScaled <= highScaled) {
    highStartScaled = maxScaled
    const availableHigh = Math.max(0, maxScaled - (highScaled + 1))
    const maxHighStep = highCount > 1 ? Math.floor(availableHigh / (highCount - 1)) : stepScaled
    if (maxHighStep >= minGapScaled) {
      stepScaled = Math.max(minGapScaled, Math.min(stepScaled, maxHighStep))
    }
  }

  // Compute exact regular scores first, then place high tier above threshold & bridge gap
  const highScores: number[] = []
  const lowScores: number[] = []

  if (lowCount > 0) {
    const lowStep = lowCount > 1
      ? Math.max(minGapScaled, Math.min(stepScaled, Math.floor((lowStartScaled - minScaled) / (lowCount - 1))))
      : stepScaled
    const safeLowStart = Math.max(minScaled + (lowCount - 1) * lowStep, Math.min(highScaled - 1, lowStartScaled))
    for (let i = 0; i < lowCount; i += 1) {
      lowScores.push(Math.max(minScaled, safeLowStart - i * lowStep))
    }
  }

  if (highCount > 0) {
    const floorHigh = lowScores.length > 0
      ? Math.max(highScaled + 1, lowScores[0] + minGapScaled)
      : highScaled + 1
    const highStep = highCount > 1
      ? Math.max(minGapScaled, Math.min(stepScaled, Math.floor((maxScaled - floorHigh) / (highCount - 1))))
      : stepScaled
    const idealStart = Math.min(maxScaled, highStartScaled)
    const minNeededStart = floorHigh + (highCount - 1) * highStep
    const safeHighStart = Math.min(maxScaled, Math.max(idealStart, minNeededStart))
    for (let i = 0; i < highCount; i += 1) {
      highScores.push(Math.min(maxScaled, Math.max(minScaled, safeHighStart - i * highStep)))
    }
  }

  const combined = [...highScores, ...lowScores]
  for (let i = 0; i < n; i += 1) {
    result[rows[i].scoreField] = fmtScoreOneDecimal(combined[i] / 100)
  }

  // Final safety check: if rounding caused any gap issue with unusual custom rules, pack uniformly
  const check = validateEvaluationDraft(rows, result, {}, rules)
  if (!check.valid && minGapScaled > 0) {
    const packed: Record<string, string> = {}
    const topLow = Math.min(highScaled - 1, maxScaled)
    for (let i = 0; i < lowCount; i += 1) {
      packed[rows[highCount + i].scoreField] = fmtScoreScaled(Math.max(minScaled, topLow - i * minGapScaled))
    }
    const bottomHigh = Math.max(highScaled + 1, (lowCount > 0 ? Math.max(minScaled, topLow) + minGapScaled : highScaled + 1))
    for (let i = 0; i < highCount; i += 1) {
      packed[rows[i].scoreField] = fmtScoreScaled(Math.min(maxScaled, bottomHigh + (highCount - 1 - i) * minGapScaled))
    }
    return packed
  }

  return result
}

export function generateDefaultComments(rows: readonly EvaluationRow[]): Record<string, string> {
  const result: Record<string, string> = {}
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    const comment = EVALUATION_COMMENT_POOL[i % EVALUATION_COMMENT_POOL.length]
    const maxLen = row.maxCommentLength > 0 ? row.maxCommentLength : 200
    result[row.contentField] = comment.slice(0, maxLen)
  }
  return result
}
