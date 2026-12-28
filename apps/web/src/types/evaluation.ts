export type EvaluationRow = {
  index: number
  courseNo: string
  courseName: string
  category: string
  teacherName: string
  scoreField: string
  contentField: string
  teacherId: string
  lessonId: string
  initialScore: string
  initialComment: string
  maxCommentLength: number
}

export type EvaluationRules = {
  minScore: number
  maxScore: number
  minGap: number
  highThreshold: number
  maxHighRatio: number
  rawRuleText?: string
}

export type EvaluationFormResult = {
  fetchedAt: string
  status: 'ok' | 'done' | 'not_open' | 'auth_required' | 'rate_limited' | 'unsupported' | 'error'
  term?: string
  token: string
  actionPath: string
  hiddenFields: Record<string, string>
  rows: EvaluationRow[]
  rules: EvaluationRules
  portalUrl: string
  message?: string
}

export type EvaluationSubmitEntry = {
  scoreField: string
  contentField: string
  score: string
  comment: string
}

export type EvaluationSubmitPayload = {
  token: string
  actionPath: string
  hiddenFields?: Record<string, string>
  entries: EvaluationSubmitEntry[]
  rules?: EvaluationRules
}

export type EvaluationSubmitResult = {
  ok: boolean
  status: 'ok' | 'rejected' | 'auth_required' | 'rate_limited' | 'unsupported' | 'error'
  message: string
  portalUrl: string
}

export type EvaluationPresetId = 'high_gradient' | 'balanced_gradient' | 'gentle_gradient'

export type EvaluationGapConflict = {
  aField: string
  bField: string
  aName: string
  bName: string
  diff: number
}

export type EvaluationValidation = {
  valid: boolean
  filledCount: number
  totalCount: number
  missingFields: string[]
  outOfRangeFields: string[]
  tooLongCommentFields: string[]
  gapConflictFields: string[]
  gapConflictPairs: EvaluationGapConflict[]
  highCount: number
  maxHighCount: number
  highRatio: number
  overHighQuota: boolean
  issues: string[]
}

export type EvaluationPageProps = {
  loggedIn: boolean
  demoMode?: boolean
  onBack: () => void
  onLogin: () => void
  onOpenElectives?: () => void
  onToast?: (msg: string) => void
}
