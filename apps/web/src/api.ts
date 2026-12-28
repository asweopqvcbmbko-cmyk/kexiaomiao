/**
 * 数据入口：所有真实数据都走主进程的 window.haust（Electron preload 注入）。
 * 浏览器里直接打开（没有 preload）时，每个方法都退化为「暂无数据」，不塞演示数据，
 * 这样界面上的空状态是诚实的。
 */
import type {
  AirconElectricityResult,
  AirconRoom,
  AuthOptions,
  AuthRequest,
  AuthResult,
  CardInfo,
  ChaoxingDashboard,
  ChargerData,
  ClassroomDayQuery,
  ClassroomMeta,
  ClassroomQueryResult,
  CourseTable,
  Exam,
  ElectiveDataResult,
  ElectiveFetchOptions,
  ElectiveOperateAction,
  ElectiveOperateResult,
  ElectiveProfilesResult,
  EvaluationFormResult,
  EvaluationSubmitPayload,
  EvaluationSubmitResult,
  FitnessResult,
  GalleryResult,
  GradesResult,
  NoticeBody,
  NoticeItem,
  SchoolLogin,
  SessionStatus,
  TaskData
} from './types'
import { removeRetiredWebData } from './android/retired-study-data'
import { createAirconElectricityService } from './android/lib/aircon-electricity'
import type { AirconRoomListQuery, AirconRoomListResult } from './types/aircon-electricity'
import type { DormElectricityResult, DormRoom, DormRoomListOptions, DormRoomListQuery, DormRoomListResult } from './types/dorm-electricity'

try { removeRetiredWebData() } catch { /* Storage can be disabled in a browser preview. */ }

export type Haust = NonNullable<Window['haust']>

const haust = (): Partial<Haust> | undefined => (typeof window !== 'undefined' ? window.haust : undefined)
/** 有没有接上数据服务（Electron 主进程 / 安卓 WebView 注入的 androidApi） */
export const isConnected = () => !!haust()
export const supportsCourseSelection = () => {
  const bridge = haust()
  return !!(bridge?.electiveProfiles && bridge.electiveData && bridge.electiveOperate && bridge.openElectivePortal)
}
export const supportsEvaluation = () => {
  const bridge = haust()
  return !!(bridge?.evaluationForm && bridge.evaluationSubmit && bridge.openEvaluationPortal)
}
export const supportsChaoxing = () => !!haust()?.chaoxingDashboard
export const supportsNativeAuth = () => !!haust()?.nativeAuth
export const supportsDormElectricity = () => !!haust()?.dormElectricity
export const supportsSaveImageToGallery = () => !!haust()?.saveImageToGallery

/**
 * 是不是跑在原生外壳（Capacitor）里。
 * 首次启动自动弹登录窗只在真机/模拟器上做；桌面版走自己的静默凭据登录，浏览器里没有数据层。
 */
export const isNativePlatform = () => {
  try {
    const cap = (window as any).Capacitor
    return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform())
  } catch (_) {
    return false
  }
}

async function guard<T>(fn: (() => Promise<T>) | undefined, fallback: T): Promise<T> {
  if (!fn) return fallback
  try {
    return await fn()
  } catch (_) {
    return fallback
  }
}

function electricityService() {
  const bridge = haust()
  if (bridge?.airconElectricity) return bridge.airconElectricity
  return bridge?.airconRequest ? createAirconElectricityService(localStorage, bridge.airconRequest) : undefined
}

export const supportsChargeBackend = () => !!haust()?.chargeSiteDetail
export const supportsChargeSponsors = () => !!haust()?.chargeAppSponsors

// 设备操作、读回确认和实时详情必须保留服务端错误，失败时不能伪造成功或空集合。
function chargeMethod<K extends keyof Haust>(key: K) {
  const method = haust()?.[key]
  if (!method) throw new Error('当前客户端未接入充电服务')
  return method
}

const electivePortal = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdElectCourse.action'
const electiveUnsupported = '当前客户端未接入教务选课'
const electiveUnavailable = '暂时无法连接教务，请稍后重试'
const evaluationPortal = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/quality/stdFinishEvaluate.action'
const evaluationUnsupported = '当前客户端未接入终结性评教'

export const data = {
  ai: () => haust()?.ai,
  nativeAuth: (request: AuthRequest, options: AuthOptions): Promise<AuthResult> => {
    const authenticate = haust()?.nativeAuth
    if (!authenticate) return Promise.resolve({ ok: false, reason: 'unsupported', message: '当前客户端不支持此登录方式' })
    return guard(() => authenticate(request, options), { ok: false, reason: 'network', message: '登录服务暂不可用，请重试' })
  },
  saveImageToGallery: (dataUrl: string, filename?: string) => guard<GalleryResult>(
    () => haust()?.saveImageToGallery?.(dataUrl, filename) ?? Promise.resolve({ saved: false, message: '当前客户端不支持保存到相册' }),
    { saved: false, message: '无法保存图片到相册' }
  ),
  airconRoom: () => guard<AirconRoom | null>(() => electricityService()?.getRoom() ?? Promise.resolve(null), null),
  saveAirconRoom: (room: AirconRoom | null) => guard(() => electricityService()?.saveRoom(room) ?? Promise.resolve(false), false),
  listAirconRooms: (query: AirconRoomListQuery) => {
    const fallback: AirconRoomListResult = { status: 'error', message: '未连接电控数据服务' }
    return guard(() => electricityService()?.listRooms(query) ?? Promise.resolve(fallback), fallback)
  },
  airconElectricity: () => guard<AirconElectricityResult | null>(() => electricityService()?.query() ?? Promise.resolve(null), null),
  dormRoom: () => guard<DormRoom | null>(() => haust()?.dormElectricity?.getRoom() ?? Promise.resolve(null), null),
  saveDormRoom: (room: DormRoom | null) => guard(() => haust()?.dormElectricity?.saveRoom(room) ?? Promise.resolve(false), false),
  listDormRooms: (query: DormRoomListQuery, opts?: DormRoomListOptions) => {
    const fallback: DormRoomListResult = { status: 'error', message: '未连接宿舍电费服务' }
    return guard(() => haust()?.dormElectricity?.listRooms(query, opts) ?? Promise.resolve(fallback), fallback)
  },
  dormElectricity: () => guard<DormElectricityResult | null>(() => haust()?.dormElectricity?.query() ?? Promise.resolve(null), null),
  authorizeDormElectricity: () => guard(() => haust()?.authorizeDormElectricity?.() ?? Promise.resolve(false), false),
  status: () => guard<SessionStatus | null>(haust()?.status, null),
  login: (schoolLogin?: SchoolLogin) => guard<SessionStatus | null>(() => haust()?.login?.(schoolLogin) ?? Promise.resolve(null), null),
  courses: () => guard<CourseTable | null>(haust()?.refreshCourses, null),
  exams: () => guard<{ fetchedAt: string; exams: Exam[] } | null>(haust()?.refreshExams, null),
  grades: () => guard<GradesResult | null>(haust()?.refreshGrades, null),
  electiveProfiles: async (opts?: ElectiveFetchOptions): Promise<ElectiveProfilesResult> => {
    const read = haust()?.electiveProfiles
    const empty = { fetchedAt: new Date().toISOString(), profiles: [], portalUrl: electivePortal }
    if (!read) return { ...empty, status: 'unsupported', message: electiveUnsupported }
    return guard<ElectiveProfilesResult>(() => read(opts), { ...empty, status: 'error', message: electiveUnavailable })
  },
  electiveData: async (profileId: string, opts?: ElectiveFetchOptions): Promise<ElectiveDataResult> => {
    const read = haust()?.electiveData
    const empty = { fetchedAt: new Date().toISOString(), profileId, courses: [], electedIds: [], captchaRequired: false, portalUrl: electivePortal }
    if (!read) return { ...empty, status: 'unsupported', message: electiveUnsupported }
    return guard<ElectiveDataResult>(() => read(profileId, opts), { ...empty, status: 'error', message: electiveUnavailable })
  },
  electiveOperate: async (profileId: string, lessonId: string, action: ElectiveOperateAction): Promise<ElectiveOperateResult> => {
    const operate = haust()?.electiveOperate
    const result = { ok: false, action, lessonId, portalUrl: electivePortal }
    if (!operate) return { ...result, status: 'unsupported', message: electiveUnsupported }
    return guard<ElectiveOperateResult>(() => operate(profileId, lessonId, action), {
      ...result, status: 'error', message: '未能确认操作结果，请先刷新已选课程'
    })
  },
  openElectivePortal: (url?: string) => guard(() => haust()?.openElectivePortal?.(url) ?? Promise.resolve(false), false),
  evaluationForm: async (): Promise<EvaluationFormResult> => {
    const read = haust()?.evaluationForm
    const empty: EvaluationFormResult = {
      fetchedAt: new Date().toISOString(),
      status: 'unsupported',
      token: '',
      actionPath: '/eams/quality/stdFinishEvaluate!saveAnswer.action',
      hiddenFields: {},
      rows: [],
      rules: { minScore: 60, maxScore: 100, minGap: 0.2, highThreshold: 90, maxHighRatio: 0.4 },
      portalUrl: evaluationPortal,
      message: evaluationUnsupported
    }
    if (!read) return empty
    return guard<EvaluationFormResult>(read, { ...empty, status: 'error', message: electiveUnavailable })
  },
  evaluationSubmit: async (payload: EvaluationSubmitPayload): Promise<EvaluationSubmitResult> => {
    const submit = haust()?.evaluationSubmit
    const fallback: EvaluationSubmitResult = {
      ok: false,
      status: 'unsupported',
      portalUrl: evaluationPortal,
      message: evaluationUnsupported
    }
    if (!submit) return fallback
    return guard<EvaluationSubmitResult>(() => submit(payload), {
      ...fallback,
      status: 'error',
      message: '未能确认评教提交结果，请刷新核对'
    })
  },
  openEvaluationPortal: (url?: string) => guard(() => haust()?.openEvaluationPortal?.(url) ?? Promise.resolve(false), false),
  syncFitness: () =>
    guard<{ ok: boolean; needPortal: boolean; data: FitnessResult | null }>(
      () => haust()?.syncFitness?.() ?? Promise.resolve({ ok: false, needPortal: true, data: null }),
      { ok: false, needPortal: true, data: null }
    ),
  openFitnessPortal: (url?: string, title?: string) =>
    guard<{ ok: boolean; data: FitnessResult | null }>(
      () => haust()?.openFitnessPortal?.(url, title) ?? Promise.resolve({ ok: false, data: null }),
      { ok: false, data: null }
    ),
  notices: () => guard<{ fetchedAt: string; items: NoticeItem[]; stale?: boolean } | null>(haust()?.refreshNotices, null),
  chargers: async (opts?: { poll?: boolean }): Promise<ChargerData | null> => haust()?.refreshChargers?.(opts) ?? null,
  tasks: async (_force = false): Promise<TaskData | null> => null,
  card: () => guard<CardInfo | null>(haust()?.refreshCard, null),
  classroomMeta: (campus?: string) =>
    guard<ClassroomMeta | null>(
      () => (haust()?.classroomMeta ? haust()!.classroomMeta!(campus) : Promise.resolve(null)),
      null
    ),
  classroomFree: (query: ClassroomDayQuery) =>
    guard<ClassroomQueryResult | null>(
      () => (haust()?.classroomFree ? haust()!.classroomFree!(query) : Promise.resolve(null)),
      null
    ),
  noticeBody: (item: NoticeItem) => guard<NoticeBody | null>(() => (haust()?.noticeBody ? (haust() as Haust).noticeBody(item) : Promise.resolve(null)), null),
  fetchNoticeImage: (url: string, referer?: string) =>
    guard<string | null>(() => (haust()?.fetchNoticeImage ? haust()!.fetchNoticeImage!(url, referer) : Promise.resolve(null)), null),
  cached: () => guard<Record<string, unknown> | null>(haust()?.cached, null),

  markDone: async (_key: string) => false,
  unmarkDone: async (_key: string) => false,
  clearDone: async () => false,
  clearCache: () => guard<boolean>(haust()?.clearCache, false),
  clearCred: () => guard<boolean>(haust()?.clearCred, false),
  clearChaoxing: () => guard<boolean>(haust()?.clearChaoxing, false),

  chaoxingLogin: () => guard(haust()?.chaoxingLogin, { loggedIn: false }),
  clearReloginCooldown: (platform?: 'school' | 'chaoxing') => {
    try { haust()?.clearReloginCooldown?.(platform) } catch { /* ignore */ }
  },
  chaoxingDashboard: (onWorks?: (works: ChaoxingDashboard['works']) => void, opts?: { bypassCooldown?: boolean }) =>
    guard(async () => await haust()?.chaoxingDashboard?.(onWorks, opts) ?? null, null),
  chaoxingActivities: (ignoredCourses?: string[]) =>
    guard(async () => await haust()?.chaoxingActivities?.(ignoredCourses) ?? null, null),
  chaoxingProgress: (ignoredCourses?: string[]) =>
    guard(async () => await haust()?.chaoxingProgress?.(ignoredCourses) ?? null, null),
  chaoxingCourses: () =>
    guard(async () => await haust()?.chaoxingCourses?.() ?? null, null),
  chaoxingCourseMaterials: (
    course: Pick<import('./types').ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'enc'>,
    folderId?: string,
    folderEnc?: string
  ) => guard(async () => await haust()?.chaoxingCourseMaterials?.(course, folderId, folderEnc) ?? null, null),
  downloadChaoxingMaterial: (
    course: Pick<import('./types').ChaoxingCourse, 'courseId' | 'clazzId' | 'cpi' | 'courseName'>,
    item: Pick<import('./types').ChaoxingCourseMaterialItem, 'dataId' | 'objectId' | 'name' | 'downloadUrl'>,
    onProgress?: (pct: number) => void
  ) => guard<import('./types').CourseFileDownloadResult>(
    async () => await haust()?.downloadChaoxingMaterial?.(course, item, onProgress)
      ?? { ok: false, fallbackPreview: true, message: '当前客户端暂不支持直接下载课程资料' },
    { ok: false, fallbackPreview: true, message: '资料下载失败，请重试' }
  ),
  openDownloadedFile: (uri: string, mimeType?: string) => guard<{ opened: boolean; message?: string }>(
    async () => await haust()?.openDownloadedFile?.(uri, mimeType) ?? { opened: false, message: '当前客户端不支持打开本地文件' },
    { opened: false, message: '无法打开文件' }
  ),
  chaoxingCourseCache: () => haust()?.chaoxingCourseCache?.(),
  credStatus: () => guard<{ saved: boolean; username: string; encryptionAvailable: boolean } | null>(haust()?.credStatus, null),

  openExternal: (url: string) => guard<boolean>(() => (haust()?.openExternal && url ? (haust() as Haust).openExternal!(url) : Promise.resolve(false)), false),
  openInApp: (url: string, title = '通知原文', downloadSubDir?: string) =>
    guard<boolean>(() => (haust()?.openInApp && url ? (haust() as Haust).openInApp!(url, title, downloadSubDir) : Promise.resolve(false)), false),
  launchApp: (packageName: string) =>
    guard<{ launched: boolean; installed: boolean }>(
      () => (haust()?.launchApp && packageName ? (haust() as Haust).launchApp!(packageName) : Promise.resolve({ launched: false, installed: false })),
      { launched: false, installed: false }
    ),

  /* ---------------- 充电后端（匿名设备，仅 charge.qianze.top） ---------------- */
  chargeAppConfig: async () => chargeMethod('chargeAppConfig')(),
  chargeRecordAdVisit: async (visit: import('./android/lib/charge-backend').ChargeAdVisit) => chargeMethod('chargeRecordAdVisit')(visit),
  chargeAppSponsors: async () => chargeMethod('chargeAppSponsors')(),
  chargeSiteDetail: async (...args: Parameters<NonNullable<Haust['chargeSiteDetail']>>) => chargeMethod('chargeSiteDetail')(...args),
  chargeFavorites: async (...args: Parameters<NonNullable<Haust['chargeFavorites']>>) => chargeMethod('chargeFavorites')(...args),
  chargeAddFavorite: async (...args: Parameters<NonNullable<Haust['chargeAddFavorite']>>) => chargeMethod('chargeAddFavorite')(...args),
  chargeRemoveFavorite: async (...args: Parameters<NonNullable<Haust['chargeRemoveFavorite']>>) => chargeMethod('chargeRemoveFavorite')(...args),
  chargeNotifySubs: async (...args: Parameters<NonNullable<Haust['chargeNotifySubs']>>) => chargeMethod('chargeNotifySubs')(...args),
  chargeAddNotifySub: async (...args: Parameters<NonNullable<Haust['chargeAddNotifySub']>>) => chargeMethod('chargeAddNotifySub')(...args),
  chargeRemoveNotifySub: async (...args: Parameters<NonNullable<Haust['chargeRemoveNotifySub']>>) => chargeMethod('chargeRemoveNotifySub')(...args),
  chargePollEvents: async (...args: Parameters<NonNullable<Haust['chargePollEvents']>>) => chargeMethod('chargePollEvents')(...args),
  chargeAckEvents: async (...args: Parameters<NonNullable<Haust['chargeAckEvents']>>) => chargeMethod('chargeAckEvents')(...args),
  chargeDeviceState: async (...args: Parameters<NonNullable<Haust['chargeDeviceState']>>) => chargeMethod('chargeDeviceState')(...args),
  chargeRotateDevice: async (...args: Parameters<NonNullable<Haust['chargeRotateDevice']>>) => chargeMethod('chargeRotateDevice')(...args),
  chargeRevokeDevice: async (...args: Parameters<NonNullable<Haust['chargeRevokeDevice']>>) => chargeMethod('chargeRevokeDevice')(...args),
  chargeTrackEvents: async (...args: Parameters<NonNullable<Haust['chargeTrackEvents']>>) => chargeMethod('chargeTrackEvents')(...args),
  chargeVisitorId: () => haust()?.chargeVisitorId?.() ?? ''
}

export const events = {
  onSession: (cb: (st: SessionStatus) => void) => (haust()?.onSession ? (haust() as Haust).onSession(cb) : () => {})
}
