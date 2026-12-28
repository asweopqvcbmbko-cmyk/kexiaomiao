type ChaoxingItem = {
  title: string
  course: string
  courseId: string
  status: string
  url: string
}

export type ChaoxingWork = ChaoxingItem & {
  workId: string
  clazzId: string
  leftTime: string
  uncommitted: boolean
  expired?: boolean
}

export type ChaoxingExam = ChaoxingItem & {
  examId: string
  classId: string
  timeLeft: string
  finished: boolean
  expired: boolean
}

export type ChaoxingTodo = (
  | (ChaoxingWork & { kind: 'work' })
  | (ChaoxingExam & { kind: 'exam' })
  | (ChaoxingItem & { kind: 'activity'; activeId: string; clazzId: string })
) & {
  minutes: number | null
  urgent: boolean
}

export type ChaoxingCourse = {
  courseId: string
  clazzId: string
  cpi: string
  courseName: string
  teacherName: string
  enc?: string
  pEnc?: string
}

export type ChaoxingActivity = {
  activeId: string
  activeType?: string
  title: string
  type: string
  status: string
  courseName: string
  courseId: string
  clazzId: string
  ongoing: boolean
  finished: boolean
  endTime?: string
  url: string
}

export type ChaoxingCourseProgress = {
  courseId: string
  clazzId: string
  courseName: string
  teacherName: string
  completedTasks: number
  totalTasks: number
  percent: number | null
  url: string
}

export type ChaoxingSettings = {
  ignoredCourses: string[]
  autoLoadActivities: boolean
  autoLoadProgress: boolean
  hideNonTaskActivities?: boolean
}

export type ChaoxingRecoveryState = 'recovering' | 'retryable' | 'no_credential' | 'risk_required' | 'manual_required'
export type ChaoxingRecoveryInfo = {
  state: ChaoxingRecoveryState
  retryAt?: number
  message?: string
}

type ChaoxingCourseResult = {
  loggedIn: boolean
  authRequired?: boolean
  recovery?: ChaoxingRecoveryInfo
  stale?: boolean
  courses: ChaoxingCourse[]
  fetchedAt: string
  error?: string
}

export type ChaoxingActivitiesResult = ChaoxingCourseResult & { activities: ChaoxingActivity[] }
export type ChaoxingProgressResult = ChaoxingCourseResult & { progress: ChaoxingCourseProgress[] }

export type ChaoxingCourseMaterialItem = {
  dataId: string
  objectId?: string
  name: string
  kind: 'folder' | 'file'
  ext?: string
  sizeText?: string
  dateText?: string
  folderEnc?: string
  previewUrl?: string
  downloadUrl?: string
}

export type ChaoxingCourseMaterialsResult = {
  loggedIn: boolean
  authRequired?: boolean
  recovery?: ChaoxingRecoveryInfo
  courseId: string
  clazzId: string
  folderId: string
  items: ChaoxingCourseMaterialItem[]
  fetchedAt: string
  error?: 'network' | 'parse'
}

export type CourseFileDownloadResult = {
  ok: boolean
  uri?: string
  fileName?: string
  size?: number
  mimeType?: string
  path?: string
  fallbackPreview?: boolean
  message?: string
}

export type ChaoxingDownloadRecord = {
  id: string
  fileName: string
  courseName: string
  size: number
  uri: string
  mimeType?: string
  path?: string
  savedAt: number
}

export type ChaoxingDashboard = {
  loggedIn: boolean
  failedSection?: 'works' | 'exams'
  cachedSectionAt?: string
  authRequired?: boolean
  recovery?: ChaoxingRecoveryInfo
  stale?: boolean
  error?: 'network' | 'parse'
  works: ChaoxingWork[]
  exams: ChaoxingExam[]
  fetchedAt: string
}

export type Slot = {
  weeks: string
  weekday: number
  periods: number[]
  room: string
}

export type Course = {
  no: string
  code: string
  name: string
  teacher: string
  credits: string
  hours: string
  weeks: string
  attendees: string
  category: string
  examType: string
  slots: Slot[]
}

export type Exam = {
  batch: string
  code: string
  name: string
  type: string
  date: string
  time: string
  room: string
  seat: string
  status: string
  note: string
}

export type CourseTable = {
  fetchedAt: string
  term: string
  courses: Course[]
  labs: Array<Record<string, string>>
  practice: Array<Record<string, string>>
}

export type SchoolLogin = { username: string; password: string; remember: boolean }

export type SessionStatus = {
  credentialSaved?: boolean
  loggedIn: boolean
  checkedAt: string
  url?: string
  studentName?: string
  currentWeek?: number | null
  pending?: boolean
  verified?: boolean
  hint?: string
}

export type CacheInfo = {
  fetchedAt: string | null
}

export type NoticeItem = {
  source: 'school' | 'news' | 'jwc' | 'cl' | (string & {})
  sourceName: string
  id: string
  title: string
  date: string
  dept: string
  url: string
}

export type NoticeBody = {
  title?: string
  text: string
  imgs?: string[]
  attachments?: Array<{ name: string; url: string }>
  date?: string
  url?: string
  sourceUrl?: string
  sourceKind?: string
  mirrored?: boolean
  failure?: 'auth' | 'network' | 'parse' | 'timeout'
  pageType?: string
  diagnostics?: Array<{ domain: string; pageType: string; result: string }>
  error?: string
}

export type CardInfo = {
  fetchedAt: string
  balance: string | null
  context?: string
  stale?: boolean
}

export type ClassroomWeek = {
  weekOfSemester: string
  startDay: string
  endDay: string
}

export type ClassroomMeta = {
  fetchedAt: string
  campus: string
  campuses: string[]
  buildings: string[]
  weeks: ClassroomWeek[]
  units: string[]
  error?: string
  authRequired?: boolean
}

export type ClassroomSlotItem = {
  building: string
  classroom: string
  campus: string
  roomType: string
  seat: number
  freeSlots: [boolean, boolean, boolean, boolean, boolean]
}

export type ClassroomDayQuery = {
  campus: string
  building: string
  date: string
  weekOfSemester: string
  startDateOfWeek: string
  endDateOfWeek: string
  weekday: number
  force?: boolean
}

export type ClassroomQueryResult = {
  fetchedAt: string
  campus: string
  building: string
  date: string
  weekOfSemester: string
  weekday: number
  rooms: ClassroomSlotItem[]
  stale?: boolean
  error?: string
  authRequired?: boolean
}

/** 充电桩：一行 = 一个楼栋（同一栋的多个平台点位已聚合） */
export type ChargerConnector = {
  connectorId: string
  status: 'AVAILABLE' | 'CHARGING' | 'OFFLINE' | 'FAULT' | 'UNKNOWN'
  power?: number | null
  elapsedMinutes?: number | null
  chargingSince?: string | null
  remainingMinutes?: number | null
  estimatedEndTime?: string | null
  elapsedSource?: string | null
  stationId?: string
}

export type ChargerJump = { name?: string | null; appId?: string | null }

export type ChargerRow = {
  area: string
  display: string
  raw: string
  /** 聚合键 provider|name|areaId，跨端 favKey（CONTRACT §4.5）。 */
  key?: string
  provider?: string
  providerName?: string
  areaId?: string
  zone?: string | null
  zoneLabel?: string
  stationIds?: string[]
  /** 原始站点名（详情接口按 name 查询用）。 */
  stationName?: string
  devices: string
  deviceCount: number
  points: number
  total: number
  free: number
  charging: number
  /** 真实距离（米）或 null；禁止使用 999999 之类的哨兵值。 */
  distance: number | null
  /** 后端原始距离（米）；null 表示服务端没给起点，界面必须显示「距离未知」。 */
  distanceMeters?: number | null
  lat?: number | null
  lng?: number | null
  maxElapsedMinutes?: number | null
  full?: boolean
  connectors?: ChargerConnector[]
  jump?: ChargerJump | null
  error?: string | null
}

export type ChargerAreaStat = {
  points: number
  devices: number
  total: number
  free: number
}

export type ChargerData = {
  fetchedAt: string
  anchor: { name: string; lat: number; lng: number }
  radius?: number
  rawDevices?: number
  /** 后端数据新鲜度（秒），唯一可信信号（CONTRACT §6.3）。 */
  ageSec?: number | null
  providers?: string[]
  rows: ChargerRow[]
  byArea: Record<string, ChargerAreaStat>
  totals: ChargerAreaStat
  coverageNote: string
  stale?: boolean
  /** true 表示本机离线缓存或启动快照；false 且 stale=true 表示服务端缓存延迟。 */
  localCache?: boolean
  error?: string
  blocked?: boolean
}

// Compatibility for untouched components. The retired service has no data model.
export type { InactiveTaskView as TaskData } from './types/inactive-task-view'
export type { AirconRoom, AirconElectricityReading, AirconElectricityResult, AirconElectricityService } from './types/aircon-electricity'
export type AuthRequest =
  | ({ platform: 'school' } & SchoolLogin)
  | { platform: 'chaoxing'; mode: 'password'; account: string; password: string; remember?: boolean }
  | { platform: 'chaoxing'; mode: 'sms'; account: string }
  | { platform: 'chaoxing'; mode: 'qr' }

export type AuthFailure = {
  reason: 'credentials' | 'locked' | 'captcha' | 'sms_code' | 'rate_limit' | 'timeout' |
    'network' | 'verification' | 'unsupported' | 'cancelled'
  message: string
}

export type CaptchaAnswer = { text: string } | { refresh: true }

export type AuthProgressEvent =
  | { type: 'stage'; message: string }
  | { type: 'captcha'; dataUrl: string; message: string; respond: (answer: CaptchaAnswer) => void }
  | { type: 'risk'; revealed: boolean }
  | { type: 'sms_sent'; retryAt: number; submit: (code: string) => void }
  | { type: 'qr'; status: 'waiting' | 'scanned' | 'confirmed' | 'expired'; dataUrl?: string; refresh: () => void }
  | ({ type: 'failure' } & AuthFailure)

export interface AuthOptions {
  signal: AbortSignal
  onProgress: (event: AuthProgressEvent) => void
}

export type AuthResult =
  | { ok: true; platform: 'school'; session: SessionStatus }
  | { ok: true; platform: 'chaoxing'; dashboard: ChaoxingDashboard }
  | ({ ok: false } & AuthFailure)

export type GalleryResult = { saved: boolean; message?: string }


export type ChargeSponsorEntry = {
  name: string
  amount: number | null
  date?: string
  note?: string
}

export type GradeRecord = {
  id: string
  term: string
  code: string
  name: string
  category: string
  credits: number
  scoreText: string
  scoreNum: number | null
  gpa: number | null
  passed: boolean
  makeup?: boolean
}

export type GradesResult = {
  fetchedAt: string
  pageUrl?: string
  grades: GradeRecord[]
  stale?: boolean
}

export type FitnessMetric = {
  headerUnit?: string
  name: string
  rawValue: string
  score: string
  level: string
}

export type FitnessRecord = {
  year: string
  totalScore: string
  level: string
  metrics: FitnessMetric[]
}

export type FitnessResult = {
  fetchedAt: string
  pageUrl?: string
  records: FitnessRecord[]
  stale?: boolean
}

export * from './types/electives'
export * from './types/evaluation'
