import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import { Icon } from '../icons'
import { Empty, Modal, PageHeader } from '../components/ui'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { data } from '../api'
import { buildDemoChaoxingCourses } from '../demoData'
import { haptic } from '../haptics'
import {
  CHAOXING_DOWNLOAD_HISTORY_EVENT,
  CHAOXING_MANUAL_DONE_CLEARED_EVENT,
  buildChaoxingTodos,
  clearChaoxingDownloadHistory,
  courseMaterialsUrl,
  filterByIgnoredCourses,
  getChaoxingActivityKey,
  getChaoxingExamKey,
  getChaoxingTodoKey,
  getChaoxingWorkKey,
  isChaoxingExamExpired,
  isChaoxingExamInProgress,
  isChaoxingWorkExpired,
  isNonTaskChaoxingActivity,
  matchChaoxingCourseToTimetable,
  notifyChaoxingTodoFilterChanged,
  parseExamWindowMs,
  parseLeftTimeMinutes,
  readChaoxingDownloadHistory,
  readChaoxingExamSafeMode,
  readChaoxingManualDone,
  removeChaoxingDownloadHistory,
  sanitizeChaoxingActivityUrl,
  writeChaoxingManualDone
} from '../android/lib/chaoxing'
import type {
  ChaoxingActivitiesResult,
  ChaoxingCourse,
  ChaoxingCourseProgress,
  ChaoxingDashboard,
  ChaoxingDownloadRecord,
  ChaoxingProgressResult,
  ChaoxingSettings,
  ChaoxingTodo
} from '../types'
import './dashboard-swipe.css'

type CourseSection = 'activities' | 'progress'
type Section = 'todo' | 'materials' | 'progress'
type TodoFilter = 'all' | 'work' | 'exam' | 'activity'

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatSavedTime(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000))
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `${diffH} 小时前`
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
const settingsKey = 'haust:chaoxing_settings_v1'
const COURSE_CACHE_TTL_MS = 10 * 60 * 1000
const normalizeCourse = (name: string) => name.trim().toLowerCase()

function readSettings(): ChaoxingSettings {
  const defaults: ChaoxingSettings = {
    ignoredCourses: [],
    autoLoadActivities: true,
    autoLoadProgress: true,
    hideNonTaskActivities: true
  }
  try {
    const stored = JSON.parse(localStorage.getItem(settingsKey) || 'null')
    return {
      ignoredCourses: Array.isArray(stored?.ignoredCourses)
        ? stored.ignoredCourses.filter((name: unknown) => typeof name === 'string') : [],
      autoLoadActivities: stored?.autoLoadActivities !== false,
      autoLoadProgress: stored?.autoLoadProgress !== false,
      hideNonTaskActivities: stored?.hideNonTaskActivities !== false
    }
  } catch { return defaults }
}

type CountdownBadge = {
  main: string
  unit: string
  short: string
  level: 'urgent' | 'soon' | 'normal'
}

/** 把「剩余511小时11分钟」或「2026-12-13 08:45 至 2026-12-18 08:45」等冗长文案转换成直观易扫读的倒计时徽章 */
function formatCountdown(minutes: number | null, fallbackText = ''): CountdownBadge | null {
  const windowMs = parseExamWindowMs(fallbackText)
  if (windowMs) {
    const now = Date.now()
    if (now < windowMs.startMs) {
      const waitMins = Math.max(1, Math.ceil((windowMs.startMs - now) / 60_000))
      if (waitMins < 60) return { main: String(waitMins), unit: '分后开考', short: `${waitMins}分后开考`, level: 'soon' }
      if (waitMins < 24 * 60) {
        const h = Math.floor(waitMins / 60)
        return { main: String(h), unit: '小时后', short: `${h}h 后开考`, level: 'soon' }
      }
      const days = Math.floor(waitMins / 1440)
      if (days <= 3) return { main: String(days), unit: '天后开考', short: `${days}天后开考`, level: 'normal' }
      const d = new Date(windowMs.startMs)
      const md = `${d.getMonth() + 1}/${d.getDate()}`
      return { main: md, unit: '开考', short: `${md} 开考`, level: 'normal' }
    }
    if (windowMs.endMs != null && minutes == null) {
      minutes = Math.max(0, Math.ceil((windowMs.endMs - now) / 60_000))
    }
  }
  if (minutes == null || !Number.isFinite(minutes)) {
    const clean = fallbackText.replace(/^剩余[：:]?/, '').trim()
    if (!clean) return null
    const compact = clean.length > 10 ? `${clean.slice(0, 9)}…` : clean
    return { main: compact.slice(0, 6), unit: '', short: compact, level: 'normal' }
  }
  if (minutes <= 0) return { main: '即将', unit: '截止', short: '即将截止', level: 'urgent' }
  if (minutes < 60) {
    return { main: String(minutes), unit: '分钟', short: `剩 ${minutes} 分钟`, level: 'urgent' }
  }
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return {
      main: String(h),
      unit: m >= 30 ? '小时+' : '小时',
      short: m ? `剩 ${h}h ${m}m` : `剩 ${h} 小时`,
      level: 'urgent'
    }
  }
  const days = Math.floor(minutes / 1440)
  const remH = Math.floor((minutes % 1440) / 60)
  if (days <= 3) {
    return {
      main: String(days),
      unit: '天后',
      short: remH ? `${days} 天 ${remH}h` : `${days} 天后`,
      level: 'soon'
    }
  }
  return { main: String(days), unit: '天后', short: `${days} 天后`, level: 'normal' }
}

function isCourseCacheFresh(result?: ChaoxingActivitiesResult | ChaoxingProgressResult | null) {
  if (!result?.loggedIn || result.stale || result.error || result.authRequired) return false
  const ttl = 'activities' in result ? 60_000 : COURSE_CACHE_TTL_MS
  return Date.now() - Date.parse(result.fetchedAt) < ttl
}

function hasUnignoredCourse(excluded: string[], ignored: string[]) {
  return excluded.some((name) => !ignored.some((value) => normalizeCourse(value) === normalizeCourse(name)))
}

export function useChaoxingCourseData() {
  const [cache, setCache] = useState(() => data.chaoxingCourseCache())
  const [initialIgnored] = useState(() => readSettings().ignoredCourses)
  const [phase, setPhase] = useState<Partial<Record<CourseSection, 'loading' | 'done' | 'unsupported'>>>({})
  const cacheRef = useRef(cache)
  const requests = useRef<Partial<Record<CourseSection, { latestIgnored?: string[] }>>>({})
  const loaded = useRef<Partial<Record<CourseSection, string[]>>>({})

  const load = useCallback(async function loadCourseSection(section: CourseSection, ignored: string[], force = false) {
    if (readChaoxingExamSafeMode()) return
    const pending = requests.current[section]
    if (pending) {
      pending.latestIgnored = ignored
      return
    }
    const excluded = loaded.current[section] ?? initialIgnored
    if (!force && isCourseCacheFresh(cacheRef.current?.[section]) && !hasUnignoredCourse(excluded, ignored)) return
    if (force) data.clearReloginCooldown('chaoxing')
    const request: { latestIgnored?: string[] } = {}
    requests.current[section] = request
    setPhase((prev) => ({ ...prev, [section]: 'loading' }))
    const result = section === 'activities' ? await data.chaoxingActivities(ignored) : await data.chaoxingProgress(ignored)
    if (requests.current[section] !== request) return
    delete requests.current[section]
    if (result) {
      cacheRef.current = { activities: null, progress: null, ...cacheRef.current, [section]: result }
      setCache(cacheRef.current)
    }
    setPhase((prev) => ({ ...prev, [section]: result ? 'done' : 'unsupported' }))
    if (result?.loggedIn && !result.stale && !result.error && !result.authRequired) {
      loaded.current[section] = ignored
      if (request.latestIgnored && hasUnignoredCourse(ignored, request.latestIgnored)) {
        void loadCourseSection(section, request.latestIgnored)
      }
    }
  }, [initialIgnored])

  const reset = useCallback(() => {
    requests.current = {}
    loaded.current = {}
    cacheRef.current = undefined
    setCache(undefined)
    setPhase({})
  }, [])

  const refreshActivities = useCallback((force: boolean) => {
    const settings = readSettings()
    if (settings.autoLoadActivities) void load('activities', settings.ignoredCourses, force)
  }, [load])

  return { cache, phase, load, reset, refreshActivities }
}

const swipeReveal = 92

function SwipeProgressCard({ item, cardKey, isOpen, confirming, onSwipeStart, onOpen, onClose, onIgnore, onVisit }: {
  item: ChaoxingCourseProgress
  cardKey: string
  isOpen: boolean
  confirming: boolean
  onSwipeStart: () => void
  onOpen: () => void
  onClose: () => void
  onIgnore: () => void
  onVisit: () => void
}) {
  const [dragOffset, setDragOffset] = useState<number | null>(null)
  const gesture = useRef<{
    id: number
    startX: number
    startY: number
    baseOffset: number
    offset: number
    axis: 'horizontal' | 'vertical' | null
  } | null>(null)
  const suppressClick = useRef(false)
  const surfaceRef = useRef<HTMLButtonElement>(null)
  const fallbackRef = useRef<HTMLButtonElement>(null)
  const actionRef = useRef<HTMLButtonElement>(null)
  const full = item.totalTasks > 0 && item.completedTasks >= item.totalTasks
  const pct = item.percent ?? 0

  useEffect(() => {
    if (isOpen && document.activeElement === fallbackRef.current) {
      actionRef.current?.focus({ preventScroll: true })
    }
  }, [isOpen])

  function startTouch(event: TouchEvent<HTMLButtonElement>) {
    if (event.touches.length !== 1) {
      cancelTouch()
      return
    }
    const touch = event.touches[0]
    const baseOffset = isOpen ? -swipeReveal : 0
    suppressClick.current = false
    gesture.current = {
      id: touch.identifier, startX: touch.clientX, startY: touch.clientY, baseOffset, offset: baseOffset, axis: null
    }
  }

  function moveTouch(event: TouchEvent<HTMLButtonElement>) {
    const swipe = gesture.current
    if (!swipe || swipe.axis === 'vertical') return
    if (event.touches.length !== 1) {
      cancelTouch()
      return
    }
    const touch = event.touches[0]
    if (touch.identifier !== swipe.id) return
    const dx = touch.clientX - swipe.startX
    const dy = touch.clientY - swipe.startY
    if (!swipe.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8) return
      suppressClick.current = true
      swipe.axis = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
      if (swipe.axis === 'vertical') return
      onSwipeStart()
    }
    const offset = swipe.baseOffset + dx
    const resisted = offset < -swipeReveal ? -swipeReveal + (offset + swipeReveal) * 0.25 : offset
    swipe.offset = Math.max(-112, Math.min(0, resisted))
    setDragOffset(swipe.offset)
  }

  function endTouch(event: TouchEvent<HTMLButtonElement>) {
    const swipe = gesture.current
    if (!swipe || !Array.from(event.changedTouches).some((touch) => touch.identifier === swipe.id)) return
    gesture.current = null
    if (swipe.axis !== 'horizontal') return
    setDragOffset(null)
    if (swipe.offset < -44) onOpen()
    else onClose()
  }

  function cancelTouch() {
    gesture.current = null
    suppressClick.current = true
    setDragOffset(null)
  }

  return (
    <div
      className={`dash-swipe${isOpen ? ' is-open' : ''}${dragOffset !== null ? ' is-dragging' : ''}`}
      data-progress-swipe-key={cardKey}
      onPointerDown={() => { suppressClick.current = false }}
      onClickCapture={(event) => {
        if (event.detail > 0 && suppressClick.current) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          onClose()
          surfaceRef.current?.focus()
        }
      }}
    >
      <button
        ref={surfaceRef}
        type="button"
        className={`card dash-prog-card${full ? ' full' : ''}`}
        style={{ transform: `translateX(${dragOffset ?? (isOpen ? -swipeReveal : 0)}px)` }}
        onTouchStart={startTouch}
        onTouchMove={moveTouch}
        onTouchEnd={endTouch}
        onTouchCancel={cancelTouch}
        onClick={() => {
          if (isOpen) onClose()
          else onVisit()
        }}
      >
        <div className="dash-prog-top">
          <span className="dash-prog-copy">
            <b>{item.courseName}</b>
            <small>
              {item.teacherName ? `${item.teacherName} · ` : ''}
              {item.totalTasks > 0 ? `已完成 ${item.completedTasks} / ${item.totalTasks} 任务点` : '暂无章节任务点'}
            </small>
          </span>
          <strong className={`dash-prog-pct${full ? ' full' : ''}`}>
            {item.percent == null ? '—' : `${item.percent}%`}
          </strong>
        </div>
        <span className="dash-prog-track" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </span>
      </button>
      <button
        ref={fallbackRef}
        type="button"
        className="dash-swipe-more"
        aria-label={`显示忽略操作：${item.courseName}`}
        aria-expanded={isOpen}
        tabIndex={isOpen ? -1 : 0}
        onClick={onOpen}
      >
        <span aria-hidden="true">···</span>
      </button>
      <button
        ref={actionRef}
        type="button"
        className={`dash-swipe-action${confirming ? ' is-confirming' : ''}`}
        style={{ width: Math.max(swipeReveal, Math.round(Math.abs(dragOffset ?? (isOpen ? -swipeReveal : 0))) + 20) }}
        aria-hidden={!isOpen}
        tabIndex={isOpen ? 0 : -1}
        onClick={() => { if (isOpen) onIgnore() }}
      >
        {confirming ? '确认忽略' : '忽略'}
      </button>
    </div>
  )
}

export function Dashboard(props: {
  dashboard: ChaoxingDashboard | null
  loading: boolean
  demoMode?: boolean
  supported: boolean
  examSafeMode?: boolean
  timetableCourseNames?: string[]
  onToggleExamSafeMode?: (next: boolean) => void
  onToast?: (msg: string) => void
  courseData: ReturnType<typeof useChaoxingCourseData>
  onRefresh: () => void
  onLogin: () => void
  onLogout?: () => void
  onOpenItem: (url: string, title: string, downloadSubDir?: string) => void
  onLaunchApp: () => void
  topSlot?: ReactNode
}) {
  const [section, setSection] = useState<Section>('todo')
  const [todoFilter, setTodoFilter] = useState<TodoFilter>('all')
  const [settings, setSettings] = useState(readSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [foldOpen, setFoldOpen] = useState<Record<string, boolean>>({})
  const [swipedKey, setSwipedKey] = useState<string | null>(null)
  const [confirmIgnoreKey, setConfirmIgnoreKey] = useState<string | null>(null)
  const [demoCourses] = useState(buildDemoChaoxingCourses)
  const [extraCourses, setExtraCourses] = useState<ChaoxingCourse[]>([])
  const [coursesLoading, setCoursesLoading] = useState(false)
  const [materialQuery, setMaterialQuery] = useState('')
  const [downloadHistory, setDownloadHistory] = useState<ChaoxingDownloadRecord[]>(() =>
    props.demoMode ? [] : readChaoxingDownloadHistory()
  )
  const [manualDone, setManualDone] = useState<Record<string, number>>(() =>
    props.demoMode ? {} : readChaoxingManualDone()
  )
  const [undoToast, setUndoToast] = useState<{ key: string; title: string } | null>(null)
  const undoTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setManualDone(props.demoMode ? {} : readChaoxingManualDone())
    setDownloadHistory(props.demoMode ? [] : readChaoxingDownloadHistory())
    setUndoToast(null)
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
  }, [props.demoMode])

  useEffect(() => {
    const onCleared = () => {
      if (!props.demoMode) setManualDone({})
      setUndoToast(null)
    }
    const onDownloadsChanged = () => {
      if (!props.demoMode) setDownloadHistory(readChaoxingDownloadHistory())
    }
    window.addEventListener(CHAOXING_MANUAL_DONE_CLEARED_EVENT, onCleared)
    window.addEventListener(CHAOXING_DOWNLOAD_HISTORY_EVENT, onDownloadsChanged)
    return () => {
      window.removeEventListener(CHAOXING_MANUAL_DONE_CLEARED_EVENT, onCleared)
      window.removeEventListener(CHAOXING_DOWNLOAD_HISTORY_EVENT, onDownloadsChanged)
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    }
  }, [props.demoMode])

  const updateManualDone = useCallback((updater: (prev: Record<string, number>) => Record<string, number>) => {
    setManualDone((prev) => {
      const next = updater(prev)
      if (!props.demoMode) writeChaoxingManualDone(next)
      return next
    })
  }, [props.demoMode])

  const toggleManualDone = useCallback((key: string, title: string) => {
    haptic('light')
    const alreadyDone = !!manualDone[key]
    if (alreadyDone) {
      updateManualDone((prev) => {
        if (!prev[key]) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
      setUndoToast((prev) => (prev?.key === key ? null : prev))
    } else {
      updateManualDone((prev) => ({ ...prev, [key]: Date.now() }))
      setUndoToast({ key, title })
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null
        setUndoToast(null)
      }, 4200)
    }
  }, [manualDone, updateManualDone])

  const undoManualDone = useCallback(() => {
    if (!undoToast) return
    const { key } = undoToast
    haptic('light')
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    setUndoToast(null)
    updateManualDone((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [undoToast, updateManualDone])

  const dash = props.dashboard
  const loggedIn = !!dash?.loggedIn
  const hasCachedData = !!(dash && ((dash.works?.length || 0) > 0 || (dash.exams?.length || 0) > 0 || dash.stale))
  const { cache, phase, load } = props.courseData
  const results: { activities: ChaoxingActivitiesResult | null; progress: ChaoxingProgressResult | null } | undefined =
    props.demoMode ? demoCourses : cache
  const ignored = settings.ignoredCourses
  const hideNonTask = settings.hideNonTaskActivities !== false
  const isManualDone = (key: string) => !!manualDone[key]
  const coursesMap = new Map<string, ChaoxingCourse>()
  for (const c of [...(results?.activities?.courses || []), ...(results?.progress?.courses || []), ...extraCourses]) {
    if (c.courseId && c.clazzId && !coursesMap.has(`${c.courseId}:${c.clazzId}`)) {
      coursesMap.set(`${c.courseId}:${c.clazzId}`, c)
    }
  }
  const courses = [...coursesMap.values()]
  const materialCourses = filterByIgnoredCourses(courses, ignored, (c) => c.courseName)
  const timetableNames = props.timetableCourseNames || []
  const trimmedMaterialQuery = materialQuery.trim().toLowerCase()
  const filteredMaterialCourses = trimmedMaterialQuery
    ? materialCourses.filter((c) =>
        c.courseName.toLowerCase().includes(trimmedMaterialQuery) ||
        (c.teacherName || '').toLowerCase().includes(trimmedMaterialQuery)
      )
    : materialCourses
  const currentTermMaterialCourses = timetableNames.length > 0
    ? filteredMaterialCourses.filter((c) => matchChaoxingCourseToTimetable(c.courseName, timetableNames))
    : []
  const otherMaterialCourses = timetableNames.length > 0 && currentTermMaterialCourses.length > 0
    ? filteredMaterialCourses.filter((c) => !matchChaoxingCourseToTimetable(c.courseName, timetableNames))
    : filteredMaterialCourses
  const namedItems = [...(dash?.works || []), ...(dash?.exams || [])]
  const namesById = new Map<string, string>()
  for (const item of namedItems) if (item.courseId && item.course) namesById.set(item.courseId, item.course)
  for (const c of courses) if (c.courseId && c.courseName) namesById.set(c.courseId, c.courseName)
  const courseName = (item: { course: string; courseId: string }) =>
    (item.courseId && namesById.get(item.courseId)) || item.course || ''
  const works = filterByIgnoredCourses(dash?.works || [], ignored, courseName)
  const exams = filterByIgnoredCourses(dash?.exams || [], ignored, courseName)
  const activities = filterByIgnoredCourses(results?.activities?.activities || [], ignored, (item) => item.courseName)
  const progress = filterByIgnoredCourses(results?.progress?.progress || [], ignored, (item) => item.courseName)
  const inProgress = progress
    .filter((item) => item.totalTasks > 0 && item.completedTasks < item.totalTasks)
    .sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0) ||
      (b.totalTasks - b.completedTasks) - (a.totalTasks - a.completedTasks))
  const noTasks = progress.filter((item) => item.totalTasks === 0)
  const completed = progress.filter((item) => item.totalTasks > 0 && item.completedTasks >= item.totalTasks)
  const discovered = new Map<string, string>()
  for (const name of [...ignored, ...namedItems.map(courseName), ...courses.map((c) => c.courseName)]) {
    if (name.trim()) discovered.set(normalizeCourse(name), name.trim())
  }
  const allTodos = buildChaoxingTodos(works, exams)
  let hiddenNonTaskCount = 0
  for (const item of activities) {
    if (!item.ongoing || results?.activities?.authRequired) continue
    if (hideNonTask && isNonTaskChaoxingActivity(item)) {
      if (!isManualDone(getChaoxingActivityKey(item))) hiddenNonTaskCount += 1
      continue
    }
    const end = item.endTime || ''
    const timestamp = /^\d{10,13}$/.test(end) ? Number(end) * (end.length === 10 ? 1000 : 1) : Date.parse(end)
    const minutes = Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - Date.now()) / 60000)) : null
    const todo: ChaoxingTodo = {
      ...item,
      url: sanitizeChaoxingActivityUrl(item.url, item),
      kind: 'activity',
      course: item.courseName,
      minutes,
      urgent: minutes != null && minutes <= 1440
    }
    allTodos.push(todo)
  }
  allTodos.sort((a, b) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity))
  const todos = allTodos.filter((item) => !isManualDone(getChaoxingTodoKey(item)))
  const manualDoneTodos = allTodos.filter((item) => isManualDone(getChaoxingTodoKey(item)))

  const canLoad = props.supported && !props.demoMode && !props.examSafeMode && loggedIn && !dash?.authRequired
  useEffect(() => {
    if (!canLoad) return
    if (settings.autoLoadActivities) void load('activities', ignored)
    if (settings.autoLoadProgress) void load('progress', ignored)
  }, [canLoad, settings.autoLoadActivities, settings.autoLoadProgress, load, ignored])

  useEffect(() => {
    if (!canLoad) return
    if (section === 'progress') void load('progress', ignored)
    if (section === 'todo' && todoFilter === 'activity') void load('activities', ignored)
  }, [canLoad, section, todoFilter, load, ignored])

  useEffect(() => {
    if (!canLoad || section !== 'materials' || courses.length > 0) {
      setCoursesLoading(false)
      return
    }
    let alive = true
    setCoursesLoading(true)
    void data.chaoxingCourses().then((res) => {
      if (!alive) return
      if (res?.courses?.length) setExtraCourses(res.courses)
    }).finally(() => {
      if (alive) setCoursesLoading(false)
    })
    return () => { alive = false }
  }, [canLoad, section, courses.length])

  const openMaterialCourse = useCallback((course: ChaoxingCourse) => {
    haptic('light')
    const url = courseMaterialsUrl(course, '', course.enc || '')
    props.onOpenItem(url, `${course.courseName} · 资料`, course.courseName)
  }, [props.onOpenItem])

  const openHistoryRecord = useCallback(async (record: ChaoxingDownloadRecord) => {
    haptic('light')
    const res = await data.openDownloadedFile(record.uri, record.mimeType)
    if (!res.opened) props.onToast?.(res.message || '未找到可打开该文件的应用')
  }, [props.onToast])

  function updateSettings(next: ChaoxingSettings) {
    setSettings(next)
    try { localStorage.setItem(settingsKey, JSON.stringify(next)) } catch { /* Storage may be disabled. */ }
    notifyChaoxingTodoFilterChanged()
  }

  const closeSwipe = useCallback(() => {
    setSwipedKey(null)
    setConfirmIgnoreKey(null)
  }, [])

  useEffect(() => {
    if (swipedKey === null) return
    function dismissOutside(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element) || target.closest('[data-progress-swipe-key]')?.getAttribute('data-progress-swipe-key') !== swipedKey) {
        closeSwipe()
      }
    }
    document.addEventListener('click', dismissOutside, true)
    return () => document.removeEventListener('click', dismissOutside, true)
  }, [swipedKey, closeSwipe])

  const renderProgressCard = (item: ChaoxingCourseProgress) => {
    const key = `${item.courseId}:${item.clazzId}`
    return (
      <SwipeProgressCard
        key={key}
        cardKey={key}
        item={item}
        isOpen={swipedKey === key}
        confirming={confirmIgnoreKey === key}
        onSwipeStart={() => {
          if (swipedKey !== key) setSwipedKey(null)
          setConfirmIgnoreKey(null)
        }}
        onOpen={() => {
          haptic('light')
          setSwipedKey(key)
          setConfirmIgnoreKey(null)
        }}
        onClose={closeSwipe}
        onIgnore={() => {
          if (confirmIgnoreKey !== key) {
            haptic('light')
            setConfirmIgnoreKey(key)
            return
          }
          haptic('medium')
          updateSettings({ ...settings, ignoredCourses: [...ignored, item.courseName] })
          closeSwipe()
        }}
        onVisit={() => props.onOpenItem(item.url, item.courseName)}
      />
    )
  }

  const toggleFold = (key: string) => setFoldOpen((prev) => ({ ...prev, [key]: !prev[key] }))

  const courseSection: CourseSection | null =
    section === 'progress' ? 'progress' : section === 'todo' && todoFilter === 'activity' ? 'activities' : null
  const courseResult = courseSection ? results?.[courseSection] : undefined
  const courseLoading = !!courseSection && !props.demoMode &&
    (phase[courseSection] === 'loading' || (!phase[courseSection] && canLoad && !isCourseCacheFresh(courseResult)))
  const authRequired = courseResult?.authRequired
  const courseError = courseResult?.error
  const showingCache = !!(courseResult?.loggedIn || courseResult?.stale)

  const pendingWorks = works.filter((w) => w.uncommitted && !isChaoxingWorkExpired(w) && !isManualDone(getChaoxingWorkKey(w)))
  const manualDoneWorks = works.filter((w) => w.uncommitted && !isChaoxingWorkExpired(w) && isManualDone(getChaoxingWorkKey(w)))
  const expiredWorks = works.filter((w) => w.uncommitted && isChaoxingWorkExpired(w))
  const doneWorks = works.filter((w) => !w.uncommitted)
  const activeExams = exams.filter((e) => !e.finished && !isChaoxingExamExpired(e) && !isManualDone(getChaoxingExamKey(e)))
  const inProgressExams = activeExams.filter((e) => isChaoxingExamInProgress(e))
  const manualDoneExams = exams.filter((e) => !e.finished && !isChaoxingExamExpired(e) && isManualDone(getChaoxingExamKey(e)))
  const doneExams = exams.filter((e) => e.finished || isChaoxingExamExpired(e))
  const ongoingActivities = activities.filter((a) => a.ongoing && !isManualDone(getChaoxingActivityKey(a)))
  const manualDoneActivities = activities.filter((a) => a.ongoing && isManualDone(getChaoxingActivityKey(a)))
  const endedActivities = activities.filter((a) => !a.ongoing)

  const todoWorkCount = todos.filter((t) => t.kind === 'work').length
  const todoExamCount = todos.filter((t) => t.kind === 'exam').length
  const visibleTodos = todoFilter === 'all' ? todos : todos.filter((t) => t.kind === todoFilter)
  const urgentTodos = visibleTodos.filter((t) => t.urgent)
  const normalTodos = visibleTodos.filter((t) => !t.urgent)
  const hero = todos[0] || null
  const updating = props.loading || (settings.autoLoadActivities && phase.activities === 'loading')
  const incomplete = !!(dash?.error || dash?.authRequired || (settings.autoLoadActivities &&
    (results?.activities?.error || results?.activities?.authRequired)))
  const heroCountdown = hero
    ? formatCountdown(hero.minutes, hero.kind === 'exam' ? hero.timeLeft : hero.kind === 'work' ? hero.leftTime : hero.status)
    : null

  const subtitle = props.demoMode
    ? `演示数据 · ${todos.length} 项待办`
    : !props.supported
      ? '仅 Android 客户端支持学习通聚合'
      : loggedIn || hasCachedData
        ? `${todos.length} 项待办`
        : '连接学习通后自动汇总待办作业与考试'

  const renderCheckButton = (checked: boolean, title: string, onToggle: () => void) => (
    <button
      type="button"
      className={`dash-check${checked ? ' is-checked' : ''}`}
      role="checkbox"
      aria-checked={checked}
      aria-label={`${checked ? '取消完成' : '标记完成'}：${title}`}
      onClick={onToggle}
    >
      <span className="dash-check-box" aria-hidden="true">
        {checked && (
          <svg viewBox="0 0 12 12" fill="none">
            <path d="M2.5 6.2L5 8.7L9.5 3.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </button>
  )

  const renderTodoRow = (item: ChaoxingTodo, done = false) => {
    const isExam = item.kind === 'exam'
    const rawTime = isExam ? item.timeLeft : item.kind === 'work' ? item.leftTime : item.status
    const cd = formatCountdown(item.minutes, rawTime)
    const key = getChaoxingTodoKey(item)
    const kindLabel = isExam ? '考试' : item.kind === 'work' ? '作业' : '活动'
    return (
      <div
        key={key}
        className={`dash-row has-check ${done ? 'kind-done is-manual-done' : `kind-${item.kind}${item.urgent ? ' urgent' : ''}`}`}
      >
        {renderCheckButton(done, item.title, () => toggleManualDone(key, item.title))}
        <button
          type="button"
          className="dash-row-main"
          onClick={() => props.onOpenItem(item.url, item.title)}
        >
          <span className="dash-row-copy">
            <b>{item.title}</b>
            <small>
              <span className={`dash-kind-dot kind-${item.kind}`}>{kindLabel}</span>
              {courseName(item) || (isExam ? '考试课程' : '学习通课程')}
            </small>
          </span>
          {done ? (
            <span className="dash-cd done">手动完成</span>
          ) : cd ? (
            <span className={`dash-cd ${cd.level}`}>{cd.short}</span>
          ) : (
            <span className="dash-cd normal">进行中</span>
          )}
          <Icon name="arrow" className="arrow" />
        </button>
      </div>
    )
  }

  return (
    <div className="dashboard">
      <PageHeader
        title="学习助手"
        sub={subtitle}
        refreshing={props.loading || courseLoading}
        onRefresh={() => courseSection && canLoad ? void load(courseSection, ignored, true) : props.onRefresh()}
        extra={
          <div className="dash-actions">
            {(props.supported || props.demoMode) && (
              <button className="mark-all-btn" type="button" onClick={() => setSettingsOpen(true)}>
                设置{ignored.length ? `(${ignored.length})` : ''}
              </button>
            )}
            {props.supported && (
              <button className="mark-all-btn" type="button" onClick={props.onLaunchApp}>
                学习通 ↗
              </button>
            )}
          </div>
        }
      />

      {props.topSlot}

      {settingsOpen && (
        <Modal title="学习设置" onClose={() => setSettingsOpen(false)}>
          <div className="dash-settings">
            {props.supported && !props.demoMode && props.onToggleExamSafeMode && (
              <div className="dash-exam-safe-box">
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!!props.examSafeMode}
                    onChange={(e) => props.onToggleExamSafeMode?.(e.target.checked)}
                  />
                  考试安全模式（暂停学习通同步与无感续登）
                </label>
                <p>开启后彻底停止学习通请求并拦截内嵌打开，防考试多端检测；教务考场与电费不受影响，考完关闭即恢复。</p>
              </div>
            )}
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={settings.autoLoadActivities}
                onChange={(e) => updateSettings({ ...settings, autoLoadActivities: e.target.checked })}
              />
              进入仪表盘自动加载课程任务
            </label>
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={settings.autoLoadProgress}
                onChange={(e) => updateSettings({ ...settings, autoLoadProgress: e.target.checked })}
              />
              进入仪表盘自动加载课程进度
            </label>
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={hideNonTask}
                onChange={(e) => updateSettings({ ...settings, hideNonTaskActivities: e.target.checked })}
              />
              待办隐藏签到、通知等非任务活动
            </label>
            <h3>按课程忽略（忽略后各标签均隐藏）</h3>
            {discovered.size === 0 && <p style={{ fontSize: 12, color: 'var(--muted)' }}>暂无已发现的课程</p>}
            {[...discovered].map(([key, name]) => {
              const isIgnored = ignored.some((value) => normalizeCourse(value) === key)
              return (
                <div className="dash-course-setting" key={key}>
                  <span>{name}</span>
                  <button
                    type="button"
                    className={`chip${isIgnored ? ' selected' : ''}`}
                    aria-pressed={isIgnored}
                    aria-label={`${isIgnored ? '取消忽略' : '忽略'} ${name}`}
                    onClick={() =>
                      updateSettings({
                        ...settings,
                        ignoredCourses: isIgnored
                          ? ignored.filter((value) => normalizeCourse(value) !== key)
                          : [...ignored, name]
                      })
                    }
                  >
                    {isIgnored ? '已忽略' : '忽略'}
                  </button>
                </div>
              )
            })}
            {props.supported && !props.demoMode && props.onLogout && (loggedIn || hasCachedData) ? (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                <button
                  type="button"
                  className="softbtn"
                  style={{ width: '100%', color: 'var(--danger)' }}
                  onClick={() => {
                    setSettingsOpen(false)
                    props.onLogout?.()
                  }}
                >
                  退出学习通账号（不影响教务与电费）
                </button>
              </div>
            ) : null}
          </div>
        </Modal>
      )}

      {(() => {
        if (props.demoMode) {
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">当前为演示模式示例任务，登录学习通后查看真实作业与考试</span>
              <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                去登录
              </button>
            </div>
          )
        }
        if (props.examSafeMode) {
          return (
            <div className="demo-banner is-exam-safe" role="status">
              <span className="demo-banner-text">
                考试安全模式已开启：已暂停学习通同步、无感续登与内嵌打开（教务与电费正常）
              </span>
              {props.onToggleExamSafeMode && (
                <button className="demo-banner-btn" type="button" onClick={() => props.onToggleExamSafeMode?.(false)}>
                  关闭
                </button>
              )}
            </div>
          )
        }
        if (inProgressExams.length > 0 && (loggedIn || hasCachedData) && props.supported && props.onToggleExamSafeMode) {
          return (
            <div className="demo-banner is-exam-warn" role="status">
              <span className="demo-banner-text">
                检测到 {inProgressExams.length} 场正在进行/即将开考的考试，已自动暂停学习通无感续登；建议开启考试安全模式防多端异常
              </span>
              <button className="demo-banner-btn" type="button" onClick={() => props.onToggleExamSafeMode?.(true)}>
                开启保护
              </button>
            </div>
          )
        }
        const recovery = dash?.recovery

        if (props.loading && hasCachedData && (dash?.authRequired || recovery?.state === 'recovering')) {
          return (
            <div className="demo-banner is-recovering" role="status" aria-live="polite">
              <span className="demo-banner-text">
                <i className="sync-dot" aria-hidden="true" />
                正在无感续登学习通…
              </span>
            </div>
          )
        }

        if (recovery?.state === 'retryable' && hasCachedData) {
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">
                {recovery.message || '学习通网络波动或续登冷却中，当前显示上次缓存'}
              </span>
              <button className="demo-banner-btn" type="button" onClick={props.onRefresh}>
                立即重试
              </button>
            </div>
          )
        }

        if (recovery?.state === 'no_credential' && hasCachedData) {
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">
                {recovery.message || '当前为免密登录，会话已过期（勾选保存密码可开启自动续登）'}
              </span>
              <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                重新登录
              </button>
            </div>
          )
        }

        if (recovery?.state === 'risk_required' && hasCachedData) {
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">
                {recovery.message || '学习通触发安全验证，请手动完成校验'}
              </span>
              <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                去验证
              </button>
            </div>
          )
        }

        if (dash?.authRequired && hasCachedData) {
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">
                {recovery?.message || '学习通登录已过期，当前显示上次缓存'}
              </span>
              <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                重新登录
              </button>
            </div>
          )
        }

        if (dash?.error && !dash.authRequired) {
          const label = dash.failedSection === 'works' ? '作业' : dash.failedSection === 'exams' ? '考试' : '学习通待办'
          const reason = dash.error === 'parse' ? '列表未能识别' : '网络请求失败'
          const cachedAt = dash.failedSection ? dash.cachedSectionAt : dash.stale ? dash.fetchedAt : undefined
          return (
            <div className="demo-banner" role="status">
              <span className="demo-banner-text">
                {label}{reason}{cachedAt ? `，显示 ${new Date(cachedAt).toLocaleString('zh-CN')} 的缓存` : '，请稍后重试'}
              </span>
              <button className="demo-banner-btn" type="button" disabled={props.loading} onClick={props.onRefresh}>
                {props.loading ? '刷新中' : '重试'}
              </button>
            </div>
          )
        }
        return null
      })()}

      {!props.supported && !props.demoMode ? (
        <Empty
          title="桌面端暂未接入学习通抓取"
          sub="在 Android 手机端打开科小喵，即可通过内嵌浏览器复用学习通登录态汇总待办作业与考试。"
          icon="grid"
        />
      ) : !loggedIn && !hasCachedData && !props.demoMode ? (
        <div className="card dash-connect">
          <div className="dash-connect-icon">
            <Icon name="grid" />
          </div>
          <h2>连接超星学习通</h2>
          <p>
            在应用内登录一次学习通（支持手机号、验证码或河科大机构账号），即可自动汇总全部课程的待办作业与考试，点击直达提交页。
          </p>
          <div className="dash-connect-actions">
            <button className="primary" type="button" onClick={props.onLogin} disabled={props.loading}>
              {props.loading ? '正在连接…' : '登录超星学习通'}
            </button>
            <button className="softbtn" type="button" onClick={props.onLaunchApp}>
              打开学习通 App
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 顶部焦点卡：最紧急待办 or 全清庆祝态 */}
          {hero ? (
            <button
              type="button"
              className={`dash-hero${hero.urgent ? ' urgent' : ''}`}
              onClick={() => props.onOpenItem(hero.url, hero.title)}
            >
              <div className="dash-hero-top">
                <span className="dash-hero-pill">
                  {hero.urgent ? '即将截止' : '最近待办'} · {hero.kind === 'exam' ? '考试' : hero.kind === 'work' ? '作业' : '活动'}
                </span>
                <span className="dash-hero-course">
                  {courseName(hero) || (hero.kind === 'exam' ? '考试课程' : '学习通')}
                </span>
              </div>
              <div className="dash-hero-main">
                <div className="dash-hero-copy">
                  <b>{hero.title}</b>
                  <span>
                    {todos.length > 1 ? `共 ${todos.length} 项未完成待办 · 点击直达任务页 ›` : '点击直达学习通提交页 ›'}
                  </span>
                </div>
                {heroCountdown ? (
                  <div className="dash-hero-count">
                    <strong>{heroCountdown.main}</strong>
                    {heroCountdown.unit ? <small>{heroCountdown.unit}</small> : null}
                  </div>
                ) : null}
              </div>
            </button>
          ) : updating || incomplete ? (
            <div className="dash-hero clear" role="status">
              <div className="dash-hero-main">
                <div className="dash-hero-copy">
                  <b>{updating ? '正在更新待办…' : '部分待办未能更新'}</b>
                  <span>{updating ? '作业、考试和活动会分批显示。' : '请稍后刷新，或打开学习通确认。'}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="dash-hero clear">
              <div className="dash-hero-top">
                <span className="dash-hero-pill">全部清空</span>
                <span className="dash-hero-course">学习通</span>
              </div>
              <div className="dash-hero-main">
                <div className="dash-hero-copy">
                  <b>当前没有未完成待办</b>
                  <span>所有已识别的作业与进行中考试都已处理完毕。</span>
                </div>
              </div>
            </div>
          )}

          {/* 宽敞 3 主标签切换栏（原版 Liquid Glass 透镜 / 轻量模式自适应） */}
          <div style={{ marginBottom: 12 }}>
            <LiquidSegmented<Section>
              ariaLabel="学习通视图切换"
              size="lg"
              value={section}
              onChange={setSection}
              options={[
                { value: 'todo', label: todos.length ? `待办 ${todos.length}` : '待办' },
                { value: 'materials', label: downloadHistory.length ? `资料 · ${downloadHistory.length}` : '资料' },
                { value: 'progress', label: '进度' }
              ]}
            />
          </div>

          {/* ── 进度视图 ── */}
          {section === 'progress' ? (
            <>
              {courseLoading && (
                <div className="sync-banner" role="status">
                  <span className="sync-banner-row">
                    <i className="sync-dot" aria-hidden="true" />
                    <span>正在后台更新课程进度…{showingCache ? '（先展示上次缓存）' : ''}</span>
                  </span>
                  <span className="sync-track" aria-hidden="true" />
                </div>
              )}
              {!courseLoading && (authRequired || courseError || phase.progress === 'unsupported') && (
                <div className="demo-banner" role="status">
                  <span className="demo-banner-text">
                    {authRequired
                      ? '学习通登录已过期，请重新登录'
                      : courseError === 'parse'
                        ? '课程数据解析失败，请稍后重试'
                        : courseError
                          ? '课程数据请求失败，请检查网络'
                          : '当前客户端暂未接入此功能'}
                  </span>
                  {authRequired ? (
                    <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                      重新登录
                    </button>
                  ) : null}
                </div>
              )}
              <div className="dash-progress-hint">
                <span>左滑课程卡片可快速忽略</span>
                {ignored.length > 0 && (
                  <button type="button" onClick={() => setSettingsOpen(true)}>
                    管理已忽略 ({ignored.length})
                  </button>
                )}
              </div>
              {(inProgress.length > 0 || noTasks.length > 0) && (
                <div className="dash-prog-grid">
                  {inProgress.map(renderProgressCard)}
                  {noTasks.map(renderProgressCard)}
                </div>
              )}
              {completed.length > 0 && (
                <div className="dash-fold-wrap">
                  <button
                    type="button"
                    className="dash-fold-btn"
                    onClick={() => toggleFold('progressDone')}
                    aria-expanded={!!foldOpen.progressDone}
                  >
                    <span>已完成 {completed.length} 门</span>
                    <span>{foldOpen.progressDone ? '收起' : '展开 ›'}</span>
                  </button>
                  {foldOpen.progressDone && (
                    <div className="dash-prog-grid">
                      {completed.map(renderProgressCard)}
                    </div>
                  )}
                </div>
              )}
              {!courseLoading && !authRequired && !courseError && courseResult && progress.length === 0 && (
                <Empty title="暂无课程进度" sub="点右上角刷新重试，或在设置里检查是否忽略了课程。" icon="book" />
              )}
            </>
          ) : section === 'materials' ? (
            <div className="dash-stream">
              {downloadHistory.length > 0 && (
                <div className="dash-group">
                  <div className="dash-group-head">
                    <span>最近下载</span>
                    <button
                      type="button"
                      className="dash-head-action"
                      onClick={() => {
                        clearChaoxingDownloadHistory()
                        props.onToast?.('已清空下载历史记录（已保存文件仍在手机 Download 目录）')
                      }}
                    >
                      清空记录
                    </button>
                  </div>
                  <div className="card dash-list">
                    {downloadHistory.slice(0, foldOpen.allDownloads ? 50 : 4).map((rec) => {
                      const ext = (/\.([a-z0-9]{1,6})$/i.exec(rec.fileName)?.[1] || 'FILE').toUpperCase()
                      return (
                        <div key={rec.id} className="dash-row has-check kind-work">
                          <button
                            type="button"
                            className="dash-row-main"
                            style={{ paddingLeft: 6 }}
                            onClick={() => void openHistoryRecord(rec)}
                          >
                            <span className="dash-mat-badge">{ext.slice(0, 4)}</span>
                            <span className="dash-row-copy">
                              <b>{rec.fileName}</b>
                              <small>
                                {[rec.courseName, formatFileSize(rec.size), formatSavedTime(rec.savedAt)]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </span>
                          </button>
                          <button
                            type="button"
                            className="dash-mat-dl is-done"
                            onClick={() => void openHistoryRecord(rec)}
                          >
                            打开
                          </button>
                          <button
                            type="button"
                            className="dash-mat-del"
                            aria-label={`移除记录：${rec.fileName}`}
                            onClick={() => removeChaoxingDownloadHistory(rec.id)}
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                  </div>
                  {downloadHistory.length > 4 && (
                    <button
                      type="button"
                      className="dash-fold-btn"
                      onClick={() => toggleFold('allDownloads')}
                    >
                      <span>{foldOpen.allDownloads ? '收起历史记录' : `查看全部 ${downloadHistory.length} 条下载历史`}</span>
                      <span>{foldOpen.allDownloads ? '收起' : '展开 ›'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="dash-mat-search">
                <input
                  type="search"
                  value={materialQuery}
                  onChange={(e) => setMaterialQuery(e.target.value)}
                  placeholder="搜索课程名或任课老师…"
                  aria-label="搜索课程资料"
                />
              </div>

              {coursesLoading && materialCourses.length === 0 && (
                <div className="sync-banner" role="status">
                  <span className="sync-banner-row">
                    <i className="sync-dot" aria-hidden="true" />
                    <span>正在加载学习通课程列表…</span>
                  </span>
                  <span className="sync-track" aria-hidden="true" />
                </div>
              )}

              {currentTermMaterialCourses.length > 0 && (
                <div className="dash-group">
                  <div className="dash-group-head">
                    <span>本学期课程</span>
                    <em>{currentTermMaterialCourses.length}</em>
                  </div>
                  <div className="card dash-list">
                    {currentTermMaterialCourses.map((c) => (
                      <button
                        key={`${c.courseId}:${c.clazzId}`}
                        type="button"
                        className="dash-row kind-work"
                        onClick={() => openMaterialCourse(c)}
                      >
                        <span className="dash-row-copy">
                          <b>{c.courseName}</b>
                          <small>
                            <span className="dash-kind-dot kind-work">本学期</span>
                            {c.teacherName || '点击查看手机适配版资料并下载'}
                          </small>
                        </span>
                        <Icon name="arrow" className="arrow" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {otherMaterialCourses.length > 0 && (
                currentTermMaterialCourses.length > 0 && !trimmedMaterialQuery ? (
                  <div className="dash-fold-wrap">
                    <button
                      type="button"
                      className="dash-fold-btn"
                      onClick={() => toggleFold('otherMaterialCourses')}
                      aria-expanded={!!foldOpen.otherMaterialCourses}
                    >
                      <span>往期 / 其他课程 ({otherMaterialCourses.length})</span>
                      <span>{foldOpen.otherMaterialCourses ? '收起' : '展开 ›'}</span>
                    </button>
                    {foldOpen.otherMaterialCourses && (
                      <div className="card dash-list">
                        {otherMaterialCourses.map((c) => (
                          <button
                            key={`${c.courseId}:${c.clazzId}`}
                            type="button"
                            className="dash-row kind-done"
                            onClick={() => openMaterialCourse(c)}
                          >
                            <span className="dash-row-copy">
                              <b>{c.courseName}</b>
                              <small>{c.teacherName || '点击查看资料'}</small>
                            </span>
                            <Icon name="arrow" className="arrow" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="dash-group">
                    <div className="dash-group-head">
                      <span>{trimmedMaterialQuery ? '搜索结果' : '全部课程'}</span>
                      <em>{otherMaterialCourses.length}</em>
                    </div>
                    <div className="card dash-list">
                      {otherMaterialCourses.map((c) => (
                        <button
                          key={`${c.courseId}:${c.clazzId}`}
                          type="button"
                          className="dash-row kind-work"
                          onClick={() => openMaterialCourse(c)}
                        >
                          <span className="dash-row-copy">
                            <b>{c.courseName}</b>
                            <small>{c.teacherName || '点击查看资料'}</small>
                          </span>
                          <Icon name="arrow" className="arrow" />
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              {!coursesLoading && filteredMaterialCourses.length === 0 && (
                <Empty
                  title={trimmedMaterialQuery ? '未找到匹配课程' : '暂无课程列表'}
                  sub={trimmedMaterialQuery ? '换个关键词试试。' : '点击右上角刷新重新拉取学习通课程列表。'}
                  icon="book"
                />
              )}

              <p className="dash-mat-tip">点击课程直达学习通资料页（支持双指缩放），下载自动保存至 Download/科小喵/&lt;课程名&gt;/</p>
            </div>
          ) : (
            <div className="dash-stream">
              <div className="dash-subpills" role="tablist" aria-label="待办分类筛选">
                {(
                  [
                    ['all', `全部 ${todos.length}`],
                    ['work', `作业 ${todoWorkCount}`],
                    ['exam', `考试 ${todoExamCount}`],
                    ['activity', `活动 ${ongoingActivities.length}`]
                  ] as Array<[TodoFilter, string]>
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={todoFilter === k}
                    className={`dash-subpill${todoFilter === k ? ' selected' : ''}`}
                    onClick={() => setTodoFilter(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {todoFilter === 'activity' ? (
                <>
                  {courseLoading && (
                    <div className="sync-banner" role="status">
                      <span className="sync-banner-row">
                        <i className="sync-dot" aria-hidden="true" />
                        <span>正在后台更新课堂活动…{showingCache ? '（先展示上次缓存）' : ''}</span>
                      </span>
                      <span className="sync-track" aria-hidden="true" />
                    </div>
                  )}
                  {!courseLoading && (authRequired || courseError || phase.activities === 'unsupported') && (
                    <div className="demo-banner" role="status">
                      <span className="demo-banner-text">
                        {authRequired
                          ? '学习通登录已过期，请重新登录'
                          : courseError === 'parse'
                            ? '课程数据解析失败，请稍后重试'
                            : courseError
                              ? '课程数据请求失败，请检查网络'
                              : '当前客户端暂未接入此功能'}
                      </span>
                      {authRequired ? (
                        <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
                          重新登录
                        </button>
                      ) : null}
                    </div>
                  )}
                  {ongoingActivities.length > 0 ? (
                    <div className="dash-group">
                      <div className="dash-group-head urgent">
                        <span>进行中活动</span>
                        <em>{ongoingActivities.length}</em>
                      </div>
                      <div className="card dash-list">
                        {ongoingActivities.map((item) => {
                          const key = getChaoxingActivityKey(item)
                          return (
                            <div
                              className="dash-row has-check kind-activity urgent"
                              key={`${item.courseId}:${item.clazzId}:${item.activeId}`}
                            >
                              {renderCheckButton(false, item.title, () => toggleManualDone(key, item.title))}
                              <button
                                type="button"
                                className="dash-row-main"
                                onClick={() => props.onOpenItem(sanitizeChaoxingActivityUrl(item.url, item), item.title)}
                              >
                                <span className="dash-row-copy">
                                  <b>{item.title}</b>
                                  <small>
                                    <span className="dash-kind-dot kind-activity">{item.type}</span>
                                    {item.courseName}
                                  </small>
                                </span>
                                <span className="dash-cd urgent">{item.status}</span>
                                <Icon name="arrow" className="arrow" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : !courseLoading ? (
                    <Empty title="暂无进行中课堂活动" sub="已结束活动已折叠在下方。" icon="check" />
                  ) : null}
                  {(manualDoneActivities.length > 0 || endedActivities.length > 0) && (
                    <div className="dash-fold-wrap">
                      <button
                        type="button"
                        className="dash-fold-btn"
                        onClick={() => toggleFold('activities')}
                        aria-expanded={!!foldOpen.activities}
                      >
                        <span>已结束 / 已完成活动 ({manualDoneActivities.length + endedActivities.length})</span>
                        <span>{foldOpen.activities ? '收起' : '展开 ›'}</span>
                      </button>
                      {foldOpen.activities && (
                        <div className="card dash-list muted-list">
                          {manualDoneActivities.map((item) => {
                            const key = getChaoxingActivityKey(item)
                            return (
                              <div
                                className="dash-row has-check kind-done is-manual-done"
                                key={`done:${item.courseId}:${item.clazzId}:${item.activeId}`}
                              >
                                {renderCheckButton(true, item.title, () => toggleManualDone(key, item.title))}
                                <button
                                  type="button"
                                  className="dash-row-main"
                                  onClick={() => props.onOpenItem(sanitizeChaoxingActivityUrl(item.url, item), item.title)}
                                >
                                  <span className="dash-row-copy">
                                    <b>{item.title}</b>
                                    <small>{item.courseName} · {item.type}</small>
                                  </span>
                                  <span className="dash-cd done">手动完成</span>
                                  <Icon name="arrow" className="arrow" />
                                </button>
                              </div>
                            )
                          })}
                          {endedActivities.map((item) => (
                            <button
                              type="button"
                              className="dash-row kind-done"
                              key={`${item.courseId}:${item.clazzId}:${item.activeId}`}
                              onClick={() => props.onOpenItem(sanitizeChaoxingActivityUrl(item.url, item), item.title)}
                            >
                              <span className="dash-row-copy">
                                <b>{item.title}</b>
                                <small>{item.courseName} · {item.type}</small>
                              </span>
                              <span className="dash-cd done">{item.status}</span>
                              <Icon name="arrow" className="arrow" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {visibleTodos.length ? (
                    <>
                      {urgentTodos.length > 0 && (
                        <div className="dash-group">
                          <div className="dash-group-head urgent">
                            <span>24 小时内截止</span>
                            <em>{urgentTodos.length}</em>
                          </div>
                          <div className="card dash-list">
                            {urgentTodos.map((item) => renderTodoRow(item, false))}
                          </div>
                        </div>
                      )}
                      {normalTodos.length > 0 && (
                        <div className="dash-group">
                          <div className="dash-group-head">
                            <span>近期进行中</span>
                            <em>{normalTodos.length}</em>
                          </div>
                          <div className="card dash-list">
                            {normalTodos.map((item) => renderTodoRow(item, false))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : updating || incomplete ? null : (
                    <Empty
                      title={todoFilter === 'all' ? '当前没有未完成待办' : todoFilter === 'work' ? '暂无待提交作业' : '暂无待考 / 进行中考试'}
                      sub={todoFilter === 'all' ? '可以去「资料」下载课件，或点上方分类查看历史记录。' : '历史记录已折叠在下方。'}
                      icon="check"
                    />
                  )}

                  {todoFilter === 'all' && manualDoneTodos.length > 0 && (
                    <div className="dash-fold-wrap">
                      <button
                        type="button"
                        className="dash-fold-btn"
                        onClick={() => toggleFold('manualDoneTodos')}
                        aria-expanded={!!foldOpen.manualDoneTodos}
                      >
                        <span>已手动完成 ({manualDoneTodos.length})</span>
                        <span>{foldOpen.manualDoneTodos ? '收起' : '展开 ›'}</span>
                      </button>
                      {foldOpen.manualDoneTodos && (
                        <div className="card dash-list muted-list">
                          {manualDoneTodos.map((item) => renderTodoRow(item, true))}
                        </div>
                      )}
                    </div>
                  )}

                  {todoFilter === 'all' && hideNonTask && hiddenNonTaskCount > 0 && (
                    <div className="dash-filter-hint">
                      <span>已隐藏 {hiddenNonTaskCount} 项签到、通知等非任务活动</span>
                      <button type="button" onClick={() => setTodoFilter('activity')}>去「活动」查看</button>
                    </div>
                  )}

                  {todoFilter === 'work' && expiredWorks.length > 0 && (
                    <div className="dash-fold-wrap">
                      <button
                        type="button"
                        className="dash-fold-btn"
                        onClick={() => toggleFold('expiredWorks')}
                        aria-expanded={!!foldOpen.expiredWorks}
                      >
                        <span>已过期 / 无法提交作业 ({expiredWorks.length})</span>
                        <span>{foldOpen.expiredWorks ? '收起' : '展开 ›'}</span>
                      </button>
                      {foldOpen.expiredWorks && (
                        <div className="card dash-list muted-list">
                          {expiredWorks.map((w) => (
                            <button
                              key={w.workId || `${w.courseId}-${w.title}`}
                              type="button"
                              className="dash-row kind-done"
                              onClick={() => props.onOpenItem(w.url, w.title)}
                            >
                              <span className="dash-row-copy">
                                <b>{w.title}</b>
                                <small>{courseName(w) || '学习通课程'}</small>
                              </span>
                              <span className="dash-cd done">{w.status || '已过期'}</span>
                              <Icon name="arrow" className="arrow" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {todoFilter === 'work' && (manualDoneWorks.length > 0 || doneWorks.length > 0) && (
                    <div className="dash-fold-wrap">
                      <button
                        type="button"
                        className="dash-fold-btn"
                        onClick={() => toggleFold('works')}
                        aria-expanded={!!foldOpen.works}
                      >
                        <span>已提交 / 已完成作业 ({manualDoneWorks.length + doneWorks.length})</span>
                        <span>{foldOpen.works ? '收起' : '展开 ›'}</span>
                      </button>
                      {foldOpen.works && (
                        <div className="card dash-list muted-list">
                          {manualDoneWorks.map((w) => {
                            const key = getChaoxingWorkKey(w)
                            return (
                              <div
                                key={`done:${w.workId || `${w.courseId}-${w.title}`}`}
                                className="dash-row has-check kind-done is-manual-done"
                              >
                                {renderCheckButton(true, w.title, () => toggleManualDone(key, w.title))}
                                <button
                                  type="button"
                                  className="dash-row-main"
                                  onClick={() => props.onOpenItem(w.url, w.title)}
                                >
                                  <span className="dash-row-copy">
                                    <b>{w.title}</b>
                                    <small>{courseName(w) || '学习通课程'}</small>
                                  </span>
                                  <span className="dash-cd done">手动完成</span>
                                  <Icon name="arrow" className="arrow" />
                                </button>
                              </div>
                            )
                          })}
                          {doneWorks.map((w) => (
                            <button
                              key={w.workId || `${w.courseId}-${w.title}`}
                              type="button"
                              className="dash-row kind-done"
                              onClick={() => props.onOpenItem(w.url, w.title)}
                            >
                              <span className="dash-row-copy">
                                <b>{w.title}</b>
                                <small>{courseName(w) || '学习通课程'}</small>
                              </span>
                              <span className="dash-cd done">{w.status || '已提交'}</span>
                              <Icon name="arrow" className="arrow" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {todoFilter === 'exam' && (manualDoneExams.length > 0 || doneExams.length > 0) && (
                    <div className="dash-fold-wrap">
                      <button
                        type="button"
                        className="dash-fold-btn"
                        onClick={() => toggleFold('exams')}
                        aria-expanded={!!foldOpen.exams}
                      >
                        <span>已完成 / 已过期考试 ({manualDoneExams.length + doneExams.length})</span>
                        <span>{foldOpen.exams ? '收起' : '展开 ›'}</span>
                      </button>
                      {foldOpen.exams && (
                        <div className="card dash-list muted-list">
                          {manualDoneExams.map((ex) => {
                            const key = getChaoxingExamKey(ex)
                            return (
                              <div
                                key={`done:${ex.examId || `${ex.courseId}-${ex.title}`}`}
                                className="dash-row has-check kind-done is-manual-done"
                              >
                                {renderCheckButton(true, ex.title, () => toggleManualDone(key, ex.title))}
                                <button
                                  type="button"
                                  className="dash-row-main"
                                  onClick={() => props.onOpenItem(ex.url, ex.title)}
                                >
                                  <span className="dash-row-copy">
                                    <b>{ex.title}</b>
                                    <small>{courseName(ex) || '考试课程'}</small>
                                  </span>
                                  <span className="dash-cd done">手动完成</span>
                                  <Icon name="arrow" className="arrow" />
                                </button>
                              </div>
                            )
                          })}
                          {doneExams.map((ex) => (
                            <button
                              key={ex.examId || `${ex.courseId}-${ex.title}`}
                              type="button"
                              className="dash-row kind-done"
                              onClick={() => props.onOpenItem(ex.url, ex.title)}
                            >
                              <span className="dash-row-copy">
                                <b>{ex.title}</b>
                                <small>{courseName(ex) || '考试课程'}</small>
                              </span>
                              <span className="dash-cd done">
                                {ex.status || (ex.finished ? '已完成' : '已过期')}
                              </span>
                              <Icon name="arrow" className="arrow" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <p className="footer-note">点击左侧圆圈可手动标记完成 · 点击条目直达学习通提交页</p>
        </>
      )}

      {undoToast && (
        <div className="dash-undo-toast" role="status" aria-live="polite">
          <span>已标记完成「{undoToast.title}」</span>
          <button type="button" onClick={undoManualDone}>撤销</button>
        </div>
      )}
    </div>
  )
}
