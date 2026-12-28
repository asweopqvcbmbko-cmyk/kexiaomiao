import { useAndroidBack } from '../hooks'
import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react'
import { Icon } from '../icons'
import { periodTime, noticeDate, type Sess, type cardView, type chargerView } from '../adapters'
import {
  BUILDING_CATEGORY_LABEL,
  CAMPUS_SHORT_LABEL,
  buildAmapAppUrl,
  buildBaiduAppUrl,
  buildBaiduWebNavUrl,
  buildExternalNavUrl,
  detectCampusAtLocation,
  detectCampusFromText,
  detectDefaultCampus,
  getBuildingGuideTip,
  getCampusAreaCenters,
  getCampusBuildings,
  getCampusChargerCenters,
  getCampusPois,
  isCoordInCampus,
  matchRoomToBuilding,
  matchRoomToCampusBuilding,
  type CampusBuilding,
  type MapCampusId
} from '../campus-map'
import { distanceLabel, haversineMeters, resolveStationCoord, walkingHint } from '../android/lib/charge-core'
import { trackChargeEvent } from '../android/lib/charge-track'
import { KaiyuanMap, MAP_VIEW_CAMERA, type MapViewMode } from '../components/KaiyuanMap'
import { FastCodeModal } from '../components/FastCodeModal'
import { Modal } from '../components/ui'
import { haptic } from '../haptics'
import { mergeFoodCatalog, readCachedRemoteFoodCatalog, readCustomFoodItems } from '../lib/food-catalog'
import { summarizeGrades } from '../lib/grades'
import type { Exam, FitnessResult, GradesResult, NoticeItem } from '../types'
import type { PublicElectiveAudit, PublicElectiveBucketId } from '../types/electives'
import type { AirconElectricityResult, AirconRoom } from '../types/aircon-electricity'
import type { DormElectricityResult, DormRoom } from '../types/dorm-electricity'
import type { CardKey } from '../snapshot'

type HomeProps = {
  dateText: string
  dayText: string
  week: number
  todaySessions: Sess[]
  exam: { ex: Exam; days: number | null } | null
  chargers: ReturnType<typeof chargerView>
  card: ReturnType<typeof cardView>
  room: AirconRoom | null
  electricity: AirconElectricityResult | null
  dormRoom?: DormRoom | null
  dormElectricity?: DormElectricityResult | null
  noticeUnread: number
  unreadNotices: NoticeItem[]
  studentOnlyNotices?: boolean
  hiddenFacultyNoticeCount?: number
  noticeTitles: string[]
  chaoxingTodoCount?: number | null
  focusRoom?: string | null
  onConsumeFocus?: () => void
  onOpenExternal?: (url: string) => Promise<boolean> | void
  onOpenGuide?: () => void
  onOpenHekehui?: () => void
  onOpenMentors?: () => void
  onOpenFood?: () => void
  gradesData?: GradesResult | null
  fitnessData?: FitnessResult | null
  parcelsPendingCount?: number
  parcelsNextCode?: string | null
  publicElectiveAudit?: PublicElectiveAudit | null
  onOpenGrades?: () => void
  onOpenFitness?: () => void
  onOpenElectives?: (bucket?: PublicElectiveBucketId) => void
  onOpenEvaluation?: () => void
  onOpenParcels?: () => void
  onOpenUjing?: () => void
  refreshing: boolean
  syncMessage?: string
  initialSkeleton?: boolean
  demoMode?: boolean
  showDemoTip?: boolean
  onDismissDemoTip?: () => void
  swrCards?: Partial<Record<CardKey, boolean>>
  ripples?: Partial<Record<CardKey, number>>
  loggedIn: boolean
  hasTable: boolean
  courseError: string
  onRefresh: () => void
  onOpenNotices: () => void
  onOpenDashboard?: () => void
  onOpenNotice: (item: NoticeItem) => void
  onOpenChargers: () => void
  /** 点选某栋充电楼栋后，带上楼栋标识直达插口明细 */
  onOpenChargerDetail?: (rowKey: string) => void
  /** 与充电页共享的实时 WGS-84 GPS 定位 [lng, lat] */
  userLocation?: [number, number] | null
  locateSeq?: number
  locating?: boolean
  onLocateUser?: () => Promise<[number, number] | null>
  onOpenClassrooms?: (buildingName?: string, campusId?: MapCampusId) => void
  onOpenCard: () => void
  onBindRoom: () => void
  onBindDormRoom?: () => void
  onOpenSchedule: () => void
  onExam: () => void
  onLogin: () => void
  onToast?: (msg: string) => void
}

type Group = { start: string; end: string; sessions: Sess[] }
type Phase = 'upcoming' | 'current' | 'ended'
type MapPoiFilter = 'all' | 'express' | 'bath' | 'charger'

const LOW_KWH = 30
const POWER_TAB_KEY = 'haust.ui.powerTab.v1'
type PowerTab = 'aircon' | 'dorm'
const MAP_CAMPUS_KEY = 'haust-map-campus'
const POI_RAIL_OPEN_KEY = 'haust.ui.poiRailOpen.v1'
const PINNED_CARDS_KEY = 'haust.ui.homePinnedCards.v2'
const LEGACY_PINNED_CARDS_KEY = 'haust.ui.homePinnedCards.v1'
type HomeModuleKey =
  | 'focus'
  | 'exam'
  | 'notices'
  | 'schedule'
  | 'power'
  | 'chargers'
  | 'card'
  | 'food'
  | 'classrooms'
  | 'mentors'
  | 'hekehui'
  | 'guide'
  | 'grades'
  | 'fitness'
  | 'parcels'
  | 'ujing'
  | 'electives'
  | 'evaluation'
type HomeSheetPage = 'common' | 'tools'
const TOP_CORE_KEYS: HomeModuleKey[] = ['focus', 'exam', 'notices', 'schedule']
const DEFAULT_PINNED_CARDS: HomeModuleKey[] = ['focus', 'exam', 'notices', 'schedule', 'power', 'chargers', 'card']
const ALL_MODULE_KEYS: HomeModuleKey[] = [
  'focus',
  'exam',
  'notices',
  'schedule',
  'power',
  'chargers',
  'card',
  'food',
  'classrooms',
  'mentors',
  'hekehui',
  'guide',
  'grades',
  'fitness',
  'parcels',
  'ujing',
  'electives',
  'evaluation'
]

// 会话级记忆抽屉展开与所在页（子页面返回时精准回到原「常用」或「工具」页，不突兀跳回地图）
let sessionSheetOpen = false
let sessionSheetPage: HomeSheetPage = 'common'

function readSavedPinnedCards(): HomeModuleKey[] {
  try {
    const raw = localStorage.getItem(PINNED_CARDS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (k): k is HomeModuleKey => typeof k === 'string' && (ALL_MODULE_KEYS as string[]).includes(k)
        )
        return [...new Set(valid)]
      }
    }
    const legacy = localStorage.getItem(LEGACY_PINNED_CARDS_KEY)
    if (legacy) {
      const parsed = JSON.parse(legacy)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (k): k is HomeModuleKey => typeof k === 'string' && (ALL_MODULE_KEYS as string[]).includes(k)
        )
        return [...new Set([...TOP_CORE_KEYS, ...valid])]
      }
    }
    return DEFAULT_PINNED_CARDS
  } catch {
    return DEFAULT_PINNED_CARDS
  }
}

function readSavedPoiRailOpen(): boolean {
  try {
    return localStorage.getItem(POI_RAIL_OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function readSavedCampus(): MapCampusId | null {
  try {
    const raw = localStorage.getItem(MAP_CAMPUS_KEY)
    return raw === 'kaiyuan' || raw === 'xiyuan' ? raw : null
  } catch {
    return null
  }
}

function readSavedPowerTab(): PowerTab | null {
  try {
    const v = localStorage.getItem(POWER_TAB_KEY)
    return v === 'aircon' || v === 'dorm' ? v : null
  } catch {
    return null
  }
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
function syncTime(value?: string | null) {
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(+date)
    ? date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    : ''
}
function span(mins: number) {
  if (mins < 60) return `${Math.max(1, mins)} 分钟`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} 小时 ${m} 分钟` : `${h} 小时`
}
const fmtNum = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')

function syncScrollFade(el: HTMLElement | null) {
  if (!el) return
  const maxScroll = el.scrollWidth - el.clientWidth
  if (maxScroll <= 4) {
    el.dataset.fade = 'none'
    return
  }
  const atLeft = el.scrollLeft <= 3
  const atRight = el.scrollLeft >= maxScroll - 3
  el.dataset.fade = atLeft ? 'right' : atRight ? 'left' : 'both'
}

function SwrFx({ loading, ripple }: { loading?: boolean; ripple?: number }) {
  return (
    <>
      {loading ? <span className="swr-bar" aria-hidden="true" /> : null}
      {ripple ? <span key={ripple} className="swr-wave" aria-hidden="true" /> : null}
    </>
  )
}

function buildChargerPois(
  rows: NonNullable<ReturnType<typeof chargerView>>['rows'],
  campusId: MapCampusId
): CampusBuilding[] {
  const areaCenters = getCampusAreaCenters(campusId)
  const chargerCenters = getCampusChargerCenters(campusId)
  const campusBuildings = getCampusBuildings(campusId)

  // 按校区过滤充电站点：优先按名称识别，再按纠偏后的 WGS-84 坐标归属校区
  const filteredRows = rows.filter((row) => {
    const detected = detectCampusFromText(row.stationName || row.name)
    if (detected) return detected === campusId
    const wgs = resolveStationCoord(row, chargerCenters)
    const coordCampus = detectCampusAtLocation(wgs)
    if (coordCampus) return coordCampus === campusId
    return campusId === 'kaiyuan'
  })

  if (!filteredRows.length) {
    if (campusId !== 'kaiyuan') return []
    return [
      {
        id: 'poi-charger-jiayuan',
        name: '嘉园充电桩区',
        category: 'charger',
        height: 10,
        center: areaCenters.嘉园,
        badge: '待同步',
        desc: '嘉园各宿舍楼下电动自行车充电点，点下方「查看充电桩」刷新实时空闲数。',
        isPoi: true,
        approximate: true
      },
      {
        id: 'poi-charger-jingyuan',
        name: '菁园充电桩区',
        category: 'charger',
        height: 10,
        center: areaCenters.菁园,
        badge: '待同步',
        desc: '菁园各宿舍楼下电动自行车充电点，点下方「查看充电桩」刷新实时空闲数。',
        isPoi: true,
        approximate: true
      },
      {
        id: 'poi-charger-qianyuan',
        name: '乾园充电桩区',
        category: 'charger',
        height: 10,
        center: areaCenters.乾园,
        badge: '待同步',
        desc: '乾园宿舍楼周边电动自行车充电点，点下方「查看充电桩」刷新实时空闲数。',
        isPoi: true,
        approximate: true
      }
    ]
  }
  const usedCoords = new Map<string, number>()
  return filteredRows.map((row, idx) => {
    // 1) 优先使用实测标定坐标，避免后端坐标漂移或按楼栋名猜测偏移
    const exactCenter = chargerCenters[row.name]
    if (exactCenter) {
      return {
        id: `poi-charger-${campusId}-${idx}-${row.name}`,
        chargerKey: row.key,
        name: `${row.name}充电桩`,
        category: 'charger',
        height: 10,
        center: exactCenter,
        badge: `${row.free}/${row.total}`,
        desc: `实时空闲 ${row.free} / 共 ${row.total} 桩（${row.charging} 桩充电中，${row.devices} 台设备）。`,
        isPoi: true
      }
    }
    // 2) 后端有真实经纬度（GCJ-02 → WGS-84）且落在当前校区范围内时直接落点
    const backendCenter = resolveStationCoord(row)
    if (backendCenter && isCoordInCampus(backendCenter, campusId)) {
      return {
        id: `poi-charger-${campusId}-${idx}-${row.name}`,
        chargerKey: row.key,
        name: `${row.name}充电桩`,
        category: 'charger',
        height: 10,
        center: backendCenter,
        badge: `${row.free}/${row.total}`,
        desc: `实时空闲 ${row.free} / 共 ${row.total} 桩（${row.charging} 桩充电中，${row.devices} 台设备）。`,
        isPoi: true
      }
    }
    // 3) 匹配到具体楼栋或片区兜底（片区兜底标记 approximate，不参与编造测距）
    const matched = matchRoomToBuilding(row.name, campusBuildings)
    let baseCenter: [number, number] = matched?.center ?? areaCenters[campusId === 'xiyuan' ? '西苑' : '开元']
    if (!matched) {
      for (const [area, coords] of Object.entries(areaCenters)) {
        if (row.name.includes(area)) {
          baseCenter = coords
          break
        }
      }
    }
    const key = `${baseCenter[0].toFixed(4)},${baseCenter[1].toFixed(4)}`
    const dup = usedCoords.get(key) ?? 0
    usedCoords.set(key, dup + 1)
    const offsetLng = dup ? ((dup % 2 === 1 ? 1 : -1) * Math.ceil(dup / 2) * 0.00028) : 0
    const offsetLat = dup ? ((dup % 3 === 0 ? -1 : 1) * 0.00018) : 0
    return {
      id: `poi-charger-${campusId}-${idx}-${row.name}`,
      chargerKey: row.key,
      name: `${row.name}充电桩`,
      category: 'charger',
      height: 10,
      center: [baseCenter[0] + offsetLng, baseCenter[1] + offsetLat],
      badge: `${row.free}/${row.total}`,
      desc: `实时空闲 ${row.free} / 共 ${row.total} 桩（${row.charging} 桩充电中，${row.devices} 台设备）。`,
      isPoi: true,
      approximate: !matched
    }
  })
}

export function Home(props: HomeProps) {
  const { exam, chargers, card, room, electricity, dormRoom, dormElectricity } = props
  const [now, setNow] = useState(() => new Date())
  const [powerTab, setPowerTab] = useState<PowerTab>(() => {
    const saved = readSavedPowerTab()
    if (saved) return saved
    return !room && dormRoom ? 'dorm' : 'aircon'
  })
  const powerTouch = useRef<{ x: number; y: number } | null>(null)
  const hasDormSupport = Boolean(props.onBindDormRoom)

  // 地图 & 变形控件状态
  const boundDormHint = `${dormRoom?.areaName || ''} ${dormRoom?.buildName || ''} ${dormRoom?.displayName || ''} ${room?.campus || ''} ${room?.buildName || ''}`.trim()
  const [campusId, setCampusId] = useState<MapCampusId>(() => {
    const saved = readSavedCampus()
    if (saved) return saved
    return detectDefaultCampus({
      rooms: props.todaySessions.map((s) => s.room || ''),
      dormRoom: boundDormHint
    })
  })
  const manualCampusRef = useRef<boolean>(readSavedCampus() !== null)
  const [viewMode, setViewMode] = useState<MapViewMode>('2.5d')
  const [resetSeq, setResetSeq] = useState(0)
  const [localUserLocation, setLocalUserLocation] = useState<[number, number] | null>(null)
  const [localLocateSeq, setLocalLocateSeq] = useState(0)
  const [localLocating, setLocalLocating] = useState(false)
  const userLocation = props.userLocation !== undefined ? props.userLocation : localUserLocation
  const locateSeq = props.locateSeq !== undefined ? props.locateSeq : localLocateSeq
  const locating = props.locating !== undefined ? props.locating : localLocating
  const mapUserLocation = useMemo(
    () => (userLocation && isCoordInCampus(userLocation, campusId) ? userLocation : null),
    [userLocation, campusId]
  )
  const [mapFilter, setMapFilter] = useState<MapPoiFilter>('all')
  const [fastCodeOpen, setFastCodeOpen] = useState(false)
  const [mapQuery, setMapQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [poiRailOpen, setPoiRailOpen] = useState<boolean>(() => readSavedPoiRailOpen())
  const [expandedPoi, setExpandedPoi] = useState<Exclude<MapPoiFilter, 'all'> | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<CampusBuilding | null>(null)
  const [focusHint, setFocusHint] = useState('')
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const poiScrollRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const poiDockRef = useRef<HTMLDivElement | null>(null)

  const togglePoiRail = () => {
    haptic('light')
    setPoiRailOpen((prev) => {
      const next = !prev
      try { localStorage.setItem(POI_RAIL_OPEN_KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }

  useEffect(() => {
    const syncAll = () => {
      syncScrollFade(poiDockRef.current)
      if (expandedPoi) syncScrollFade(poiScrollRefs.current[expandedPoi] || null)
    }
    const raf = requestAnimationFrame(() => requestAnimationFrame(syncAll))
    const timer = window.setTimeout(syncAll, 360)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
    }
  }, [expandedPoi, chargers?.rows?.length])

  // 120fps 纯 GPU translate3d 全屏抽屉（会话级记忆展开状态与所在页，从子页返回保持连贯）
  const [sheetOpen, setSheetOpenState] = useState<boolean>(() => sessionSheetOpen)
  const [sheetPage, setSheetPageState] = useState<HomeSheetPage>(() => sessionSheetPage)
  const [pinnedCards, setPinnedCards] = useState<HomeModuleKey[]>(() => readSavedPinnedCards())
  const [pinMenuKey, setPinMenuKey] = useState<HomeModuleKey | null>(null)
  const [powerModalOpen, setPowerModalOpen] = useState(false)
  const [pressingKey, setPressingKey] = useState<HomeModuleKey | null>(null)
  const [foodCardIdx, setFoodCardIdx] = useState(() => Math.floor(Math.random() * 1000))
  const sheetRef = useRef<HTMLElement | null>(null)
  const topbarRef = useRef<HTMLDivElement | null>(null)
  const commonPaneRef = useRef<HTMLDivElement | null>(null)
  const toolsPaneRef = useRef<HTMLDivElement | null>(null)
  const pagerTouchRef = useRef<{ x: number; y: number } | null>(null)
  const pressHintTimerRef = useRef<number | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const longPressFiredRef = useRef(false)

  const setSheetOpen = (next: boolean) => {
    sessionSheetOpen = next
    setSheetOpenState(next)
  }

  const switchSheetPage = (next: HomeSheetPage) => {
    if (next === sheetPage) return
    haptic('light')
    sessionSheetPage = next
    setSheetPageState(next)
  }

  useAndroidBack(() => {
    if (searchOpen) setSearchOpen(false)
    else if (selectedPlace) setSelectedPlace(null)
    else if (expandedPoi) setExpandedPoi(null)
    else if (sheetOpen) setSheetOpen(false)
    else return false
    return true
  })
  const foodSpotList = useMemo(
    () => mergeFoodCatalog(readCachedRemoteFoodCatalog(), readCustomFoodItems()),
    []
  )
  const featuredFood = foodSpotList.length > 0 ? foodSpotList[foodCardIdx % foodSpotList.length] : null

  const updatePinnedCards = (updater: (prev: HomeModuleKey[]) => HomeModuleKey[]) => {
    setPinnedCards((prev) => {
      const next = updater(prev)
      try { localStorage.setItem(PINNED_CARDS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }

  const cancelLongPress = () => {
    if (pressHintTimerRef.current != null) {
      window.clearTimeout(pressHintTimerRef.current)
      pressHintTimerRef.current = null
    }
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    longPressOriginRef.current = null
    setPressingKey(null)
  }

  useEffect(() => () => cancelLongPress(), [])

  const makeLongPressProps = (key: HomeModuleKey) => ({
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      if (e.touches.length !== 1) return
      longPressFiredRef.current = false
      cancelLongPress()
      const t = e.touches[0]
      longPressOriginRef.current = { x: t.clientX, y: t.clientY }
      pressHintTimerRef.current = window.setTimeout(() => {
        pressHintTimerRef.current = null
        setPressingKey(key)
        try { window.getSelection()?.removeAllRanges() } catch { /* ignore */ }
      }, 110)
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null
        longPressFiredRef.current = true
        setPressingKey(null)
        try { window.getSelection()?.removeAllRanges() } catch { /* ignore */ }
        haptic('medium')
        setPinMenuKey(key)
      }, 450)
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      const origin = longPressOriginRef.current
      if (!origin || !e.touches.length) return
      const dx = Math.abs(e.touches[0].clientX - origin.x)
      const dy = Math.abs(e.touches[0].clientY - origin.y)
      if (dx > 10 || dy > 10) cancelLongPress()
    },
    onTouchEnd: () => {
      cancelLongPress()
    },
    onTouchCancel: () => {
      cancelLongPress()
    },
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault()
      cancelLongPress()
      try { window.getSelection()?.removeAllRanges() } catch { /* ignore */ }
      haptic('medium')
      setPinMenuKey(key)
    }
  })

  const guardTap = (fn: () => void) => () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false
      return
    }
    fn()
  }

  // 零 React 重渲染拖拽状态（全程直写 DOM transform）
  const dragRef = useRef<{
    origin: 'dock' | 'sheet'
    startX: number
    startY: number
    lastY: number
    lastTime: number
    velocity: number
    currentY: number
    active: boolean
    locked: 'none' | 'drag' | 'scroll'
    vh: number
  } | null>(null)

  useEffect(() => {
    if (!hasDormSupport || readSavedPowerTab()) return
    if (!room && dormRoom) setPowerTab('dorm')
  }, [hasDormSupport, room, dormRoom])

  // 若用户尚未手动固定校区，待课表/绑定宿舍加载后自动校准一次默认校区
  useEffect(() => {
    if (manualCampusRef.current) return
    const detected = detectDefaultCampus({
      rooms: props.todaySessions.map((s) => s.room || ''),
      dormRoom: boundDormHint
    })
    setCampusId((prev) => (prev === detected ? prev : detected))
  }, [props.todaySessions, boundDormHint])

  const switchCampus = (next: MapCampusId, savePref = true) => {
    if (next === campusId) return
    haptic('light')
    setCampusId(next)
    setSelectedPlace(null)
    setExpandedPoi(null)
    setMapFilter('all')
    setMapQuery('')
    setFocusHint('')
    if (savePref) {
      manualCampusRef.current = true
      try { localStorage.setItem(MAP_CAMPUS_KEY, next) } catch { /* ignore */ }
      trackChargeEvent('campus_switch', {
        page: 'app/map',
        campus: next,
        props: { from: campusId, to: next }
      })
    }
  }

  // 处理从课表详情弹窗「定位教室」跳转过来的请求（支持跨校区自动切换）
  useEffect(() => {
    if (!props.focusRoom) return
    const matched = matchRoomToCampusBuilding(props.focusRoom, campusId)
    if (matched) {
      if (matched.campusId !== campusId) {
        setCampusId(matched.campusId)
      }
      setMapFilter('all')
      setSelectedPlace(matched.building)
      setFocusHint(`已定位教室：${props.focusRoom}`)
      setSheetOpen(false)
      setExpandedPoi(null)
    } else {
      setFocusHint(`未在离线建筑库精确匹配「${props.focusRoom}」`)
    }
    props.onConsumeFocus?.()
  }, [props.focusRoom, props.onConsumeFocus, campusId])

  const selectPowerTab = (next: PowerTab) => {
    if (next === powerTab) return
    haptic('light')
    setPowerTab(next)
    try { localStorage.setItem(POWER_TAB_KEY, next) } catch { /* ignore */ }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const currentMinute = now.getHours() * 60 + now.getMinutes()

  const chargerPois = useMemo(() => {
    const pois = buildChargerPois(chargers?.rows || [], campusId)
    if (!userLocation) return pois
    return [...pois].sort((a, b) => {
      const aFree = !a.badge || !a.badge.startsWith('0/') ? 1 : 0
      const bFree = !b.badge || !b.badge.startsWith('0/') ? 1 : 0
      if (bFree !== aFree) return bFree - aFree
      const da = a.approximate ? Number.POSITIVE_INFINITY : (haversineMeters(userLocation, a.center) ?? Number.POSITIVE_INFINITY)
      const db = b.approximate ? Number.POSITIVE_INFINITY : (haversineMeters(userLocation, b.center) ?? Number.POSITIVE_INFINITY)
      return da - db
    })
  }, [chargers?.rows, campusId, userLocation])
  const allPlaces = useMemo(() => {
    const namedBuildings = getCampusBuildings(campusId).filter((b) => b.name && !b.context)
    const campusPois = getCampusPois(campusId)
    const buildingNames = new Set(namedBuildings.map((b) => b.name))
    const merged = namedBuildings.map((b) => {
      const poiMatch = campusPois.find((p) => p.name === b.name)
      const tip = poiMatch?.desc || getBuildingGuideTip(b.name)
      return tip || poiMatch?.badge ? { ...b, desc: tip, badge: poiMatch?.badge } : b
    })
    const extraPois = campusPois.filter((p) => !buildingNames.has(p.name))
    return [...merged, ...extraPois, ...chargerPois]
  }, [campusId, chargerPois])

  const visibleMapPlaces = useMemo(() => {
    const q = mapQuery.trim().toLowerCase()
    return allPlaces.filter((b) => {
      if (q) {
        const hay = `${b.name} ${BUILDING_CATEGORY_LABEL[b.category]} ${b.badge || ''} ${b.desc || ''}`.toLowerCase()
        return hay.includes(q)
      }
      if (mapFilter === 'all') {
        return b.category !== 'express' && b.category !== 'charger' && b.category !== 'bath'
      }
      return b.category === mapFilter
    })
  }, [allPlaces, mapFilter, mapQuery])

  const searchResults = useMemo(() => {
    const q = mapQuery.trim().toLowerCase()
    if (!q) return []
    return visibleMapPlaces.slice(0, 8)
  }, [visibleMapPlaces, mapQuery])

  const selectedTodayClasses = useMemo(() => {
    if (!selectedPlace) return []
    return props.todaySessions.filter(
      (s) => matchRoomToCampusBuilding(s.room || s.name, campusId)?.building.id === selectedPlace.id
    )
  }, [selectedPlace, props.todaySessions, campusId])

  const expressPois = useMemo(() => allPlaces.filter((b) => b.category === 'express'), [allPlaces])
  const bathPois = useMemo(() => allPlaces.filter((b) => b.category === 'bath'), [allPlaces])

  const openPoiCategory = (target: Exclude<MapPoiFilter, 'all'>) => {
    haptic('light')
    setExpandedPoi(target)
    setMapFilter(target)
    setSelectedPlace(null)
    setFocusHint('')
    if (target === 'charger') {
      trackChargeEvent('page_view', { page: 'app/map', campus: campusId })
      trackChargeEvent('map_view', { page: 'app/map', campus: campusId, props: { entry: 'charger_dock' } })
    }
  }

  const closePoiCategory = () => {
    haptic('light')
    setExpandedPoi(null)
    setMapFilter('all')
  }

  const navigateWithAmapApp = async (name: string, center?: [number, number]) => {
    if (!props.onOpenExternal) return
    const ok = await props.onOpenExternal(buildAmapAppUrl(name, center, campusId))
    if (ok === false) {
      await props.onOpenExternal(buildExternalNavUrl(name, center, campusId))
    }
  }

  const navigateWithBaiduApp = async (name: string, center?: [number, number]) => {
    if (!props.onOpenExternal) return
    const ok = await props.onOpenExternal(buildBaiduAppUrl(name, center, campusId))
    if (ok === false) {
      await props.onOpenExternal(buildBaiduWebNavUrl(name, center, campusId))
    }
  }

  const focusClassOnMap = () => {
    if (!focus) return
    haptic('light')
    const primarySession = focus.sessions[0]
    const matched = matchRoomToCampusBuilding(primarySession?.room || primarySession?.name || '', campusId)
    if (matched) {
      if (matched.campusId !== campusId) {
        setCampusId(matched.campusId)
      }
      setExpandedPoi(null)
      setMapFilter('all')
      setSelectedPlace(matched.building)
      setFocusHint(`${focus.phase === 'current' ? '正在上课' : `下一节 ${focus.start}`} · ${primarySession.name}（${primarySession.room || '教室待定'}）`)
    } else {
      props.onOpenSchedule()
    }
  }

  const cycleViewMode = () => {
    haptic('light')
    const order: MapViewMode[] = ['2.5d', '3d', '2d']
    setViewMode(order[(order.indexOf(viewMode) + 1) % order.length])
  }

  const resetMapCamera = () => {
    haptic('light')
    setSelectedPlace(null)
    setFocusHint('')
    setMapFilter('all')
    setExpandedPoi(null)
    setResetSeq((n) => n + 1)
  }

  const locateUserOnMap = () => {
    haptic('light')
    const applyLocation = (coord: [number, number] | null) => {
      if (!coord) {
        setResetSeq((n) => n + 1)
        return
      }
      const inCampus = detectCampusAtLocation(coord)
      if (inCampus) {
        if (inCampus !== campusId) {
          setCampusId(inCampus)
        }
      } else {
        setResetSeq((n) => n + 1)
      }
    }
    if (props.onLocateUser) {
      void props.onLocateUser().then(applyLocation)
      return
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resetMapCamera()
      return
    }
    setLocalLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocalLocating(false)
        const coord: [number, number] = [pos.coords.longitude, pos.coords.latitude]
        setLocalUserLocation(coord)
        setLocalLocateSeq((n) => n + 1)
        applyLocation(coord)
      },
      () => {
        setLocalLocating(false)
        setResetSeq((n) => n + 1)
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    )
  }

  const openSearch = () => {
    if (searchOpen) return
    haptic('light')
    setSearchOpen(true)
    window.setTimeout(() => searchInputRef.current?.focus(), 140)
  }

  const closeSearch = () => {
    haptic('light')
    setMapQuery('')
    setSearchOpen(false)
    searchInputRef.current?.blur()
  }

  const applyLiveTransform = (yPx: number, vh: number) => {
    const sheetEl = sheetRef.current
    if (sheetEl) {
      sheetEl.style.transition = 'none'
      sheetEl.style.transform = `translate3d(0, ${yPx}px, 0)`
    }
    const topEl = topbarRef.current
    if (topEl) {
      const progress = Math.max(0, Math.min(1, 1 - yPx / Math.max(1, vh)))
      topEl.style.transition = 'none'
      topEl.style.transform = `translate3d(0, ${-progress * 56}px, 0)`
      topEl.style.opacity = String(Math.max(0, 1 - progress * 1.35))
    }
  }

  const clearInlineTransform = () => {
    if (sheetRef.current) {
      sheetRef.current.style.transition = ''
      sheetRef.current.style.transform = ''
    }
    if (topbarRef.current) {
      topbarRef.current.style.transition = ''
      topbarRef.current.style.transform = ''
      topbarRef.current.style.opacity = ''
    }
  }

  const beginDrag = (e: TouchEvent<HTMLElement>, origin: 'dock' | 'sheet') => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    const vh = window.innerHeight || 820
    dragRef.current = {
      origin,
      startX: t.clientX,
      startY: t.clientY,
      lastY: t.clientY,
      lastTime: Date.now(),
      velocity: 0,
      currentY: origin === 'dock' ? vh : 0,
      active: false,
      locked: 'none',
      vh
    }
  }

  const moveDrag = (e: TouchEvent<HTMLElement>) => {
    const d = dragRef.current
    if (!d || e.touches.length !== 1) return
    const t = e.touches[0]
    const dx = t.clientX - d.startX
    const dy = t.clientY - d.startY

    if (d.locked === 'none') {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        d.locked = 'scroll'
        return
      }
      if (Math.abs(dy) < 8) return

      if (d.origin === 'dock') {
        if (dy < 0) {
          d.locked = 'drag'
          d.startY = t.clientY
          d.active = true
        } else {
          d.locked = 'scroll'
          return
        }
      } else {
        const activePane = sheetPage === 'tools' ? toolsPaneRef.current : commonPaneRef.current
        const scrollTop = activePane?.scrollTop ?? 0
        if (dy > 0 && scrollTop <= 1) {
          d.locked = 'drag'
          d.startY = t.clientY
          d.active = true
        } else {
          d.locked = 'scroll'
          return
        }
      }
    }

    if (d.locked !== 'drag') return
    const nowMs = Date.now()
    const dt = Math.max(8, nowMs - d.lastTime)
    d.velocity = (t.clientY - d.lastY) / dt
    d.lastY = t.clientY
    d.lastTime = nowMs

    const delta = t.clientY - d.startY
    const rawY = d.origin === 'dock' ? d.vh + delta : delta
    const clampedY = Math.max(0, Math.min(d.vh, rawY))
    d.currentY = clampedY
    applyLiveTransform(clampedY, d.vh)
  }

  const endDrag = () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d || !d.active) return

    const projectedY = d.currentY + d.velocity * 150
    const shouldOpen = d.origin === 'dock'
      ? (d.velocity < -0.32 || projectedY < d.vh * 0.72)
      : !(d.velocity > 0.32 || projectedY > d.vh * 0.28)

    clearInlineTransform()
    if (shouldOpen !== sheetOpen) {
      haptic('light')
      setSheetOpen(shouldOpen)
      if (shouldOpen) {
        setExpandedPoi(null)
        setSearchOpen(false)
      }
    }
  }

  const openFullSheet = () => {
    haptic('light')
    setExpandedPoi(null)
    setSearchOpen(false)
    setSheetOpen(true)
  }

  const closeFullSheet = () => {
    haptic('light')
    setSheetOpen(false)
  }

  // 今日课表分组
  const groupMap = new Map<string, Group>()
  for (const session of props.todaySessions) {
    const start = periodTime(session.start)[0]
    const end = periodTime(session.end)[1]
    const key = start + '/' + end
    const group = groupMap.get(key)
    if (group) group.sessions.push(session)
    else groupMap.set(key, { start, end, sessions: [session] })
  }
  const groups = [...groupMap.values()].map((group) => {
    const phase: Phase =
      currentMinute < minutes(group.start) ? 'upcoming' : currentMinute < minutes(group.end) ? 'current' : 'ended'
    return { ...group, phase }
  })
  const focus = groups.find((g) => g.phase === 'current') ?? groups.find((g) => g.phase === 'upcoming') ?? null
  const remaining = groups.filter((g) => g.phase !== 'ended').length

  const reading = electricity?.status === 'ok' ? electricity.reading : null
  const low = reading?.remainingKwh != null && reading.remainingKwh <= LOW_KWH
  const readingTime = reading ? syncTime(reading.updatedAt || reading.fetchedAt) : ''
  const electricNote =
    electricity && 'message' in electricity && electricity.message
      ? electricity.message
      : electricity?.status === 'query_failed'
        ? '查询失败，刷新后重试'
        : electricity?.status === 'no_data'
          ? '学校没有返回读数'
          : reading
            ? readingTime ? `更新于 ${readingTime}` : '已查询'
            : room
              ? '正在查询…'
              : ''

  const dormReading = dormElectricity?.status === 'ok' ? dormElectricity.reading : null
  const dormLow = dormReading != null && dormReading.remainingKwh <= LOW_KWH
  const dormReadingTime = dormReading ? syncTime(dormReading.fetchedAt) : ''
  const dormNote =
    dormElectricity && 'message' in dormElectricity && dormElectricity.message
      ? dormElectricity.message
      : dormElectricity?.status === 'query_failed'
        ? '查询失败，刷新后重试'
        : dormElectricity?.status === 'no_data'
          ? '学校没有返回读数'
          : dormReading
            ? dormReadingTime ? `更新于 ${dormReadingTime}` : '已查询'
            : dormRoom
              ? '正在查询…'
              : ''

  const chargerPct = chargers?.total ? Math.max(0, Math.min(100, (chargers.free / chargers.total) * 100)) : null
  const cardSync = syncTime(card?.at)
  const swrClass = (key: CardKey) =>
    ` swr-card${props.swrCards?.[key] ? ' swr-loading' : ''}${props.ripples?.[key] ? ' swr-ripple' : ''}`

  return (
    <div
      className="home-amap"
      onClick={() => {
        if (props.showDemoTip) props.onDismissDemoTip?.()
      }}
    >
      {/* 1. 纯净全屏离线 2.5D/3D 校园地图层（支持开元 / 西苑双校区切换） */}
      <div className="home-map-backdrop">
        <KaiyuanMap
          campusId={campusId}
          places={visibleMapPlaces}
          selected={selectedPlace}
          userLocation={mapUserLocation}
          locateSeq={locateSeq}
          alwaysShowLabels={mapFilter !== 'all' || Boolean(mapQuery.trim())}
          showBadges={mapFilter !== 'all'}
          viewMode={viewMode}
          resetSeq={resetSeq}
          bottomPaddingPx={selectedPlace ? 220 : 120}
          paused={sheetOpen}
          onSelect={(place) => {
            haptic('light')
            setSelectedPlace(place)
            setFocusHint('')
          }}
          onTapEmpty={() => {
            if (selectedPlace) {
              setSelectedPlace(null)
              setFocusHint('')
            }
            if (expandedPoi) closePoiCategory()
            if (searchOpen) closeSearch()
          }}
        />
      </div>

      {/* 2. 地图顶层悬浮栏：左上角（日期 + 有课/未读/待办动态胶囊）+ 右上角（变形搜索 + 地图工具） */}
      <div
        ref={topbarRef}
        className={`home-map-topbar${searchOpen ? ' is-searching' : ''}${sheetOpen ? ' is-pushed' : ''}`}
      >
        <div className="home-topbar-row">
          <button
            type="button"
            className={`home-date-pill${searchOpen ? ' is-hidden' : ''}`}
            onClick={resetMapCamera}
            aria-label={`重置${CAMPUS_SHORT_LABEL[campusId]}校区地图视角`}
          >
            <b>{props.dayText}</b>
            <span>{props.dateText} · 第 {props.week} 周</span>
          </button>

          <div
            className={`home-morph-search${searchOpen ? ' is-open' : ''}`}
            onClick={!searchOpen ? openSearch : undefined}
            role={!searchOpen ? 'button' : undefined}
            tabIndex={!searchOpen ? 0 : undefined}
            aria-label={!searchOpen ? '搜索校园楼栋、快递、澡堂、充电桩' : undefined}
            onKeyDown={(e) => {
              if (!searchOpen && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                openSearch()
              }
            }}
          >
            <span className="home-morph-icon" aria-hidden="true">
              <Icon name="search" />
            </span>
            <input
              ref={searchInputRef}
              type="search"
              className="home-morph-input"
              placeholder="查找教学楼、快递点、澡堂、充电桩…"
              value={mapQuery}
              tabIndex={searchOpen ? 0 : -1}
              onChange={(e) => setMapQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeSearch()
              }}
            />
            <button
              type="button"
              className="home-morph-close"
              aria-label="收起搜索"
              tabIndex={searchOpen ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation()
                closeSearch()
              }}
            >
              <Icon name="close" />
            </button>
          </div>
        </div>

        {searchOpen && searchResults.length > 0 ? (
          <section className="card home-top-search-results" aria-label="地图搜索结果">
            {searchResults.map((item) => (
              <button
                key={item.id}
                type="button"
                className="home-search-row"
                onClick={() => {
                  haptic('light')
                  setSelectedPlace(item)
                  setMapQuery('')
                  setSearchOpen(false)
                  setFocusHint('')
                }}
              >
                <span className="pill">{item.badge || BUILDING_CATEGORY_LABEL[item.category]}</span>
                <b>{item.name}</b>
                <Icon name="arrow" />
              </button>
            ))}
          </section>
        ) : null}

        {!searchOpen ? (
          <div className="home-topbar-body">
            {/* 左上角动态状态胶囊：无消息/无待办/无课时自动隐藏 */}
            <div className="home-left-stack">
              {focus ? (
                <button
                  type="button"
                  className={`home-left-pill is-class${focus.phase === 'current' ? ' is-live' : ''}`}
                  onClick={focusClassOnMap}
                >
                  <span className="fp-icon fp-indigo" aria-hidden="true">
                    <Icon name="pin" />
                  </span>
                  <span className="hlp-copy">
                    <b>{focus.sessions[0]?.name}</b>
                    <small>
                      {focus.phase === 'current' ? '上课中' : `${focus.start}`}
                      {focus.sessions[0]?.room ? ` · ${focus.sessions[0].room}` : ''}
                    </small>
                  </span>
                </button>
              ) : null}

              {exam ? (
                <button
                  type="button"
                  className={`home-left-pill${exam.days != null && exam.days <= 14 ? ' is-urgent' : ''}`}
                  onClick={() => {
                    haptic('light')
                    props.onExam()
                  }}
                >
                  <span className={`fp-icon ${exam.days != null && exam.days <= 14 ? 'fp-rose' : 'fp-apricot'}`} aria-hidden="true">
                    <Icon name="cap" />
                  </span>
                  <span className="hlp-label">{exam.ex.name}</span>
                  <strong className={`fp-badge ${exam.days != null && exam.days <= 14 ? 'fp-badge-rose' : 'fp-badge-apricot'}`}>
                    {exam.days == null ? '待定' : exam.days <= 0 ? '今天' : `${exam.days}天`}
                  </strong>
                </button>
              ) : null}

              {props.noticeUnread > 0 ? (
                <button
                  type="button"
                  className="home-left-pill"
                  onClick={() => {
                    haptic('light')
                    props.onOpenNotices()
                  }}
                >
                  <span className="fp-icon fp-rose" aria-hidden="true">
                    <Icon name="bell" />
                  </span>
                  <span className="hlp-label">未读通知</span>
                  <strong className="fp-badge fp-badge-rose">
                    {props.noticeUnread > 99 ? '99+' : props.noticeUnread}
                  </strong>
                </button>
              ) : null}

              {props.onOpenDashboard && props.chaoxingTodoCount != null && props.chaoxingTodoCount > 0 ? (
                <button
                  type="button"
                  className="home-left-pill"
                  onClick={() => {
                    haptic('light')
                    props.onOpenDashboard?.()
                  }}
                >
                  <span className="fp-icon fp-indigo" aria-hidden="true">
                    <Icon name="book" />
                  </span>
                  <span className="hlp-label">学习通待办</span>
                  <strong className="fp-badge fp-badge-indigo">{props.chaoxingTodoCount}</strong>
                </button>
              ) : null}
            </div>

            <div className="home-map-actions">
              <button
                type="button"
                className="iconbtn home-notices-btn"
                aria-label={props.noticeUnread > 0 ? `校园通知，${props.noticeUnread} 条未读` : '校园通知'}
                onClick={() => {
                  haptic('light')
                  props.onOpenNotices()
                }}
              >
                <Icon name="bell" />
                {props.noticeUnread > 0 ? (
                  <span className="home-notices-dot" aria-hidden="true">
                    {props.noticeUnread > 99 ? '99+' : props.noticeUnread}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                className={`iconbtn refresh${props.refreshing ? ' spin' : ''}`}
                aria-label={props.refreshing ? '正在刷新' : '刷新校园数据'}
                disabled={props.refreshing}
                onClick={props.onRefresh}
              >
                <Icon name="refresh" />
              </button>
              <button
                type="button"
                className="iconbtn home-view-btn"
                aria-label={`当前${CAMPUS_SHORT_LABEL[campusId]}校区，点击切换至${campusId === 'kaiyuan' ? '西苑' : '开元'}校区`}
                onClick={() => switchCampus(campusId === 'kaiyuan' ? 'xiyuan' : 'kaiyuan', true)}
              >
                {CAMPUS_SHORT_LABEL[campusId]}
              </button>
              <button
                type="button"
                className="iconbtn home-view-btn"
                aria-label="切换 2.5D / 3D / 2D 视角"
                onClick={cycleViewMode}
              >
                {MAP_VIEW_CAMERA[viewMode].label}
              </button>
              <button
                type="button"
                className={`iconbtn${locating ? ' is-locating' : ''}`}
                aria-label={locating ? '正在定位' : '定位我的当前位置'}
                onClick={locateUserOnMap}
              >
                <Icon name="pin" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* 3. 地图态底部：选中建筑浮卡（去掉多余充电桩按钮，高德直跳 App）+ 快递/澡堂/充电桩三枚原位变形胶囊 */}
      <div
        className={`home-map-dock${sheetOpen ? ' is-hidden' : ''}`}
        onTouchStart={(e) => beginDrag(e, 'dock')}
        onTouchMove={moveDrag}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
      >
        {selectedPlace ? (() => {
          const selectedDist = userLocation && !selectedPlace.approximate
            ? haversineMeters(userLocation, selectedPlace.center)
            : null
          const selectedWalk = walkingHint(selectedDist)
          return (
          <section className="card cm-selected-card home-map-selected-float" aria-label="已选地点详情">
            <div className="cm-selected-head">
              <div>
                <div className="cm-selected-pills">
                  <span className="pill">{BUILDING_CATEGORY_LABEL[selectedPlace.category]}</span>
                  {selectedDist != null ? (
                    <span className="pill cm-dist-pill">
                      直线 {distanceLabel(selectedDist)}{selectedWalk ? ` · ${selectedWalk}` : ''}
                    </span>
                  ) : !selectedPlace.approximate ? (
                    <button
                      type="button"
                      className="pill cm-dist-btn"
                      disabled={locating}
                      onClick={locateUserOnMap}
                    >
                      {locating ? '定位中…' : '定位测距'}
                    </button>
                  ) : null}
                </div>
                <h3>{selectedPlace.name}</h3>
                {focusHint ? <small className="cm-focus-hint">{focusHint}</small> : null}
                {selectedPlace.desc ? <p className="cm-selected-desc">{selectedPlace.desc}</p> : null}
              </div>
              <button
                type="button"
                className="iconbtn"
                aria-label="关闭选中"
                onClick={() => {
                  setSelectedPlace(null)
                  setFocusHint('')
                }}
              >
                <Icon name="close" />
              </button>
            </div>
            {selectedTodayClasses.length > 0 ? (
              <div className="cm-selected-classes">
                {selectedTodayClasses.map((s) => (
                  <span key={s.id} className="cm-class-chip">
                    第 {s.start}{s.end > s.start ? `–${s.end}` : ''} 节 · {s.name}（{s.room}）
                  </span>
                ))}
              </div>
            ) : null}
            <div className="cm-hero-actions">
              {props.onOpenExternal ? (
                <>
                  <button
                    type="button"
                    className="softbtn"
                    onClick={() => void navigateWithAmapApp(selectedPlace.name, selectedPlace.center)}
                  >
                    <Icon name="external" /> 高德导航
                  </button>
                  <button
                    type="button"
                    className="softbtn"
                    onClick={() => void navigateWithBaiduApp(selectedPlace.name, selectedPlace.center)}
                  >
                    <Icon name="external" /> 百度导航
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="softbtn"
                onClick={() => {
                  haptic('light')
                  props.onOpenSchedule()
                }}
              >
                <Icon name="cal" /> 打开课表
              </button>
              {selectedPlace.category === 'teaching' && props.onOpenClassrooms ? (
                <button
                  type="button"
                  className="softbtn"
                  onClick={() => {
                    haptic('light')
                    props.onOpenClassrooms?.(selectedPlace.name, campusId)
                  }}
                >
                  <Icon name="grid" /> 查空教室
                </button>
              ) : null}
              {selectedPlace.category === 'charger' ? (
                <>
                  <button
                    type="button"
                    className="softbtn"
                    onClick={() => {
                      if (selectedPlace.chargerKey && props.onOpenChargerDetail) {
                        haptic('light')
                        props.onOpenChargerDetail(selectedPlace.chargerKey)
                        return
                      }
                      props.onOpenChargers()
                    }}
                  >
                    <Icon name="bolt" /> 查看插口明细
                  </button>
                  <button type="button" className="softbtn" onClick={props.onOpenChargers}>
                    <Icon name="bolt" /> 全部充电桩
                  </button>
                </>
              ) : null}
            </div>
          </section>
          )
        })() : null}

        {/* 选中建筑/地点时暂时收起右侧胶囊与上滑提示，让建筑卡片稳稳贴在底栏正上方 */}
        {!selectedPlace ? (() => {
          const poiGroups = (
            [
              { key: 'express' as const, label: '快递', icon: 'pin', tone: 'fp-apricot', items: expressPois },
              { key: 'bath' as const, label: '澡堂', icon: 'sun', tone: 'fp-cyan', items: bathPois },
              {
                key: 'charger' as const,
                label: '充电桩',
                icon: 'bolt',
                tone: 'fp-teal',
                items: chargerPois
              }
            ]
          ).filter((group) => group.items.length > 0)
          const activePoiGroup = expandedPoi ? poiGroups.find((g) => g.key === expandedPoi) ?? null : null
          return (
          <>
            <div
              ref={poiDockRef}
              className={`home-poi-dock${activePoiGroup ? ' has-expanded' : ''}`}
            >
              {/* 右下角可折叠快捷胶囊栈（默认收起为 1 枚按钮，展开/收起纯 GPU 零重排） */}
              <div className={`home-poi-rail-wrap${activePoiGroup ? ' is-hidden' : ''}`}>
                <div
                  className={`home-poi-stack${poiRailOpen ? ' is-open' : ''}`}
                  aria-hidden={!poiRailOpen}
                >
                  <button
                    type="button"
                    className="home-poi-capsule"
                    tabIndex={poiRailOpen ? 0 : -1}
                    onClick={() => {
                      haptic('light')
                      setFastCodeOpen(true)
                    }}
                    aria-label="打开取件快码"
                  >
                    <div className="hpc-trigger">
                      <span className="fp-icon fp-apricot" aria-hidden="true">
                        <Icon name="qr" />
                      </span>
                      <span className="hpc-label">取件</span>
                    </div>
                  </button>

                  {poiGroups.flatMap((group) => {
                    const capsule = (
                      <button
                        key={group.key}
                        type="button"
                        className="home-poi-capsule"
                        tabIndex={poiRailOpen ? 0 : -1}
                        onClick={() => openPoiCategory(group.key)}
                        aria-label={`展开${group.label}位置选项`}
                      >
                        <div className="hpc-trigger">
                          <span className={`fp-icon ${group.tone}`} aria-hidden="true">
                            <Icon name={group.icon} />
                          </span>
                          <span className="hpc-label">{group.label}</span>
                        </div>
                      </button>
                    )
                    if (group.key === 'charger' && props.onOpenClassrooms) {
                      return [
                        <button
                          key="classrooms"
                          type="button"
                          className="home-poi-capsule"
                          tabIndex={poiRailOpen ? 0 : -1}
                          onClick={() => {
                            haptic('light')
                            props.onOpenClassrooms?.(undefined, campusId)
                          }}
                          aria-label="查询空闲教室"
                        >
                          <div className="hpc-trigger">
                            <span className="fp-icon fp-cyan" aria-hidden="true">
                              <Icon name="grid" />
                            </span>
                            <span className="hpc-label">空教室</span>
                          </div>
                        </button>,
                        capsule
                      ]
                    }
                    return [capsule]
                  })}

                  {chargerPois.length === 0 && props.onOpenClassrooms ? (
                    <button
                      type="button"
                      className="home-poi-capsule"
                      tabIndex={poiRailOpen ? 0 : -1}
                      onClick={() => {
                        haptic('light')
                        props.onOpenClassrooms?.(undefined, campusId)
                      }}
                      aria-label="查询空闲教室"
                    >
                      <div className="hpc-trigger">
                        <span className="fp-icon fp-cyan" aria-hidden="true">
                          <Icon name="grid" />
                        </span>
                        <span className="hpc-label">空教室</span>
                      </div>
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  className={`home-poi-toggle${poiRailOpen ? ' is-open' : ''}`}
                  aria-expanded={poiRailOpen}
                  aria-label={poiRailOpen ? '收起地图快捷入口' : '展开地图快捷入口'}
                  onClick={togglePoiRail}
                >
                  <Icon name="chevronUp" className="home-poi-toggle-arrow" />
                </button>
              </div>

              {/* 分类展开后的独立全宽横向地点条（纯 GPU translate3d + opacity 进场，零 Reflow） */}
              {activePoiGroup ? (
                <div className="home-poi-bar" role="region" aria-label={`${activePoiGroup.label}地点列表`}>
                  <button
                    type="button"
                    className="hmd-back"
                    aria-label="返回分类胶囊"
                    onClick={closePoiCategory}
                  >
                    <Icon name="left" />
                  </button>
                  <div
                    ref={(el) => { poiScrollRefs.current[activePoiGroup.key] = el }}
                    className="hpc-scroll scroll-fade-x"
                    data-fade="none"
                    role="toolbar"
                    aria-label={`${activePoiGroup.label}地点列表`}
                    onScroll={(e) => syncScrollFade(e.currentTarget)}
                  >
                    {activePoiGroup.items.map((item) => {
                      const chipDist = userLocation && !item.approximate
                        ? haversineMeters(userLocation, item.center)
                        : null
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="hpc-chip"
                          onClick={() => {
                            haptic('light')
                            setSelectedPlace(item)
                            setFocusHint('')
                          }}
                        >
                          <span>{item.name.replace(/快递点$|充电桩$/, '')}</span>
                          {chipDist != null ? <small className="hpc-dist">{distanceLabel(chipDist)}</small> : null}
                          {item.badge ? <em>{item.badge}</em> : null}
                        </button>
                      )
                    })}
                    {activePoiGroup.key === 'charger' ? (
                      <button
                        type="button"
                        className="hpc-chip is-more"
                        onClick={() => {
                          haptic('light')
                          props.onOpenChargers()
                        }}
                      >
                        <span>全部 ›</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className={`home-dock-sheet-btn${expandedPoi ? ' is-away' : ''}`}
              onClick={openFullSheet}
              aria-label="上滑或点击查看校园卡片"
            >
              <Icon name="chevronUp" className="home-sheet-up-arrow" />
              <span>上滑查看卡片</span>
            </button>
          </>
          )
        })() : null}
      </div>

      {/* 4. 120fps 纯 GPU translate3d 一体化全屏首页抽屉（地图态完全隐藏） */}
      <section
        ref={sheetRef}
        className={`home-sheet-wrap${sheetOpen ? ' is-open' : ''}`}
        aria-label="校园首页全屏卡片"
        aria-hidden={!sheetOpen}
        onTouchStart={(e) => beginDrag(e, 'sheet')}
        onTouchMove={moveDrag}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
      >
        <div className="home-sheet-surface">
          <div className="home-sheet-scroll">
            {/* 顶部吸顶液态水滴双页切换器（常用 ⇄ 工具） */}
            <div className="home-droplet-wrap">
              <div className="home-droplet-bar" role="tablist" aria-label="切换常用与工具页">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetPage === 'common'}
                  aria-label="常用卡片页"
                  className={`home-droplet-item${sheetPage === 'common' ? ' is-active' : ''}`}
                  onClick={() => switchSheetPage('common')}
                >
                  <span className="home-droplet-dot" aria-hidden="true" />
                  <span className="home-droplet-label">常用</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetPage === 'tools'}
                  aria-label="工具页"
                  className={`home-droplet-item${sheetPage === 'tools' ? ' is-active' : ''}`}
                  onClick={() => switchSheetPage('tools')}
                >
                  <span className="home-droplet-dot" aria-hidden="true" />
                  <span className="home-droplet-label">工具</span>
                </button>
              </div>
            </div>

            <div
              className="home-sheet-pager"
              onTouchStart={(e) => {
                if (e.touches.length !== 1) return
                const target = e.target as HTMLElement | null
                if (target?.closest('.power-stack')) {
                  pagerTouchRef.current = null
                  return
                }
                pagerTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
              }}
              onTouchEnd={(e) => {
                const start = pagerTouchRef.current
                pagerTouchRef.current = null
                if (!start || !e.changedTouches.length) return
                const dx = e.changedTouches[0].clientX - start.x
                const dy = e.changedTouches[0].clientY - start.y
                if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return
                if (dx < 0 && sheetPage === 'common') switchSheetPage('tools')
                else if (dx > 0 && sheetPage === 'tools') switchSheetPage('common')
              }}
              onTouchCancel={() => { pagerTouchRef.current = null }}
            >
              <div className={`home-sheet-track${sheetPage === 'tools' ? ' is-tools' : ''}`}>
                <div className="home-sheet-pane" ref={commonPaneRef}>
                  {/* 左页一体标题行：随左页内容自然滚动 */}
                  <header className="home-sheet-inline-head">
                    <div className="home-sheet-inline-titles">
                      <span className="subtitle top-eyebrow">{props.dateText} · 第 {props.week} 教学周</span>
                      <h1>{props.dayText}</h1>
                    </div>
                    <div className="home-sheet-inline-actions">
                      <button type="button" className="home-back-map-btn" onClick={closeFullSheet}>
                        <Icon name="map" />
                        <span>地图</span>
                      </button>
                      <button
                        type="button"
                        className={`iconbtn refresh${props.refreshing ? ' spin' : ''}`}
                        aria-label={props.refreshing ? '正在刷新' : '刷新数据'}
                        disabled={props.refreshing}
                        onClick={props.onRefresh}
                      >
                        <Icon name="refresh" />
                      </button>
                    </div>
                  </header>

                  <div className="home">
              {props.syncMessage ? (
                <div className="sync-banner" role="status" aria-live="polite">
                  <span className="sync-banner-row">
                    <i className="sync-dot" aria-hidden="true" />
                    <span>{props.syncMessage}</span>
                  </span>
                  <span className="sync-track" aria-hidden="true" />
                </div>
              ) : null}

              {props.demoMode ? (
                <div className="demo-banner-wrap">
                  <div className="demo-banner" role="status">
                    <span className="demo-banner-text">当前为演示模式，绑定校园账号后查看实时数据</span>
                    <button
                      className="demo-banner-btn"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        props.onDismissDemoTip?.()
                        props.onLogin()
                      }}
                    >
                      去登录
                    </button>
                  </div>
                  {props.showDemoTip ? (
                    <div className="demo-tip" role="tooltip">
                      点这里随时登录你的校园账号，当前可先用示例数据体验全部卡片
                    </div>
                  ) : null}
                </div>
              ) : null}

              {props.initialSkeleton ? (
                <div className="home-skeleton" aria-label="首次加载中">
                  <div className="skel skel-focus" />
                  <div className="skel skel-notices" />
                  <div className="skel skel-power" />
                  <div className="skel-grid">
                    <div className="skel skel-tile" />
                    <div className="skel skel-tile" />
                  </div>
                </div>
              ) : (
                <>
                  {/* 现在 / 下一节（支持长按移至右侧工具页） */}
                  {pinnedCards.includes('focus') ? (
                  <section
                    className={`focus schedule-clickable ${focus ? focus.phase : 'idle'}${exam ? '' : ' solo'}${pressingKey === 'focus' ? ' is-pressing' : ''}${swrClass('focus')}`}
                    aria-label="当前课程，点击查看全部课表，长按可自定义"
                    onClick={guardTap(props.onOpenSchedule)}
                    {...makeLongPressProps('focus')}
                  >
                    <SwrFx loading={props.swrCards?.focus} ripple={props.ripples?.focus} />
                    {focus ? (
                      <svg className="focus-rings" viewBox="0 0 260 160" aria-hidden="true">
                        <circle cx="236" cy="148" r="54" />
                        <circle cx="236" cy="148" r="86" />
                        <circle cx="236" cy="148" r="118" />
                        <circle cx="236" cy="148" r="150" />
                      </svg>
                    ) : null}
                    {focus ? (
                      <>
                        <div className="focus-top">
                          <span className="focus-tag">{focus.phase === 'current' ? '正在上课' : '下一节课'}</span>
                          <span className="focus-time">
                            {focus.start} – {focus.end} · 全部课表 ›
                          </span>
                        </div>
                        {focus.sessions.map((s) => (
                          <div key={s.id} className="focus-course">
                            <b>{s.name}</b>
                            <span>
                              <Icon name="pin" />
                              {s.room || '教室待定'}
                              {s.teacher ? ` · ${s.teacher}` : ''}
                            </span>
                          </div>
                        ))}
                        <p className="focus-count">
                          {focus.phase === 'current'
                            ? `还有 ${span(minutes(focus.end) - currentMinute)}下课`
                            : `${span(minutes(focus.start) - currentMinute)}后开始`}
                          {remaining > 1 ? ` · 今天还有 ${remaining} 段课` : ''}
                        </p>
                      </>
                    ) : (
                      <div className="focus-idle">
                        <b>
                          {props.refreshing && props.loggedIn && !props.hasTable
                            ? '已登录，正在同步今日课表…'
                            : props.syncMessage && !props.loggedIn
                              ? '正在验证登录状态…'
                              : !props.loggedIn
                                ? '登录教务，查看今天的课'
                                : !props.hasTable
                                  ? props.courseError || '课表还没读到'
                                  : groups.length
                                    ? '今天的课都上完了'
                                    : '今天没有课'}
                        </b>
                        <span>
                          {props.refreshing && props.loggedIn && !props.hasTable
                            ? '课表与考试拉取完成后会立即展示在这里。'
                            : props.loggedIn && props.hasTable
                              ? '好好休息，或者去自习室坐一会儿。'
                              : '课表、考试都会在登录后同步到这里。'}
                        </span>
                        {!props.loggedIn && !props.syncMessage ? (
                          <button className="focus-btn" onClick={(event) => { event.stopPropagation(); props.onLogin() }}>
                            登录教务
                          </button>
                        ) : props.loggedIn && !props.hasTable && !props.refreshing ? (
                          <button className="focus-btn" onClick={(event) => { event.stopPropagation(); props.onRefresh() }}>
                            重新读取
                          </button>
                        ) : null}
                      </div>
                    )}
                  </section>
                  ) : null}

                  {/* 考试倒计时（支持长按移至右侧工具页） */}
                  {pinnedCards.includes('exam') && exam ? (
                    <button
                      className={`exam-card${exam.days != null && exam.days <= 14 ? ' urgent' : ''}${pressingKey === 'exam' ? ' is-pressing' : ''}${swrClass('exam')}`}
                      onClick={guardTap(props.onExam)}
                      aria-label={`考试倒计时，${exam.ex.name}`}
                      {...makeLongPressProps('exam')}
                    >
                      <SwrFx loading={props.swrCards?.exam} ripple={props.ripples?.exam} />
                      <span className="exam-card-copy">
                        <span className="exam-card-tag">
                          <Icon name="cap" />
                          考试倒计时
                        </span>
                        <b>{exam.ex.name}</b>
                        <small>
                          {[exam.ex.date, exam.ex.time, exam.ex.room].filter(Boolean).join(' · ') || '考场待公布'}
                        </small>
                      </span>
                      <span className="exam-card-count">
                        <strong>{exam.days == null ? '—' : Math.max(0, exam.days)}</strong>
                        <small>{exam.days == null ? '待定' : exam.days <= 0 ? '今天开考' : '天后'}</small>
                      </span>
                    </button>
                  ) : null}

                  {/* 未读通知（支持长按移至右侧工具页） */}
                  {pinnedCards.includes('notices') ? (
                  <section
                    className={`home-notices card${props.noticeUnread ? ' has-unread' : ' all-read'}${pressingKey === 'notices' ? ' is-pressing' : ''}${swrClass('notices')}`}
                    aria-label="未读校园通知"
                    {...makeLongPressProps('notices')}
                  >
                    <SwrFx loading={props.swrCards?.notices} ripple={props.ripples?.notices} />
                    <div className="home-notices-head">
                      <button className="home-notices-title" onClick={guardTap(props.onOpenNotices)}>
                        <span className="tile-icon hue-blue">
                          <Icon name="bell" />
                          {props.noticeUnread ? <i className="badge">{props.noticeUnread > 99 ? '99+' : props.noticeUnread}</i> : null}
                        </span>
                        <b>校园通知</b>
                        <span className={`home-notices-pill${props.noticeUnread ? ' unread' : ''}`}>
                          {props.noticeUnread ? `${props.noticeUnread} 条未读` : '已全部已读'}
                        </span>
                      </button>
                      <button className="link" onClick={guardTap(props.onOpenNotices)}>
                        全部 <Icon name="arrow" />
                      </button>
                    </div>
                    {props.unreadNotices.length ? (
                      <div className="home-notices-list">
                        {props.unreadNotices.map((n) => (
                          <button
                            key={`${n.source}:${n.id}`}
                            className="home-notice-item"
                            onClick={guardTap(() => props.onOpenNotice(n))}
                          >
                            <i className="home-notice-dot" aria-hidden="true" />
                            <span className="home-notice-body">
                              <b>{n.title}</b>
                              <small>{n.sourceName} · {noticeDate(n)}</small>
                            </span>
                            <Icon name="arrow" />
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {props.studentOnlyNotices && (props.hiddenFacultyNoticeCount ?? 0) > 0 ? (
                      <button
                        type="button"
                        className="home-notices-filter-foot"
                        onClick={guardTap(props.onOpenNotices)}
                      >
                        <Icon name="shield" />
                        <span>已自动屏蔽 {props.hiddenFacultyNoticeCount} 条教工/采购通知</span>
                        <em>查看筛选 ›</em>
                      </button>
                    ) : null}
                  </section>
                  ) : null}

                  {/* 今日课表（支持长按移至右侧工具页） */}
                  {pinnedCards.includes('schedule') ? (
                  <section className="block" aria-label="今日课表">
                    <div className="ik-section-row">
                      <span className="ik-section-label">今日课表</span>
                      <button type="button" className="ik-section-link" onClick={props.onOpenSchedule}>
                        全部课表 <Icon name="arrow" />
                      </button>
                    </div>
                    <div
                      className={`day-list schedule-clickable${pressingKey === 'schedule' ? ' is-pressing' : ''}`}
                      onClick={guardTap(props.onOpenSchedule)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          props.onOpenSchedule()
                        }
                      }}
                      {...makeLongPressProps('schedule')}
                    >
                      {groups.length ? groups.map((g) => (
                        <div className={`day-row ${g.phase}`} key={g.start + g.end}>
                          <div className="day-time">
                            <b>{g.start}</b>
                            <small>{g.end}</small>
                          </div>
                          <div className="day-items">
                            {g.sessions.map((s) => (
                              <div key={s.id} className="day-item" data-cat={s.cat}>
                                <b>{s.name}</b>
                                <small>{[s.room, s.teacher].filter(Boolean).join(' · ') || '—'}</small>
                              </div>
                            ))}
                          </div>
                          <span className="day-state">{g.phase === 'current' ? '上课中' : g.phase === 'ended' ? '已结束' : ''}</span>
                        </div>
                      )) : (
                        <p className="day-list-empty">
                          {props.refreshing && props.loggedIn && !props.hasTable
                            ? '正在同步今日课表，请稍候…'
                            : !props.loggedIn
                              ? '登录教务后显示今日课程。'
                              : props.hasTable
                                ? '今天没有排课。'
                                : props.courseError || '暂未读取到课表。'}
                        </p>
                      )}
                    </div>
                  </section>
                  ) : null}

                  {/* 校园服务（支持长按大卡片移到「工具」页，或在「工具」页长按图标添回此处） */}
                  {(() => {
                    const activeTab: PowerTab = hasDormSupport ? powerTab : 'aircon'
                    const isDorm = activeTab === 'dorm'
                    const activeLow = isDorm ? dormLow : low
                    const activeBound = isDorm ? Boolean(dormRoom) : Boolean(room)
                    const activeCardKey: CardKey = isDorm ? 'dorm' : 'aircon'
                    const onPowerCardTap = guardTap(() => {
                      if (isDorm && props.onBindDormRoom) props.onBindDormRoom()
                      else props.onBindRoom()
                    })
                    const onPowerTouchStart = (e: TouchEvent<HTMLDivElement>) => {
                      powerLongPress.onTouchStart(e)
                      if (!hasDormSupport || e.touches.length !== 1) {
                        powerTouch.current = null
                        return
                      }
                      powerTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
                    }
                    const onPowerTouchMove = (e: TouchEvent<HTMLDivElement>) => {
                      powerLongPress.onTouchMove(e)
                    }
                    const onPowerTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
                      powerLongPress.onTouchEnd()
                      const start = powerTouch.current
                      powerTouch.current = null
                      if (!hasDormSupport || !start || !e.changedTouches.length) return
                      const dx = e.changedTouches[0].clientX - start.x
                      const dy = e.changedTouches[0].clientY - start.y
                      if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.3) return
                      selectPowerTab(isDorm ? 'aircon' : 'dorm')
                    }
                    const powerLongPress = makeLongPressProps('power')

                    const moduleList: Array<{
                      key: HomeModuleKey
                      icon: string
                      hue: string
                      title: string
                      sub: string
                      cta: string
                      onOpen: () => void
                    }> = [
                      {
                        key: 'power',
                        icon: 'air',
                        hue: 'hue-blue',
                        title: '宿舍电费',
                        sub: reading ? `空调余 ${fmtNum(reading.remainingKwh)} 度` : '空调电 · 照明电双表',
                        cta: '查看电表',
                        onOpen: () => {
                          haptic('light')
                          if (isDorm && props.onBindDormRoom) props.onBindDormRoom()
                          else props.onBindRoom()
                        }
                      },
                      {
                        key: 'chargers',
                        icon: 'bolt',
                        hue: 'hue-teal',
                        title: '充电桩',
                        sub: chargers ? `开元空闲 ${chargers.free} / ${chargers.total}` : '实时空闲插口',
                        cta: '查空闲桩',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenChargers()
                        }
                      },
                      {
                        key: 'card',
                        icon: 'card',
                        hue: 'hue-apricot',
                        title: '校园卡',
                        sub: card?.balance != null ? `当前余额 ¥${card.balance}` : '余额与消费查询',
                        cta: '查余额',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenCard()
                        }
                      }
                    ]
                    if (props.onOpenFood) {
                      moduleList.push({
                        key: 'food',
                        icon: 'utensils',
                        hue: 'hue-amber',
                        title: '今天吃什么',
                        sub: '食堂窗口 · 幸运大转盘',
                        cta: '摇一顿 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenFood?.()
                        }
                      })
                    }
                    if (props.onOpenClassrooms) {
                      moduleList.push({
                        key: 'classrooms',
                        icon: 'grid',
                        hue: 'hue-blue',
                        title: '空闲教室',
                        sub: '连空筛选 · 教学楼导航',
                        cta: '找教室 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenClassrooms?.(undefined, campusId)
                        }
                      })
                    }
                    if (props.onOpenMentors) {
                      moduleList.push({
                        key: 'mentors',
                        icon: 'user',
                        hue: 'hue-indigo',
                        title: '导师查询',
                        sub: '21 学院 · 1181 位师资',
                        cta: '搜导师 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenMentors?.()
                        }
                      })
                    }
                    if (props.onOpenHekehui) {
                      moduleList.push({
                        key: 'hekehui',
                        icon: 'sparkles',
                        hue: 'hue-rose',
                        title: '河科汇',
                        sub: '讲义真题 · 考前匹配',
                        cta: '看资料 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenHekehui?.()
                        }
                      })
                    }
                    if (props.onOpenGuide) {
                      moduleList.push({
                        key: 'guide',
                        icon: 'book',
                        hue: 'hue-teal',
                        title: '生存指北',
                        sub: '校园网 · 选课 · 体测攻略',
                        cta: '翻指南 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenGuide?.()
                        }
                      })
                    }
                    if (props.onOpenGrades) {
                      moduleList.push({
                        key: 'grades',
                        icon: 'cap',
                        hue: 'hue-indigo',
                        title: '成绩与绩点',
                        sub: '教务成绩 · 5.0/4.0 GPA',
                        cta: '查绩点 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenGrades?.()
                        }
                      })
                    }
                    if (props.onOpenFitness) {
                      moduleList.push({
                        key: 'fitness',
                        icon: 'heart',
                        hue: 'hue-rose',
                        title: '体质测试',
                        sub: '体测总分 · 单项指标',
                        cta: '查体测 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenFitness?.()
                        }
                      })
                    }
                    if (props.onOpenParcels) {
                      moduleList.push({
                        key: 'parcels',
                        icon: 'folder',
                        hue: 'hue-amber',
                        title: '顺路取件码',
                        sub: '菜鸟/淘宝识别 · 下课顺路拿',
                        cta: '看取件码 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenParcels?.()
                        }
                      })
                    }
                    if (props.onOpenUjing) {
                      moduleList.push({
                        key: 'ujing',
                        icon: 'qr',
                        hue: 'hue-teal',
                        title: 'U净洗衣',
                        sub: '一键直达支付宝 U净小程序',
                        cta: '直达洗衣 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenUjing?.()
                        }
                      })
                    }
                    if (props.onOpenElectives) {
                      moduleList.push({
                        key: 'electives',
                        icon: 'task',
                        hue: 'hue-indigo',
                        title: '选课中心',
                        sub: '直连教务 · 线上优先',
                        cta: '去选课 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenElectives?.()
                        }
                      })
                    }
                    if (props.onOpenEvaluation) {
                      moduleList.push({
                        key: 'evaluation',
                        icon: 'edit',
                        hue: 'hue-teal',
                        title: '学生评教',
                        sub: '终结性评教 · 合规打分',
                        cta: '去评教 ›',
                        onOpen: () => {
                          haptic('light')
                          props.onOpenEvaluation?.()
                        }
                      })
                    }

                    const moduleMap = new Map(moduleList.map((m) => [m.key, m]))
                    const pinnedSet = new Set(pinnedCards)
                    const pinnedTileKeys = pinnedCards.filter((k) => k !== 'power' && moduleMap.has(k))
                    const hasPowerPinned = pinnedSet.has('power')

                    return (
                      <section className="block" aria-label="校园服务">
                        <div className="ik-section-row">
                          <span className="ik-section-label">常用服务</span>
                          <button
                            type="button"
                            className="home-toolbox-more"
                            onClick={() => switchSheetPage('tools')}
                          >
                            长按自定义 · 右滑看工具 ›
                          </button>
                        </div>

                        {hasPowerPinned ? (
                          <div className={`power-stack${hasDormSupport ? ' is-stacked' : ''}`}>
                            <div
                              className={`power${activeLow ? ' low' : ''}${activeBound ? '' : ' empty'}${pressingKey === 'power' ? ' is-pressing' : ''}${swrClass(activeCardKey)}`}
                              onTouchStart={onPowerTouchStart}
                              onTouchMove={onPowerTouchMove}
                              onTouchEnd={onPowerTouchEnd}
                              onTouchCancel={() => {
                                powerLongPress.onTouchCancel()
                                powerTouch.current = null
                              }}
                              onContextMenu={powerLongPress.onContextMenu}
                            >
                              <SwrFx loading={props.swrCards?.[activeCardKey]} ripple={props.ripples?.[activeCardKey]} />
                              <div className="power-head">
                                {hasDormSupport ? (
                                  <div className="power-seg" role="tablist" aria-label="切换电费类型">
                                    <button
                                      type="button"
                                      role="tab"
                                      aria-selected={!isDorm}
                                      className={!isDorm ? 'active' : ''}
                                      onClick={() => selectPowerTab('aircon')}
                                    >
                                      <Icon name="air" />
                                      空调电
                                      {isDorm && low ? <i className="power-seg-dot" aria-label="空调电量偏低" /> : null}
                                    </button>
                                    <button
                                      type="button"
                                      role="tab"
                                      aria-selected={isDorm}
                                      className={isDorm ? 'active' : ''}
                                      onClick={() => selectPowerTab('dorm')}
                                    >
                                      <Icon name="bolt" />
                                      照明电
                                      {!isDorm && dormLow ? <i className="power-seg-dot" aria-label="照明电量偏低" /> : null}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="power-title">
                                    <Icon name="air" />
                                    空调电量
                                  </span>
                                )}
                                <button type="button" className="power-room power-room-btn" onClick={onPowerCardTap}>
                                  {isDorm
                                    ? (dormRoom ? (dormRoom.displayName || `${dormRoom.areaName} ${dormRoom.buildName} ${dormRoom.roomName}`) : '未绑定宿舍')
                                    : (room ? `${room.buildName ? room.buildName + ' ' : ''}${room.roomName}` : '未绑定宿舍')}
                                </button>
                              </div>
                              <button
                                type="button"
                                className="power-body-btn"
                                onClick={onPowerCardTap}
                                aria-label={
                                  isDorm
                                    ? (dormRoom ? `宿舍照明电费，${dormRoom.displayName || dormRoom.roomName}，点击更换宿舍` : '绑定宿舍查看照明电费')
                                    : (room ? `空调剩余电量，${room.roomName}，点击更换宿舍` : '绑定宿舍查看空调电量')
                                }
                              >
                                {isDorm ? (
                                  !dormRoom ? (
                                    <span className="power-cta">
                                      绑定宿舍照明/插座电表（乾园/西苑/嘉园/菁园） <Icon name="arrow" />
                                    </span>
                                  ) : dormReading ? (
                                    <>
                                      <span className="power-main">
                                        <strong>{fmtNum(dormReading.remainingKwh)}</strong>
                                        <em>{dormReading.quantityUnit || '度'}</em>
                                        {dormLow ? <span className="power-flag">电量偏低</span> : null}
                                      </span>
                                      <span className="power-foot">
                                        <span>照明/插座电表</span>
                                        {dormReading.usedKwh != null ? <span>已用 {fmtNum(dormReading.usedKwh)} 度</span> : null}
                                        {dormNote ? <span>{dormNote}</span> : null}
                                        {hasDormSupport ? (
                                          <span className="power-dots" aria-hidden="true">
                                            <i className={!isDorm ? 'active' : ''} />
                                            <i className={isDorm ? 'active' : ''} />
                                          </span>
                                        ) : null}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="power-state">
                                      <b>{dormNote || '暂无读数'}</b>
                                      <small>照明/插座电表 · 刷新重试或点此检查绑定</small>
                                    </span>
                                  )
                                ) : !room ? (
                                  <span className="power-cta">
                                    绑定空调专用电表（与照明电分开计费） <Icon name="arrow" />
                                  </span>
                                ) : reading ? (
                                  <>
                                    <span className="power-main">
                                      <strong>{fmtNum(reading.remainingKwh)}</strong>
                                      <em>{reading.quantityUnit || '度'}</em>
                                      {low ? <span className="power-flag">电量偏低</span> : null}
                                    </span>
                                    <span className="power-foot">
                                      <span>空调专用电表</span>
                                      {reading.balanceYuan != null ? <span>余额 ¥{fmtNum(reading.balanceYuan)}</span> : null}
                                      {electricNote ? <span>{electricNote}</span> : null}
                                      {hasDormSupport ? (
                                        <span className="power-dots" aria-hidden="true">
                                          <i className={!isDorm ? 'active' : ''} />
                                          <i className={isDorm ? 'active' : ''} />
                                        </span>
                                      ) : null}
                                    </span>
                                  </>
                                ) : (
                                  <span className="power-state">
                                    <b>{electricNote || '暂无读数'}</b>
                                    <small>刷新重试，或点此检查宿舍绑定</small>
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {pinnedTileKeys.length > 0 ? (
                          <div className="tiles">
                            {pinnedTileKeys.map((key) => {
                              const lp = makeLongPressProps(key)
                              if (key === 'chargers') {
                                return (
                                  <button
                                    key="chargers"
                                    type="button"
                                    className={`tile${pressingKey === 'chargers' ? ' is-pressing' : ''}${swrClass('chargers')}`}
                                    onClick={guardTap(props.onOpenChargers)}
                                    {...lp}
                                  >
                                    <SwrFx loading={props.swrCards?.chargers} ripple={props.ripples?.chargers} />
                                    <span className="tile-icon hue-teal">
                                      <Icon name="bolt" />
                                    </span>
                                    <span className="tile-label">充电桩 · 开元</span>
                                    <span className="tile-value">
                                      {chargers ? (
                                        <>
                                          <strong>{chargers.free}</strong>
                                          <small>/ {chargers.total} 空闲</small>
                                        </>
                                      ) : (
                                        <small>等待读取</small>
                                      )}
                                    </span>
                                    {chargerPct !== null ? (
                                      <span className="bar" aria-hidden="true">
                                        <i style={{ width: `${chargerPct}%` }} />
                                      </span>
                                    ) : null}
                                    {chargers?.localCache ? (
                                      <small className="tile-note">本地缓存</small>
                                    ) : chargers?.stale ? (
                                      <small className="tile-note">服务端缓存</small>
                                    ) : null}
                                  </button>
                                )
                              }
                              if (key === 'card') {
                                return (
                                  <button
                                    key="card"
                                    type="button"
                                    className={`tile${pressingKey === 'card' ? ' is-pressing' : ''}${swrClass('card')}`}
                                    onClick={guardTap(props.onOpenCard)}
                                    {...lp}
                                  >
                                    <SwrFx loading={props.swrCards?.card} ripple={props.ripples?.card} />
                                    <span className="tile-icon hue-apricot">
                                      <Icon name="card" />
                                    </span>
                                    <span className="tile-label">校园卡余额</span>
                                    <span className="tile-value">
                                      {card?.balance != null ? <strong>¥{card.balance}</strong> : <small>待同步</small>}
                                    </span>
                                    <small className="tile-note">{cardSync ? `同步于 ${cardSync}` : '尚未同步'}</small>
                                  </button>
                                )
                              }
                              const mod = moduleMap.get(key)
                              if (!mod) return null

                              // 特色高信息密度大卡片：每个工具各自外露核心数据与卡片内微交互
                              if (mod.key === 'food') {
                                return (
                                  <div
                                    key="food"
                                    role="button"
                                    tabIndex={0}
                                    className={`tile home-tool-card${pressingKey === 'food' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault()
                                        mod.onOpen()
                                      }
                                    }}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-amber" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="utensils" />
                                      </span>
                                      <button
                                        type="button"
                                        className="home-fc-mini-btn"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          haptic('light')
                                          setFoodCardIdx((n) => n + 1 + Math.floor(Math.random() * 7))
                                        }}
                                      >
                                        换一家
                                      </button>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>今天吃什么</span>
                                    <span className="home-fc-highlight">
                                      {featuredFood ? featuredFood.name : '幸运转盘摇一顿'}
                                    </span>
                                    <small className="tile-note">
                                      {featuredFood
                                        ? [featuredFood.area, featuredFood.price].filter(Boolean).join(' · ') || '点击开转'
                                        : '食堂与周边 129 家'}
                                    </small>
                                  </div>
                                )
                              }

                              if (mod.key === 'classrooms') {
                                const quickBuildings = campusId === 'xiyuan'
                                  ? ['西苑1号楼', '西苑2号楼']
                                  : ['公教1', '公教2', '工科1']
                                return (
                                  <div
                                    key="classrooms"
                                    role="button"
                                    tabIndex={0}
                                    className={`tile home-tool-card${pressingKey === 'classrooms' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault()
                                        mod.onOpen()
                                      }
                                    }}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-blue" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="grid" />
                                      </span>
                                      <span className="home-fc-chip is-accent">{CAMPUS_SHORT_LABEL[campusId]}</span>
                                    </div>
                                    <span className="home-fc-title">空闲教室</span>
                                    <div className="home-fc-chips">
                                      {quickBuildings.map((b) => (
                                        <button
                                          key={b}
                                          type="button"
                                          className="home-fc-chip"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            haptic('light')
                                            props.onOpenClassrooms?.(b, campusId)
                                          }}
                                        >
                                          {b}
                                        </button>
                                      ))}
                                    </div>
                                    <span className="home-tool-card-cta">筛选连空教室 ›</span>
                                  </div>
                                )
                              }

                              if (mod.key === 'mentors') {
                                return (
                                  <button
                                    key="mentors"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'mentors' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-indigo" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="user" />
                                      </span>
                                      <span className="home-fc-chip">21 学院</span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>导师查询</span>
                                    <span className="home-fc-bignum">
                                      <strong>1181</strong>
                                      <small>位师资</small>
                                    </span>
                                    <span className="home-fc-searchbar">
                                      <Icon name="search" />
                                      <span>搜姓名 / 方向</span>
                                    </span>
                                  </button>
                                )
                              }

                              if (mod.key === 'hekehui') {
                                return (
                                  <button
                                    key="hekehui"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'hekehui' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-rose" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="sparkles" />
                                      </span>
                                      <span className="home-fc-chip is-accent">
                                        {exam ? '考前匹配' : '真题库'}
                                      </span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>河科汇资料</span>
                                    <span className="home-fc-highlight">
                                      {exam ? exam.ex.name : '讲义 · 历年真题'}
                                    </span>
                                    <span className="home-tool-card-cta">去查复习资料 ›</span>
                                  </button>
                                )
                              }

                              if (mod.key === 'grades') {
                                const gradeSummary = props.gradesData?.grades?.length
                                  ? summarizeGrades(props.gradesData.grades)
                                  : null
                                return (
                                  <button
                                    key="grades"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'grades' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-indigo" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="cap" />
                                      </span>
                                      <span className="home-fc-chip is-accent">必修×1.2</span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>成绩与绩点</span>
                                    {gradeSummary ? (
                                      <>
                                        <span className="home-fc-bignum">
                                          <strong>{gradeSummary.haustGpa.toFixed(2)}</strong>
                                          <small>GPA</small>
                                        </span>
                                        <small className="tile-note">
                                          已获 {gradeSummary.earnedCredits} 学分 · 均分 {gradeSummary.weightedScore.toFixed(1)}
                                        </small>
                                      </>
                                    ) : (
                                      <>
                                        <span className="home-fc-highlight">同步历年成绩</span>
                                        <span className="home-tool-card-cta">自动算 GPA ›</span>
                                      </>
                                    )}
                                  </button>
                                )
                              }

                              if (mod.key === 'parcels') {
                                const pendingCount = props.parcelsPendingCount ?? 0
                                return (
                                  <button
                                    key="parcels"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'parcels' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-amber" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="folder" />
                                      </span>
                                      <span className={`home-fc-chip${pendingCount > 0 ? ' is-accent' : ''}`}>
                                        {pendingCount > 0 ? `${pendingCount} 件待取` : '自动识别'}
                                      </span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>顺路取件码</span>
                                    {pendingCount > 0 && props.parcelsNextCode ? (
                                      <>
                                        <span className="home-fc-highlight">{props.parcelsNextCode}</span>
                                        <small className="tile-note">下课顺路去驿站 ›</small>
                                      </>
                                    ) : (
                                      <>
                                        <span className="home-fc-highlight">暂无待取包裹</span>
                                        <span className="home-tool-card-cta">粘贴或自动导入 ›</span>
                                      </>
                                    )}
                                  </button>
                                )
                              }

                              if (mod.key === 'ujing') {
                                return (
                                  <button
                                    key="ujing"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'ujing' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-teal" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="qr" />
                                      </span>
                                      <span className="home-fc-chip">支付宝</span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>U净洗衣</span>
                                    <span className="home-fc-highlight">免二次扫码</span>
                                    <span className="home-tool-card-cta">直达小程序 ›</span>
                                  </button>
                                )
                              }

                              if (mod.key === 'fitness') {
                                const latestFit = props.fitnessData?.records?.[0] || null
                                return (
                                  <button
                                    key="fitness"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'fitness' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-rose" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="heart" />
                                      </span>
                                      {latestFit?.level ? (
                                        <span className="home-fc-chip is-accent">{latestFit.level}</span>
                                      ) : (
                                        <span className="home-fc-chip">WebVPN</span>
                                      )}
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>体质测试</span>
                                    {latestFit ? (
                                      <>
                                        <span className="home-fc-bignum">
                                          <strong>{latestFit.totalScore}</strong>
                                          <small>分</small>
                                        </span>
                                        <small className="tile-note">{latestFit.year}</small>
                                      </>
                                    ) : (
                                      <>
                                        <span className="home-fc-highlight">体测成绩直达</span>
                                        <span className="home-tool-card-cta">打开体测网 ›</span>
                                      </>
                                    )}
                                  </button>
                                )
                              }

                              if (mod.key === 'electives') {
                                const audit = props.publicElectiveAudit
                                return (
                                  <button
                                    key="electives"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'electives' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <div className="home-fc-head">
                                      <span className="home-tool-icon hue-indigo" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                        <Icon name="task" />
                                      </span>
                                      <span className="home-fc-chip is-accent">
                                        {audit ? (audit.remainingTotal > 0 ? `缺${audit.remainingTotal}分` : '已满') : '直连'}
                                      </span>
                                    </div>
                                    <span className="tile-label" style={{ marginTop: 2 }}>选课中心</span>
                                    <span className="home-fc-highlight">
                                      {audit ? `公选 ${audit.projectedCappedTotal}/${audit.requiredTotal} 分` : '线上优先 · 公选核查'}
                                    </span>
                                    <span className="home-tool-card-cta">去选课 ›</span>
                                  </button>
                                )
                              }

                              if (mod.key === 'guide') {
                                return (
                                  <button
                                    key="guide"
                                    type="button"
                                    className={`tile home-tool-card${pressingKey === 'guide' ? ' is-pressing' : ''}`}
                                    onClick={guardTap(mod.onOpen)}
                                    {...lp}
                                  >
                                    <span className="home-tool-icon hue-teal" style={{ width: 38, height: 38, borderRadius: 12 }}>
                                      <Icon name="book" />
                                    </span>
                                    <span className="home-fc-title">生存指北</span>
                                    <div className="home-fc-chips">
                                      <span className="home-fc-chip">校园网</span>
                                      <span className="home-fc-chip">选课</span>
                                      <span className="home-fc-chip">体测</span>
                                    </div>
                                    <span className="home-tool-card-cta">翻阅攻略 ›</span>
                                  </button>
                                )
                              }

                              return (
                                <button
                                  key={mod.key}
                                  type="button"
                                  className={`tile home-tool-card${pressingKey === mod.key ? ' is-pressing' : ''}`}
                                  onClick={guardTap(mod.onOpen)}
                                  {...lp}
                                >
                                  <span className={`home-tool-icon ${mod.hue}`} style={{ width: 40, height: 40, borderRadius: 13 }}>
                                    <Icon name={mod.icon} />
                                  </span>
                                  <span className="tile-label" style={{ marginTop: 10, fontWeight: 700, color: 'var(--ik-ink)' }}>
                                    {mod.title}
                                  </span>
                                  <small className="tile-note" style={{ marginTop: 4 }}>{mod.sub}</small>
                                  <span className="home-tool-card-cta">{mod.cta}</span>
                                </button>
                              )
                            })}
                          </div>
                        ) : null}

                        {!hasPowerPinned && pinnedTileKeys.length === 0 ? (
                          <div className="home-tools-empty-box">
                            <b>常用大卡片为空</b>
                            <small>左滑到「工具」页，长按任意彩色图标即可添加到这里。</small>
                            <button
                              type="button"
                              className="home-tools-reset-btn"
                              onClick={() => switchSheetPage('tools')}
                            >
                              去「工具」页添加 ›
                            </button>
                          </div>
                        ) : null}
                      </section>
                    )
                  })()}
                </>
              )}
                  </div>
                </div>

                {/* 右侧第 2 页：全彩「工具」宫格（独立滚动，与左侧「常用」大卡片互斥，长按可互转） */}
                <div className="home-sheet-pane" ref={toolsPaneRef}>
                  <header className="home-sheet-inline-head">
                    <div className="home-sheet-inline-titles">
                      <span className="subtitle top-eyebrow">长按图标可添加到「常用」大卡片</span>
                      <h1>校园工具箱</h1>
                    </div>
                    <div className="home-sheet-inline-actions">
                      <button type="button" className="home-back-map-btn" onClick={closeFullSheet}>
                        <Icon name="map" />
                        <span>地图</span>
                      </button>
                      <button
                        type="button"
                        className={`iconbtn refresh${props.refreshing ? ' spin' : ''}`}
                        aria-label={props.refreshing ? '正在刷新' : '刷新数据'}
                        disabled={props.refreshing}
                        onClick={props.onRefresh}
                      >
                        <Icon name="refresh" />
                      </button>
                    </div>
                  </header>
                  <div className="home home-tools-page">
                    {(() => {
                      const allTools: Array<{
                        key: HomeModuleKey
                        icon: string
                        hue: string
                        title: string
                        sub: string
                        onOpen: () => void
                      }> = [
                        {
                          key: 'focus',
                          icon: 'clock',
                          hue: 'hue-indigo',
                          title: '下节课程',
                          sub: focus ? focus.sessions[0]?.name || '当前课程' : '实时课程提醒',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenSchedule()
                          }
                        },
                        {
                          key: 'exam',
                          icon: 'cap',
                          hue: 'hue-rose',
                          title: '考试倒计时',
                          sub: exam ? exam.ex.name : '近期考试安排',
                          onOpen: () => {
                            haptic('light')
                            props.onExam()
                          }
                        },
                        {
                          key: 'notices',
                          icon: 'bell',
                          hue: 'hue-blue',
                          title: '校园通知',
                          sub: props.noticeUnread ? `${props.noticeUnread} 条未读` : '校内通知公告',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenNotices()
                          }
                        },
                        {
                          key: 'schedule',
                          icon: 'calendar',
                          hue: 'hue-teal',
                          title: '今日课表',
                          sub: groups.length ? `今日 ${groups.length} 段课` : '完整周课表',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenSchedule()
                          }
                        },
                        {
                          key: 'power',
                          icon: 'air',
                          hue: 'hue-blue',
                          title: '宿舍电费',
                          sub: reading ? `空调余 ${fmtNum(reading.remainingKwh)} 度` : '空调电 · 照明电',
                          onOpen: () => {
                            haptic('light')
                            if (hasDormSupport) setPowerModalOpen(true)
                            else props.onBindRoom()
                          }
                        },
                        {
                          key: 'chargers',
                          icon: 'bolt',
                          hue: 'hue-teal',
                          title: '充电桩',
                          sub: chargers ? `空闲 ${chargers.free} 桩` : '实时空闲插口',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenChargers()
                          }
                        },
                        {
                          key: 'card',
                          icon: 'card',
                          hue: 'hue-apricot',
                          title: '校园卡',
                          sub: card?.balance != null ? `余额 ¥${card.balance}` : '校园卡余额',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenCard()
                          }
                        }
                      ]
                      if (props.onOpenFood) {
                        allTools.push({
                          key: 'food',
                          icon: 'utensils',
                          hue: 'hue-amber',
                          title: '今天吃什么',
                          sub: '食堂窗口 · 幸运转盘',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenFood?.()
                          }
                        })
                      }
                      if (props.onOpenClassrooms) {
                        allTools.push({
                          key: 'classrooms',
                          icon: 'grid',
                          hue: 'hue-blue',
                          title: '空闲教室',
                          sub: '连空筛选 · 教学楼导航',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenClassrooms?.(undefined, campusId)
                          }
                        })
                      }
                      if (props.onOpenMentors) {
                        allTools.push({
                          key: 'mentors',
                          icon: 'user',
                          hue: 'hue-indigo',
                          title: '导师查询',
                          sub: '21 学院 · 1181 位师资',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenMentors?.()
                          }
                        })
                      }
                      if (props.onOpenHekehui) {
                        allTools.push({
                          key: 'hekehui',
                          icon: 'sparkles',
                          hue: 'hue-rose',
                          title: '河科汇',
                          sub: '讲义真题 · 考前匹配',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenHekehui?.()
                          }
                        })
                      }
                      if (props.onOpenGuide) {
                        allTools.push({
                          key: 'guide',
                          icon: 'book',
                          hue: 'hue-teal',
                          title: '生存指北',
                          sub: '校园网 · 选课 · 体测',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenGuide?.()
                          }
                        })
                      }
                      if (props.onOpenGrades) {
                        allTools.push({
                          key: 'grades',
                          icon: 'cap',
                          hue: 'hue-indigo',
                          title: '成绩绩点',
                          sub: '教务成绩 · 自动算 GPA',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenGrades?.()
                          }
                        })
                      }
                      if (props.onOpenFitness) {
                        allTools.push({
                          key: 'fitness',
                          icon: 'heart',
                          hue: 'hue-rose',
                          title: '体质测试',
                          sub: 'WebVPN 直连查体测',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenFitness?.()
                          }
                        })
                      }
                      if (props.onOpenParcels) {
                        allTools.push({
                          key: 'parcels',
                          icon: 'folder',
                          hue: 'hue-amber',
                          title: '顺路取件码',
                          sub: props.parcelsPendingCount ? `${props.parcelsPendingCount} 件待取 · 下课顺路` : '菜鸟/淘宝自动识别',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenParcels?.()
                          }
                        })
                      }
                      if (props.onOpenUjing) {
                        allTools.push({
                          key: 'ujing',
                          icon: 'qr',
                          hue: 'hue-teal',
                          title: 'U净洗衣',
                          sub: '一键直达支付宝小程序',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenUjing?.()
                          }
                        })
                      }
                      if (props.onOpenElectives) {
                        allTools.push({
                          key: 'electives',
                          icon: 'task',
                          hue: 'hue-indigo',
                          title: '选课中心',
                          sub: '公选核查 · 线上优先',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenElectives?.()
                          }
                        })
                      }
                      if (props.onOpenEvaluation) {
                        allTools.push({
                          key: 'evaluation',
                          icon: 'edit',
                          hue: 'hue-teal',
                          title: '学生评教',
                          sub: '终结性评教 · 合规梯度',
                          onOpen: () => {
                            haptic('light')
                            props.onOpenEvaluation?.()
                          }
                        })
                      }

                      const pinnedSet = new Set(pinnedCards)
                      const unpinnedTools = allTools.filter((t) => !pinnedSet.has(t.key))
                      const isDefaultLayout =
                        pinnedCards.length === DEFAULT_PINNED_CARDS.length &&
                        DEFAULT_PINNED_CARDS.every((k, idx) => pinnedCards[idx] === k)

                      return (
                        <>
                          <div className="home-tools-tip">
                            <span>
                              <b>校园工具箱</b> · 长按图标可添加到「常用」大卡片
                            </span>
                            {!isDefaultLayout ? (
                              <button
                                type="button"
                                className="home-tools-reset-btn"
                                onClick={() => {
                                  haptic('light')
                                  updatePinnedCards(() => [...DEFAULT_PINNED_CARDS])
                                  props.onToast?.('已恢复默认首页卡片布局')
                                }}
                              >
                                恢复默认
                              </button>
                            ) : null}
                          </div>

                          {unpinnedTools.length > 0 ? (
                            <div className="home-toolbox-grid">
                              {unpinnedTools.map((t) => {
                                const lp = makeLongPressProps(t.key)
                                return (
                                  <button
                                    key={t.key}
                                    type="button"
                                    className={`home-tool-app${pressingKey === t.key ? ' is-pressing' : ''}`}
                                    onClick={guardTap(t.onOpen)}
                                    {...lp}
                                  >
                                    <span className={`home-tool-icon ${t.hue}`}>
                                      <Icon name={t.icon} />
                                    </span>
                                    <span className="home-tool-name">{t.title}</span>
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <div className="home-tools-empty-box">
                              <b>全部工具都已加入「常用」大卡片</b>
                              <small>右滑回到「常用」页，长按任意大卡片可随时移回这里。</small>
                              <button
                                type="button"
                                className="home-tools-reset-btn"
                                onClick={() => {
                                  haptic('light')
                                  updatePinnedCards(() => [...DEFAULT_PINNED_CARDS])
                                  props.onToast?.('已恢复默认首页卡片布局')
                                }}
                              >
                                恢复默认布局
                              </button>
                            </div>
                          )}

                          {props.onOpenElectives && props.publicElectiveAudit ? (() => {
                            const audit = props.publicElectiveAudit
                            const req = audit.requiredTotal || 12
                            const earnedPct = Math.min(100, (audit.earnedCappedTotal / req) * 100)
                            const inProgPct = Math.min(
                              Math.max(0, 100 - earnedPct),
                              (Math.max(0, audit.projectedCappedTotal - audit.earnedCappedTotal) / req) * 100
                            )
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                                <button
                                  type="button"
                                  className="card"
                                  onClick={guardTap(() => {
                                    haptic('light')
                                    props.onOpenElectives?.(audit.missingBuckets[0]?.id)
                                  })}
                                  style={{
                                    width: '100%',
                                    padding: '13px 14px',
                                    borderRadius: 20,
                                    background: 'linear-gradient(135deg, color-mix(in srgb, var(--ik-iris) 10%, var(--ik-card)) 0%, var(--ik-card) 100%)',
                                    border: '1px solid color-mix(in srgb, var(--ik-iris) 18%, transparent)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 7
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <b style={{ fontSize: 13, color: 'var(--ik-ink)' }}>我的公选课毕业进度</b>
                                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ik-iris)' }}>去选课 ›</span>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ik-slate)' }}>
                                    <span>
                                      已修 <b style={{ color: 'var(--ik-ink)' }}>{audit.earnedRawTotal}</b>
                                      {audit.inProgressRawTotal > 0 ? <> + 在修 <b style={{ color: 'var(--ik-iris)' }}>{audit.inProgressRawTotal}</b></> : null}
                                      {' / '}
                                      <b>{req} 学分</b>
                                    </span>
                                    <span style={{ fontSize: 11, fontWeight: 700, color: audit.missingBuckets.length > 0 ? '#c2354a' : '#15804b' }}>
                                      {audit.missingBuckets.length > 0 ? `仍缺 ${audit.missingBuckets.length} 类` : '已覆盖'}
                                    </span>
                                  </div>
                                  <div style={{ height: 6, borderRadius: 999, background: 'var(--ik-chip)', overflow: 'hidden', display: 'flex' }}>
                                    <div style={{ width: `${earnedPct}%`, background: '#1ca661' }} />
                                    <div style={{ width: `${inProgPct}%`, background: 'var(--ik-iris)' }} />
                                  </div>
                                  {audit.missingBuckets.length > 0 ? (
                                    <small className="muted" style={{ fontSize: 11 }}>
                                      待补：{audit.missingBuckets.map((b) => `${b.shortLabel}(差${b.remainingCredits}分)`).join(' · ')}
                                    </small>
                                  ) : null}
                                </button>
                                <div className="card" style={{ padding: '10px 13px', borderRadius: 14, fontSize: 11.5, color: 'var(--ik-grey)', display: 'flex', alignItems: 'center', gap: 7 }}>
                                  <Icon name="shield" />
                                  <span>选课数据仅直连校方教务，不存本机、不上传云端</span>
                                </div>
                              </div>
                            )
                          })() : null}
                        </>
                      )
                    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 长按大卡片 / 工具小图标互转弹窗 */}
      {pinMenuKey ? (() => {
        const metaMap: Record<HomeModuleKey, { icon: string; hue: string; title: string; sub: string; onOpen: () => void }> = {
          focus: {
            icon: 'clock',
            hue: 'hue-indigo',
            title: '当前 / 下节课程',
            sub: '实时展示正在上或下一节课程倒计时',
            onOpen: props.onOpenSchedule
          },
          exam: {
            icon: 'cap',
            hue: 'hue-rose',
            title: '考试倒计时',
            sub: '最近一场考试的倒计时与考场信息',
            onOpen: props.onExam
          },
          notices: {
            icon: 'bell',
            hue: 'hue-blue',
            title: '校园通知',
            sub: '未读校园公告与学院通知汇总',
            onOpen: props.onOpenNotices
          },
          schedule: {
            icon: 'calendar',
            hue: 'hue-teal',
            title: '今日课表',
            sub: '当天全部排课时间轴一览',
            onOpen: props.onOpenSchedule
          },
          power: {
            icon: 'air',
            hue: 'hue-blue',
            title: '宿舍电费',
            sub: '空调电与照明电双表实时余额',
            onOpen: () => {
              if (hasDormSupport) setPowerModalOpen(true)
              else props.onBindRoom()
            }
          },
          chargers: {
            icon: 'bolt',
            hue: 'hue-teal',
            title: '充电桩',
            sub: '全校充电桩实时空闲与导航',
            onOpen: props.onOpenChargers
          },
          card: {
            icon: 'card',
            hue: 'hue-apricot',
            title: '校园卡余额',
            sub: '余额查询与最近同步时间',
            onOpen: props.onOpenCard
          },
          food: {
            icon: 'utensils',
            hue: 'hue-amber',
            title: '今天吃什么',
            sub: '食堂窗口与洛阳周边美食转盘',
            onOpen: () => props.onOpenFood?.()
          },
          classrooms: {
            icon: 'grid',
            hue: 'hue-blue',
            title: '空闲教室',
            sub: '按节次筛选连空教室与教学楼导航',
            onOpen: () => props.onOpenClassrooms?.(undefined, campusId)
          },
          mentors: {
            icon: 'user',
            hue: 'hue-indigo',
            title: '导师查询',
            sub: '21 学院 · 1181 位师资检索',
            onOpen: () => props.onOpenMentors?.()
          },
          hekehui: {
            icon: 'sparkles',
            hue: 'hue-rose',
            title: '河科汇',
            sub: '历年真题讲义与考前智能匹配',
            onOpen: () => props.onOpenHekehui?.()
          },
          guide: {
            icon: 'book',
            hue: 'hue-teal',
            title: '生存指北',
            sub: '校园网、选课与体测实用攻略',
            onOpen: () => props.onOpenGuide?.()
          },
          grades: {
            icon: 'cap',
            hue: 'hue-indigo',
            title: '成绩与绩点',
            sub: '纯端侧直连教务查询历年成绩并自动计算 5.0/4.0 GPA',
            onOpen: () => props.onOpenGrades?.()
          },
          fitness: {
            icon: 'heart',
            hue: 'hue-rose',
            title: '体质测试',
            sub: '通过学校 WebVPN 直连查询河科大体测成绩与单项指标',
            onOpen: () => props.onOpenFitness?.()
          },
          parcels: {
            icon: 'folder',
            hue: 'hue-amber',
            title: '顺路取件码',
            sub: '纯本地识别菜鸟/淘宝取件码，下课顺路提醒去驿站',
            onOpen: () => props.onOpenParcels?.()
          },
          ujing: {
            icon: 'qr',
            hue: 'hue-teal',
            title: 'U净洗衣',
            sub: '通过官方精确协议直达支付宝 U净洗衣小程序，免二次扫码',
            onOpen: () => props.onOpenUjing?.()
          },
          electives: {
            icon: 'task',
            hue: 'hue-indigo',
            title: '选课中心',
            sub: '直连教务选课，自动核查 12 学分公选缺口并优先展示线上课程',
            onOpen: () => props.onOpenElectives?.()
          },
          evaluation: {
            icon: 'edit',
            hue: 'hue-teal',
            title: '学生评教',
            sub: '直连教务终结性评教，自动校验分差 ≥ 0.2 与 90 分以上 ≤ 40% 规则',
            onOpen: () => props.onOpenEvaluation?.()
          }
        }
        const meta = metaMap[pinMenuKey]
        const isPinned = pinnedCards.includes(pinMenuKey)
        return (
          <Modal title={isPinned ? '管理常用大卡片' : '添加到常用大卡片'} onClose={() => setPinMenuKey(null)}>
            <div className="home-pin-sheet">
              <div className="home-pin-head">
                <span className={`home-tool-icon ${meta.hue}`}>
                  <Icon name={meta.icon} />
                </span>
                <div className="home-pin-head-copy">
                  <b>{meta.title}</b>
                  <small>{meta.sub}</small>
                </div>
              </div>
              <div className="sheet-actions">
                <button
                  type="button"
                  className="sheet-btn sheet-btn-cancel"
                  onClick={() => {
                    setPinMenuKey(null)
                    meta.onOpen()
                  }}
                >
                  立即打开
                </button>
                <button
                  type="button"
                  className="sheet-btn sheet-btn-primary"
                  onClick={() => {
                    haptic('medium')
                    if (isPinned) {
                      updatePinnedCards((prev) => prev.filter((k) => k !== pinMenuKey))
                      props.onToast?.(`已将「${meta.title}」移至右侧「工具」页`)
                    } else {
                      updatePinnedCards((prev) => (prev.includes(pinMenuKey) ? prev : [...prev, pinMenuKey]))
                      props.onToast?.(`已将「${meta.title}」添加到「常用」大卡片`)
                    }
                    setPinMenuKey(null)
                  }}
                >
                  {isPinned ? '移到工具（变小图标）' : '添加到常用（变大卡片）'}
                </button>
              </div>
            </div>
          </Modal>
        )
      })() : null}
      {/* 宿舍电费双表弹窗（当宿舍电费在工具页以小图标展示时，可同时查看/切换空调电与照明电） */}
      {powerModalOpen ? (
        <Modal title="宿舍电费 · 空调电与照明电" onClose={() => setPowerModalOpen(false)}>
          <div className="sheet-form">
            <section className="sheet-section">
              <div className="sheet-section-head">
                <span className="sheet-section-title">空调专用电表</span>
                <span className="sheet-section-badge">
                  {room ? `${room.buildName ? room.buildName + ' ' : ''}${room.roomName}` : '未绑定'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ik-ink)' }}>
                  {reading ? `${fmtNum(reading.remainingKwh)} ${reading.quantityUnit || '度'}` : '暂无读数'}
                </div>
                <button
                  type="button"
                  className="sheet-btn sheet-btn-cancel"
                  style={{ height: 34, padding: '0 14px', fontSize: 12.5 }}
                  onClick={() => {
                    setPowerModalOpen(false)
                    selectPowerTab('aircon')
                    props.onBindRoom()
                  }}
                >
                  {room ? '更换宿舍' : '去绑定'}
                </button>
              </div>
              {electricNote ? <small className="muted">{electricNote}</small> : null}
            </section>

            {hasDormSupport ? (
              <section className="sheet-section">
                <div className="sheet-section-head">
                  <span className="sheet-section-title">照明 / 插座电表</span>
                  <span className="sheet-section-badge">
                    {dormRoom
                      ? (dormRoom.displayName || `${dormRoom.areaName} ${dormRoom.buildName} ${dormRoom.roomName}`)
                      : '未绑定'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ik-ink)' }}>
                    {dormReading ? `${fmtNum(dormReading.remainingKwh)} ${dormReading.quantityUnit || '度'}` : '暂无读数'}
                  </div>
                  <button
                    type="button"
                    className="sheet-btn sheet-btn-cancel"
                    style={{ height: 34, padding: '0 14px', fontSize: 12.5 }}
                    onClick={() => {
                      setPowerModalOpen(false)
                      selectPowerTab('dorm')
                      props.onBindDormRoom?.()
                    }}
                  >
                    {dormRoom ? '更换宿舍' : '去绑定'}
                  </button>
                </div>
                {dormNote ? <small className="muted">{dormNote}</small> : null}
              </section>
            ) : null}

            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPowerModalOpen(false)}>
                关闭
              </button>
              {!pinnedCards.includes('power') ? (
                <button
                  type="button"
                  className="sheet-btn sheet-btn-primary"
                  onClick={() => {
                    haptic('medium')
                    updatePinnedCards((prev) => ['power', ...prev.filter((k) => k !== 'power')])
                    setPowerModalOpen(false)
                    switchSheetPage('common')
                    props.onToast?.('已将「宿舍电费」放回常用大卡片')
                  }}
                >
                  放回常用大卡片
                </button>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}

      <FastCodeModal
        open={fastCodeOpen}
        onClose={() => setFastCodeOpen(false)}
        onOpenExternal={props.onOpenExternal}
        onToast={props.onToast}
      />
    </div>
  )
}
