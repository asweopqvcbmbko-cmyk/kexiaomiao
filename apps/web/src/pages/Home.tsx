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
import type { Exam, NoticeItem } from '../types'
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
  noticeTitles: string[]
  chaoxingTodoCount?: number | null
  focusRoom?: string | null
  onConsumeFocus?: () => void
  onOpenExternal?: (url: string) => Promise<boolean> | void
  onOpenGuide?: () => void
  onOpenHekehui?: () => void
  onOpenMentors?: () => void
  onOpenFood?: () => void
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
  const [expandedPoi, setExpandedPoi] = useState<Exclude<MapPoiFilter, 'all'> | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<CampusBuilding | null>(null)
  const [focusHint, setFocusHint] = useState('')
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const poiScrollRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const poiDockRef = useRef<HTMLDivElement | null>(null)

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

  // 120fps 纯 GPU translate3d 全屏抽屉（默认收起隐藏，地图纯净全屏）
  const [sheetOpen, setSheetOpen] = useState(false)
  const [allToolsOpen, setAllToolsOpen] = useState(false)
  const sheetRef = useRef<HTMLElement | null>(null)
  const topbarRef = useRef<HTMLDivElement | null>(null)
  const sheetScrollRef = useRef<HTMLDivElement | null>(null)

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
        const scrollTop = sheetScrollRef.current?.scrollTop ?? 0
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
        {!selectedPlace ? (
          <>
            <div
              ref={poiDockRef}
              className={`home-poi-dock scroll-fade-x${expandedPoi ? ' has-expanded' : ''}`}
              data-fade="none"
              onScroll={(e) => syncScrollFade(e.currentTarget)}
            >
              <button
                type="button"
                className={`home-poi-capsule${expandedPoi ? ' is-away' : ''}`}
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

              {(
                [
                  { key: 'express' as const, label: '快递', icon: 'pin', tone: 'fp-apricot', items: expressPois },
                  { key: 'bath' as const, label: '澡堂', icon: 'sun', tone: 'fp-cyan', items: bathPois },
                  {
                    key: 'charger' as const,
                    label: '充电桩',
                    icon: 'bolt',
                    tone: 'fp-teal',
                    badge: campusId === 'kaiyuan' && chargers ? String(chargers.free) : undefined,
                    items: chargerPois
                  }
                ]
              ).filter((group) => group.items.length > 0).flatMap((group) => {
                const isOpen = expandedPoi === group.key
                const isCollapsedAway = expandedPoi !== null && !isOpen
                const capsule = (
                  <div
                    key={group.key}
                    className={`home-poi-capsule${isOpen ? ' is-open' : ''}${isCollapsedAway ? ' is-away' : ''}`}
                    onClick={!isOpen ? () => openPoiCategory(group.key) : undefined}
                    role={!isOpen ? 'button' : undefined}
                    tabIndex={!isOpen ? 0 : undefined}
                    aria-label={!isOpen ? `展开${group.label}位置选项` : undefined}
                  >
                    <div className="hpc-trigger">
                      <span className={`fp-icon ${group.tone}`} aria-hidden="true">
                        <Icon name={group.icon} />
                      </span>
                      <span className="hpc-label">{group.label}</span>
                      {group.badge ? <strong className="fp-badge fp-badge-teal">{group.badge}</strong> : null}
                    </div>

                    <div className="hpc-options">
                      <button
                        type="button"
                        className="hmd-back"
                        aria-label={`返回分类胶囊`}
                        onClick={(e) => {
                          e.stopPropagation()
                          closePoiCategory()
                        }}
                      >
                        <Icon name="left" />
                      </button>
                      <div
                        ref={(el) => { poiScrollRefs.current[group.key] = el }}
                        className="hpc-scroll scroll-fade-x"
                        data-fade="none"
                        role="toolbar"
                        aria-label={`${group.label}地点列表`}
                        onScroll={(e) => syncScrollFade(e.currentTarget)}
                      >
                        {group.items.map((item) => {
                          const chipDist = userLocation && !item.approximate
                            ? haversineMeters(userLocation, item.center)
                            : null
                          return (
                          <button
                            key={item.id}
                            type="button"
                            className="hpc-chip"
                            onClick={(e) => {
                              e.stopPropagation()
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
                        {group.key === 'charger' ? (
                          <button
                            type="button"
                            className="hpc-chip is-more"
                            onClick={(e) => {
                              e.stopPropagation()
                              haptic('light')
                              props.onOpenChargers()
                            }}
                          >
                            <span>全部 ›</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )
                if (group.key === 'charger' && props.onOpenClassrooms) {
                  return [
                    <button
                      key="classrooms"
                      type="button"
                      className={`home-poi-capsule${expandedPoi ? ' is-away' : ''}`}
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
                  className={`home-poi-capsule${expandedPoi ? ' is-away' : ''}`}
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
              className={`home-dock-sheet-btn${expandedPoi ? ' is-away' : ''}`}
              onClick={openFullSheet}
              aria-label="上滑或点击查看校园卡片"
            >
              <Icon name="chevronUp" className="home-sheet-up-arrow" />
              <span>上滑查看卡片</span>
            </button>
          </>
        ) : null}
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
          <div className="home-sheet-scroll" ref={sheetScrollRef}>
            <button
              type="button"
              className="home-sheet-handle-btn"
              onClick={closeFullSheet}
              aria-label="收起回到地图"
            >
              <span className="home-sheet-handle" />
            </button>

            {/* 抽屉内一体标题行：随卡片自然一起滚动，不截断、不重复 */}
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
                  {/* 现在 / 下一节 */}
                  <section
                    className={`focus schedule-clickable ${focus ? focus.phase : 'idle'}${exam ? '' : ' solo'}${swrClass('focus')}`}
                    aria-label="当前课程，点击查看全部课表"
                    onClick={props.onOpenSchedule}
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

                  {/* 考试倒计时 */}
                  {exam ? (
                    <button
                      className={`exam-card${exam.days != null && exam.days <= 14 ? ' urgent' : ''}${swrClass('exam')}`}
                      onClick={props.onExam}
                      aria-label={`考试倒计时，${exam.ex.name}`}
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

                  {/* 未读通知 */}
                  <section className={`home-notices card${props.noticeUnread ? ' has-unread' : ' all-read'}${swrClass('notices')}`} aria-label="未读校园通知">
                    <SwrFx loading={props.swrCards?.notices} ripple={props.ripples?.notices} />
                    <div className="home-notices-head">
                      <button className="home-notices-title" onClick={props.onOpenNotices}>
                        <span className="tile-icon hue-blue">
                          <Icon name="bell" />
                          {props.noticeUnread ? <i className="badge">{props.noticeUnread > 99 ? '99+' : props.noticeUnread}</i> : null}
                        </span>
                        <b>校园通知</b>
                        <span className={`home-notices-pill${props.noticeUnread ? ' unread' : ''}`}>
                          {props.noticeUnread ? `${props.noticeUnread} 条未读` : '已全部已读'}
                        </span>
                      </button>
                      <button className="link" onClick={props.onOpenNotices}>
                        全部 <Icon name="arrow" />
                      </button>
                    </div>
                    {props.unreadNotices.length ? (
                      <div className="home-notices-list">
                        {props.unreadNotices.map((n) => (
                          <button
                            key={`${n.source}:${n.id}`}
                            className="home-notice-item"
                            onClick={() => props.onOpenNotice(n)}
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
                  </section>

                  {/* 今日课表 */}
                  <section className="block" aria-label="今日课表">
                    <div className="ik-section-row">
                      <span className="ik-section-label">今日课表</span>
                      <button type="button" className="ik-section-link" onClick={props.onOpenSchedule}>
                        全部课表 <Icon name="arrow" />
                      </button>
                    </div>
                    <div
                      className="day-list schedule-clickable"
                      onClick={props.onOpenSchedule}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          props.onOpenSchedule()
                        }
                      }}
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

                  {/* 校园服务 */}
                  <section className="block" aria-label="校园服务">
                    <div className="ik-section-row">
                      <span className="ik-section-label">校园服务</span>
                    </div>
                    {(() => {
                      const activeTab: PowerTab = hasDormSupport ? powerTab : 'aircon'
                      const isDorm = activeTab === 'dorm'
                      const activeLow = isDorm ? dormLow : low
                      const activeBound = isDorm ? Boolean(dormRoom) : Boolean(room)
                      const activeCardKey: CardKey = isDorm ? 'dorm' : 'aircon'
                      const onCardTap = () => {
                        if (isDorm && props.onBindDormRoom) props.onBindDormRoom()
                        else props.onBindRoom()
                      }
                      const onPowerTouchStart = (e: TouchEvent<HTMLDivElement>) => {
                        if (!hasDormSupport || e.touches.length !== 1) {
                          powerTouch.current = null
                          return
                        }
                        powerTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
                      }
                      const onPowerTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
                        const start = powerTouch.current
                        powerTouch.current = null
                        if (!hasDormSupport || !start || !e.changedTouches.length) return
                        const dx = e.changedTouches[0].clientX - start.x
                        const dy = e.changedTouches[0].clientY - start.y
                        if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.3) return
                        selectPowerTab(dx < 0 ? (isDorm ? 'aircon' : 'dorm') : (isDorm ? 'aircon' : 'dorm'))
                      }
                      return (
                        <div className={`power-stack${hasDormSupport ? ' is-stacked' : ''}`}>
                          <div
                            className={`power${activeLow ? ' low' : ''}${activeBound ? '' : ' empty'}${swrClass(activeCardKey)}`}
                            onTouchStart={onPowerTouchStart}
                            onTouchEnd={onPowerTouchEnd}
                            onTouchCancel={() => { powerTouch.current = null }}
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
                              <button type="button" className="power-room power-room-btn" onClick={onCardTap}>
                                {isDorm
                                  ? (dormRoom ? (dormRoom.displayName || `${dormRoom.areaName} ${dormRoom.buildName} ${dormRoom.roomName}`) : '未绑定宿舍')
                                  : (room ? `${room.buildName ? room.buildName + ' ' : ''}${room.roomName}` : '未绑定宿舍')}
                              </button>
                            </div>
                            <button
                              type="button"
                              className="power-body-btn"
                              onClick={onCardTap}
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
                      )
                    })()}

                    <div className="tiles">
                      <button className={`tile${swrClass('chargers')}`} onClick={props.onOpenChargers}>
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
                      <button className={`tile${swrClass('card')}`} onClick={props.onOpenCard}>
                        <SwrFx loading={props.swrCards?.card} ripple={props.ripples?.card} />
                        <span className="tile-icon hue-apricot">
                          <Icon name="card" />
                        </span>
                        <span className="tile-label">校园卡余额</span>
                        <span className="tile-value">{card?.balance != null ? <strong>¥{card.balance}</strong> : <small>待同步</small>}</span>
                        <small className="tile-note">{cardSync ? `同步于 ${cardSync}` : '尚未同步'}</small>
                      </button>
                    </div>

                    {/* 校园工具箱：4 列极简图标宫格，最多显示 2 行，超出自动折叠进分组「全部工具」中心 */}
                    {(() => {
                      type ToolGroup = 'life' | 'study' | 'resource'
                      const tools: Array<{
                        key: string
                        group: ToolGroup
                        icon: string
                        hue: string
                        title: string
                        sub: string
                        onClick: () => void
                      }> = []
                      if (props.onOpenFood) {
                        tools.push({
                          key: 'food',
                          group: 'life',
                          icon: 'utensils',
                          hue: 'hue-apricot',
                          title: '今天吃什么',
                          sub: '食堂窗口 · 洛阳周边抽签',
                          onClick: () => {
                            haptic('light')
                            props.onOpenFood?.()
                          }
                        })
                      }
                      if (props.onOpenClassrooms) {
                        tools.push({
                          key: 'classrooms',
                          group: 'study',
                          icon: 'grid',
                          hue: 'hue-blue',
                          title: '空闲教室',
                          sub: '连空筛选 · 教学楼导航',
                          onClick: () => {
                            haptic('light')
                            props.onOpenClassrooms?.(undefined, campusId)
                          }
                        })
                      }
                      if (props.onOpenMentors) {
                        tools.push({
                          key: 'mentors',
                          group: 'study',
                          icon: 'user',
                          hue: 'hue-indigo',
                          title: '导师查询',
                          sub: '21 学院 · 1181 位师资',
                          onClick: () => {
                            haptic('light')
                            props.onOpenMentors?.()
                          }
                        })
                      }
                      if (props.onOpenHekehui) {
                        tools.push({
                          key: 'hekehui',
                          group: 'resource',
                          icon: 'sparkles',
                          hue: 'hue-indigo',
                          title: '河科汇',
                          sub: '讲义资料 · 考前匹配',
                          onClick: () => {
                            haptic('light')
                            props.onOpenHekehui?.()
                          }
                        })
                      }
                      if (props.onOpenGuide) {
                        tools.push({
                          key: 'guide',
                          group: 'resource',
                          icon: 'book',
                          hue: 'hue-teal',
                          title: '生存指北',
                          sub: '校园网 · 选课 · 体测攻略',
                          onClick: () => {
                            haptic('light')
                            props.onOpenGuide?.()
                          }
                        })
                      }
                      if (!tools.length) return null
                      const overflow = tools.length > 8
                      const visibleTools = overflow ? tools.slice(0, 7) : tools
                      const groupMeta: Array<{ id: ToolGroup; label: string }> = [
                        { id: 'life', label: '校园生活' },
                        { id: 'study', label: '学业教务' },
                        { id: 'resource', label: '资料指南' }
                      ]
                      return (
                        <div className="home-toolbox">
                          <div className="ik-section-row">
                            <span className="ik-section-label">常用工具</span>
                            <button
                              type="button"
                              className="home-toolbox-more"
                              onClick={() => {
                                haptic('light')
                                setAllToolsOpen(true)
                              }}
                            >
                              全部 {tools.length} 项 ›
                            </button>
                          </div>
                          <div className="home-toolbox-grid">
                            {visibleTools.map((t) => (
                              <button
                                key={t.key}
                                type="button"
                                className="home-tool-app"
                                onClick={t.onClick}
                              >
                                <span className={`home-tool-icon ${t.hue}`}>
                                  <Icon name={t.icon} />
                                </span>
                                <span className="home-tool-name">{t.title}</span>
                              </button>
                            ))}
                            {overflow ? (
                              <button
                                type="button"
                                className="home-tool-app"
                                onClick={() => {
                                  haptic('light')
                                  setAllToolsOpen(true)
                                }}
                              >
                                <span className="home-tool-icon hue-slate">
                                  <Icon name="moreGrid" />
                                </span>
                                <span className="home-tool-name">全部工具</span>
                              </button>
                            ) : null}
                          </div>

                          {allToolsOpen ? (
                            <Modal title="校园工具中心" onClose={() => setAllToolsOpen(false)}>
                              <div className="home-tool-center">
                                {groupMeta.map((grp) => {
                                  const grpItems = tools.filter((x) => x.group === grp.id)
                                  if (!grpItems.length) return null
                                  return (
                                    <div key={grp.id} className="home-tool-center-group">
                                      <div className="home-tool-center-label">{grp.label}</div>
                                      <div className="home-tool-center-list">
                                        {grpItems.map((t) => (
                                          <button
                                            key={t.key}
                                            type="button"
                                            className="home-tool-center-row"
                                            onClick={() => {
                                              setAllToolsOpen(false)
                                              t.onClick()
                                            }}
                                          >
                                            <span className={`home-tool-icon ${t.hue}`}>
                                              <Icon name={t.icon} />
                                            </span>
                                            <span className="home-tool-copy">
                                              <b>{t.title}</b>
                                              <small>{t.sub}</small>
                                            </span>
                                            <span className="home-tool-chevron">›</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </Modal>
                          ) : null}
                        </div>
                      )
                    })()}
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
      <FastCodeModal
        open={fastCodeOpen}
        onClose={() => setFastCodeOpen(false)}
        onOpenExternal={props.onOpenExternal}
        onToast={props.onToast}
      />
    </div>
  )
}
