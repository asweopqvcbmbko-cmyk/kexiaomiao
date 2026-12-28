import type { CourseTable, GradesResult, Slot } from '../types'

export type PublicElectiveBucketId = 'humanities_science' | 'arts_pe' | 'career' | 'innovation' | 'mental_health'
export type PublicElectiveBucketStatus = 'done' | 'in_progress' | 'missing'
export type PublicElectiveCourseRef = {
  code: string
  name: string
  category: string
  credits: number
  term?: string
  source: 'passed' | 'enrolled' | 'elected'
}
export type RoundElectedCourseRef = {
  code?: string
  name: string
  category?: string
  credits: number
  term?: string
  preElected?: boolean
}
export type PublicElectiveBucketProgress = {
  id: PublicElectiveBucketId
  label: string
  shortLabel: string
  requiredCredits: number
  earnedCredits: number
  inProgressCredits: number
  projectedCredits: number
  remainingCredits: number
  remainingEarnedOnly: number
  status: PublicElectiveBucketStatus
  passedCourses: PublicElectiveCourseRef[]
  enrolledCourses: PublicElectiveCourseRef[]
}
export type PublicElectiveAudit = {
  requiredTotal: number
  earnedCappedTotal: number
  projectedCappedTotal: number
  earnedRawTotal: number
  inProgressRawTotal: number
  remainingTotal: number
  buckets: PublicElectiveBucketProgress[]
  missingBuckets: PublicElectiveBucketProgress[]
  inProgressBuckets: PublicElectiveBucketProgress[]
  doneBuckets: PublicElectiveBucketProgress[]
  hasGradeHistory: boolean
}
export type ElectiveProfile = { id: string; name: string; term: string; timeRange: string; notice: string; open: boolean; enterUrl: string }
export type ElectiveFetchOptions = { force?: boolean; reuseCatalog?: boolean }
export type ElectiveProfilesResult = {
  fetchedAt: string
  status: 'ok' | 'not_open' | 'eval_required' | 'auth_required' | 'rate_limited' | 'unsupported' | 'error'
  profiles: ElectiveProfile[]
  portalUrl: string
  message?: string
}
export type ElectiveCourse = {
  lessonId: string
  no: string
  code: string
  name: string
  credits: number
  teachers: string
  category: string
  publicBucket: PublicElectiveBucketId | null
  isPublicElective: boolean
  campus: string
  teachClass: string
  remark: string
  weeks: string
  slots: Slot[]
  scheduleText: string
  isOnline: boolean
  onlineLabel?: string
  limitCount: number | null
  stdCount: number | null
  elected: boolean
  preElected?: boolean
  fromOtherRound?: boolean
}
export type ElectiveDataResult = {
  fetchedAt: string
  profileId: string
  profileName?: string
  status: 'ok' | 'not_open' | 'eval_required' | 'auth_required' | 'captcha_required' | 'rate_limited' | 'unsupported' | 'error'
  courses: ElectiveCourse[]
  electedIds: string[]
  preElectedIds?: string[]
  otherElectedCourses?: ElectiveCourse[]
  termCreditLimit?: number | null
  termCreditsElected?: number | null
  captchaRequired: boolean
  portalUrl: string
  message?: string
}
export type ElectiveOperateAction = 'elect' | 'drop'
export type ElectiveOperateResult = {
  ok: boolean
  action: ElectiveOperateAction
  lessonId: string
  status: 'ok' | 'rejected' | 'eval_required' | 'auth_required' | 'captcha_required' | 'rate_limited' | 'unsupported' | 'error'
  message: string
  portalUrl?: string
}
export type ElectiveConflict = {
  withCourseName: string
  withCourseCode?: string
  source: 'timetable' | 'elected'
  weekday: number
  overlapWeeks: number[]
  overlapPeriods: number[]
  summary: string
}
export type ElectiveDuplicateKind = 'none' | 'already_passed' | 'currently_enrolled'
export type AnnotatedElectiveCourse = ElectiveCourse & {
  bucketProgress: PublicElectiveBucketProgress | null
  bucketStatus: PublicElectiveBucketStatus | null
  fillsMissingBucket: boolean
  conflicts: ElectiveConflict[]
  hasConflict: boolean
  duplicateKind: ElectiveDuplicateKind
  remainingSeats: number | null
  isFull: boolean
  isSelected: boolean
}
export type ElectiveTab = 'public' | 'major' | 'timetable' | 'enrolled'
export type ElectiveTimetableBlock = {
  weekday: number
  startUnit: number
  endUnit: number
  rowSpan: number
  kind: 'empty' | 'candidates' | 'elected' | 'pre_elected'
  scheduled: ElectiveCourse[]
  candidates: AnnotatedElectiveCourse[]
}
export type ElectiveTimetableGrid = {
  units: Array<{ unit: number; label: string }>
  cells: Record<string, ElectiveTimetableBlock | 'spanned'>
  unscheduledScheduled: ElectiveCourse[]
  unscheduledCandidateCount: number
}
export type ElectiveSortMode = 'online_first' | 'credit_desc' | 'need_first' | 'remain_desc' | 'no_conflict'
export type ElectiveFilterState = {
  tab: ElectiveTab
  bucket: PublicElectiveBucketId | 'all'
  onlyMissing: boolean
  onlyOnline: boolean
  hideConflicts: boolean
  onlyAvailable: boolean
  query: string
  sortMode: ElectiveSortMode
}
export type PublicElectiveCardMode = 'compact' | 'expanded' | 'interactive'
export type PublicElectiveCardProps = {
  audit: PublicElectiveAudit
  mode: PublicElectiveCardMode
  activeBucket?: PublicElectiveBucketId | 'all'
  onSelectBucket?: (bucket: PublicElectiveBucketId | 'all') => void
  onOpenCourseSelection?: (initialBucket?: PublicElectiveBucketId) => void
  onSyncGrades?: () => void
  syncingGrades?: boolean
  title?: string
  defaultExpanded?: boolean
}
export type CourseSelectionPageProps = {
  loggedIn: boolean
  demoMode?: boolean
  table: CourseTable | null
  gradesData: GradesResult | null
  gradesRefreshing?: boolean
  initialBucket?: PublicElectiveBucketId | 'all'
  onBack: () => void
  onLogin: () => void
  onRefreshGrades: () => void
  onRefreshCourses?: () => void
  onSyncRoundElected?: (courses: RoundElectedCourseRef[]) => void
  onOpenEvaluation?: () => void
  onToast?: (msg: string) => void
}
