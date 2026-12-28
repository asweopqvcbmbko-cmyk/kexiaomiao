import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Toaster } from 'sonner'
import { Icon } from './icons'
import { AboutModal, ConflictModal, CourseModal, ThemeModal } from './components/InfoModals'
import { ScheduleEditModal, type ScheduleEditDraft } from './components/ScheduleEditModal'
import type { HubTab } from './components/HekehuiHub'
import { Empty, Modal, PageHeader } from './components/ui'
import { NativeLogin } from './components/NativeLogin'
import { PullToRefresh } from './components/PullToRefresh'
import { UpdateAvailableModal, UpdateSettingsModal } from './components/UpdateModal'
import { haptic } from './haptics'
import {
  checkForAppUpdate,
  getCurrentAppVersion,
  localDayKey,
  readUpdateSettings,
  shouldAutoCheckToday,
  supportsAppUpdater,
  writeUpdateSettings,
  type AppVersionInfo,
  type ReleaseAsset,
  type UpdateSettings
} from './updater'
import { useAndroidBack, useToast } from './hooks'
import { HAUST_GUIDE_URL } from './campus-map'
import { Home } from './pages/Home'
import { DormBinding } from './components/DormBinding'
import { DormElecBinding } from './components/DormElecBinding'
import { ImmersiveUpdateView } from './components/ImmersiveUpdateView'
import { Onboarding, type OnboardingRevealAction } from './components/Onboarding'
const HekehuiHub = lazy(() => import('./components/HekehuiHub').then(m => ({ default: m.HekehuiHub })))
const AIPage = lazy(() => import('./pages/AIPage').then(m => ({ default: m.AIPage })))
const MentorsPage = lazy(() => import('./pages/MentorsPage').then((m) => ({ default: m.MentorsPage })))
const FoodPickerPage = lazy(() => import('./pages/FoodPickerPage').then((m) => ({ default: m.FoodPickerPage })))
const GradesPage = lazy(() => import('./pages/GradesPage').then((m) => ({ default: m.GradesPage })))
const FitnessPage = lazy(() => import('./pages/FitnessPage').then((m) => ({ default: m.FitnessPage })))
const ParcelsPage = lazy(() => import('./pages/ParcelsPage').then((m) => ({ default: m.ParcelsPage })))
const CourseSelectionPage = lazy(() => import('./pages/CourseSelectionPage').then((m) => ({ default: m.CourseSelectionPage })))
const EvaluationPage = lazy(() => import('./pages/EvaluationPage').then((m) => ({ default: m.EvaluationPage })))
import { CourseAlarmModal } from './components/CourseAlarmModal'
import { DdlAlertModal } from './components/DdlAlertModal'
import { TermReportModal } from './components/TermReportModal'
import { UJING_ALIPAY_APP } from './lib/alipay-shortcuts'
import {
  clearCourseAlarmPrefs,
  readCourseAlarmPrefs,
  writeCourseAlarmPrefs,
  type CourseAlarmPrefs
} from './lib/course-alarm'
import {
  clearDdlRescuePrefs,
  evaluateChaoxingDdl,
  readDdlRescuePrefs,
  writeDdlRescuePrefs,
  type DdlRescuePrefs
} from './lib/chaoxing-ddl'
import {
  clearStoredParcels,
  evaluateAfterClassParcels,
  mergeParcelNotices,
  readParcelPrefs,
  readStoredParcels,
  writeParcelPrefs,
  writeStoredParcels,
  type ParcelItem,
  type ParcelNotice,
  type ParcelPrefs
} from './lib/parcels'
import { useParcelImport } from './android/lib/parcel-import'
import { buildTermReport } from './lib/term-report'
import {
  readUsageStats,
  recordAppOpen,
  recordFeatureUse,
  recordParcelPicked
} from './lib/usage-stats'
import { detectDefaultCampus } from './campus-map'
import { ContributorHeaderPill } from './components/ContributorSupport'
import { readDauEnabled, setDauAppVersion, startDailyActiveReporter, subscribeDauEnabled, trackAppEvent } from './lib/dau'
import { clearDiagnosticLogs } from './lib/diagnostics'
import { clearCachedFitness, readCachedFitness } from './lib/grades'
import type { FitnessResult, GradesResult } from './types'
import { clearGradeDraft } from './lib/grade-draft'
import { clearExamResourcePrefs } from './lib/exam-resource-match'
import { computePublicElectiveAudit, inferTimetableTerm, normalizeTermKey } from './lib/electives'
import {
  clearDismissedExams,
  dismissAllFinishedExams,
  dismissFinishedExam,
  examDismissKey,
  isExamFinished,
  partitionExams,
  readDismissedExamKeys,
  restoreDismissedExam
} from './lib/exam-dismiss'
import type { PublicElectiveBucketId, RoundElectedCourseRef } from './types/electives'
import {
  isStudentRelevantNotice,
  readStudentNoticeFilter,
  writeStudentNoticeFilter
} from './lib/notice-filter'
import {
  applyScheduleEdits,
  clearScheduleEdits,
  countScheduleEdits,
  extractCustomId,
  hideScheduleSlot,
  isCustomCourseNo,
  readScheduleEdits,
  removeCustomScheduleItem,
  setScheduleSlotOverride,
  upsertCustomScheduleItem,
  type ScheduleEditsState
} from './lib/schedule-edits'
import { buildCalendarEvents } from './lib/calendar-export'
import {
  clearSystemCalendar,
  exportEventsAsIcs,
  isNativeCalendarSyncSupported,
  openSystemAlarmForCourse,
  syncEventsToSystemCalendar
} from './android/lib/calendar-sync'
import { buildWidgetSnapshot, syncCampusWidgetSnapshot } from './android/lib/campus-widget'
import { Dashboard, useChaoxingCourseData } from './pages/Dashboard'
import {
  CHAOXING_EXAM_SAFE_EVENT,
  CHAOXING_TODO_FILTER_EVENT,
  clearChaoxingDownloadHistory,
  clearChaoxingManualDone,
  filterByIgnoredCourses,
  getChaoxingExamKey,
  getChaoxingWorkKey,
  isChaoxingExamExpired,
  isChaoxingWorkExpired,
  readChaoxingExamSafeMode,
  readChaoxingIgnoredCourses,
  readChaoxingManualDone,
  writeChaoxingExamSafeMode
} from './android/lib/chaoxing'
import {
  cancelAllNativePush,
  consumePendingPushRoute,
  readNativePushPrefs,
  subscribeNativePushRoute,
  syncNativePushSchedules,
  writeNativePushPrefs,
  type NativePushPrefs,
  type NativePushRoute,
  type NativePushScheduleItem
} from './android/lib/native-push'
const Schedule = lazy(() => import('./pages/Schedule').then(m => ({ default: m.Schedule })))
import { Profile, type ProfileSubPage } from './pages/Profile'
const ClassroomsPage = lazy(() => import('./pages/Classrooms').then(m => ({ default: m.ClassroomsPage })))
import { CardPage, ExamPage, NoticesPage } from './pages/Subs'
import { ChargersPage } from './pages/ChargersPage'
import {
  ReleaseWelcomeModal,
  hasSeenReleaseWelcome,
  markReleaseWelcomeSeen
} from './components/ReleaseWelcomeModal'
import { markNewYear2027Seen, shouldAutoShowNewYear2027 } from './lib/newyear2027'
const NewYear2027Splash = lazy(() => import('./components/NewYear2027Splash'))
import { data, events, isConnected, isNativePlatform, supportsChaoxing, supportsChargeBackend, supportsCourseSelection, supportsDormElectricity, supportsNativeAuth } from './api'
import { createChargeNotifyPoller, createNativeNotifier } from './android/lib/charge-notify-poller'
import { shouldRefreshChargersOnFocus, shouldRunChargerPollTimer } from './android/lib/chargers'
import { clearChargeTrackerQueue, createChargeTracker, setChargeTracker } from './android/lib/charge-track'
import {
  formatChargeLiveSummary,
  getChargeLiveIslandStatus,
  isChargeLiveIslandSupported,
  openChargeLiveSettings,
  openChargeNotificationSettings,
  requestChargeLivePermission,
  setChargeBackgroundPoll,
  stopChargeLiveIsland,
  UNSUPPORTED_CHARGE_LIVE_STATUS,
  type ChargeLiveIslandStatus
} from './android/lib/charge-live-island'
import {
  COLLEGES, MAX_SUBSCRIBED_COLLEGES, isCollegeSource, readSubscribedColleges, writeSubscribedColleges
} from './college-notices'
import { buildDemoBundle, buildDemoChaoxingDashboard, buildDemoElectiveBundle, getDemoNoticeBody } from './demoData'
import {
  SWR_FAST_TTL_MS,
  SWR_SLOW_TTL_MS,
  clearHomeSnapshot,
  dismissDemoTipFlag,
  fingerprintAircon,
  fingerprintDorm,
  fingerprintCard,
  fingerprintChargers,
  fingerprintExam,
  fingerprintFocus,
  fingerprintNotices,
  markOnboardingCompleted,
  readBootState,
  readChaoxingSnapshot,
  setDemoModeFlag,
  writeHomeSnapshot,
  writeSavedTab,
  type AppTab,
  type CardKey,
  type SyncTimes
} from './snapshot'
import {
  bellTableLabel,
  cardView,
  chargerView,
  conflictGroups,
  daysUntil,
  examsSorted,
  periodTime,
  sessionsForWeek,
  scheduleExtras,
  anchorFromSession,
  computeCurrentWeek,
  type WeekAnchor,
  weekdayName,
  type ConflictGroup,
} from './adapters'
import { applyTheme, readTheme, watchSystemTheme, type Theme } from './theme'
import type { AuthOptions, AuthRequest, CardInfo, ChaoxingDashboard, ChargerData, CourseTable, Exam, NoticeBody, NoticeItem, SchoolLogin, SessionStatus } from './types'
import type { AirconRoom, AirconElectricityResult } from './types/aircon-electricity'
import type { DormRoom, DormElectricityResult } from './types/dorm-electricity'

type Tab = AppTab
type Sub = null | 'schedule' | 'notices' | 'card' | 'exam' | 'classrooms' | 'mentors' | 'food' | 'fitness' | 'ai' | 'parcels' | 'electives' | 'evaluation'

const READ_KEY = 'haust-kxm-read-v1'
const VIEW_KEY = 'haust-kxm-sched-view'
const ANCHOR_KEY = 'haust-kxm-anchor-v2'
const LEGACY_ANCHOR_KEY = 'haust-kxm-anchor'
const LEGACY_WEEK_KEY = 'haust-kxm-week'
/** 充电数据独立轮询间隔：后端读限流 120 RPM，60s 一次安全且足够。 */
const CHARGER_POLL_MS = 60 * 1000
const DEFAULT_ANCHOR: WeekAnchor = { week: 10, monday: '2026-11-02' }

const NAV: Array<[Tab, string, string]> = [
  ['home', '首页', 'home'],
  ['dashboard', '学习通', 'book'],
  ['resources', '资料', 'folder'],
  ['chargers', '充电桩', 'bolt'],
  ['profile', '我的', 'user']
]

function lsGet<T>(key: string, dflt: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? dflt : (JSON.parse(raw) as T)
  } catch (_) {
    return dflt
  }
}
function lsSet(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch (_) {}
}
const clock = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const todayWeekday = () => {
  const d = new Date().getDay()
  return d === 0 ? 7 : d
}
function loadAnchor(): WeekAnchor {
  try {
    localStorage.removeItem(LEGACY_ANCHOR_KEY)
    localStorage.removeItem(LEGACY_WEEK_KEY)
  } catch (_) {}
  const saved = lsGet<WeekAnchor | null>(ANCHOR_KEY, null)
  if (saved && Number.isInteger(Number(saved.week)) && Number(saved.week) >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(saved.monday || '')) {
    return { week: Number(saved.week), monday: saved.monday }
  }
  return DEFAULT_ANCHOR
}

function NoticeImage({ src, alt, referer }: { src: string; alt: string; referer?: string }) {
  const isVpn = /-haust-edu-cn-s\.haust\.edu\.cn/i.test(src)
  const [resolved, setResolved] = useState<string | null>(() => (isVpn ? null : src))
  const [failed, setFailed] = useState(false)
  const [lightbox, setLightbox] = useState(false)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const retriedRef = useRef(false)
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch'
    startX: number
    startY: number
    baseX: number
    baseY: number
    startDist: number
    baseScale: number
    lastTap: number
  }>({ mode: 'none', startX: 0, startY: 0, baseX: 0, baseY: 0, startDist: 0, baseScale: 1, lastTap: 0 })

  useEffect(() => {
    let alive = true
    retriedRef.current = false
    setFailed(false)
    if (!isVpn) {
      setResolved(src)
      return () => { alive = false }
    }
    setResolved(null)
    void data.fetchNoticeImage(src, referer).then((dataUrl) => {
      if (!alive) return
      if (dataUrl) {
        setResolved(dataUrl)
      } else {
        retriedRef.current = true
        setResolved(src)
      }
    })
    return () => { alive = false }
  }, [src, referer, isVpn])

  const openLightbox = () => {
    gestureRef.current.lastTap = 0
    gestureRef.current.mode = 'none'
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setLightbox(true)
  }

  const closeLightbox = () => {
    setLightbox(false)
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }

  const handleError = () => {
    if (!retriedRef.current) {
      retriedRef.current = true
      void data.fetchNoticeImage(src, referer).then((dataUrl) => {
        if (dataUrl) setResolved(dataUrl)
        else setFailed(true)
      })
      return
    }
    setFailed(true)
  }

  if (failed) {
    return (
      <div
        style={{
          margin: '10px 0',
          padding: '10px 12px',
          borderRadius: 10,
          background: 'var(--bg-soft, rgba(128,128,128,0.08))',
          color: 'var(--muted)',
          fontSize: 12,
          textAlign: 'center'
        }}
      >
        图片加载失败，可点击下方「打开原文」查看
      </div>
    )
  }

  if (!resolved) {
    return (
      <div
        aria-label="正在加载正文图片"
        style={{
          margin: '12px auto',
          height: 140,
          borderRadius: 10,
          background: 'var(--bg-soft, rgba(128,128,128,0.1))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--muted)',
          fontSize: 12
        }}
      >
        正在加载图片…
      </div>
    )
  }

  return (
    <>
      <img
        src={resolved}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={handleError}
        onClick={openLightbox}
        style={{ display: 'block', maxWidth: '100%', height: 'auto', margin: '12px auto', borderRadius: 8, cursor: 'zoom-in' }}
      />
      {lightbox && createPortal(
        <div
          data-notice-preview
          role="dialog"
          aria-modal="true"
          aria-label="图片全屏预览"
          onClick={(e) => {
            e.stopPropagation()
            if (e.target === e.currentTarget) closeLightbox()
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') closeLightbox()
            if (e.key === 'Tab') e.preventDefault()
          }}
          onTouchStart={(e) => {
            const g = gestureRef.current
            if (e.touches.length === 2) {
              const dx = e.touches[0].clientX - e.touches[1].clientX
              const dy = e.touches[0].clientY - e.touches[1].clientY
              g.mode = 'pinch'
              g.lastTap = 0
              g.startDist = Math.hypot(dx, dy) || 1
              g.baseScale = scale
            } else if (e.touches.length === 1) {
              const now = Date.now()
              if (now - g.lastTap < 280) {
                g.lastTap = 0
                if (scale > 1.1) {
                  setScale(1)
                  setOffset({ x: 0, y: 0 })
                } else {
                  setScale(2.2)
                }
                g.mode = 'none'
                return
              }
              g.lastTap = now
              if (scale > 1) {
                g.mode = 'pan'
                g.startX = e.touches[0].clientX
                g.startY = e.touches[0].clientY
                g.baseX = offset.x
                g.baseY = offset.y
              } else {
                g.mode = 'none'
              }
            }
          }}
          onTouchMove={(e) => {
            const g = gestureRef.current
            if (g.mode === 'pinch' && e.touches.length === 2) {
              const dx = e.touches[0].clientX - e.touches[1].clientX
              const dy = e.touches[0].clientY - e.touches[1].clientY
              const next = Math.max(1, Math.min(4, g.baseScale * (Math.hypot(dx, dy) / g.startDist)))
              setScale(next)
              if (next <= 1.02) setOffset({ x: 0, y: 0 })
            } else if (g.mode === 'pan' && e.touches.length === 1 && scale > 1) {
              setOffset({
                x: g.baseX + (e.touches[0].clientX - g.startX),
                y: g.baseY + (e.touches[0].clientY - g.startY)
              })
            }
          }}
          onTouchEnd={() => {
            gestureRef.current.mode = 'none'
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(6, 10, 18, 0.92)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            overscrollBehavior: 'contain',
            touchAction: 'none'
          }}
        >
          <button
            type="button"
            aria-label="关闭预览"
            autoFocus
            onClick={closeLightbox}
            style={{
              position: 'fixed',
              top: 'calc(env(safe-area-inset-top, 16px) + 14px)',
              right: 16,
              zIndex: 10000,
              width: 36,
              height: 36,
              borderRadius: 18,
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(255,255,255,0.14)',
              color: '#fff',
              fontSize: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            ×
          </button>
          <img
            src={resolved}
            alt={alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '96vw',
              maxHeight: 'min(86dvh, calc(100dvh - 124px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))',
              width: 'auto',
              height: 'auto',
              objectFit: 'contain',
              borderRadius: 6,
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: gestureRef.current.mode === 'none' ? 'transform 160ms ease-out' : 'none',
              userSelect: 'none'
            }}
          />
          <div
            style={{
              position: 'fixed',
              bottom: 'calc(env(safe-area-inset-bottom, 12px) + 16px)',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '5px 12px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
              color: 'rgba(255,255,255,0.85)',
              fontSize: 12,
              width: 'max-content',
              maxWidth: '94vw',
              textAlign: 'center',
              pointerEvents: 'none'
            }}
          >
            双指捏合或双击放大 · 点击空白处关闭
          </div>
        </div>,
        document.body
      )}
    </>
  )
}

export default function App() {
  /* ---------------- 冷启动同步状态判定（杜绝首帧闪烁） ---------------- */
  const [boot] = useState(() => readBootState())
  const [initialDemo] = useState(() => (boot.demoMode ? buildDemoBundle() : null))
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(boot.showOnboarding)
  const [onboardingStep, setOnboardingStep] = useState<number>(0)
  const [onboardingReplay, setOnboardingReplay] = useState<boolean>(boot.onboardingReplay)
  const [homeReveal, setHomeReveal] = useState<{
    top: number
    right: number
    bottom: number
    left: number
    radius: number
  } | null>(null)
  const [demoMode, setDemoMode] = useState<boolean>(boot.demoMode)
  const [chargerOpenKey, setChargerOpenKey] = useState<string | null>(null)
  const [showDemoTip, setShowDemoTip] = useState<boolean>(boot.showDemoTip)

  /* ---------------- 基础状态（恢复退出前 Tab 与快照） ---------------- */
  const [tab, setTab] = useState<Tab>(boot.savedTab)
  const [hubTab, setHubTab] = useState<HubTab>('resources')
  const gradesActive = tab === 'resources' && hubTab === 'gpa'
  useEffect(() => {
    if (tab !== 'resources') setHubTab('resources')
  }, [tab])
  const [sub, setSub] = useState<Sub>(null)
  const [theme, setTheme] = useState<Theme>(() => readTheme())
  const [refreshing, setRefreshing] = useState(false)
  const [syncStage, setSyncStage] = useState<'' | 'logging_in' | 'academic' | 'notices' | 'services'>('')
  const [lastSync, setLastSync] = useState<string>(() => boot.snapshot?.lastSync || '')

  /* ---------------- 真实数据 / 首帧快照 / 演示数据 ---------------- */
  const [status, setStatus] = useState<SessionStatus | null>(() => initialDemo?.status ?? boot.snapshot?.status ?? null)
  const [table, setTable] = useState<CourseTable | null>(() => initialDemo?.table ?? boot.snapshot?.table ?? null)
  const [scheduleEdits, setScheduleEdits] = useState<ScheduleEditsState>(() => readScheduleEdits())
  const effectiveTable = useMemo(() => applyScheduleEdits(table, scheduleEdits), [table, scheduleEdits])
  const scheduleEditCount = useMemo(() => countScheduleEdits(scheduleEdits), [scheduleEdits])
  const [exams, setExams] = useState<Exam[]>(() => initialDemo?.exams ?? boot.snapshot?.exams ?? [])
  const [dismissedExamKeys, setDismissedExamKeys] = useState<string[]>(() => (boot.demoMode ? [] : readDismissedExamKeys()))
  const [electiveInitialBucket, setElectiveInitialBucket] = useState<PublicElectiveBucketId | 'all'>('all')
  const [electiveSessionKey, setElectiveSessionKey] = useState(0)
  const [roundElectedCourses, setRoundElectedCourses] = useState<RoundElectedCourseRef[]>([])
  const roundElectiveSyncedRef = useRef(false)
  const roundElectiveSyncingRef = useRef(false)
  const [gradesData, setGradesData] = useState<GradesResult | null>(() => initialDemo?.grades ?? null)
  const [gradesRefreshing, setGradesRefreshing] = useState(false)
  const gradeRequestSession = useRef<number | null>(null)
  const [fitnessData, setFitnessData] = useState<FitnessResult | null>(() => readCachedFitness())
  const [fitnessSyncing, setFitnessSyncing] = useState(false)
  const [notices, setNotices] = useState<NoticeItem[]>(() => initialDemo?.notices ?? boot.snapshot?.notices ?? [])
  const [subscribedColleges, setSubscribedColleges] = useState<string[]>(() => readSubscribedColleges())
  const [studentOnlyNotices, setStudentOnlyNotices] = useState<boolean>(() => readStudentNoticeFilter())
  const noticeSubscriptionRevision = useRef(0)
  const [noticesStale, setNoticesStale] = useState(false)
  const [noticesAuthRequired, setNoticesAuthRequired] = useState(false)
  const [chargers, setChargers] = useState<ChargerData | null>(() => {
    if (initialDemo?.chargers) return initialDemo.chargers
    return boot.snapshot?.chargers ? { ...boot.snapshot.chargers, localCache: true } : null
  })
  const [card, setCard] = useState<CardInfo | null>(() => initialDemo?.card ?? boot.snapshot?.card ?? null)
  const [chaoxingDash, setChaoxingDash] = useState<ChaoxingDashboard | null>(
    () => (boot.demoMode ? buildDemoChaoxingDashboard() : readChaoxingSnapshot())
  )
  const [chaoxingLoading, setChaoxingLoading] = useState(false)
  const [chaoxingReady, setChaoxingReady] = useState(false)
  const chaoxingFetchedAtRef = useRef(0)
  const chaoxingSession = useRef(0)
  const chaoxingSigningIn = useRef(false)
  const chaoxingCourseData = useChaoxingCourseData()
  const { reset: resetChaoxingCourses, refreshActivities } = chaoxingCourseData

  /* ---------------- SWR 进度条与波纹更新状态 ---------------- */
  const [swrCards, setSwrCards] = useState<Partial<Record<CardKey, boolean>>>({})
  const [ripples, setRipples] = useState<Partial<Record<CardKey, number>>>({})
  const rippleTimers = useRef<Partial<Record<CardKey, number>>>({})
  const syncTimesRef = useRef<SyncTimes>(
    boot.snapshot?.syncTimes ?? { academic: 0, notices: 0, card: 0, chargers: 0, aircon: 0 }
  )
  const fpRef = useRef<Partial<Record<CardKey, string>>>({
    focus: boot.snapshot ? fingerprintFocus(boot.snapshot.table, !!boot.snapshot.status?.loggedIn) : undefined,
    exam: boot.snapshot?.exams?.length ? fingerprintExam(boot.snapshot.exams) : undefined,
    notices: boot.snapshot?.notices?.length ? fingerprintNotices(boot.snapshot.notices) : undefined,
    aircon: boot.snapshot?.airconRoom ? fingerprintAircon(boot.snapshot.airconRoom, boot.snapshot.airconResult) : undefined,
    chargers: boot.snapshot?.chargers ? fingerprintChargers(boot.snapshot.chargers) : undefined,
    card: boot.snapshot?.card ? fingerprintCard(boot.snapshot.card) : undefined
  })

  const triggerRipple = useCallback((key: CardKey) => {
    setRipples((prev) => ({ ...prev, [key]: Date.now() }))
    const oldTimer = rippleTimers.current[key]
    if (oldTimer) window.clearTimeout(oldTimer)
    rippleTimers.current[key] = window.setTimeout(() => {
      setRipples((prev) => {
        if (!prev[key]) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
    }, 950)
  }, [])

  const updateFingerprint = useCallback(
    (key: CardKey, nextFp: string, allowRipple: boolean) => {
      const prevFp = fpRef.current[key]
      fpRef.current[key] = nextFp
      if (allowRipple && prevFp && prevFp !== nextFp) {
        triggerRipple(key)
      }
    },
    [triggerRipple]
  )

  useEffect(() => {
    return () => {
      for (const t of Object.values(rippleTimers.current)) {
        if (t) window.clearTimeout(t)
      }
    }
  }, [])

  /* ---------------- 交互状态 ---------------- */
  const [anchor, setAnchor] = useState(loadAnchor)
  const [week, setWeek] = useState(() => computeCurrentWeek(loadAnchor()))
  const weekTouchedRef = useRef(false)
  const [view, setView] = useState<'day' | 'week'>(() => (lsGet<string>(VIEW_KEY, 'day') === 'week' ? 'week' : 'day'))
  const [day, setDay] = useState(todayWeekday)
  const [readIds, setReadIds] = useState<string[]>(() => lsGet(READ_KEY, [] as string[]))
  const [mapFocusRoom, setMapFocusRoom] = useState<string | null>(null)
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null)
  const [locatingUser, setLocatingUser] = useState(false)
  const [locateSeq, setLocateSeq] = useState(0)
  const [classroomInitBuilding, setClassroomInitBuilding] = useState<string | undefined>(undefined)
  const [classroomInitCampus, setClassroomInitCampus] = useState<string | undefined>(undefined)

  const [modal, setModal] = useState<
    | null
    | { kind: 'course'; id: string }
    | { kind: 'scheduleEdit'; draft: ScheduleEditDraft }
    | { kind: 'calendarSync' }
    | { kind: 'conflict'; id?: string }
    | { kind: 'notice'; item: NoticeItem }
    | { kind: 'collegeSubscriptions'; draft: string[] }
    | { kind: 'theme' }
    | { kind: 'aircon' }
    | { kind: 'dorm' }
    | { kind: 'about' }
    | { kind: 'updateSettings' }
    | { kind: 'updateAvailable' }
    | { kind: 'schoolLogin'; returnToNotice?: NoticeItem }
    | { kind: 'chaoxingLogin' }
    | { kind: 'logoutChaoxing' }
    | { kind: 'revokeChargeDevice' }
    | { kind: 'chargeLiveGuide' }
    | { kind: 'chargeBgPermGuide' }
  >(null)
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings>(() => readUpdateSettings())
  const [appVersion, setAppVersion] = useState<AppVersionInfo>({ versionCode: 11, versionName: '0.1.10' })
  const [availableUpdate, setAvailableUpdate] = useState<ReleaseAsset | null>(null)
  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateStatusHint, setUpdateStatusHint] = useState('')
  const [profileSubPage, setProfileSubPage] = useState<ProfileSubPage>('root')
  const [chargeDeviceState, setChargeDeviceState] = useState<{ activated: boolean; revoked: boolean; userId: number | null }>({
    activated: false,
    revoked: false,
    userId: null
  })
  const [chargeCounts, setChargeCounts] = useState<{ favorites: number | null; subscriptions: number | null }>({ favorites: null, subscriptions: null })
  const [chargeError, setChargeError] = useState('')
  const [chargeDeviceBusy, setChargeDeviceBusy] = useState(false)
  const [chargeLiveStatus, setChargeLiveStatus] = useState<ChargeLiveIslandStatus>(() => ({
    ...UNSUPPORTED_CHARGE_LIVE_STATUS
  }))
  const [immersiveUpdateOpen, setImmersiveUpdateOpen] = useState(false)
  const [releaseWelcomeOpen, setReleaseWelcomeOpen] = useState(false)
  const [newYearSplashMode, setNewYearSplashMode] = useState<'off' | 'auto' | 'preview'>(() =>
    shouldAutoShowNewYear2027() ? 'auto' : 'off'
  )
  const immersiveUpdateOpenRef = useRef(immersiveUpdateOpen)
  immersiveUpdateOpenRef.current = immersiveUpdateOpen
  const immersiveUpdateBackRef = useRef<(() => boolean) | null>(null)
  const chargerBackRef = useRef<(() => boolean) | null>(null)
  const autoCheckedRef = useRef(false)
  const [noticeBodyState, setNoticeBodyState] = useState<{ loading: boolean; body: NoticeBody | null }>({
    loading: false,
    body: null
  })
  const noticeRequestId = useRef(0)

  const { toast } = useToast()

  /* ---------------- 主题 ---------------- */
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  useEffect(() => watchSystemTheme(), [])

  /* ---------------- 云端自动更新（每日首次静默检查） ---------------- */
  useEffect(() => {
    void getCurrentAppVersion().then(setAppVersion)
  }, [])

  const runUpdateCheck = useCallback(async (opts?: { silent?: boolean; settingsOverride?: UpdateSettings }) => {
    const activeSettings = opts?.settingsOverride ?? updateSettings
    if (!opts?.silent) {
      setUpdateChecking(true)
      setUpdateStatusHint('')
    }
    try {
      const res = await checkForAppUpdate({ includeBeta: activeSettings.includeBeta })
      setAppVersion(res.current)
      if (opts?.silent) {
        const stamped = writeUpdateSettings({ ...activeSettings, lastAutoCheckDay: localDayKey() })
        setUpdateSettings(stamped)
      }
      if (res.status === 'available') {
        setAvailableUpdate(res.release)
        if (!opts?.silent) {
          setUpdateStatusHint(`发现新版本 v${res.release.versionName}`)
          if (!immersiveUpdateOpenRef.current) setModal({ kind: 'updateAvailable' })
        } else if (res.release.versionName !== activeSettings.ignoredVersion) {
          if (!immersiveUpdateOpenRef.current) setModal((prev) => prev ?? { kind: 'updateAvailable' })
        }
      } else if (!opts?.silent) {
        setAvailableUpdate(null)
        if (res.status === 'up_to_date') {
          const msg = `当前 v${res.current.versionName} 已是最新版本`
          setUpdateStatusHint(msg)
          toast(msg)
        } else {
          setUpdateStatusHint(res.message)
          toast(res.message)
        }
      }
    } finally {
      if (!opts?.silent) setUpdateChecking(false)
    }
  }, [toast, updateSettings])

  useEffect(() => {
    if (onboardingOpen || autoCheckedRef.current || !supportsAppUpdater()) return
    autoCheckedRef.current = true
    if (!updateSettings.autoCheck) return
    const timer = window.setTimeout(() => {
      void runUpdateCheck({ silent: true })
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [onboardingOpen, runUpdateCheck, updateSettings])

  const [dauEnabled, setDauEnabled] = useState<boolean>(() => readDauEnabled())
  useEffect(() => subscribeDauEnabled(setDauEnabled), [])

  useEffect(() => {
    if (onboardingOpen || !dauEnabled) return
    return startDailyActiveReporter(appVersion.versionName)
  }, [onboardingOpen, appVersion.versionName, dauEnabled])

  useEffect(() => {
    if (onboardingOpen || !dauEnabled || !appVersion.versionName) return
    setDauAppVersion(appVersion.versionName)
    if (sub === 'schedule') trackAppEvent('open_schedule')
    else if (sub === 'classrooms') trackAppEvent('open_classrooms')
    else if (sub === 'notices') trackAppEvent('open_notices')
    else if (sub === 'exam') trackAppEvent('open_exam')
    else if (sub === 'card') trackAppEvent('open_card')
    else if (sub === 'mentors') trackAppEvent('open_mentors')
    else if (!sub) {
      if (tab === 'home') trackAppEvent('tab_home')
      else if (tab === 'dashboard') trackAppEvent('tab_dashboard')
      else if (tab === 'resources') trackAppEvent('tab_resources')
      else if (tab === 'chargers') trackAppEvent('tab_chargers')
      else if (tab === 'profile') trackAppEvent('tab_profile')
    }
  }, [tab, sub, onboardingOpen, dauEnabled, appVersion.versionName])

  /* ---------------- 退出状态保留：持久化当前激活 Tab ---------------- */
  useEffect(() => {
    if (!onboardingOpen) writeSavedTab(tab)
  }, [tab, onboardingOpen])

  const [airconRoom, setAirconRoom] = useState<AirconRoom | null>(
    () => initialDemo?.airconRoom ?? boot.snapshot?.airconRoom ?? null
  )
  const [airconResult, setAirconResult] = useState<AirconElectricityResult | null>(
    () => initialDemo?.airconResult ?? boot.snapshot?.airconResult ?? null
  )
  const airconRequest = useRef(0)
  const [dormRoom, setDormRoom] = useState<DormRoom | null>(
    () => (boot.demoMode ? null : boot.snapshot?.dormRoom ?? null)
  )
  const [dormResult, setDormResult] = useState<DormElectricityResult | null>(
    () => (boot.demoMode ? null : boot.snapshot?.dormResult ?? null)
  )
  const dormRequest = useRef(0)
  const demoModeRef = useRef(demoMode)
  demoModeRef.current = demoMode
  const onboardingOpenRef = useRef(onboardingOpen)
  onboardingOpenRef.current = onboardingOpen

  const refreshAircon = useCallback(async (opts?: { silent?: boolean }) => {
    if (demoModeRef.current || onboardingOpenRef.current) return
    const request = ++airconRequest.current
    setSwrCards((prev) => ({ ...prev, aircon: true }))
    try {
      const [room, result] = await Promise.all([data.airconRoom(), data.airconElectricity()])
      if (request === airconRequest.current && !demoModeRef.current) {
        const nextRoom = result?.status === 'ok' ? result.reading.room : room
        setAirconRoom(nextRoom)
        const isTransientFailure = result?.status === 'query_failed'
        setAirconResult((prev) => {
          if (isTransientFailure && prev?.status === 'ok') return prev
          return result
        })
        if (!isTransientFailure) {
          syncTimesRef.current.aircon = Date.now()
          updateFingerprint('aircon', fingerprintAircon(nextRoom, result), !!opts?.silent || !!fpRef.current.aircon)
        }
      }
    } finally {
      if (request === airconRequest.current) {
        setSwrCards((prev) => ({ ...prev, aircon: false }))
      }
    }
  }, [updateFingerprint])

  const saveAirconBinding = async (room: AirconRoom) => {
    if (!await data.saveAirconRoom(room)) return false
    setAirconRoom(room)
    setAirconResult(null)
    setModal((current) => current?.kind === 'aircon' ? null : current)
    void refreshAircon()
    return true
  }

  const dormPrewarmedRef = useRef(false)
  const refreshDorm = useCallback(async (opts?: { silent?: boolean }) => {
    if (demoModeRef.current || onboardingOpenRef.current) return
    const request = ++dormRequest.current
    setSwrCards((prev) => ({ ...prev, dorm: true }))
    try {
      const [room, result] = await Promise.all([data.dormRoom(), data.dormElectricity()])
      if (request === dormRequest.current && !demoModeRef.current) {
        const nextRoom = result?.status === 'ok' ? result.reading.room : room
        setDormRoom(nextRoom)
        const isTransientFailure =
          result?.status === 'query_failed' || result?.status === 'auth_required'
        setDormResult((prev) => {
          if (isTransientFailure && prev?.status === 'ok') return prev
          return result
        })
        if (!isTransientFailure) {
          syncTimesRef.current.dorm = Date.now()
          updateFingerprint('dorm', fingerprintDorm(nextRoom, result), !!opts?.silent || !!fpRef.current.dorm)
        }
        if (!nextRoom && !dormPrewarmedRef.current && supportsDormElectricity()) {
          dormPrewarmedRef.current = true
          window.setTimeout(() => {
            if (!demoModeRef.current && !onboardingOpenRef.current) {
              void data.listDormRooms({ stage: 'areas' }, { priority: 'low' })
            }
          }, 1500)
        }
      }
    } finally {
      if (request === dormRequest.current) {
        setSwrCards((prev) => ({ ...prev, dorm: false }))
      }
    }
  }, [updateFingerprint])

  const saveDormBinding = async (room: DormRoom) => {
    const session = schoolSession.current
    const request = ++dormRequest.current
    if (!await data.saveDormRoom(room)) return false
    if (session !== schoolSession.current || request !== dormRequest.current || demoModeRef.current) return false
    setDormRoom(room)
    setDormResult(null)
    setModal((current) => current?.kind === 'dorm' ? null : current)
    void refreshDorm()
    return true
  }

  /* ---------------- 安卓原生本地推送排程与通知栏深链 ---------------- */
  const [pushPrefs, setPushPrefs] = useState<NativePushPrefs>(readNativePushPrefs)
  const [pushScheduledCount, setPushScheduledCount] = useState(0)
  const [pushNextItem, setPushNextItem] = useState<NativePushScheduleItem | null>(null)
  const [courseAlarmPrefs, setCourseAlarmPrefs] = useState<CourseAlarmPrefs>(readCourseAlarmPrefs)
  const [courseAlarmOpen, setCourseAlarmOpen] = useState(false)
  const [ddlPrefs, setDdlPrefs] = useState<DdlRescuePrefs>(readDdlRescuePrefs)
  const [ddlAlertOpen, setDdlAlertOpen] = useState(false)
  const [parcels, setParcels] = useState<ParcelItem[]>(readStoredParcels)
  const [parcelPrefs, setParcelPrefs] = useState<ParcelPrefs>(readParcelPrefs)
  const [termReportOpen, setTermReportOpen] = useState(false)

  useEffect(() => {
    recordAppOpen()
  }, [])

  const activeCampusId = useMemo(
    () => detectDefaultCampus({ dormRoom: dormRoom?.buildName || airconRoom?.buildName || '' }),
    [dormRoom?.buildName, airconRoom?.buildName]
  )

  const handleIncomingParcelNotices = useCallback(
    (incoming: ParcelNotice[]) => {
      if (!incoming.length) return
      setParcels((prev) => {
        const merged = mergeParcelNotices(prev, incoming, activeCampusId)
        writeStoredParcels(merged)
        return merged
      })
    },
    [activeCampusId]
  )

  const parcelImport = useParcelImport(!demoMode && !onboardingOpen, handleIncomingParcelNotices)

  const handleChangeParcels = useCallback((next: ParcelItem[]) => {
    setParcels(writeStoredParcels(next))
  }, [])

  const handleChangeParcelPrefs = useCallback((next: ParcelPrefs) => {
    setParcelPrefs(writeParcelPrefs(next))
  }, [])

  const handleChangeCourseAlarmPrefs = useCallback((next: CourseAlarmPrefs) => {
    setCourseAlarmPrefs(writeCourseAlarmPrefs(next))
  }, [])

  const handleChangeDdlPrefs = useCallback((next: DdlRescuePrefs) => {
    setDdlPrefs(writeDdlRescuePrefs(next))
  }, [])

  const syncPushSchedulesNow = useCallback(async (overridePrefs?: NativePushPrefs) => {
    if (demoModeRef.current || onboardingOpenRef.current) return
    const activePrefs = overridePrefs ?? pushPrefs
    const subscribedCollegeList = COLLEGES
      .filter((c) => subscribedColleges.includes(c.id))
      .map((c) => ({ id: c.id, shortName: c.shortName, listUrl: c.listUrl }))
    const res = await syncNativePushSchedules(
      {
        table: effectiveTable,
        currentWeek: week,
        exams,
        chaoxingDash,
        dormElectricity: dormResult,
        airconElectricity: airconResult,
        notices: studentOnlyNotices ? notices.filter(isStudentRelevantNotice) : notices,
        subscribedColleges: subscribedCollegeList,
        ddlAlertPrefs: ddlPrefs,
        chaoxingIgnoredCourses: readChaoxingIgnoredCourses(),
        chaoxingManualDone: readChaoxingManualDone(),
        courseAlarmPrefs,
        parcels,
        parcelPrefs,
        campusId: activeCampusId
      },
      activePrefs
    )
    setPushScheduledCount(res.scheduled)
    setPushNextItem(res.nextItem)
  }, [pushPrefs, effectiveTable, week, exams, chaoxingDash, dormResult, airconResult, notices, studentOnlyNotices, subscribedColleges, ddlPrefs, courseAlarmPrefs, parcels, parcelPrefs, activeCampusId])

  const handleChangePushPrefs = useCallback(async (next: NativePushPrefs) => {
    writeNativePushPrefs(next)
    setPushPrefs(next)
    await syncPushSchedulesNow(next)
  }, [syncPushSchedulesNow])

  useEffect(() => {
    if (onboardingOpen || demoMode) return
    const timer = window.setTimeout(() => {
      void syncPushSchedulesNow()
    }, 600)
    return () => window.clearTimeout(timer)
  }, [onboardingOpen, demoMode, syncPushSchedulesNow])

  useEffect(() => {
    if (onboardingOpen || demoMode) return
    const navigateByPushRoute = (route: NativePushRoute) => {
      setModal(null)
      setImmersiveUpdateOpen(false)
      if (route === 'schedule') {
        setTab('home')
        setSub('schedule')
      } else if (route === 'exam') {
        setTab('home')
        setSub('exam')
      } else if (route === 'dashboard') {
        setSub(null)
        setTab('dashboard')
      } else if (route === 'resources') {
        setSub(null)
        setTab('resources')
      } else if (route === 'notices') {
        setTab('home')
        setSub('notices')
      } else if (route === 'chargers') {
        setSub(null)
        setTab('chargers')
      } else if (route === 'parcels') {
        setTab('home')
        setSub('parcels')
      } else if (route === 'ddl-alert') {
        setSub(null)
        setTab('dashboard')
        setDdlAlertOpen(true)
      } else {
        setSub(null)
        setTab('home')
      }
      window.scrollTo({ top: 0 })
    }
    void consumePendingPushRoute().then((route) => {
      if (route) navigateByPushRoute(route)
    })
    return subscribeNativePushRoute(navigateByPushRoute)
  }, [onboardingOpen, demoMode])

  /* ---------------- 共享实时定位（矢量地图与充电桩实时测距） ---------------- */
  const locateUser = useCallback((opts?: { silent?: boolean }): Promise<[number, number] | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!opts?.silent) toast('当前环境不支持定位测距')
        resolve(null)
        return
      }
      if (!opts?.silent) setLocatingUser(true)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!opts?.silent) setLocatingUser(false)
          const coord: [number, number] = [pos.coords.longitude, pos.coords.latitude]
          setUserLocation(coord)
          if (!opts?.silent) setLocateSeq((n) => n + 1)
          resolve(coord)
        },
        () => {
          if (!opts?.silent) {
            setLocatingUser(false)
            toast('定位失败，请检查系统定位开关与权限')
          }
          resolve(null)
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      )
    })
  }, [toast])

  useEffect(() => {
    if (onboardingOpen || demoMode) return
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return
    let cancelled = false
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((res) => {
        if (!cancelled && res.state === 'granted') void locateUser({ silent: true })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [onboardingOpen, demoMode, locateUser])

  /* ---------------- 持久化首帧快照（仅真实模式） ---------------- */
  useEffect(() => {
    if (onboardingOpen || demoMode) return
    const hasAny = !!(status?.loggedIn || table?.courses?.length || notices.length || chargers || card || airconRoom || dormRoom)
    if (!hasAny) return
    writeHomeSnapshot({
      status,
      table,
      exams,
      notices,
      chargers,
      card,
      airconRoom,
      airconResult,
      dormRoom,
      dormResult,
      lastSync,
      syncTimes: { ...syncTimesRef.current }
    })
  }, [onboardingOpen, demoMode, status, table, exams, notices, chargers, card, airconRoom, airconResult, dormRoom, dormResult, lastSync])

  /* ---------------- 加载真实数据 ---------------- */
  const applyCached = useCallback((c: Record<string, unknown> | null) => {
    if (!c || demoModeRef.current) return
    const anyC = c as Record<string, any>
    if (anyC.courses?.courses?.length) {
      setTable(anyC.courses as CourseTable)
      updateFingerprint('focus', fingerprintFocus(anyC.courses as CourseTable, !!anyC.session?.loggedIn), false)
    }
    if (anyC.exams?.exams?.length) {
      setExams(anyC.exams.exams as Exam[])
      updateFingerprint('exam', fingerprintExam(anyC.exams.exams as Exam[]), false)
    }
    if (anyC.grades?.grades?.length) {
      setGradesData(anyC.grades as GradesResult)
    }
    if (anyC.notices?.items?.length) {
      setNotices(anyC.notices.items as NoticeItem[])
      updateFingerprint('notices', fingerprintNotices(anyC.notices.items as NoticeItem[]), false)
    }
    if (anyC.chargers?.rows?.length) {
      setChargers(anyC.chargers as ChargerData)
      updateFingerprint('chargers', fingerprintChargers(anyC.chargers as ChargerData), false)
    }
    if (anyC.card) {
      setCard(anyC.card as CardInfo)
      updateFingerprint('card', fingerprintCard(anyC.card as CardInfo), false)
    }
    if (anyC.session?.loggedIn) setStatus(anyC.session as SessionStatus)
  }, [updateFingerprint])

  /* ---------------- 分层静默刷新（SWR）：不重叠 + 指纹波纹 ---------------- */
  const refreshingRef = useRef<Promise<void> | null>(null)
  const schoolSession = useRef(0)
  const pendingRefreshOptsRef = useRef<{ force: boolean; knownStatus?: SessionStatus } | null>(null)
  /** 课表/考试没拉到时的原因（空串 = 正常），给空状态提示用 */
  const [courseError, setCourseError] = useState('')

  /** 按分层 TTL 拉取：高频（通知/校园卡/充电桩 ≥10min），低频（课表/考试 ≥6h）；force=true 强制全量 */
  const runRefreshOnce = useCallback(async (force: boolean, knownStatus?: SessionStatus) => {
    if (demoModeRef.current || onboardingOpenRef.current) return
    const now = Date.now()
    const times = syncTimesRef.current
    const session = schoolSession.current
    const needAcademic = force || !times.academic || now - times.academic >= SWR_SLOW_TTL_MS
    const needNotices = force || !times.notices || now - times.notices >= SWR_FAST_TTL_MS
    const needCard = force || !times.card || now - times.card >= SWR_FAST_TTL_MS
    // 充电数据由「充电数据独立同步」useEffect 负责（不依赖校园登录），此处不再重复拉取

    if (!needAcademic && !needNotices && !needCard) return

    let didAny = false
    const tasks: Promise<void>[] = []

    if (needNotices) {
      if (force && !needAcademic) setSyncStage('notices')
      setSwrCards((prev) => ({ ...prev, notices: true }))
      const subscriptionRevision = noticeSubscriptionRevision.current
      tasks.push((async () => {
        try {
          const nt = await data.notices()
          if (demoModeRef.current || session !== schoolSession.current) return
          if (nt) {
            const items = nt.items || []
            const authReq = !!((nt as any).authRequired || (nt as any).portalAuthRequired)
            setNotices(items)
            setNoticesStale(!!nt.stale)
            setNoticesAuthRequired(authReq)
            // 仅在新鲜且未过期时记录刷新时间戳，避免失败/陈旧缓存把接下来 10 分钟的自动重试挡掉
            if (!nt.stale && !authReq && subscriptionRevision === noticeSubscriptionRevision.current) {
              times.notices = Date.now()
            }
            updateFingerprint('notices', fingerprintNotices(items), true)
          }
          didAny = true
        } catch {
          // 单通道失败不影响其他并行通道
        } finally {
          setSwrCards((prev) => ({ ...prev, notices: false }))
        }
      })())
    }

    if (needAcademic) {
      if (force) setSyncStage('academic')
      setSwrCards((prev) => ({ ...prev, focus: true, exam: true }))
      tasks.push((async () => {
        try {
          // 刚登录成功传入 knownStatus 时直接跳过冗余的 data.status()，立刻拉课表与考试
          const st = knownStatus?.loggedIn ? knownStatus : await data.status()
          if (demoModeRef.current || session !== schoolSession.current) return
          if (st) setStatus(st)
          let tableOk = false
          if (st?.loggedIn) {
            const [t, e] = await Promise.all([data.courses(), data.exams()])
            if (demoModeRef.current || session !== schoolSession.current) return
            if (t) {
              setTable(t)
              updateFingerprint('focus', fingerprintFocus(t, true), !force || !!fpRef.current.focus)
            }
            if (e) {
              const nextExams = e.exams || []
              setExams(nextExams)
              updateFingerprint('exam', fingerprintExam(nextExams), !force || !!fpRef.current.exam)
            }
            tableOk = !!(t && t.courses && t.courses.length)
            setCourseError(tableOk ? '' : String((t as any)?.error || (e as any)?.error || '课程/考试没拉下来'))
            if (tableOk) times.academic = Date.now()
            if (!tableOk && force) toast('教务数据没拉下来，点刷新重试')
          }
          didAny = true
        } finally {
          setSwrCards((prev) => ({ ...prev, focus: false, exam: false }))
        }
      })())
    }

    if (needCard) {
      if (force && !needAcademic && !needNotices) setSyncStage('services')
      setSwrCards((prev) => ({ ...prev, card: true }))
      tasks.push((async () => {
        try {
          const cd = await data.card()
          if (demoModeRef.current || session !== schoolSession.current) return
          if (cd) {
            setCard(cd)
            times.card = Date.now()
            updateFingerprint('card', fingerprintCard(cd), true)
          }
          didAny = true
        } catch {
          // 单通道失败不影响其他并行通道
        } finally {
          setSwrCards((prev) => ({ ...prev, card: false }))
        }
      })())
    }

    await Promise.allSettled(tasks)
    if (didAny && session === schoolSession.current) setLastSync(clock())
  }, [toast, updateFingerprint])

  /**
   * 外部统一入口：正在刷新时不叠加，只记一笔「跑完再补一遍」。
   */
  const refreshAll = useCallback((opts?: { force?: boolean; knownStatus?: SessionStatus }) => {
    const force = opts?.force ?? true
    if (demoModeRef.current || onboardingOpenRef.current) return Promise.resolve()
    if (refreshingRef.current) {
      pendingRefreshOptsRef.current = {
        force: Boolean(pendingRefreshOptsRef.current?.force || force),
        knownStatus: opts?.knownStatus || pendingRefreshOptsRef.current?.knownStatus
      }
      return refreshingRef.current
    }
    setRefreshing(true)
    const run = (async () => {
      try {
        await runRefreshOnce(force, opts?.knownStatus)
        while (pendingRefreshOptsRef.current !== null) {
          const next = pendingRefreshOptsRef.current
          pendingRefreshOptsRef.current = null
          await runRefreshOnce(next.force, next.knownStatus)
        }
      } finally {
        refreshingRef.current = null
        setRefreshing(false)
        setSyncStage((cur) => (cur === 'logging_in' ? cur : ''))
      }
    })()
    refreshingRef.current = run
    return run
  }, [runRefreshOnce])

  const handleChangeSubscribedColleges = (nextIds: string[]) => {
    setSubscribedColleges(writeSubscribedColleges(nextIds))
    if (demoModeRef.current) return
    noticeSubscriptionRevision.current += 1
    syncTimesRef.current.notices = 0
    void refreshAll({ force: false })
  }

  const manualRefresh = () => {
    // 充电数据独立于校园登录与演示模式，刷新按钮必须真的重新拉取。
    // pullChargers 定义在后文，用 ref 调用避免声明顺序问题。
    void pullChargersRef.current?.(true)
    if (demoMode) {
      toast('当前为演示模式，登录校园账号后可同步实时数据')
      return
    }
    data.clearReloginCooldown('school')
    void refreshAll({ force: true })
    void refreshAircon({ silent: true })
    void refreshDorm({ silent: true })
  }

  /* ---------------- Android 返回键拦截栈（引导页最高优先级） ---------------- */
  useAndroidBack(() => {
    const previewClose = document.querySelector<HTMLButtonElement>('[data-notice-preview] button')
    if (previewClose) {
      previewClose.click()
      return true
    }
    if (onboardingOpen) {
      if (onboardingStep > 0) {
        setOnboardingStep((s) => Math.max(0, s - 1))
        return true
      }
      if (onboardingReplay) {
        setOnboardingOpen(false)
        setOnboardingReplay(false)
        return true
      }
      // 冷启动引导第 1 屏按返回键：交给系统退出应用，严禁绕过引导进入主页
      return false
    }
    if (immersiveUpdateOpen) {
      if (immersiveUpdateBackRef.current) {
        return immersiveUpdateBackRef.current()
      }
      setImmersiveUpdateOpen(false)
      return true
    }
    if (newYearSplashMode !== 'off') {
      if (newYearSplashMode === 'auto') markNewYear2027Seen()
      setNewYearSplashMode('off')
      return true
    }
    if (releaseWelcomeOpen) {
      markReleaseWelcomeSeen()
      setReleaseWelcomeOpen(false)
      return true
    }
    if (modal) {
      setModal(modal.kind === 'schoolLogin' && modal.returnToNotice ? { kind: 'notice', item: modal.returnToNotice } : null)
      return true
    }
    if (!sub && tab === 'chargers') {
      if (chargerBackRef.current?.()) return true
      if (chargerOpenKey) {
        setChargerOpenKey(null)
        return true
      }
    }
    if (sub) {
      setSub(null)
      window.scrollTo({ top: 0 })
      return true
    }
    if (gradesActive) {
      setHubTab('resources')
      return true
    }
    if (tab === 'profile' && profileSubPage !== 'root') {
      setProfileSubPage(profileSubPage === 'privacy' ? 'about' : 'root')
      window.scrollTo({ top: 0 })
      return true
    }
    if (tab !== 'home') {
      setTab('home')
      window.scrollTo({ top: 0 })
      return true
    }
    return false
  }, true)

  /* 切换 tab / 进出子页时回到顶部 */
  useEffect(() => {
    window.scrollTo({ top: 0 })
    const el = document.getElementById('content')
    if (el) el.scrollTop = 0
  }, [tab, sub, chargerOpenKey, gradesActive])

  /* ---------------- 充电数据独立同步 ----------------
   * 充电桩走自建后端 + 匿名设备凭证，不依赖校园登录，也不受演示模式阻断：
   * 未登录用户同样应该看到真实的空闲数。其余校园数据仍按原逻辑处理。
   */
  const chargerAliveRef = useRef(true)
  const chargeLaunchedRef = useRef(false)
  const chargeInitFetchedRef = useRef(false)
  const pullChargersRef = useRef<((force: boolean) => Promise<void>) | null>(null)
  useEffect(() => {
    chargerAliveRef.current = true
    return () => {
      chargerAliveRef.current = false
    }
  }, [])

  /** 拉一次充电数据。刷新按钮与 60s 轮询共用，避免刷新对充电数据是空操作。 */
  const pullChargers = useCallback(
    async (force: boolean) => {
      // 充电数据走独立 HTTP，不依赖校园会话；演示模式下同样拉真实数据
      // 仅首次进入/手动刷新算真实访问，60s 后台自动刷新显式带 poll=true 避免虚增 PV/UV
      try {
        const next = await data.chargers({ poll: !force })
        if (!chargerAliveRef.current) return
        if (next) {
          setChargers(next)
          setChargeError('')
          updateFingerprint('chargers', fingerprintChargers(next), true)
          syncTimesRef.current.chargers = Date.now()
        }
      } catch (error: any) {
        if (!chargerAliveRef.current) return
        const message = String(error?.message || '充电数据没拉下来，点刷新重试')
        setChargeError(message)
        if (force) toast(message)
      }
    },
    [toast, updateFingerprint]
  )
  pullChargersRef.current = pullChargers

  useEffect(() => {
    if (onboardingOpen) {
      chargeInitFetchedRef.current = false
      return
    }
    const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible'
    const stateNow = () => ({
      onboardingOpen,
      visible: isVisible(),
      tab,
      sub
    })
    const refreshIfStale = () => {
      if (
        shouldRefreshChargersOnFocus({
          ...stateNow(),
          lastSyncMs: syncTimesRef.current.chargers || 0,
          nowMs: Date.now(),
          minIntervalMs: CHARGER_POLL_MS
        })
      ) {
        void pullChargers(false)
      }
    }

    if (!chargeInitFetchedRef.current) {
      chargeInitFetchedRef.current = true
      if (isVisible()) void pullChargers(true)
    } else {
      refreshIfStale()
    }

    let timer: number | null = null
    const startTimer = () => {
      if (timer !== null || !shouldRunChargerPollTimer(stateNow())) return
      timer = window.setInterval(() => {
        if (shouldRunChargerPollTimer(stateNow())) void pullChargers(false)
      }, CHARGER_POLL_MS)
    }
    const stopTimer = () => {
      if (timer === null) return
      window.clearInterval(timer)
      timer = null
    }
    const onVisibility = () => {
      if (isVisible()) {
        refreshIfStale()
        startTimer()
      } else {
        stopTimer()
      }
    }

    startTimer()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopTimer()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [onboardingOpen, tab, sub, pullChargers])

  /* ---------------- 充电空闲提醒：仅前台 60s 轮询 ----------------
   * 后台常驻提醒属于 Stage 3，这里只在页面可见时轮询；
   * 切后台立即停表，回前台立即补一次。
   */
  useEffect(() => {
    if (onboardingOpen) return
    if (!isNativePlatform() || !supportsChargeBackend()) return
    const notifier = createNativeNotifier()
    const poller = createChargeNotifyPoller({
      intervalMs: CHARGER_POLL_MS,
      hooks: {
        poll: () => data.chargePollEvents(),
        ack: (ids) => data.chargeAckEvents(ids),
        notify: async (events) => {
          const granted = await notifier.ensurePermission()
          if (!granted) return []
          return notifier.notify(events)
        }
      }
    })
    poller.start()
    return () => poller.dispose()
  }, [onboardingOpen])

  /* ---------------- 充电行为埋点（/api/v1/events，无 PII，受隐私开关统一控制） ---------------- */
  useEffect(() => {
    if (onboardingOpen || !dauEnabled) {
      setChargeTracker(null)
      if (!dauEnabled) clearChargeTrackerQueue()
      return
    }
    if (!isNativePlatform() || !supportsChargeBackend()) return
    const tracker = createChargeTracker({
      send: (payload) => data.chargeTrackEvents(payload),
      storage: typeof localStorage !== 'undefined' ? localStorage : null,
      visitorId: data.chargeVisitorId() || undefined,
      device: 'android',
      source: 'kexiaomiao-android'
    })
    setChargeTracker(tracker)
    tracker.start()
    if (!chargeLaunchedRef.current) {
      chargeLaunchedRef.current = true
      tracker.track('app_launch', { props: { entry: 'app' } })
    }
    return () => {
      setChargeTracker(null)
      tracker.dispose()
    }
  }, [onboardingOpen, dauEnabled])

  /* ---------------- 充电匿名设备状态与操作 ---------------- */
  const chargeRevision = useRef(0)
  const refreshChargeDevice = useCallback(async () => {
    if (!supportsChargeBackend()) return
    const revision = ++chargeRevision.current
    try {
      const [favorites, subs, liveStatus] = await Promise.all([
        data.chargeFavorites().catch(() => null),
        data.chargeNotifySubs().catch(() => null),
        isChargeLiveIslandSupported() ? getChargeLiveIslandStatus() : Promise.resolve({ ...UNSUPPORTED_CHARGE_LIVE_STATUS })
      ])
      const state = await data.chargeDeviceState()
      if (revision !== chargeRevision.current) return
      setChargeDeviceState(state)
      setChargeCounts({ favorites: favorites?.length ?? null, subscriptions: subs?.length ?? null })
      setChargeLiveStatus(liveStatus)
    } catch {
      if (revision === chargeRevision.current) setChargeCounts({ favorites: null, subscriptions: null })
    }
  }, [])

  useEffect(() => {
    if (onboardingOpen) return
    if (tab !== 'profile' && modal?.kind !== 'chargeLiveGuide' && modal?.kind !== 'chargeBgPermGuide') return
    if (sub && modal?.kind !== 'chargeLiveGuide' && modal?.kind !== 'chargeBgPermGuide') return
    void refreshChargeDevice()
    const onVis = () => {
      if (document.visibilityState === 'visible') void refreshChargeDevice()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      chargeRevision.current++
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [tab, sub, onboardingOpen, modal?.kind, refreshChargeDevice])

  const handleRotateChargeDevice = useCallback(async () => {
    setChargeDeviceBusy(true)
    try {
      await data.chargeRotateDevice()
      await refreshChargeDevice()
      toast('设备凭证已轮换')
    } catch (e: any) {
      toast(String(e?.message || '轮换失败，请稍后再试'))
    } finally {
      setChargeDeviceBusy(false)
    }
  }, [refreshChargeDevice, toast])

  const handleRevokeChargeDevice = useCallback(async () => {
    setChargeDeviceBusy(true)
    try {
      await data.chargeRevokeDevice()
      clearChargeTrackerQueue()
      if (isChargeLiveIslandSupported()) {
        await stopChargeLiveIsland().catch(() => {})
        await setChargeBackgroundPoll(false).catch(() => {})
      }
      await refreshChargeDevice()
      toast('匿名设备已注销并重置')
    } catch (e: any) {
      toast(String(e?.message || '注销失败，请稍后再试'))
    } finally {
      setChargeDeviceBusy(false)
      setModal(null)
    }
  }, [refreshChargeDevice, toast])

  const handleToggleChargeBackgroundPoll = useCallback(async () => {
    if (!isChargeLiveIslandSupported()) return
    setChargeDeviceBusy(true)
    try {
      const wantEnable = !chargeLiveStatus.backgroundPollEnabled
      if (wantEnable) {
        const perm = await requestChargeLivePermission()
        if (!perm.notificationsEnabled || !perm.permissionGranted) {
          setChargeLiveStatus(perm)
          setModal({ kind: 'chargeBgPermGuide' })
          return
        }
      }
      const next = await setChargeBackgroundPoll(wantEnable)
      setChargeLiveStatus(next)
      toast(next.backgroundPollEnabled ? '已开启 15 分钟后台空闲轮询' : '已关闭后台空闲轮询')
    } catch (e: any) {
      toast(String(e?.message || '后台轮询设置失败，请稍后再试'))
    } finally {
      setChargeDeviceBusy(false)
    }
  }, [chargeLiveStatus.backgroundPollEnabled, toast])

  const handleStopChargeLiveIsland = useCallback(async () => {
    if (!isChargeLiveIslandSupported()) return
    setChargeDeviceBusy(true)
    try {
      const next = await stopChargeLiveIsland()
      setChargeLiveStatus(next)
      toast('已关闭充电灵动岛实况')
    } catch (e: any) {
      toast(String(e?.message || '关闭充电实况失败，请稍后再试'))
    } finally {
      setChargeDeviceBusy(false)
    }
  }, [toast])

  /* ---------------- 真实模式冷启动初始化与会话监听 ---------------- */
  const lastAccountName = useRef(status?.studentName || '')
  const resetSchool = useCallback(() => {
    schoolSession.current += 1
    pendingRefreshOptsRef.current = null
    airconRequest.current += 1
    dormRequest.current += 1
    setSub(null)
    setHubTab('resources')
    setTable(null)
    setExams([])
    setDismissedExamKeys(clearDismissedExams())
    setElectiveInitialBucket('all')
    setElectiveSessionKey((k) => k + 1)
    setRoundElectedCourses([])
    roundElectiveSyncedRef.current = false
    setGradesData(null)
    setGradesRefreshing(false)
    setFitnessData(null)
    setFitnessSyncing(false)
    setScheduleEdits(clearScheduleEdits())
    setCard(null)
    setAirconResult(null)
    setDormResult(null)
    setCourseError('')
    setLastSync('')
    setMapFocusRoom(null)
    setModal(m => m?.kind === 'schoolLogin' ? m : null)
    setSwrCards(prev => ({ ...prev, aircon: false, dorm: false }))
    Object.assign(syncTimesRef.current, { academic: 0, card: 0, aircon: 0, dorm: 0 })
    clearCachedFitness()
    clearHomeSnapshot()
    clearExamResourcePrefs()
    clearGradeDraft()
    clearStoredParcels()
    setParcels([])
    clearCourseAlarmPrefs()
    setCourseAlarmPrefs(readCourseAlarmPrefs())
    clearDdlRescuePrefs()
    setDdlPrefs(readDdlRescuePrefs())
    try { localStorage.removeItem('haust:fitness:lastUrl') } catch { /* disabled */ }
  }, [])
  const didInitReal = useRef(false)
  const suppressInitRefreshRef = useRef(false)
  useEffect(() => {
    if (onboardingOpen || demoMode) return
    if (didInitReal.current) return
    const session = schoolSession.current
    let alive = true
    ;(async () => {
      const cached = await Promise.race([data.cached(), new Promise<null>((r) => setTimeout(() => r(null), 1200))])
      if (!alive || demoModeRef.current) return
      if (session !== schoolSession.current) return
      didInitReal.current = true
      applyCached(cached)
      const now = Date.now()
      // 有本地快照时仅按分层 TTL 静默重验证；空调/宿舍电费仅在已绑定或未拉取过房间配置时检查
      void refreshAircon({ silent: true })
      void refreshDorm({ silent: true })
      const times = syncTimesRef.current
      const hasWarm = !!(boot.snapshot?.status?.loggedIn || (cached as any)?.session?.loggedIn)
      if (hasWarm) {
        if (now - times.notices >= SWR_FAST_TTL_MS || now - times.academic >= SWR_SLOW_TTL_MS) {
          void refreshAll({ force: false })
        }
        return
      }
      if (suppressInitRefreshRef.current) {
        suppressInitRefreshRef.current = false
        return
      }
      await refreshAll({ force: true })
    })()
    return () => { alive = false }
  }, [onboardingOpen, demoMode, applyCached, refreshAll, refreshAircon, refreshDorm, boot.snapshot])

  // StrictMode 会先卸载再重新挂载，订阅不能共用一次性初始化的标记。
  useEffect(() => {
    if (onboardingOpen || demoMode) return
    window.addEventListener('haust-school-reset', resetSchool)
    const offSession = events.onSession(st => {
      if (demoModeRef.current) return
      const changed = !!(st.studentName && lastAccountName.current && st.studentName !== lastAccountName.current)
      if (changed) resetSchool()
      if (st.studentName) lastAccountName.current = st.studentName
      setStatus(st)
      if (st.loggedIn && !loginRunning.current && (!refreshingRef.current || changed)) {
        void refreshAll({ force: true, knownStatus: st })
      }
    })
    return () => {
      window.removeEventListener('haust-school-reset', resetSchool)
      offSession()
    }
  }, [onboardingOpen, demoMode, refreshAll, resetSchool])

  /* 切回前台 & 断网恢复联网：按分层 SWR 静默重验证（不遮挡旧数据，1.5s 防抖避免瞬时双刷） */
  const resumeTimerRef = useRef<number | null>(null)
  const tabRef = useRef(tab)
  tabRef.current = tab
  const chaoxingDashRef = useRef(chaoxingDash)
  chaoxingDashRef.current = chaoxingDash
  const refreshChaoxingRef = useRef<((opts?: { force?: boolean }) => Promise<void>) | null>(null)

  useEffect(() => {
    const triggerResumeSync = (fromOnline: boolean) => {
      if (onboardingOpenRef.current || demoModeRef.current) return
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current)
      resumeTimerRef.current = window.setTimeout(() => {
        resumeTimerRef.current = null
        if (onboardingOpenRef.current || demoModeRef.current) return
        void refreshAll({ force: false })
        if (fromOnline || Date.now() - syncTimesRef.current.aircon >= SWR_FAST_TTL_MS) {
          void refreshAircon({ silent: true })
        }
        if (fromOnline || Date.now() - (syncTimesRef.current.dorm ?? 0) >= SWR_FAST_TTL_MS) {
          void refreshDorm({ silent: true })
        }
        const curDash = chaoxingDashRef.current
        const needChaoxing =
          !examSafeModeRef.current && (
            tabRef.current === 'dashboard' ||
            Boolean(curDash?.error) ||
            curDash?.recovery?.state === 'retryable' ||
            (fromOnline && Boolean(curDash?.authRequired))
          )
        if (needChaoxing) {
          void refreshChaoxingRef.current?.({ force: fromOnline })
        }
      }, fromOnline ? 1200 : 300)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') triggerResumeSync(false)
    }
    const onOnline = () => {
      if (document.visibilityState === 'visible') triggerResumeSync(true)
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', onOnline)
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current)
        resumeTimerRef.current = null
      }
    }
  }, [refreshAll, refreshAircon, refreshDorm])

  /* 周次锚点：仅用已验活且带 checkedAt 的教务会话校准，锚定到 checkedAt 所在周的周一 */
  useEffect(() => {
    const next = anchorFromSession(status)
    if (!next) return
    setAnchor((prev) => (prev.week === next.week && prev.monday === next.monday ? prev : next))
    if (!weekTouchedRef.current) {
      setWeek(computeCurrentWeek(next))
    }
  }, [status?.currentWeek, status?.checkedAt, status?.verified])

  useEffect(() => {
    lsSet(ANCHOR_KEY, anchor)
  }, [anchor])

  /* ---------------- 派生数据 ---------------- */
  /** 课表到底有没有拉到（区分「真没课」和「没登录/没拉下来」） */
  const hasTable =
    !!effectiveTable &&
    ((Array.isArray(effectiveTable.courses) && effectiveTable.courses.length > 0) ||
      (Array.isArray(effectiveTable.labs) && effectiveTable.labs.length > 0) ||
      (Array.isArray(effectiveTable.practice) && effectiveTable.practice.length > 0))
  const sessions = useMemo(() => sessionsForWeek(effectiveTable, week), [effectiveTable, week])
  const scheduleExtraItems = useMemo(() => scheduleExtras(effectiveTable, week), [effectiveTable, week])
  const conflicts = useMemo(() => conflictGroups(sessions), [sessions])
  const todayWd = todayWeekday()
  const currentWeek = computeCurrentWeek(anchor)
  const todaySessions = useMemo(
    () => sessionsForWeek(effectiveTable, currentWeek).filter((s) => s.day === todayWd).sort((a, b) => a.start - b.start),
    [effectiveTable, currentWeek, todayWd]
  )

  const examList = useMemo(() => examsSorted(exams), [exams])
  const visibleExamList = useMemo(
    () => partitionExams(examList, dismissedExamKeys).visible,
    [examList, dismissedExamKeys]
  )
  const handleSyncRoundElected = useCallback((list: RoundElectedCourseRef[]) => {
    roundElectiveSyncedRef.current = true
    setRoundElectedCourses(list)
  }, [])

  const syncRoundElectives = useCallback(async (force = false) => {
    if (demoMode) {
      const demo = buildDemoElectiveBundle()
      setRoundElectedCourses([
        ...demo.courses.filter((c) => c.elected).map((c) => ({
          code: c.code, name: c.name, category: c.category, credits: c.credits, term: '2026-2027-2', preElected: c.preElected
        })),
        ...demo.otherElectedCourses.map((c) => ({
          code: c.code, name: c.name, category: c.category, credits: c.credits, term: '2026-2027-2', preElected: c.preElected
        }))
      ])
      roundElectiveSyncedRef.current = true
      return
    }
    if (!status?.loggedIn || !supportsCourseSelection()) return
    if (!force && roundElectiveSyncedRef.current) return
    if (roundElectiveSyncingRef.current) return
    const sid = schoolSession.current
    roundElectiveSyncingRef.current = true
    try {
      const profRes = await data.electiveProfiles({ force })
      if (schoolSession.current !== sid) return
      if (profRes.status !== 'ok' || profRes.profiles.length === 0) {
        if (profRes.status === 'not_open') roundElectiveSyncedRef.current = true
        return
      }
      const chosen =
        profRes.profiles.find((p) => p.open && /公选|通识/.test(p.name)) ||
        profRes.profiles.find((p) => p.open)
      if (!chosen) {
        roundElectiveSyncedRef.current = true
        return
      }
      const dataRes = await data.electiveData(chosen.id, { force })
      if (schoolSession.current !== sid) return
      if (dataRes.status === 'ok') {
        const term = normalizeTermKey(chosen.term || chosen.name || chosen.notice) || '__elective_round__'
        const electedSet = new Set(dataRes.electedIds)
        const combined: RoundElectedCourseRef[] = [
          ...dataRes.courses
            .filter((c) => c.elected || c.preElected || electedSet.has(c.lessonId))
            .map((c) => ({
              code: c.code, name: c.name, category: c.category, credits: c.credits, term, preElected: c.preElected
            })),
          ...(dataRes.otherElectedCourses ?? []).map((c) => ({
            code: c.code, name: c.name, category: c.category, credits: c.credits, term, preElected: c.preElected
          }))
        ]
        setRoundElectedCourses(combined)
        roundElectiveSyncedRef.current = true
      }
    } catch {
      // Ignore silent sync errors; user can still refresh inside 选课中心.
    } finally {
      roundElectiveSyncingRef.current = false
    }
  }, [demoMode, status?.loggedIn])

  const handleLazySyncRoundElectives = useCallback(() => {
    void syncRoundElectives(false)
  }, [syncRoundElectives])

  const refreshCoursesOnly = useCallback(async () => {
    if (demoModeRef.current || !status?.loggedIn) return
    const session = schoolSession.current
    try {
      const t = await data.courses()
      if (demoModeRef.current || session !== schoolSession.current) return
      if (t && Array.isArray(t.courses) && t.courses.length > 0) {
        setTable(t)
        updateFingerprint('focus', fingerprintFocus(t, true), !!fpRef.current.focus)
        setCourseError('')
        syncTimesRef.current.academic = Date.now()
      }
    } catch {
      // Non-blocking lightweight sync after course selection; user can still manually refresh.
    }
  }, [status?.loggedIn, updateFingerprint])

  const publicElectiveAudit = useMemo(() => {
    const timetableTerm = inferTimetableTerm(effectiveTable, gradesData)
    return computePublicElectiveAudit(
      gradesData?.grades ?? [],
      [
        ...(effectiveTable?.courses ?? []).map((c) => ({ ...c, term: timetableTerm, source: 'enrolled' as const })),
        ...roundElectedCourses.map((c) => ({ ...c, source: 'elected' as const }))
      ],
      {
        term: timetableTerm,
        hasGradeHistory: Boolean(gradesData)
      }
    )
  }, [gradesData, effectiveTable, roundElectedCourses])
  const nextExam = (() => {
    const now = new Date()
    for (const ex of examList) {
      const time = /^\d{1,2}:\d{2}/.exec(ex.time || '')?.[0]
      const startsAt = time ? Date.parse(`${ex.date}T${time.padStart(5, '0')}:00`) : NaN
      if (Number.isFinite(startsAt) && startsAt < +now) continue
      const days = daysUntil(ex, +now)
      if (days == null || days < 0) continue
      const today = new Date(startsAt).toDateString() === now.toDateString()
      return { ex, days: today ? 0 : days }
    }
    return null
  })()

  const chView = useMemo(() => chargerView(chargers), [chargers])
  const cdView = useMemo(() => cardView(card), [card])
  const subscribedNotices = useMemo(
    () => demoMode ? notices : notices.filter((n) => !isCollegeSource(n.source) || subscribedColleges.includes(n.source)),
    [demoMode, notices, subscribedColleges]
  )
  const hiddenFacultyNoticeCount = useMemo(
    () => subscribedNotices.filter((n) => !isStudentRelevantNotice(n)).length,
    [subscribedNotices]
  )
  const visibleNotices = useMemo(
    () => (studentOnlyNotices ? subscribedNotices.filter(isStudentRelevantNotice) : subscribedNotices),
    [subscribedNotices, studentOnlyNotices]
  )
  const unread = useMemo(() => visibleNotices.filter((n) => !readIds.includes(`${n.source}:${n.id}`)).length, [visibleNotices, readIds])


  const unreadNotices = useMemo(
    () =>
      visibleNotices
        .filter((n) => !readIds.includes(`${n.source}:${n.id}`))
        .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
        .slice(0, 3),
    [visibleNotices, readIds]
  )

  const latestNoticeTitles = useMemo(() => [...visibleNotices]
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, 2).map((item) => item.title), [visibleNotices])

  /* ---------------- 日期 ---------------- */
  const dateFor = useCallback(
    (d: number) => {
      const base = new Date(`${anchor.monday}T00:00:00`)
      base.setDate(base.getDate() + (week - anchor.week) * 7 + (d - 1))
      return base
    },
    [anchor, week]
  )
  const dateLabel = useCallback((d: number) => {
    const x = dateFor(d)
    return `${x.getMonth() + 1}/${x.getDate()}`
  }, [dateFor])
  const dateFull = useCallback((d: number) => {
    const x = dateFor(d)
    return `${x.getMonth() + 1} 月 ${x.getDate()} 日`
  }, [dateFor])
  const now = new Date()
  const dateText = `${now.getMonth() + 1}月${now.getDate()}日`
  const dayText = weekdayName(todayWd)

  /* ---------------- 通知已读 ---------------- */
  const openNotice = useCallback(
    async (n: NoticeItem) => {
      const requestId = ++noticeRequestId.current
      const key = `${n.source}:${n.id}`
      if (!readIds.includes(key)) {
        const next = [...readIds, key]
        setReadIds(next)
        lsSet(READ_KEY, next)
      }
      setModal({ kind: 'notice', item: n })
      if (demoModeRef.current) {
        setNoticeBodyState({ loading: false, body: getDemoNoticeBody(n) })
        return
      }
      setNoticeBodyState({ loading: true, body: null })
      const body = await data.noticeBody(n).catch(() => null)
      if (requestId !== noticeRequestId.current) return
      if (body?.diagnostics?.length) {
        // 只记录域名、页面类型和结果，不记录 Cookie、完整 URL 或个人信息。
        console.info('[notice-diagnostic]', JSON.stringify(body.diagnostics))
      }
      setNoticeBodyState({
        loading: false,
        body: body || { text: '', failure: 'network', error: '网络连接失败，请重新加载。', sourceUrl: n.url }
      })
    },
    [readIds]
  )

  const markAllNoticesRead = useCallback(() => {
    if (!visibleNotices.length) return
    const next = Array.from(new Set([...readIds, ...visibleNotices.map((n) => `${n.source}:${n.id}`)]))
    setReadIds(next)
    lsSet(READ_KEY, next)
    toast('已将全部通知标为已读')
  }, [visibleNotices, readIds, toast])

  const toggleStudentOnlyNotices = useCallback(() => {
    setStudentOnlyNotices((prev) => {
      const next = !prev
      writeStudentNoticeFilter(next)
      toast(next ? '已开启仅看学生相关通知（自动屏蔽教工/采购通知）' : '已显示全部校园通知（含教工通知）')
      return next
    })
  }, [toast])

  useEffect(() => {
    if (modal?.kind !== 'notice') noticeRequestId.current += 1
  }, [modal])

  const [tabSlideDir, setTabSlideDir] = useState<'left' | 'right' | null>(null)
  const [navDragPos, setNavDragPos] = useState<number | null>(null)
  const navBarRef = useRef<HTMLElement | null>(null)
  const navDragRef = useRef<{
    startX: number
    startY: number
    startIdx: number
    moved: boolean
    lastPos: number
    suppressClickUntil: number
  }>({ startX: 0, startY: 0, startIdx: 0, moved: false, lastPos: 0, suppressClickUntil: 0 })

  const go = (t: Tab, dir?: 'left' | 'right' | null) => {
    const curIdx = NAV.findIndex(([k]) => k === tab)
    const nextIdx = NAV.findIndex(([k]) => k === t)
    if (dir !== undefined) {
      setTabSlideDir(dir)
    } else if (!sub && curIdx >= 0 && nextIdx >= 0 && curIdx !== nextIdx) {
      setTabSlideDir(nextIdx > curIdx ? 'left' : 'right')
    } else {
      setTabSlideDir(null)
    }
    setSub(null)
    setTab(t)
    window.scrollTo({ top: 0 })
  }

  const handleNavTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1 || sub || (tab === 'profile' && profileSubPage !== 'root')) return
    const t = e.touches[0]
    const startIdx = Math.max(0, NAV.findIndex(([k]) => k === tab))
    navDragRef.current = {
      ...navDragRef.current,
      startX: t.clientX,
      startY: t.clientY,
      startIdx,
      moved: false,
      lastPos: startIdx
    }
  }

  const handleNavTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return
    const nav = navBarRef.current
    if (!nav) return
    const t = e.touches[0]
    const st = navDragRef.current
    const dx = t.clientX - st.startX
    const dy = t.clientY - st.startY
    if (!st.moved) {
      if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy) * 1.1) return
      st.moved = true
    }
    const rect = nav.getBoundingClientRect()
    const innerW = Math.max(1, rect.width - 10)
    const raw = ((t.clientX - rect.left - 5) / innerW) * NAV.length - 0.5
    const clamped = Math.max(0, Math.min(NAV.length - 1, raw))
    st.lastPos = clamped
    setNavDragPos(clamped)
  }

  const handleNavTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const st = navDragRef.current
    if (!st.moved) {
      setNavDragPos(null)
      return
    }
    st.moved = false
    st.suppressClickUntil = Date.now() + 260
    const t = e.changedTouches[0]
    const dx = t ? t.clientX - st.startX : 0
    let targetIdx = Math.round(st.lastPos)
    if (targetIdx === st.startIdx && Math.abs(dx) >= 24) {
      targetIdx = Math.max(0, Math.min(NAV.length - 1, st.startIdx + (dx > 0 ? 1 : -1)))
    }
    setNavDragPos(null)
    if (targetIdx !== st.startIdx) {
      haptic('light')
      go(NAV[targetIdx][0], targetIdx > st.startIdx ? 'left' : 'right')
    }
  }

  useEffect(() => {
    if (onboardingOpen || immersiveUpdateOpen || modal || releaseWelcomeOpen) return
    if (hasSeenReleaseWelcome()) return
    const timer = window.setTimeout(() => {
      if (!hasSeenReleaseWelcome()) {
        setReleaseWelcomeOpen(true)
      }
    }, 650)
    return () => window.clearTimeout(timer)
  }, [onboardingOpen, immersiveUpdateOpen, modal, releaseWelcomeOpen])

  /* ---------------- 演示模式与首次引导分流 ---------------- */
  const applyDemoBundle = useCallback(() => {
    const demo = buildDemoBundle()
    setStatus(demo.status)
    setTable(demo.table)
    setExams(demo.exams)
    setGradesData(demo.grades)
    setDismissedExamKeys([])
    setNotices(demo.notices)
    setNoticesStale(false)
    setNoticesAuthRequired(false)
    setChargers(demo.chargers)
    setCard(demo.card)
    setAirconRoom(demo.airconRoom)
    setAirconResult(demo.airconResult)
    setChaoxingDash(buildDemoChaoxingDashboard())
    setCourseError('')
  }, [])

  const exitDemoState = useCallback(() => {
    demoModeRef.current = false
    setDemoMode(false)
    setDemoModeFlag(false)
    setShowDemoTip(false)
    setTable(null)
    setExams([])
    setDismissedExamKeys(readDismissedExamKeys())
    setElectiveInitialBucket('all')
    setElectiveSessionKey((k) => k + 1)
    setRoundElectedCourses([])
    roundElectiveSyncedRef.current = false
    setGradesData(null)
    setFitnessData(null)
    clearCachedFitness()
    setNotices([])
    setChargers(null)
    setCard(null)
    setAirconRoom(null)
    setAirconResult(null)
    dormRequest.current += 1
    setDormRoom(null)
    setDormResult(null)
    setChaoxingDash(readChaoxingSnapshot())
    setStatus(null)
    setCourseError('')
    fpRef.current = {}
    syncTimesRef.current = { academic: 0, notices: 0, card: 0, chargers: 0, aircon: 0, dorm: 0 }
  }, [])

  /* ---------------- 学习通仪表盘 ---------------- */
  const [examSafeMode, setExamSafeMode] = useState(readChaoxingExamSafeMode)
  const [chaoxingFilterTick, setChaoxingFilterTick] = useState(0)
  const examSafeModeRef = useRef(examSafeMode)
  examSafeModeRef.current = examSafeMode

  useEffect(() => {
    const syncExamSafe = () => setExamSafeMode(readChaoxingExamSafeMode())
    const syncTodoFilters = () => setChaoxingFilterTick((n) => n + 1)
    window.addEventListener(CHAOXING_EXAM_SAFE_EVENT, syncExamSafe)
    window.addEventListener(CHAOXING_TODO_FILTER_EVENT, syncTodoFilters)
    return () => {
      window.removeEventListener(CHAOXING_EXAM_SAFE_EVENT, syncExamSafe)
      window.removeEventListener(CHAOXING_TODO_FILTER_EVENT, syncTodoFilters)
    }
  }, [])

  const toggleExamSafeMode = useCallback((next: boolean) => {
    writeChaoxingExamSafeMode(next)
    setExamSafeMode(next)
    examSafeModeRef.current = next
    toast(next ? '已开启考试安全模式，学习通同步与无感续登已暂停' : '已关闭考试安全模式，恢复学习通同步')
  }, [toast])

  const refreshChaoxing = useCallback(async (opts?: { force?: boolean }) => {
    if (demoModeRef.current) {
      if (opts?.force) toast('当前为演示模式，登录学习通后可同步真实任务')
      return
    }
    if (examSafeModeRef.current) {
      setChaoxingReady(true)
      if (opts?.force) toast('考试安全模式已开启，已暂停学习通同步')
      return
    }
    if (!supportsChaoxing() || chaoxingSigningIn.current) return
    if (!opts?.force && Date.now() - chaoxingFetchedAtRef.current < 60_000) {
      return
    }
    if (opts?.force) data.clearReloginCooldown('chaoxing')
    const session = chaoxingSession.current
    setChaoxingLoading(true)
    if (chaoxingDashRef.current?.loggedIn && !chaoxingDashRef.current.authRequired) {
      refreshActivities(!!opts?.force)
    }
    try {
      const res = await data.chaoxingDashboard(works => {
        if (session !== chaoxingSession.current || demoModeRef.current || examSafeModeRef.current) return
        // Publish the refreshed work list while slower exam pages finish. Only the final result is cached.
        setChaoxingDash(prev => prev?.loggedIn ? { ...prev, works } : prev)
      }, { bypassCooldown: !!opts?.force })
      if (session === chaoxingSession.current && !demoModeRef.current && res) {
        setChaoxingDash(res)
        chaoxingFetchedAtRef.current = res.loggedIn && !res.stale && !res.error ? Date.now() : 0
      }
    } finally {
      if (session === chaoxingSession.current) {
        setChaoxingReady(true)
        setChaoxingLoading(false)
      }
    }
  }, [toast, refreshActivities])
  refreshChaoxingRef.current = refreshChaoxing

  const loginChaoxing = useCallback(async (opts?: { manual?: boolean }) => {
    if (!opts?.manual && supportsNativeAuth()) {
      setModal({ kind: 'chaoxingLogin' })
      return
    }
    if (!supportsChaoxing()) {
      toast('仅 Android 客户端支持内嵌登录学习通')
      return
    }
    // 从原生登录页切换至手动网页登录时，可能上一轮刚 abort 的 nativeAuth 尚未落完 finally，此处强制接管
    if (chaoxingSigningIn.current && !opts?.manual) return
    chaoxingSigningIn.current = true
    const session = ++chaoxingSession.current
    chaoxingFetchedAtRef.current = 0
    resetChaoxingCourses()
    if (!demoModeRef.current) setChaoxingDash(null)
    setChaoxingLoading(true)
    toast('请在弹出窗口中登录超星学习通')
    try {
      const res = await data.chaoxingLogin()
      if (session !== chaoxingSession.current) return
      if (res?.loggedIn) {
        if (demoModeRef.current) {
          exitDemoState()
        }
        toast('学习通已登录，正在汇总作业与考试')
        chaoxingFetchedAtRef.current = 0
        const dash = await data.chaoxingDashboard()
        if (dash && session === chaoxingSession.current) {
          setChaoxingDash(dash)
          if (dash.loggedIn && !dash.stale && !dash.error) chaoxingFetchedAtRef.current = Date.now()
        }
      } else {
        toast('未完成学习通登录')
      }
    } catch (e: any) {
      toast(`学习通登录异常：${e?.message || '请重试'}`)
    } finally {
      chaoxingSigningIn.current = false
      if (session === chaoxingSession.current) {
        setChaoxingReady(true)
        setChaoxingLoading(false)
      }
    }
  }, [exitDemoState, resetChaoxingCourses, toast])

  function clearChaoxingState() {
    chaoxingSession.current += 1
    chaoxingFetchedAtRef.current = 0
    setChaoxingLoading(false)
    setChaoxingReady(false)
    resetChaoxingCourses()
    if (!demoModeRef.current) {
      setChaoxingDash(null)
      clearChaoxingManualDone()
      clearChaoxingDownloadHistory()
    }
  }

  const openChaoxingItem = useCallback((url: string, title: string, downloadSubDir?: string) => {
    if (demoModeRef.current) {
      toast('演示模式示例条目，登录学习通后可直接打开原任务页')
      return
    }
    if (examSafeModeRef.current) {
      toast('考试安全模式已开启，请先关闭或点击右上角打开学习通 App')
      return
    }
    if (!url) return
    void data.openInApp(url, title || '学习通任务', downloadSubDir).then((opened) => {
      if (!opened) toast('内置浏览器正忙，请稍候再试')
    })
  }, [toast])

  const launchChaoxingApp = useCallback(async () => {
    const res = await data.launchApp('com.chaoxing.mobile')
    if (!res.launched) {
      toast('未检测到「学习通」App，请先安装后再试')
    }
  }, [toast])

  useEffect(() => {
    if (onboardingOpen || demoMode || sub || tab !== 'dashboard') return
    void refreshChaoxing({ force: false })
  }, [onboardingOpen, demoMode, sub, tab, refreshChaoxing])

  const dismissDemoTip = useCallback(() => {
    setShowDemoTip(false)
    dismissDemoTipFlag()
  }, [])

  /* ---------------- 登录（首页提示条 / 课表空状态 / 我的页共用同一套） ---------------- */
  const loginRunning = useRef(false)
  const nativeAttempt = useRef<AbortSignal | null>(null)
  const loginSchool = useCallback(async (options?: SchoolLogin, forceManual = false) => {
    // 从原生登录页切换至手动网页登录时，可能上一轮刚 abort 的 nativeAuth 尚未落完 finally，此处强制接管
    if (loginRunning.current && !forceManual) return undefined
    loginRunning.current = true
    setSyncStage('logging_in')
    const wasDemo = demoModeRef.current
    const prevName = wasDemo ? '' : (status?.studentName || '')
    toast('正在验证登录，完成后会自动同步')
    try {
      if (!wasDemo && !isNativePlatform()) resetSchool()
      const st = await data.login(options)
      if (st?.loggedIn) {
        if (wasDemo) {
          exitDemoState()
        } else if (options?.username || (prevName && st.studentName && prevName !== st.studentName)) {
          airconRequest.current += 1
          dormRequest.current += 1
          setTable(null)
          setExams([])
          setGradesData(null)
          setFitnessData(null)
          clearCachedFitness()
          setCard(null)
          setAirconResult(null)
          setDormResult(null)
          syncTimesRef.current.academic = 0
          syncTimesRef.current.card = 0
          syncTimesRef.current.aircon = 0
          syncTimesRef.current.dorm = 0
          fpRef.current = {}
          setCourseError('')
        }
        setStatus(st)
        setSyncStage('academic')
        toast(options?.remember && !st.credentialSaved ? '已登录，凭据未保存，正在同步' : '已登录，正在同步课表与通知')
        void refreshAll({ force: true, knownStatus: st })
        void refreshAircon({ silent: true })
        void refreshDorm({ silent: true })
        return st
      }
      setSyncStage('')
      if (st && !wasDemo && st.verified) setStatus(st)
      const where = (/url=(\S+)/.exec(st?.hint || '') || [])[1] || ''
      const host = where ? where.replace(/^https?:\/\//, '').split(/[/?#]/)[0] : ''
      toast(host ? `还没登录成功（停在 ${host}），请再试一次` : '登录未完成或已取消，请再试一次')
      return st || undefined
    } catch (e: any) {
      setSyncStage('')
      toast(`登录异常：${e?.message || '请稍后重试'}`)
      return undefined
    } finally {
      loginRunning.current = false
    }
  }, [exitDemoState, refreshAircon, refreshAll, status?.studentName, toast])

  const onLoginTap = useCallback(() => {
    if (loginRunning.current) return
    if (supportsNativeAuth()) setModal({ kind: 'schoolLogin' })
    else void loginSchool()
  }, [loginSchool])

  const authenticate = useCallback(async (request: AuthRequest, options: AuthOptions) => {
    const school = request.platform === 'school'
    const signingIn = school ? loginRunning : chaoxingSigningIn
    nativeAttempt.current = options.signal
    signingIn.current = true
    if (school) {
      schoolSession.current += 1
      pendingRefreshOptsRef.current = null
    } else {
      chaoxingSession.current += 1
      chaoxingFetchedAtRef.current = 0
      resetChaoxingCourses()
      if (!demoModeRef.current) setChaoxingDash(null)
      setChaoxingLoading(true)
    }
    try {
      const result = await data.nativeAuth(request, options)
      if (options.signal.aborted || !result.ok) return result
      if (demoModeRef.current) exitDemoState()
      if (result.platform === 'school') {
        dormRequest.current += 1
        setDormResult(null)
        syncTimesRef.current.dorm = 0
        setStatus(result.session)
        setCourseError('')
        void refreshAll({ force: true, knownStatus: result.session })
        void refreshAircon({ silent: true })
        void refreshDorm({ silent: true })
        if (school && request.remember && !result.session.credentialSaved) toast('已登录，凭据未保存')
      } else {
        setChaoxingDash(result.dashboard)
        chaoxingFetchedAtRef.current = result.dashboard.error ? 0 : Date.now()
      }
      return result
    } finally {
      if (nativeAttempt.current === options.signal) {
        if (!school) {
          setChaoxingReady(true)
          setChaoxingLoading(false)
        }
        signingIn.current = false
      }
    }
  }, [exitDemoState, refreshAll, refreshAircon, resetChaoxingCourses, toast])

  const handleOnboardingBind = useCallback(() => {
    markOnboardingCompleted()
    markReleaseWelcomeSeen()
    const isReplay = onboardingReplay
    setOnboardingOpen(false)
    setOnboardingReplay(false)
    if (!isReplay) {
      demoModeRef.current = false
      setDemoMode(false)
      setDemoModeFlag(false)
      setShowDemoTip(false)
    }
    setTab('home')
    setSub(null)
    suppressInitRefreshRef.current = true
    onLoginTap()
  }, [onboardingReplay, onLoginTap])

  const handleOnboardingDemo = useCallback(() => {
    markOnboardingCompleted()
    markReleaseWelcomeSeen()
    const isReplay = onboardingReplay
    setOnboardingOpen(false)
    setOnboardingReplay(false)
    if (isReplay) return
    demoModeRef.current = true
    setDemoMode(true)
    setDemoModeFlag(true)
    setShowDemoTip(true)
    applyDemoBundle()
    setTab('home')
    setSub(null)
  }, [onboardingReplay, applyDemoBundle])

  const handleOnboardingSkip = useCallback(() => {
    if (onboardingReplay) {
      markOnboardingCompleted()
      markReleaseWelcomeSeen()
      setOnboardingOpen(false)
      setOnboardingReplay(false)
      return
    }
    handleOnboardingDemo()
  }, [onboardingReplay, handleOnboardingDemo])

  const handleOnboardingRevealComplete = useCallback(
    (rect: DOMRect | null, action: OnboardingRevealAction) => {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const hasAnim = Boolean(!reduced && rect && rect.width > 0 && rect.height > 0 && typeof window !== 'undefined')
      if (!hasAnim) {
        if (action === 'bind') handleOnboardingBind()
        else if (action === 'demo') handleOnboardingDemo()
        else handleOnboardingSkip()
        return
      }
      const vw = window.innerWidth || 390
      const vh = window.innerHeight || 844
      const nextReveal = {
        top: Math.max(0, Math.round(rect!.top)),
        right: Math.max(0, Math.round(vw - rect!.right)),
        bottom: Math.max(0, Math.round(vh - rect!.bottom)),
        left: Math.max(0, Math.round(rect!.left)),
        radius: Math.round(Math.min(rect!.width, rect!.height) / 2)
      }
      // 先准备目标首页数据（不立即卸载 Onboarding，让就绪页保留在底层承接展开动画）
      markOnboardingCompleted()
      markReleaseWelcomeSeen()
      const isReplay = onboardingReplay
      if (action === 'bind') {
        if (!isReplay) {
          demoModeRef.current = false
          setDemoMode(false)
          setDemoModeFlag(false)
          setShowDemoTip(false)
        }
        setTab('home')
        setSub(null)
        suppressInitRefreshRef.current = true
      } else if (action === 'demo' || (action === 'skip' && !isReplay)) {
        if (!isReplay) {
          demoModeRef.current = true
          setDemoMode(true)
          setDemoModeFlag(true)
          setShowDemoTip(true)
          applyDemoBundle()
          setTab('home')
          setSub(null)
        }
      }
      setHomeReveal(nextReveal)
      window.setTimeout(() => {
        setHomeReveal(null)
        setOnboardingOpen(false)
        setOnboardingReplay(false)
        if (action === 'bind') {
          onLoginTap()
        }
      }, 540)
    },
    [applyDemoBundle, handleOnboardingBind, handleOnboardingDemo, handleOnboardingSkip, onboardingReplay, onLoginTap]
  )

  const replayOnboarding = useCallback(() => {
    setOnboardingStep(0)
    setOnboardingReplay(true)
    setOnboardingOpen(true)
  }, [])

  /* ---------------- 弹窗内容 ---------------- */
  const courseSess = modal?.kind === 'course'
    ? ((!sub && tab === 'home' ? todaySessions : sessions).find((s) => s.id === modal.id) ??
        sessions.find((s) => s.id === modal.id) ??
        null)
    : null
  const conflictItems =
    modal?.kind === 'conflict' && modal.id
      ? sessions.filter((s) => s.id === modal.id || s.conflictIds.includes(modal.id as string))
      : null

  // 同步安卓桌面小组件快照（课表 / 考试 / 学习通待办 / 宿舍电费）
  const widgetSnapshot = useMemo(() => {
    void chaoxingFilterTick
    let todoCount = -1
    if (chaoxingDash?.loggedIn) {
      const ignoredCourses = readChaoxingIgnoredCourses()
      const manualDone = readChaoxingManualDone()
      const works = filterByIgnoredCourses(chaoxingDash.works || [], ignoredCourses, (w) => w.course)
      const cxExams = filterByIgnoredCourses(chaoxingDash.exams || [], ignoredCourses, (e) => e.course)
      todoCount =
        works.filter((w) => w.uncommitted && !isChaoxingWorkExpired(w) && !manualDone[getChaoxingWorkKey(w)]).length +
        cxExams.filter((e) => !e.finished && !isChaoxingExamExpired(e) && !manualDone[getChaoxingExamKey(e)]).length
    }
    const dormLabel = (status?.loggedIn || dormResult) && dormRoom
      ? [dormRoom.buildName, dormRoom.roomName].filter(Boolean).join(' ')
      : ''
    return buildWidgetSnapshot({
      table: effectiveTable,
      currentWeek,
      exams,
      chaoxingTodoCount: todoCount,
      dormElectricity: dormResult,
      dormRoomLabel: dormLabel
    })
  }, [status?.loggedIn, effectiveTable, currentWeek, exams, chaoxingDash, chaoxingFilterTick, dormResult, dormRoom])

  useEffect(() => {
    if (demoMode) return
    void syncCampusWidgetSnapshot(widgetSnapshot)
  }, [widgetSnapshot, demoMode])

  const renderModal = () => {
    if (!modal) return null
    if (modal.kind === 'collegeSubscriptions') {
      const { draft } = modal
      const colleges = isNativePlatform() || demoMode
        ? COLLEGES
        : COLLEGES.filter(({ id }) => id === 'cl' || subscribedColleges.includes(id))
      return (
        <Modal title="学院通知订阅" onClose={() => setModal(null)}>
          <p>已选 {draft.length} / {MAX_SUBSCRIBED_COLLEGES}</p>
          <div className="filterbar" style={{ flexWrap: 'wrap' }}>
            {colleges.map(({ id, shortName, fullName }) => {
              const selected = draft.includes(id)
              return (
                <button
                  key={id}
                  type="button"
                  className={`chip${selected ? ' selected' : ''}`}
                  title={fullName}
                  aria-pressed={selected}
                  disabled={!selected && draft.length >= MAX_SUBSCRIBED_COLLEGES}
                  onClick={() => setModal({
                    kind: 'collegeSubscriptions',
                    draft: selected ? draft.filter((item) => item !== id) : [...draft, id]
                  })}
                >
                  {shortName}
                </button>
              )
            })}
          </div>
          <button type="button" className="mark-all-btn" onClick={() => {
            if (draft.join(',') !== subscribedColleges.join(',')) handleChangeSubscribedColleges(draft)
            setModal(null)
          }}>
            保存订阅
          </button>
        </Modal>
      )
    }
    if (modal.kind === 'aircon') {
      const openWoIHaust = async () => {
        const res = await data.launchApp('com.lantu.MobileCampus.haust')
        if (res.launched) {
          setModal(null)
        } else {
          toast('未检测到「我i科大」App，请先安装后再打开')
        }
      }
      return (
        <Modal title={airconRoom ? '更改绑定宿舍' : '绑定宿舍'} onClose={() => setModal(null)}>
          <DormBinding room={airconRoom} onSave={saveAirconBinding} />
          {isNativePlatform() ? (
            <button
              className="softbtn"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => void openWoIHaust()}
            >
              打开「我i科大」充值电费
            </button>
          ) : null}
        </Modal>
      )
    }
    if (modal.kind === 'dorm') {
      const openWoIHaust = async () => {
        const res = await data.launchApp('com.lantu.MobileCampus.haust')
        if (res.launched) {
          setModal(null)
        } else {
          toast('未检测到「我i科大」App，请先安装后再打开')
        }
      }
      return (
        <Modal title={dormRoom ? '更改宿舍电费房间' : '绑定宿舍电费房间'} onClose={() => setModal(null)}>
          <DormElecBinding
            room={dormRoom}
            schoolLoggedIn={Boolean(status?.loggedIn)}
            onSave={saveDormBinding}
            onAuthorizeDorm={() => data.authorizeDormElectricity()}
            onLogin={() => {
              setModal(null)
              onLoginTap()
            }}
          />
          {isNativePlatform() ? (
            <button
              className="softbtn"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => void openWoIHaust()}
            >
              打开「我i科大」充值宿舍电费
            </button>
          ) : null}
        </Modal>
      )
    }
    if (modal.kind === 'schoolLogin' || modal.kind === 'chaoxingLogin') {
      const school = modal.kind === 'schoolLogin'
      const notice = modal.kind === 'schoolLogin' ? modal.returnToNotice : undefined
      const close = () => setModal(notice ? { kind: 'notice', item: notice } : null)
      return (
        <NativeLogin
          key={modal.kind}
          platform={school ? 'school' : 'chaoxing'}
          authenticate={authenticate}
          onClose={close}
          onSuccess={() => {
            if (notice) void openNotice(notice)
            else close()
          }}
          onManualLogin={school ? () => {
            close()
            void loginSchool(undefined, true).then((session) => { if (notice && session?.loggedIn) void openNotice(notice) })
          } : () => {
            close()
            void loginChaoxing({ manual: true })
          }}
        />
      )
    }
    if (modal.kind === 'course') {
      if (!courseSess) return null
      const c = courseSess
      const isCustom = isCustomCourseNo(c.no)
      const startClock = periodTime(c.start)[0]
      return (
        <CourseModal
          course={c}
          week={week}
          conflictsOf={sessions.filter((s) => s.id !== c.id && c.conflictIds.includes(s.id))}
          onLocateRoom={(room) => {
            setModal(null)
            setMapFocusRoom(room)
            go('home')
          }}
          onSetAlarm={() => {
            void openSystemAlarmForCourse({
              courseName: c.name,
              startClock,
              leadMinutes: 20,
              weekday: c.day
            })
              .then((res) => toast(res.message))
              .catch((e) => toast(String(e?.message || e || '无法唤起系统闹钟')))
          }}
          onEdit={
            c.kind === 'lab'
              ? undefined
              : () => {
                  setModal({
                    kind: 'scheduleEdit',
                    draft: {
                      mode: isCustom ? 'edit-custom' : 'override-eams',
                      customId: isCustom ? extractCustomId(c.no) : undefined,
                      slotKey: isCustom ? undefined : c.id,
                      name: c.name,
                      teacher: c.teacher || '',
                      room: c.room || '',
                      day: c.day,
                      start: c.start,
                      end: c.end,
                      weeks: c.weeks || '1-16'
                    }
                  })
                }
          }
          onClose={() => setModal(null)}
          onConflict={() => setModal({ kind: 'conflict', id: c.id })}
        />
      )
    }
    if (modal.kind === 'scheduleEdit') {
      const { draft } = modal
      return (
        <ScheduleEditModal
          draft={draft}
          currentWeek={week}
          onClose={() => setModal(null)}
          onSave={(next) => {
            if (next.mode === 'create' || next.mode === 'edit-custom') {
              setScheduleEdits((prev) =>
                upsertCustomScheduleItem(prev, {
                  id: next.customId,
                  name: next.name,
                  teacher: next.teacher,
                  room: next.room,
                  day: next.day,
                  start: next.start,
                  end: next.end,
                  weeks: next.weeks
                })
              )
              toast(next.mode === 'create' ? `已添加日程「${next.name}」` : `已更新日程「${next.name}」`)
            } else if (next.slotKey) {
              setScheduleEdits((prev) =>
                setScheduleSlotOverride(prev, next.slotKey!, {
                  name: next.name,
                  teacher: next.teacher,
                  room: next.room,
                  day: next.day,
                  start: next.start,
                  end: next.end,
                  weeks: next.weeks
                })
              )
              toast(`已自定义调整「${next.name}」，同步教务不会覆盖`)
            }
            setModal(null)
          }}
          onDeleteOrHide={
            draft.mode === 'create'
              ? undefined
              : () => {
                  if (draft.mode === 'edit-custom' && draft.customId) {
                    setScheduleEdits((prev) => removeCustomScheduleItem(prev, draft.customId!))
                    toast(`已删除自定义日程「${draft.name}」`)
                  } else if (draft.slotKey) {
                    setScheduleEdits((prev) => hideScheduleSlot(prev, draft.slotKey!))
                    toast(`已隐藏「${draft.name}」，可随时在课表顶部还原`)
                  }
                  setModal(null)
                }
          }
        />
      )
    }
    if (modal.kind === 'calendarSync') {
      const buildAllEvents = () =>
        buildCalendarEvents({
          table: effectiveTable,
          anchor,
          fromWeek: 1,
          toWeek: 20,
          exams: visibleExamList,
          todos: (chaoxingDash?.works || [])
            .filter((w) => w.uncommitted && !isChaoxingWorkExpired(w))
            .map((w) => ({
              id: w.workId || w.title,
              title: w.title,
              course: w.course,
              state: w.status || '待提交',
              leftTime: w.leftTime
            })),
          reminderMinutes: pushPrefs.courseLeadMinutes || 15
        })
      const nativeCal = isNativeCalendarSyncSupported()
      return (
        <Modal title="同步系统日历与导出" onClose={() => setModal(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
              将本学期课表（含你的自定义调整与个人日程）、考试安排与学习通未过期截止待办一键同步到手机日历。
              {nativeCal ? '直写模式会在手机日历中创建独立「科小喵课表与待办」分组，重复同步会自动覆盖更新、不产生重复日程。' : ''}
            </p>
            {nativeCal ? (
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                style={{ width: '100%' }}
                onClick={() => {
                  const events = buildAllEvents()
                  void syncEventsToSystemCalendar(events)
                    .then((res) => {
                      toast(res.message)
                      if (res.ok) setModal(null)
                    })
                    .catch((e) => toast(String(e?.message || e || '同步系统日历失败')))
                }}
              >
                <Icon name="calendar" /> 一键同步到手机系统日历
              </button>
            ) : null}
            <button
              type="button"
              className="sheet-btn sheet-btn-cancel"
              style={{ width: '100%' }}
              onClick={() => {
                const events = buildAllEvents()
                void exportEventsAsIcs(events)
                  .then((res) => {
                    toast(res.message)
                    if (res.ok) setModal(null)
                  })
                  .catch((e) => toast(String(e?.message || e || '导出 .ics 失败')))
              }}
            >
              <Icon name="download" /> 导出标准 .ics 日历文件（全平台通用）
            </button>
            {nativeCal ? (
              <button
                type="button"
                className="sheet-btn sheet-btn-danger"
                style={{ width: '100%' }}
                onClick={() => {
                  void clearSystemCalendar()
                    .then((res) => toast(res.message))
                    .catch((e) => toast(String(e?.message || e || '清理失败')))
                }}
              >
                <Icon name="trash" /> 清理系统日历中的科小喵日程
              </button>
            ) : null}
          </div>
        </Modal>
      )
    }
    if (modal.kind === 'conflict') {
      const groups: ConflictGroup[] =
        modal.id && conflictItems && conflictItems.length
          ? [{ day: conflictItems[0].day, start: Math.min(...conflictItems.map((s) => s.start)), end: Math.max(...conflictItems.map((s) => s.end)), items: conflictItems }]
          : conflicts
      return <ConflictModal groups={groups} onClose={() => setModal(null)} onPick={(id) => setModal({ kind: 'course', id })} />
    }
    if (modal.kind === 'notice') {
      const n = modal.item
      const body = noticeBodyState.body
      const originalUrl = body?.sourceUrl || n.url
      const useInAppNotice =
        isNativePlatform() &&
        (n.source === 'jwc' || /(?:-haust-edu-cn-s|webvpn|jwc)\.haust\.edu\.cn/i.test(originalUrl || ''))
      const openOriginalInApp = () => {
        if (!originalUrl) return
        void data.openInApp(originalUrl, n.source === 'jwc' ? '教务处通知原文' : '通知原文').then((opened) => {
          if (!opened) toast('内置浏览器正忙，请稍候再试')
        })
      }
      return (
        <Modal title="通知正文" onClose={() => { noticeRequestId.current += 1; setModal(null) }}>
          <span className="pill">{n.sourceName}</span>
          <h3>{n.title}</h3>
          <small>
            {n.date ? `${n.date} · 已读` : '已读'}
          </small>
          {body?.mirrored ? <p className="prototype">正文来自校园通知转载，标题已核对；原文来源：教务处。</p> : null}
          {noticeBodyState.loading ? (
            <p className="bodycopy" style={{ marginTop: 22 }}>
              正在读取正文…
            </p>
          ) : body?.error ? (
            <p className="bodycopy" style={{ marginTop: 22 }}>
              {body.error}
            </p>
          ) : (
            <p className="bodycopy" style={{ marginTop: 22 }}>
              {body?.text || (body?.imgs?.length ? '正文以图片形式发布。' : '这条通知没有返回可显示的正文。')}
            </p>
          )}
          {body?.imgs?.map((src, index) => (
            <NoticeImage
              key={`${src}-${index}`}
              src={src}
              alt={`${n.title} 正文图片 ${index + 1}`}
              referer={body?.sourceUrl || n.url}
            />
          ))}
          {body?.attachments?.length ? (
            <div className="detailrows" style={{ marginTop: 14 }}>
              {body.attachments.map((att, index) => (
                <p key={`${att.url}-${index}`}>
                  <span>附件 {index + 1}</span>
                  <button
                    className="link"
                    style={{ textAlign: 'right' }}
                    onClick={() => {
                      if (useInAppNotice || /(?:-haust-edu-cn-s|webvpn|jwc)\.haust\.edu\.cn/i.test(att.url || '')) {
                        void data.openInApp(att.url, att.name || '附件').then((opened) => {
                          if (!opened) toast('内置浏览器正忙，请稍候再试')
                        })
                      } else {
                        void data.openExternal(att.url)
                      }
                    }}
                  >
                    {att.name || '下载附件'}
                  </button>
                </p>
              ))}
            </div>
          ) : null}
          {body?.failure === 'auth' ? (
            <>
              <button className="primary" onClick={() => {
                if (supportsNativeAuth()) setModal({ kind: 'schoolLogin', returnToNotice: n })
                else void loginSchool().then((session) => { if (session?.loggedIn) void openNotice(n) })
              }}>登录科大 VPN 后重试</button>
              <button className="softbtn" onClick={() => void openNotice(n)}>重新加载</button>
            </>
          ) : body?.failure === 'network' ? (
            <button className="primary" onClick={() => void openNotice(n)}>重新加载</button>
          ) : body?.failure === 'parse' ? (
            <button className="primary" onClick={useInAppNotice ? openOriginalInApp : () => { if (originalUrl) void data.openExternal(originalUrl) }}>
              {useInAppNotice ? '在应用内打开原文' : '打开原文'}
            </button>
          ) : (
            <button className="primary" onClick={useInAppNotice ? openOriginalInApp : () => { if (originalUrl) void data.openExternal(originalUrl) }}>
              {useInAppNotice ? '在应用内打开原文' : '打开原文'}
            </button>
          )}
        </Modal>
      )
    }
    if (modal.kind === 'theme') return <ThemeModal theme={theme} onChange={setTheme} onClose={() => setModal(null)} />
    if (modal.kind === 'about') return <AboutModal connected={isConnected()} onClose={() => setModal(null)} />
    if (modal.kind === 'logoutChaoxing') {
      return (
        <Modal title="退出学习通" onClose={() => setModal(null)}>
          <p className="bodycopy">
            退出后将仅清除学习通的登录会话、Cookie、已保存凭据和本地任务缓存，避免考试期间触发多端检测。
          </p>
          <p className="bodycopy" style={{ marginTop: 6, color: 'var(--muted)' }}>
            教务课表、考试安排、空调/宿舍电费和校园卡的登录态将完整保留。
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button type="button" className="softbtn" style={{ flex: 1 }} onClick={() => setModal(null)}>
              取消
            </button>
            <button
              type="button"
              className="primary"
              style={{ flex: 1, background: 'var(--danger)' }}
              onClick={async () => {
                setModal(null)
                const ok = await data.clearChaoxing()
                clearChaoxingState()
                if (ok) toast('已退出学习通，教务与电费登录态已保留')
                else toast('已清理本地学习通缓存，部分 Cookie 清理失败请重试')
              }}
            >
              确认退出
            </button>
          </div>
        </Modal>
      )
    }
    if (modal.kind === 'revokeChargeDevice') {
      return (
        <Modal title="注销并重置充电设备" onClose={() => setModal(null)}>
          <p className="bodycopy">
            将吊销当前匿名设备凭证并清除本机密钥。下次启动后会注册新设备，原收藏与空闲提醒不会自动转移。
          </p>
          <p className="bodycopy" style={{ marginTop: 6, color: 'var(--ik-grey)' }}>
            仅影响充电后端（charge.qianze.top），不会清除教务、学习通、电费或校园卡数据。
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button type="button" className="softbtn" style={{ flex: 1 }} onClick={() => setModal(null)}>
              取消
            </button>
            <button
              type="button"
              className="primary"
              style={{ flex: 1, background: 'var(--ik-hue-rose)' }}
              disabled={chargeDeviceBusy}
              onClick={() => void handleRevokeChargeDevice()}
            >
              确认注销
            </button>
          </div>
        </Modal>
      )
    }
    if (modal.kind === 'chargeLiveGuide') {
      const notifOk = Boolean(chargeLiveStatus.notificationsEnabled && chargeLiveStatus.permissionGranted)
      const isApi36 = chargeLiveStatus.sdkInt >= 36
      const promotedOk = Boolean(chargeLiveStatus.promotedAllowed)
      return (
        <Modal title="充电灵动岛开启引导" onClose={() => setModal(null)}>
          <p className="bodycopy">
            点进任意充电中的插口详情页并点击「开启实况」，即可在状态栏/通知栏实时跟踪充电进度，每 5 分钟检查一次，变空闲后立即提醒并自动关闭。
          </p>
          <div className="cc-guide-list">
            <div className="cc-guide-item">
              <span>系统通知权限</span>
              <b>{notifOk ? '已开启' : '未开启（必需）'}</b>
            </div>
            <div className="cc-guide-item">
              <span>实况展示形态</span>
              <b>
                {isApi36
                  ? promotedOk
                    ? 'Android 16 实况胶囊已就绪'
                    : '需开启「实况通知」胶囊权限'
                  : '常驻进度通知（Android 8–15）'}
              </b>
            </div>
            <div className="cc-guide-item">
              <span>后台 15 分钟空闲轮询</span>
              <b>{chargeLiveStatus.backgroundPollEnabled ? '已开启' : '未开启'}</b>
            </div>
          </div>
          <div className="cc-guide-actions">
            {!notifOk ? (
              <button
                type="button"
                className="primary"
                onClick={() => void openChargeNotificationSettings()}
              >
                前往开启系统通知权限
              </button>
            ) : isApi36 && !promotedOk ? (
              <button
                type="button"
                className="primary"
                onClick={() => void openChargeLiveSettings()}
              >
                前往开启实况胶囊权限
              </button>
            ) : null}
            <button
              type="button"
              className={notifOk && (!isApi36 || promotedOk) ? 'primary' : 'softbtn'}
              onClick={() => {
                setModal(null)
                setSub(null)
                setTab('chargers')
              }}
            >
              去充电桩挑选插口
            </button>
            {!chargeLiveStatus.backgroundPollEnabled ? (
              <button
                type="button"
                className="softbtn"
                disabled={chargeDeviceBusy}
                onClick={() => void handleToggleChargeBackgroundPoll()}
              >
                同步开启 15 分钟后台轮询
              </button>
            ) : null}
            <button type="button" className="softbtn" onClick={() => setModal(null)}>
              关闭
            </button>
          </div>
        </Modal>
      )
    }
    if (modal.kind === 'chargeBgPermGuide') {
      return (
        <Modal title="需要开启系统通知权限" onClose={() => setModal(null)}>
          <p className="bodycopy">
            后台空闲轮询会在系统后台定期检查关注的充电桩，需要允许科小喵发送系统通知，才能在出现空口时提醒你。
          </p>
          <div className="cc-guide-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setModal(null)
                void openChargeNotificationSettings()
              }}
            >
              前往系统通知设置
            </button>
            <button type="button" className="softbtn" onClick={() => setModal(null)}>
              稍后再说
            </button>
          </div>
        </Modal>
      )
    }
    if (modal.kind === 'updateSettings') {
      return (
        <UpdateSettingsModal
          settings={updateSettings}
          currentVersion={appVersion}
          checking={updateChecking}
          statusHint={updateStatusHint}
          hasUpdate={!!availableUpdate}
          onChange={(next) => {
            const saved = writeUpdateSettings(next)
            setUpdateSettings(saved)
            setUpdateStatusHint('')
          }}
          onCheckNow={() => void runUpdateCheck({ silent: false })}
          onOpenAvailable={() => setModal({ kind: 'updateAvailable' })}
          onClose={() => setModal(null)}
        />
      )
    }
    if (modal.kind === 'updateAvailable' && availableUpdate) {
      return (
        <UpdateAvailableModal
          currentVersion={appVersion}
          release={availableUpdate}
          onIgnore={(versionName) => {
            const saved = writeUpdateSettings({ ...updateSettings, ignoredVersion: versionName })
            setUpdateSettings(saved)
            toast(`已忽略 v${versionName} 的提醒`)
          }}
          onClose={() => setModal(null)}
        />
      )
    }
    return null
  }

  /* ---------------- 渲染 ---------------- */
  const navButtons = NAV.map(([t, label, icon]) => (
    <button
      key={t}
      className={!sub && tab === t ? 'active' : ''}
      onClick={() => {
        if (tab !== t || sub) haptic('light')
        go(t)
      }}
      aria-current={!sub && tab === t ? 'page' : undefined}
    >
      <span className="navicon">
        <Icon name={icon} />
      </span>
      {label}
    </button>
  ))

  function openGrades() {
    go('resources')
    setHubTab('gpa')
  }

  const refreshGrades = useCallback(async (manual = true) => {
    if (demoMode) {
      if (manual) toast('演示模式不连接教务系统')
      return
    }
    if (!status?.loggedIn) {
      if (manual) onLoginTap()
      return
    }
    const session = schoolSession.current
    if (gradeRequestSession.current === session) return
    gradeRequestSession.current = session
    setGradesRefreshing(true)
    try {
      const result = await data.grades()
      if (session !== schoolSession.current) return
      if (result) setGradesData(result)
      if (manual) toast(result ? '已同步 ' + result.grades.length + ' 门课程成绩' : '暂未读取到教务成绩，请确认已登录教务账号')
    } catch {
      if (session === schoolSession.current) toast('成绩同步失败，请稍后重试')
    } finally {
      if (gradeRequestSession.current === session) {
        gradeRequestSession.current = null
        setGradesRefreshing(false)
      }
    }
  }, [demoMode, status?.loggedIn, onLoginTap, toast])

  useEffect(() => {
    if (gradesActive && !gradesData) void refreshGrades(false)
  }, [gradesActive, gradesData, refreshGrades])

  useEffect(() => {
    if ((sub === 'electives' || sub === 'schedule') && status?.loggedIn && !demoMode && !gradesData && !gradesRefreshing) {
      void refreshGrades(false)
    }
  }, [sub, status?.loggedIn, demoMode, gradesData, gradesRefreshing, refreshGrades])

  const openCourseSelection = useCallback((bucket?: PublicElectiveBucketId) => {
    setElectiveInitialBucket(bucket ?? 'all')
    setSub('electives')
  }, [])

  const handleDismissExam = useCallback(
    (exam: Exam) => {
      setDismissedExamKeys((prev) =>
        demoMode
          ? isExamFinished(exam)
            ? [...new Set([...prev, examDismissKey(exam)])]
            : prev
          : dismissFinishedExam(exam, prev)
      )
      toast('已移除该场已考完考试，可在底部恢复')
    },
    [demoMode, toast]
  )

  const handleDismissAllFinishedExams = useCallback(() => {
    setDismissedExamKeys((prev) =>
      demoMode
        ? [...new Set([...prev, ...examList.filter((e) => isExamFinished(e)).map(examDismissKey)])]
        : dismissAllFinishedExams(examList, prev)
    )
    toast('已清理全部已考完考试，可在底部随时恢复')
  }, [demoMode, examList, toast])

  const handleRestoreExam = useCallback(
    (key: string) => {
      setDismissedExamKeys((prev) => (demoMode ? prev.filter((k) => k !== key) : restoreDismissedExam(key, prev)))
      toast('已恢复显示该场考试')
    },
    [demoMode, toast]
  )

  const handleRestoreAllExams = useCallback(() => {
    setDismissedExamKeys(() => (demoMode ? [] : clearDismissedExams()))
    toast('已恢复显示全部已移除考试')
  }, [demoMode, toast])

  const body = (() => {
    if (sub === 'ai')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载科小喵助手…</div>}>
          <AIPage
            onBack={() => setSub(null)}
            studentName={status?.studentName}
            localSnapshot={{
              campus: activeCampusId,
              week,
              demoMode,
              lastSync,
              table: effectiveTable,
              exams,
              tasks: chaoxingDash
                ? [
                    ...(chaoxingDash.works || []).filter((w) => w.uncommitted).map((w) => `${w.course} · ${w.title}`),
                    ...(chaoxingDash.exams || []).filter((e) => !e.finished && !e.expired).map((e) => `${e.course} · ${e.title}`)
                  ]
                : null,
              notices: visibleNotices,
              chargers: chView,
              catalog: null,
              parcels: parcels.map((p) => ({
                id: p.id,
                code: p.code,
                brand: p.brand,
                stationName: p.stationName,
                campusId: p.campusId,
                nearGate: p.nearGate,
                locationHint: p.locationHint,
                pickedUpAt: p.pickedUpAt ? Date.parse(p.pickedUpAt) || 1 : undefined
              })),
              airconKwh: airconResult?.status === 'ok' ? airconResult.reading.remainingKwh : null,
              dormKwh: dormResult?.status === 'ok' ? dormResult.reading.remainingKwh : null,
              cardBalance: cdView?.balance != null && Number.isFinite(Number(cdView.balance)) ? Number(cdView.balance) : null
            }}
            onLocalAsked={() => recordFeatureUse('ai')}
          />
        </Suspense>
      )
    if (sub === 'parcels') {
      const afterClassPlan = evaluateAfterClassParcels({
        todaySessions,
        parcels,
        campusId: activeCampusId,
        userLocation,
        dormOrigin: {
          name: dormRoom?.buildName || airconRoom?.buildName || (activeCampusId === 'xiyuan' ? '西苑宿舍区' : '开元宿舍区'),
          center: activeCampusId === 'xiyuan' ? [112.4167, 34.6584] : [112.4223, 34.6024],
          campusId: activeCampusId,
          exact: false
        }
      })
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载顺路取件码…</div>}>
          <ParcelsPage
            items={parcels}
            prefs={parcelPrefs}
            campusId={activeCampusId}
            afterClassPlan={afterClassPlan}
            importControls={parcelImport.controls}
            onChangeItems={handleChangeParcels}
            onChangePrefs={handleChangeParcelPrefs}
            onPickUp={() => recordParcelPicked()}
            onToast={toast}
            onBack={() => setSub(null)}
          />
        </Suspense>
      )
    }
    if (sub === 'electives')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载选课中心…</div>}>
          <CourseSelectionPage
            key={electiveSessionKey}
            loggedIn={!!status?.loggedIn}
            demoMode={demoMode}
            table={effectiveTable}
            gradesData={gradesData}
            gradesRefreshing={gradesRefreshing}
            initialBucket={electiveInitialBucket}
            onBack={() => setSub(null)}
            onLogin={onLoginTap}
            onRefreshGrades={() => void refreshGrades(true)}
            onRefreshCourses={() => void refreshCoursesOnly()}
            onSyncRoundElected={handleSyncRoundElected}
            onOpenEvaluation={() => setSub('evaluation')}
            onToast={toast}
          />
        </Suspense>
      )
    if (sub === 'evaluation')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载终结性评教…</div>}>
          <EvaluationPage
            key={electiveSessionKey}
            loggedIn={!!status?.loggedIn}
            demoMode={demoMode}
            onBack={() => setSub(null)}
            onLogin={onLoginTap}
            onOpenElectives={() => openCourseSelection()}
            onToast={toast}
          />
        </Suspense>
      )
    if (sub === 'fitness')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载体质测试…</div>}>
          <FitnessPage
            data={fitnessData}
            syncing={fitnessSyncing}
            onSync={() => {
              if (fitnessSyncing) return
              const session = schoolSession.current
              setFitnessSyncing(true)
              void data
                .syncFitness()
                .then((res) => {
                  if (session !== schoolSession.current) return
                  if (res.data) setFitnessData(res.data)
                  if (res.ok && res.data?.records.length) {
                    toast(`已同步 ${res.data.records.length} 条体测记录`)
                  } else {
                    toast('请先点击「打开官方体测网」登录，再回来点同步成绩')
                  }
                })
                .finally(() => { if (session === schoolSession.current) setFitnessSyncing(false) })
            }}
            onOpenPortal={(url, title) => {
              const session = schoolSession.current
              if (isNativePlatform()) {
                void data.openFitnessPortal(url, title).then((res) => {
                  if (session !== schoolSession.current) return
                  if (res.data) setFitnessData(res.data)
                  if (res.ok && res.data?.records.length) {
                    toast(`已自动同步 ${res.data.records.length} 条体测记录`)
                  }
                })
              } else {
                void data.openInApp(url, title)
              }
            }}
            onBack={() => setSub(null)}
          />
        </Suspense>
      )
    if (sub === 'food')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载美食清单…</div>}>
          <FoodPickerPage
            onBack={() => setSub(null)}
            onLocateBuilding={(building) => {
              setSub(null)
              setMapFocusRoom(building)
              go('home')
            }}
            onToast={toast}
          />
        </Suspense>
      )
    if (sub === 'mentors')
      return (
        <Suspense fallback={<div className="empty" style={{ paddingTop: 96 }}>正在加载导师库…</div>}>
          <MentorsPage onBack={() => setSub(null)} onToast={toast} />
        </Suspense>
      )
    if (sub === 'notices')
      return (
        <NoticesPage
          studentOnly={studentOnlyNotices}
          hiddenFacultyCount={hiddenFacultyNoticeCount}
          onToggleStudentOnly={toggleStudentOnlyNotices}
          items={visibleNotices}
          readIds={readIds}
          stale={noticesStale}
          authRequired={noticesAuthRequired && !demoMode}
          refreshing={refreshing}
          subscribedColleges={subscribedColleges}
          onChangeSubscribedColleges={handleChangeSubscribedColleges}
          onRefresh={manualRefresh}
          onBack={() => setSub(null)}
          onOpen={openNotice}
          onMarkAllRead={markAllNoticesRead}
          onLogin={onLoginTap}
        />
      )
    if (!sub && tab === 'resources') {
      const localChaoxingCourses =
        chaoxingCourseData.cache?.progress?.courses?.length
          ? chaoxingCourseData.cache.progress.courses
          : chaoxingCourseData.cache?.activities?.courses || []
      return (
        <div className="dashboard">
          <PageHeader
            title="资料"
            sub={gradesActive ? '河科汇 · 教务成绩' : '河科汇 · 由 未名 维护'}
            eyebrow="HEKEHUI HUB"
            refreshing={gradesActive ? gradesRefreshing : refreshing}
            onRefresh={gradesActive ? () => void refreshGrades() : manualRefresh}
            extra={<ContributorHeaderPill contributorId="hekehui" onToast={toast} />}
          />
          <HekehuiHub
            onOpenAI={() => setSub('ai')}
            hubTab={hubTab}
            onChangeTab={setHubTab}
            gradesPanel={
              <Suspense fallback={<div className="empty">正在加载成绩与绩点…</div>}>
                <GradesPage
                  demo={demoMode}
                  key={effectiveTable?.term || 'unbound'}
                  data={gradesData}
                  table={effectiveTable}
                  loggedIn={!!status?.loggedIn}
                  refreshing={gradesRefreshing}
                  onRefresh={() => {
                    void refreshGrades()
                    void syncRoundElectives(true)
                  }}
                  onLogin={onLoginTap}
                  onOpenCourseSelection={openCourseSelection}
                  roundElectedCourses={roundElectedCourses}
                  onSyncRoundElectives={handleLazySyncRoundElectives}
                />
              </Suspense>
            }
            onToast={toast}
            exams={exams}
            chaoxingExams={chaoxingDash?.exams || []}
            chaoxingCourses={localChaoxingCourses}
            timetableCourses={table?.courses || []}
            onOpenChaoxingCourse={(course, examUrl) => {
              if (examUrl && /^https?:\/\//i.test(examUrl)) {
                void data.openInApp(examUrl, course?.courseName || '学习通考试')
                return
              }
              setSub(null)
              setTab('dashboard')
              if (course?.courseName) {
                toast(`已切换至学习通 · 可在课程列表查看《${course.courseName}》`)
              }
            }}
          />
        </div>
      )
    }
    if (!sub && tab === 'chargers')
      return chView ? (
        <ChargersPage
          view={chView}
          refreshing={refreshing}
          onRefresh={manualRefresh}
          toast={toast}
          openKey={chargerOpenKey}
          onOpenKey={setChargerOpenKey}
          refreshError={chargeError}
          backHandlerRef={chargerBackRef}
          userLocation={userLocation}
          locating={locatingUser}
          onLocate={() => void locateUser()}
        />
      ) : (
        <>
          <PageHeader
            title="充电桩"
            sub="暂无数据"
            eyebrow="CHARGING PILES"
            refreshing={refreshing}
            onRefresh={manualRefresh}
          />
          <Empty title="暂无充电桩数据" sub={chargeError || '请检查网络连接后点击刷新重试。'} icon="bolt">
            <button className="softbtn" style={{ marginTop: 14 }} onClick={manualRefresh} disabled={refreshing}>
              <Icon name="refresh" /> {refreshing ? '刷新中…' : '立即刷新'}
            </button>
          </Empty>
        </>
      )
    if (sub === 'classrooms')
      return (
        <ClassroomsPage
          initialBuilding={classroomInitBuilding}
          initialCampus={classroomInitCampus}
          loggedIn={!!status?.loggedIn}
          onBack={() => {
            setClassroomInitBuilding(undefined)
            setClassroomInitCampus(undefined)
            setSub(null)
          }}
          onLogin={onLoginTap}
          onLocateBuilding={(room) => {
            setClassroomInitBuilding(undefined)
            setClassroomInitCampus(undefined)
            setMapFocusRoom(room)
            setSub(null)
            setTab('home')
          }}
        />
      )
    if (sub === 'card')
      return <CardPage view={cdView} refreshing={refreshing} onRefresh={manualRefresh} onBack={() => setSub(null)} />
    if (sub === 'exam')
      return (
        <ExamPage
          onLocate={(room) => {
            setMapFocusRoom(room)
            setSub(null)
            setTab('home')
          }}
          exams={examList}
          refreshing={refreshing}
          onRefresh={manualRefresh}
          onBack={() => setSub(null)}
          dismissedKeys={dismissedExamKeys}
          onDismissExam={handleDismissExam}
          onDismissAllFinished={handleDismissAllFinishedExams}
          onRestoreExam={handleRestoreExam}
          onRestoreAllExams={handleRestoreAllExams}
        />
      )
    if (sub === 'schedule')
      return (
        <Schedule
          week={week}
          view={view}
          day={day}
          todayWeekday={todayWd}
          isCurrentWeek={week === currentWeek}
          dateLabel={dateLabel}
          dateFull={dateFull}
          sessions={sessions}
          extras={scheduleExtraItems}
          conflicts={conflicts}
          refreshing={refreshing}
          onRefresh={manualRefresh}
          onBack={() => setSub(null)}
          onWeek={(d) => {
            weekTouchedRef.current = true
            setWeek((w) => Math.min(20, Math.max(1, w + d)))
          }}
          onSelectWeek={(w) => {
            weekTouchedRef.current = true
            setWeek(Math.min(20, Math.max(1, w)))
          }}
          onReset={() => {
            weekTouchedRef.current = false
            setWeek(currentWeek)
            setDay(todayWd)
          }}
          onView={(v) => {
            setView(v)
            lsSet(VIEW_KEY, v)
          }}
          onDay={setDay}
          onCourse={(id) => setModal({ kind: 'course', id })}
          editCount={scheduleEditCount}
          onAddCustom={() =>
            setModal({
              kind: 'scheduleEdit',
              draft: {
                mode: 'create',
                name: '',
                teacher: '',
                room: '',
                day,
                start: 1,
                end: 2,
                weeks: `${week}`
              }
            })
          }
          onResetEdits={() => {
            setScheduleEdits(clearScheduleEdits())
            toast('已还原为教务原始课表')
          }}
          onOpenCalendarSync={() => setModal({ kind: 'calendarSync' })}
          courseAlarmEnabled={courseAlarmPrefs.enabled}
          onOpenCourseAlarm={() => setCourseAlarmOpen(true)}
          onConflict={() => setModal({ kind: 'conflict' })}
          publicElectiveAudit={publicElectiveAudit}
          gradesRefreshing={gradesRefreshing}
          onSyncGrades={() => void refreshGrades(true)}
          onOpenCourseSelection={openCourseSelection}
          loggedIn={!!status?.loggedIn}
          hasTable={hasTable}
          courseError={courseError}
          onLogin={onLoginTap}
        />
      )

    const initialSkeleton =
      !demoMode && !syncStage && refreshing && !status?.loggedIn && !table && !notices.length && !chargers && !card && !airconRoom

    const syncBannerText =
      modal?.kind === 'schoolLogin'
        ? ''
        : syncStage === 'logging_in'
          ? '正在验证校园账号登录…'
          : syncStage === 'academic'
            ? `${status?.loggedIn ? `已登录${status?.studentName ? `（${status.studentName}）` : ''} · ` : ''}正在同步课表与考试…`
            : syncStage === 'notices'
              ? `${status?.loggedIn ? '已登录 · ' : ''}正在同步校园通知…`
              : syncStage === 'services'
                ? `${status?.loggedIn ? '已登录 · ' : ''}正在同步校园卡与充电桩…`
                : ''

    const chaoxingTodoCount = (() => {
      void chaoxingFilterTick
      if (!chaoxingDash?.loggedIn) return null
      const ignoredCourses = readChaoxingIgnoredCourses()
      const manualDone = readChaoxingManualDone()
      const works = filterByIgnoredCourses(chaoxingDash.works || [], ignoredCourses, (w) => w.course)
      const exams = filterByIgnoredCourses(chaoxingDash.exams || [], ignoredCourses, (e) => e.course)
      return (
        works.filter((w) => w.uncommitted && !isChaoxingWorkExpired(w) && !manualDone[getChaoxingWorkKey(w)]).length +
        exams.filter((e) => !e.finished && !isChaoxingExamExpired(e) && !manualDone[getChaoxingExamKey(e)]).length
      )
    })()

    if (tab === 'home')
      return (
        <Home
          dateText={dateText}
          dayText={dayText}
          week={currentWeek}
          todaySessions={todaySessions}
          exam={nextExam}
          refreshing={refreshing || !!syncStage}
          syncMessage={syncBannerText}
          initialSkeleton={initialSkeleton}
          demoMode={demoMode}
          showDemoTip={showDemoTip}
          onDismissDemoTip={dismissDemoTip}
          swrCards={swrCards}
          ripples={ripples}
          onRefresh={manualRefresh}
          onOpenNotices={() => setSub('notices')}
          onOpenDashboard={() => go('dashboard')}
          onOpenNotice={openNotice}
          onToast={toast}
          unreadNotices={unreadNotices}
          studentOnlyNotices={studentOnlyNotices}
          hiddenFacultyNoticeCount={hiddenFacultyNoticeCount}
          noticeTitles={latestNoticeTitles}
          chaoxingTodoCount={chaoxingTodoCount}
          chargers={chView}
          card={cdView}
          room={airconRoom}
          electricity={airconResult}
          dormRoom={dormRoom}
          dormElectricity={dormResult}
          focusRoom={mapFocusRoom}
          onConsumeFocus={() => setMapFocusRoom(null)}
          onOpenExternal={(url) => data.openExternal(url)}
          onOpenGuide={() => {
            void data.openInApp(HAUST_GUIDE_URL, '河科大生存指北').then((ok) => {
              if (!ok) void data.openExternal(HAUST_GUIDE_URL)
            })
          }}
          onOpenHekehui={() => {
            go('resources')
          }}
          onOpenMentors={() => setSub('mentors')}
          onOpenFood={() => setSub('food')}
          gradesData={gradesData}
          fitnessData={fitnessData}
          parcelsPendingCount={parcels.filter((p) => !p.pickedUpAt).length}
          parcelsNextCode={parcels.find((p) => !p.pickedUpAt)?.code ?? null}
          publicElectiveAudit={publicElectiveAudit}
          onOpenGrades={openGrades}
          onOpenFitness={() => setSub('fitness')}
          onOpenElectives={openCourseSelection}
          onOpenEvaluation={() => setSub('evaluation')}
          onOpenParcels={() => {
            recordFeatureUse('parcels')
            setSub('parcels')
          }}
          onOpenUjing={() => {
            recordFeatureUse('scan')
            void data.openExternal(UJING_ALIPAY_APP).then((ok) => {
              if (!ok) toast('未检测到支付宝，请先安装支付宝后重试')
            })
          }}
          onOpenChargers={() => {
            setSub(null)
            setTab('chargers')
          }}
          onOpenChargerDetail={(rowKey) => {
            setChargerOpenKey(rowKey)
            setSub(null)
            setTab('chargers')
          }}
          userLocation={userLocation}
          locateSeq={locateSeq}
          locating={locatingUser}
          onLocateUser={() => locateUser()}
          onOpenClassrooms={(buildingName, campusId) => {
            setClassroomInitBuilding(buildingName)
            setClassroomInitCampus(campusId === 'xiyuan' ? '西苑' : campusId === 'kaiyuan' ? '开元' : undefined)
            setSub('classrooms')
          }}
          onOpenCard={() => setSub('card')}
          onBindRoom={() => {
            if (demoMode) {
              toast('请先登录校园账号，再绑定你的真实宿舍')
              onLoginTap()
              return
            }
            setModal({ kind: 'aircon' })
          }}
          onBindDormRoom={supportsDormElectricity() ? () => {
            if (demoMode) {
              toast('请先登录校园账号，再绑定你的真实宿舍')
              onLoginTap()
              return
            }
            setModal({ kind: 'dorm' })
          } : undefined}
          noticeUnread={unread}
          onOpenSchedule={() => setSub('schedule')}
          onExam={() => setSub('exam')}
          loggedIn={!!status?.loggedIn}
          hasTable={hasTable}
          courseError={courseError}
          onLogin={onLoginTap}
        />
      )
    if (tab === 'dashboard')
      return (
        <Dashboard
          dashboard={chaoxingDash}
          loading={chaoxingLoading || (!demoMode && !examSafeMode && supportsChaoxing() && !chaoxingReady)}
          courseData={chaoxingCourseData}
          timetableCourseNames={table?.courses?.map((c) => c.name) || []}
          demoMode={demoMode}
          supported={supportsChaoxing()}
          examSafeMode={examSafeMode}
          onToggleExamSafeMode={toggleExamSafeMode}
          onToast={toast}
          onRefresh={() => void refreshChaoxing({ force: true })}
          onLogin={() => void loginChaoxing()}
          onLogout={() => setModal({ kind: 'logoutChaoxing' })}
          onOpenItem={openChaoxingItem}
          onLaunchApp={() => void launchChaoxingApp()}
          ddlPrefs={ddlPrefs}
          onOpenDdlSettings={() => setDdlAlertOpen(true)}
        />
      )
    return (
      <Profile
        status={status}
        week={week}
        term={table?.term || ''}
        theme={theme}
        lastSync={lastSync}
        refreshing={refreshing || !!syncStage}
        syncMessage={syncBannerText}
        demoMode={demoMode}
        onRefresh={manualRefresh}
        onLogin={onLoginTap}
        onReplayOnboarding={replayOnboarding}
        onPreviewNewYear={() => setNewYearSplashMode('preview')}
        onOpenTermReport={() => setTermReportOpen(true)}
        onOpenCourseAlarm={() => setCourseAlarmOpen(true)}
        courseAlarmEnabled={courseAlarmPrefs.enabled}
        onOpenDdlSettings={() => setDdlAlertOpen(true)}
        ddlStrongAlertEnabled={ddlPrefs.strongAlert3h}
        chaoxingSupported={supportsChaoxing()}
        chaoxingLoggedIn={!!chaoxingDash?.loggedIn && !demoMode}
        onLogoutChaoxing={() => setModal({ kind: 'logoutChaoxing' })}
        chargeDevice={supportsChargeBackend() ? {
          activated: chargeDeviceState.activated,
          revoked: chargeDeviceState.revoked,
          userId: chargeDeviceState.userId,
          favorites: chargeCounts.favorites,
          subscriptions: chargeCounts.subscriptions,
          busy: chargeDeviceBusy,
          onRotate: () => void handleRotateChargeDevice(),
          onRevoke: () => setModal({ kind: 'revokeChargeDevice' }),
          ...(isChargeLiveIslandSupported() ? {
            backgroundPollEnabled: chargeLiveStatus.backgroundPollEnabled,
            lastPollText: chargeLiveStatus.lastPollAt > 0
              ? `上次后台检查 ${new Date(chargeLiveStatus.lastPollAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}`
              : undefined,
            liveActive: chargeLiveStatus.liveActive,
            liveSummary: formatChargeLiveSummary(chargeLiveStatus.liveTarget),
            promotedAllowed: chargeLiveStatus.promotedAllowed,
            onToggleBackgroundPoll: () => void handleToggleChargeBackgroundPoll(),
            onStopLiveIsland: () => void handleStopChargeLiveIsland(),
            onOpenLiveIslandGuide: () => {
              void refreshChargeDevice()
              setModal({ kind: 'chargeLiveGuide' })
            }
          } : {})
        } : undefined}
        onOpenExternal={(url) => void data.openExternal(url)}
        onOpenGuide={() => {
          void data.openInApp(HAUST_GUIDE_URL, '河科大生存指北').then((ok) => {
            if (!ok) void data.openExternal(HAUST_GUIDE_URL)
          })
        }}
        onClearCache={async () => {
          resetSchool()
          await parcelImport.disable().catch(() => {})
          await data.clearCache()
          clearChaoxingState()
          clearDiagnosticLogs()
          if (!demoMode) {
            setNotices([])
            setChargers(null)
          }
          toast('已清除本地业务缓存')
        }}
        onClearCred={async () => {
          if (!(await data.clearCred())) {
            toast('清除登录凭据失败，请重试')
            return
          }
          resetSchool()
          await parcelImport.disable().catch(() => {})
          await data.clearCache()
          await cancelAllNativePush(true)
          setPushScheduledCount(0)
          setPushNextItem(null)
          clearChaoxingState()
          clearDiagnosticLogs()
          setStatus(null)
          toast('已清除登录凭据与账号缓存')
        }}
        onOpenTheme={() => setModal({ kind: 'theme' })}
        onChangeTheme={(t) => {
          setTheme(t)
          toast(`已切换到${{ light: '浅色', dark: '深色', system: '跟随系统' }[t]}模式`)
        }}
        onOpenAbout={() => setModal({ kind: 'about' })}
        pushPrefs={pushPrefs}
        pushScheduledCount={pushScheduledCount}
        pushNextItem={pushNextItem}
        hasCourses={Boolean(table?.courses?.length)}
        widgetSnapshot={widgetSnapshot}
        onChangePushPrefs={handleChangePushPrefs}
        onForceSyncPush={() => syncPushSchedulesNow()}
        onOpenUpdateSettings={() => {
          setUpdateStatusHint('')
          setImmersiveUpdateOpen(true)
        }}
        onToast={toast}
        subPage={profileSubPage}
        onSubPageChange={setProfileSubPage}
        appVersionName={appVersion.versionName}
        hasUpdate={!!availableUpdate}
      />
    )
  })()

  // 仅在首次冷启动引导的前几步不挂载首页，到达第 7/8 步或重播时提前预挂载底层首页，
  // 从而让点击「→」展开进入首页时零挂载卡顿、首帧即 60fps 流畅撑开
  const shouldPreMountShell = !onboardingOpen || onboardingReplay || onboardingStep >= 7 || homeReveal !== null

  if (onboardingOpen && !shouldPreMountShell) {
    return (
      <>
        <Onboarding
          step={onboardingStep}
          replayMode={onboardingReplay}
          theme={theme}
          onChangeTheme={setTheme}
          subscribedColleges={subscribedColleges}
          onChangeSubscribedColleges={(ids) => setSubscribedColleges(writeSubscribedColleges(ids))}
          pushPrefs={pushPrefs}
          onChangePushPrefs={(next) => {
            void handleChangePushPrefs(next)
          }}
          onStepChange={setOnboardingStep}
          onBindAccount={handleOnboardingBind}
          onStartDemo={handleOnboardingDemo}
          onSkip={handleOnboardingSkip}
          onRevealComplete={handleOnboardingRevealComplete}
        />
        <Toaster position="top-center" richColors theme={theme} />
      </>
    )
  }

  return (
    <>
      {onboardingOpen ? (
        <Onboarding
          step={onboardingStep}
          replayMode={onboardingReplay}
          revealingUnder={Boolean(homeReveal)}
          theme={theme}
          onChangeTheme={setTheme}
          subscribedColleges={subscribedColleges}
          onChangeSubscribedColleges={(ids) => setSubscribedColleges(writeSubscribedColleges(ids))}
          pushPrefs={pushPrefs}
          onChangePushPrefs={(next) => {
            void handleChangePushPrefs(next)
          }}
          onStepChange={setOnboardingStep}
          onBindAccount={handleOnboardingBind}
          onStartDemo={handleOnboardingDemo}
          onSkip={handleOnboardingSkip}
          onRevealComplete={handleOnboardingRevealComplete}
        />
      ) : null}
      <div
        vaul-drawer-wrapper=""
        className={`shell${homeReveal ? ' is-capsule-revealing' : onboardingOpen ? ' is-premounted-behind' : ''}`}
        aria-hidden={onboardingOpen && !homeReveal ? true : undefined}
        style={
          homeReveal
            ? ({
                '--rev-top': `${homeReveal.top}px`,
                '--rev-right': `${homeReveal.right}px`,
                '--rev-bottom': `${homeReveal.bottom}px`,
                '--rev-left': `${homeReveal.left}px`,
                '--rev-radius': `${homeReveal.radius}px`
              } as React.CSSProperties)
            : undefined
        }
      >
        <aside className="sidebar">
          <div className="brand">
            <div className="cat">
              <Icon name="cat" />
            </div>
            <div>
              <b>科小喵</b>
              <small>CAMPUS COMPANION</small>
            </div>
          </div>
          <nav>{navButtons}</nav>
          <div className="sidefoot">
            河南科技大学 · 校园助手
            <br />
            让每一天，井然有序。
            <br />
            <br />
            {isConnected() ? '已连接本机数据服务' : '未连接数据服务'}
          </div>
        </aside>
        <main
          className={`content${sub === 'schedule' ? ' schedule-page' : ''}${!sub && tab === 'home' ? ' home-map-mode' : ''}`}
          id="content"
        >
          <PullToRefresh
            disabled={!!modal || !!sub || tab === 'profile' || tab === 'home'}
            refreshing={gradesActive ? gradesRefreshing : tab === 'dashboard' ? chaoxingLoading : refreshing}
            onRefresh={() => gradesActive ? refreshGrades() : tab === 'dashboard' ? refreshChaoxing({ force: true }) : manualRefresh()}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                className="page"
                key={sub || tab}
                initial={
                  sub
                    ? { opacity: 0, x: 38, scale: 0.985 }
                    : tabSlideDir === 'left'
                      ? { opacity: 0, x: 20 }
                      : tabSlideDir === 'right'
                        ? { opacity: 0, x: -20 }
                        : { opacity: 0 }
                }
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={sub ? { opacity: 0, x: 18 } : { opacity: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.8 }}
              >
                <Suspense fallback={<div className="empty">正在加载…</div>}>{body}</Suspense>
              </motion.div>
            </AnimatePresence>
          </PullToRefresh>
        </main>
      </div>
      <nav
        ref={navBarRef}
        className={`mobile-nav${navDragPos !== null ? ' is-dragging' : ''}${sub || (tab === 'profile' && profileSubPage !== 'root') ? ' in-sub' : ''}`}
        role="tablist"
        aria-label="主导航"
        onTouchStart={handleNavTouchStart}
        onTouchMove={handleNavTouchMove}
        onTouchEnd={handleNavTouchEnd}
        onTouchCancel={() => {
          navDragRef.current.moved = false
          setNavDragPos(null)
        }}
      >
        {NAV.map(([t, label, icon], idx) => {
          const active = !sub && (navDragPos !== null ? Math.round(navDragPos) === idx : tab === t)
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? 'active' : ''}
              onClick={() => {
                if (Date.now() < navDragRef.current.suppressClickUntil) return
                if (tab !== t || sub) haptic('light')
                go(t)
              }}
              aria-current={active ? 'page' : undefined}
            >
              {active ? (
                <motion.span
                  layoutId="kxm-active-tab-pill"
                  className="motion-nav-pill"
                  aria-hidden="true"
                  transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                />
              ) : null}
              <motion.span
                className="navicon"
                whileTap={{ scale: 0.86 }}
                animate={{ scale: active ? 1.1 : 1, y: active ? -1 : 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              >
                <Icon name={icon} />
              </motion.span>
              <span className="navlabel">{label}</span>
            </button>
          )
        })}
      </nav>
      {renderModal()}
      <ReleaseWelcomeModal
        open={releaseWelcomeOpen}
        onClose={() => {
          markReleaseWelcomeSeen()
          setReleaseWelcomeOpen(false)
        }}
        onOpenFeedback={() => {
          markReleaseWelcomeSeen()
          setReleaseWelcomeOpen(false)
          setSub(null)
          setTab('profile')
          setProfileSubPage('feedback')
        }}
        onToast={toast}
      />
      <ImmersiveUpdateView
        open={immersiveUpdateOpen}
        settings={updateSettings}
        currentVersion={appVersion}
        release={availableUpdate}
        checking={updateChecking}
        statusHint={updateStatusHint}
        onChangeSettings={(next) => {
          const saved = writeUpdateSettings(next)
          setUpdateSettings(saved)
          setUpdateStatusHint('')
        }}
        onCheckNow={() => void runUpdateCheck({ silent: false })}
        onIgnore={(versionName) => {
          const saved = writeUpdateSettings({ ...updateSettings, ignoredVersion: versionName })
          setUpdateSettings(saved)
          toast(`已忽略 v${versionName} 的提醒`)
        }}
        onOpenExternal={(url) => void data.openExternal(url)}
        onClose={() => setImmersiveUpdateOpen(false)}
        backHandlerRef={immersiveUpdateBackRef}
      />
      {newYearSplashMode !== 'off' ? (
        <Suspense fallback={null}>
          <NewYear2027Splash
            previewMode={newYearSplashMode === 'preview'}
            onFinish={() => {
              if (newYearSplashMode === 'auto') markNewYear2027Seen()
              setNewYearSplashMode('off')
            }}
          />
        </Suspense>
      ) : null}
      {courseAlarmOpen ? (
        <CourseAlarmModal
          prefs={courseAlarmPrefs}
          table={effectiveTable}
          currentWeek={week}
          exams={exams}
          onChange={handleChangeCourseAlarmPrefs}
          onToast={toast}
          onClose={() => setCourseAlarmOpen(false)}
        />
      ) : null}
      {ddlAlertOpen ? (
        <DdlAlertModal
          prefs={ddlPrefs}
          plan={evaluateChaoxingDdl({
            dashboard: chaoxingDash,
            ignoredCourses: readChaoxingIgnoredCourses(),
            manualDone: readChaoxingManualDone()
          })}
          onChange={handleChangeDdlPrefs}
          onOpenItem={openChaoxingItem}
          onToast={toast}
          onClose={() => setDdlAlertOpen(false)}
        />
      ) : null}
      {termReportOpen ? (
        <TermReportModal
          report={buildTermReport({
            studentName: status?.studentName,
            campusId: activeCampusId,
            currentWeek: week,
            table: effectiveTable,
            exams,
            chaoxingDash,
            notices: visibleNotices,
            readNoticeIds: [...readIds],
            favoriteResourcesCount: 0,
            dormLabel: dormRoom?.buildName || airconRoom?.buildName || '',
            usageStats: readUsageStats()
          })}
          onClose={() => setTermReportOpen(false)}
        />
      ) : null}
      <Toaster position="top-center" richColors theme={theme} />
    </>
  )
}
