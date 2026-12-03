import { useEffect, useMemo, useRef, useState } from 'react'
import type { Map as MapLibreMap, Marker as MapLibreMarker, ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Icon } from '../icons'
import { PageHeader, SectionHead } from '../components/ui'
import { periodTime, type Sess } from '../adapters'
import { haptic } from '../haptics'
import {
  BUILDING_CATEGORY_LABEL,
  KAIYUAN_BUILDINGS,
  KAIYUAN_CAMPUS,
  buildExternalNavUrl,
  matchRoomToBuilding,
  type BuildingCategory,
  type CampusBuilding,
  type CampusId
} from '../campus-map'

const CAMPUSES: Array<{ id: CampusId; name: string; ready: boolean }> = [
  { id: 'kaiyuan', name: '开元校区', ready: true },
  { id: 'xiyuan', name: '西苑校区', ready: false },
  { id: 'jinghua', name: '景华校区', ready: false }
]

const CATEGORY_FILTERS: Array<{ id: 'all' | BuildingCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'teaching', label: '教学楼' },
  { id: 'lab', label: '实验/中心' },
  { id: 'dining', label: '食堂' },
  { id: 'dorm', label: '公寓' },
  { id: 'sports', label: '体育' }
]

const KEY_LANDMARK_ORDER = [
  '图书馆', '公教楼群', '博园', '工科2号楼', '工科1号楼', '工科6号楼',
  '体育馆', '开元会议中心', '文科1号楼', '致远楼', '农医教学楼',
  '工程试验中心', '第二学生食堂', '嘉园餐厅', '校医院'
]
const KEY_LANDMARK_NAMES = new Set(KEY_LANDMARK_ORDER)

const OVERVIEW = { pitch: 48, bearing: -16 }
const DETAIL_ZOOM = 16.4
const SELECTION_LIFT = 8
const BUILDING_LAYERS = ['buildings-3d', 'building-roofs']
const BUILDINGS_BY_ID = new Map(KAIYUAN_BUILDINGS.map((building) => [building.id, building]))
const NAMED_BUILDINGS = KAIYUAN_BUILDINGS.filter((building) => building.name && !building.context)

function overviewCamera(map: MapLibreMap, is3D: boolean) {
  const bearing = is3D ? OVERVIEW.bearing : 0
  const fit = map.cameraForBounds(KAIYUAN_CAMPUS.bounds, { bearing, padding: 14, maxZoom: 15.8 })
  return {
    center: KAIYUAN_CAMPUS.center,
    zoom: (fit?.zoom ?? 15.6) + (is3D && map.getContainer().clientWidth < 500 ? 0.12 : 0),
    pitch: is3D ? OVERVIEW.pitch : 0,
    bearing
  }
}

function buildOfflineStyle(dark: boolean): StyleSpecification {
  const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
  const surface = dark ? '#283146' : '#eceae3'
  const ceramic = dark ? '#313c53' : '#f3f1ec'
  const highlight = dark ? '#a295ff' : '#9587f2'
  const roofColor: ExpressionSpecification = [
    'match', ['get', 'category'],
    'teaching', dark ? '#36425c' : '#dfe3f6',
    'lab', dark ? '#403957' : '#e8e0f2',
    'library', dark ? '#2e4a65' : '#d6eaf9',
    'dining', dark ? '#51463e' : '#efe1cb',
    'sports', dark ? '#304b4c' : '#dcece6',
    ceramic
  ]
  const buildingColor: ExpressionSpecification = [
    'case', selected, highlight,
    ['boolean', ['get', 'context'], false], surface,
    ['match', ['get', 'category'],
      'teaching', dark ? '#323b53' : '#ececf1',
      'lab', dark ? '#37334b' : '#f0eaf1',
      'library', dark ? '#2a3b52' : '#e8eff2',
      'dining', dark ? '#403a35' : '#f2ebdf',
      'sports', dark ? '#293e42' : '#e6ede8',
      'dorm', ceramic,
      surface]
  ]
  const elevated = (property: 'height' | 'base'): ExpressionSpecification => [
    '+', ['number', ['get', property]], ['case', selected, SELECTION_LIFT, 0]
  ]

  const roadLayers: LayerSpecification[] = []
  const roadWidths = [
    { kind: 'path', wide: 1.1, near: 2.8, color: dark ? '#333c49' : '#f9f7ef' },
    { kind: 'campus', wide: 2.1, near: 7.2, color: dark ? '#384258' : '#fcfaf5' },
    { kind: 'major', wide: 4.0, near: 13, color: dark ? '#48556b' : '#fffefa' }
  ]
  for (const { kind, wide, near, color } of roadWidths) {
    for (const casing of [true, false]) {
      const edge = casing ? 1.05 : 0
      roadLayers.push({
        id: casing ? 'roads-' + kind + '-casing' : 'roads-' + kind,
        type: 'line', source: 'roads',
        filter: ['==', ['get', 'kind'], kind],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': casing ? (dark ? '#222935' : '#dcd8cf') : color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, wide + edge, 18, near + edge * 2]
        }
      })
    }
  }

  return {
    version: 8,
    light: { anchor: 'viewport', color: dark ? '#e2e9ff' : '#fff7e9', intensity: dark ? 0.48 : 0.56, position: [1.3, 210, 32] },
    sources: {
      campus: { type: 'geojson', data: KAIYUAN_CAMPUS.campus },
      green: { type: 'geojson', data: KAIYUAN_CAMPUS.green },
      water: { type: 'geojson', data: KAIYUAN_CAMPUS.water },
      surfaces: { type: 'geojson', data: KAIYUAN_CAMPUS.surfaces },
      roads: { type: 'geojson', data: KAIYUAN_CAMPUS.roads },
      buildings: { type: 'geojson', data: KAIYUAN_CAMPUS.buildings, promoteId: 'id' },
      roofs: { type: 'geojson', data: KAIYUAN_CAMPUS.roofs, promoteId: 'id' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': dark ? '#121620' : '#f5f4ef' } },
      {
        id: 'campus-ground', type: 'fill', source: 'campus',
        paint: { 'fill-color': dark ? '#1c2231' : '#f0eee7' }
      },
      {
        id: 'campus-outline', type: 'line', source: 'campus',
        paint: { 'line-color': dark ? '#3b485f' : '#d2cbbd', 'line-width': 1.2 }
      },
      {
        id: 'paved-areas', type: 'fill', source: 'surfaces',
        filter: ['!=', ['get', 'kind'], 'bridge'],
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'parking', dark ? '#282f40' : '#e6e2d9',
            'residential', dark ? '#202737' : '#efede6',
            dark ? '#313547' : '#e9e2d3'],
          'fill-outline-color': dark ? '#394054' : '#ddd4c5'
        }
      },
      {
        id: 'green-areas', type: 'fill', source: 'green',
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'track', dark ? '#4a3443' : '#deada0',
            'pitch', dark ? '#2c4c45' : '#b9dcca',
            'stadium', dark ? '#2c4249' : '#cde4d7',
            'bleachers', dark ? '#364250' : '#e1e0da',
            'island', dark ? '#29443d' : '#c9e3bc',
            dark ? '#253a36' : '#d9eed8']
        }
      },
      {
        id: 'sport-outline', type: 'line', source: 'green',
        filter: ['in', ['get', 'kind'], ['literal', ['track', 'pitch', 'stadium']]],
        paint: { 'line-color': dark ? '#849989' : '#f8f9ef', 'line-opacity': 0.65, 'line-width': 0.8 }
      },
      {
        id: 'water-areas', type: 'fill', source: 'water',
        paint: { 'fill-color': dark ? '#132c4a' : '#a8d5f7' }
      },
      {
        id: 'shoreline', type: 'line', source: 'water',
        paint: { 'line-color': dark ? '#365472' : '#79b6de', 'line-width': 1.1 }
      },
      ...roadLayers,
      {
        id: 'bridge-decks', type: 'fill', source: 'surfaces',
        filter: ['==', ['get', 'kind'], 'bridge'],
        paint: {
          'fill-color': dark ? '#55617a' : '#e9decc',
          'fill-outline-color': dark ? '#8491a7' : '#b7a68e'
        }
      },
      {
        id: 'bridge-centerlines', type: 'line', source: 'roads',
        filter: ['==', ['get', 'bridge'], true],
        paint: { 'line-color': dark ? '#68758d' : '#f7efe2', 'line-width': 1.15 }
      },
      {
        id: 'building-shadow', type: 'line', source: 'buildings',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#0c111d' : '#665b4e',
          'line-opacity': dark ? 0.4 : 0.19,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 18, 7],
          'line-translate': [2, 3],
          'line-blur': 3
        }
      },
      {
        id: 'building-contact-shadow', type: 'fill', source: 'buildings',
        paint: {
          'fill-color': dark ? '#0e1523' : '#807567',
          'fill-opacity': dark ? 0.35 : 0.16,
          'fill-translate': [1, 2]
        }
      },
      {
        id: 'building-glow', type: 'line', source: 'buildings',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': highlight, 'line-width': 11, 'line-blur': 6,
          'line-opacity': ['case', selected, 0.92, 0]
        }
      },
      {
        id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings',
        paint: {
          'fill-extrusion-color': buildingColor,
          'fill-extrusion-height': elevated('height'),
          'fill-extrusion-vertical-gradient': true
        }
      },
      {
        id: 'building-roofs', type: 'fill-extrusion', source: 'roofs',
        paint: {
          'fill-extrusion-color': ['case', selected, dark ? '#c2b8ff' : '#b4a9ff', roofColor],
          'fill-extrusion-base': elevated('base'),
          'fill-extrusion-height': elevated('height'),
          'fill-extrusion-vertical-gradient': true
        }
      }
    ]
  }
}

type CampusMarker = { marker: MapLibreMarker; building: CampusBuilding }

function layoutLabels(map: MapLibreMap, labels: CampusMarker[], alwaysVisible: boolean) {
  const detail = map.getZoom() >= DETAIL_ZOOM
  const bounds = map.getContainer().getBoundingClientRect()
  if (bounds.width < 10 || bounds.height < 10) return
  const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [
    { left: bounds.right - 66, right: bounds.right, top: bounds.bottom - 110, bottom: bounds.bottom },
    { left: bounds.left, right: bounds.left + 125, top: bounds.top, bottom: bounds.top + 42 }
  ]
  for (const { marker, building } of labels) {
    const element = marker.getElement()
    const active = element.classList.contains('is-selected')
    let visible = active || alwaysVisible || detail || KEY_LANDMARK_NAMES.has(building.name)
    if (visible) {
      element.style.display = 'inline-flex'
      const { left, top, right, bottom } = element.getBoundingClientRect()
      const rect = { left: left - 6, top: top - 5, right: right + 6, bottom: bottom + 5 }
      visible = active || (
        rect.left > bounds.left + 2 && rect.right < bounds.right - 2 && rect.top > bounds.top + 2 && rect.bottom < bounds.bottom - 2 &&
        !occupied.some((other) => rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)
      )
      if (visible) occupied.push(rect)
    }
    element.dataset.visible = String(visible)
    element.style.display = visible ? 'inline-flex' : 'none'
  }
}


export function CampusMap(props: {
  todaySessions: Sess[]
  chargerFree: number | null
  chargerTotal: number | null
  refreshing: boolean
  focusRoom?: string | null
  onConsumeFocus?: () => void
  onRefresh: () => void
  onOpenSchedule: () => void
  onOpenCharger: () => void
  onOpenExternal: (url: string) => void
  onAi?: () => void
}) {
  const [campus, setCampus] = useState<CampusId>('kaiyuan')
  const [is3D, setIs3D] = useState(true)
  const [category, setCategory] = useState<'all' | BuildingCategory>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<CampusBuilding | null>(null)
  const [focusHint, setFocusHint] = useState('')
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<CampusMarker[]>([])
  const selectedIdRef = useRef<string | null>(null)
  const prevSelectedIdRef = useRef<string | null>(null)
  selectedIdRef.current = selected?.id ?? null

  const applySelectionState = (map: MapLibreMap, prevId: string | null, nextId: string | null) => {
    for (const source of ['buildings', 'roofs'] as const) {
      if (!map.getSource(source)) continue
      if (prevId) {
        try { map.setFeatureState({ source, id: prevId }, { selected: false }) } catch {}
      }
      if (nextId) {
        try { map.setFeatureState({ source, id: nextId }, { selected: true }) } catch {}
      }
    }
  }

  // 监听全局浅/深色主题变化，实时重绘离线 3D 配色
  useEffect(() => {
    const obs = new MutationObserver(() => {
      setDark(document.documentElement.dataset.theme === 'dark')
    })
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  // 处理从课表/课程详情弹窗跳转过来的教室定位
  useEffect(() => {
    if (!props.focusRoom) return
    setCampus('kaiyuan')
    const matched = matchRoomToBuilding(props.focusRoom)
    if (matched) {
      setSelected(matched)
      setFocusHint(`已定位教室：${props.focusRoom}`)
    } else {
      setFocusHint(`未在离线建筑库精确匹配「${props.focusRoom}」，可点下方高德搜索`)
    }
    props.onConsumeFocus?.()
  }, [props.focusRoom, props.onConsumeFocus])

  const filteredBuildings = useMemo(() => {
    const q = query.trim().toLowerCase()
    return NAMED_BUILDINGS.filter((b) => {
      if (category !== 'all' && b.category !== category) return false
      if (q && !b.name.toLowerCase().includes(q) && !BUILDING_CATEGORY_LABEL[b.category].includes(q)) return false
      return true
    })
  }, [category, query])

  // 初始化纯离线 MapLibre GL 3D 地图（动态按需加载）
  useEffect(() => {
    if (campus !== 'kaiyuan' || !containerRef.current) return
    let disposed = false

    ;(async () => {
      try {
        const maplibregl = await import('maplibre-gl')
        maplibregl.setWorkerUrl(maplibreWorkerUrl)
        if (disposed || !containerRef.current) return
        const map = new maplibregl.Map({
          container: containerRef.current,
          style: buildOfflineStyle(dark),
          center: KAIYUAN_CAMPUS.center as [number, number],
          zoom: 15.5,
          minZoom: 14.2,
          maxZoom: 18.8,
          pitch: OVERVIEW.pitch,
          bearing: OVERVIEW.bearing,
          maxBounds: [
            [KAIYUAN_CAMPUS.bounds[0][0] - 0.004, KAIYUAN_CAMPUS.bounds[0][1] - 0.004],
            [KAIYUAN_CAMPUS.bounds[1][0] + 0.004, KAIYUAN_CAMPUS.bounds[1][1] + 0.004]
          ],
          attributionControl: false
        })

        map.on('load', () => {
          if (disposed) return
          map.jumpTo(overviewCamera(map, true))
          if (selectedIdRef.current) {
            applySelectionState(map, null, selectedIdRef.current)
            prevSelectedIdRef.current = selectedIdRef.current
          }
          setMapReady(true)
          setMapError('')
        })

        const onBuildingClick = (e: any) => {
          const feat = e.features?.[0]
          const id = String(feat?.properties?.id || '')
          if (!id) return
          const found = BUILDINGS_BY_ID.get(id)
          if (found && found.name && !found.context) {
            haptic('light')
            setSelected(found)
            setFocusHint('')
          }
        }
        for (const layerId of BUILDING_LAYERS) {
          map.on('click', layerId, onBuildingClick)
          map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer' })
          map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = '' })
        }

        mapRef.current = map
      } catch (err) {
        if (!disposed) {
          setMapError('当前设备 WebView 暂不支持 WebGL 3D 渲染，下方楼栋列表仍可正常检索与导航。')
          console.error('[CampusMap] init failed', err)
        }
      }
    })()

    return () => {
      disposed = true
      markersRef.current.forEach(({ marker }) => marker.remove())
      markersRef.current = []
      prevSelectedIdRef.current = null
      mapRef.current?.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [campus])

  // 主题变化时更新离线 Apple Maps 样式，并恢复当前选中状态
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.setStyle(buildOfflineStyle(dark))
    const reapply = () => {
      if (selectedIdRef.current) {
        applySelectionState(map, null, selectedIdRef.current)
        prevSelectedIdRef.current = selectedIdRef.current
      }
    }
    map.once('styledata', reapply)
    return () => { map.off('styledata', reapply) }
  }, [dark, mapReady])

  // 选中楼栋变化时：通过 feature-state 丝滑切换 3D 抬升与光晕并平滑飞到目标楼栋
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const nextId = selected?.id ?? null
    applySelectionState(map, prevSelectedIdRef.current, nextId)
    prevSelectedIdRef.current = nextId
    if (selected) {
      map.flyTo({
        center: selected.center,
        zoom: Math.max(map.getZoom(), 16.9),
        pitch: is3D ? 56 : 0,
        duration: 750
      })
    }
  }, [selected, mapReady, is3D])

  // 渲染 Apple Maps 风格毛玻璃地标徽章（带分类色点 + 缩放分级防重叠排版）
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    let cancelled = false
    const alwaysVisible = category !== 'all' || Boolean(query.trim())
    const syncLayout = () => {
      if (!cancelled && mapRef.current === map) {
        layoutLabels(map, markersRef.current, alwaysVisible)
      }
    }
    ;(async () => {
      const maplibregl = await import('maplibre-gl')
      if (cancelled || mapRef.current !== map) return
      markersRef.current.forEach(({ marker }) => marker.remove())
      markersRef.current = []

      const priorityOf = (b: CampusBuilding) => {
        if (selected?.id === b.id) return 1000
        const idx = KEY_LANDMARK_ORDER.indexOf(b.name)
        return idx >= 0 ? 500 - idx : 0
      }
      const ordered = [...filteredBuildings].sort((a, b) => priorityOf(b) - priorityOf(a))
      if (selected && !ordered.some((b) => b.id === selected.id)) ordered.unshift(selected)

      for (const b of ordered) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = `cm-map-label${selected?.id === b.id ? ' is-selected' : ''}`
        el.dataset.cat = b.category
        el.dataset.visible = 'true'
        const dot = document.createElement('i')
        dot.className = 'cm-label-dot'
        dot.setAttribute('aria-hidden', 'true')
        const txt = document.createElement('span')
        txt.textContent = b.name
        el.append(dot, txt)
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          haptic('light')
          setSelected(b)
          setFocusHint('')
        })
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(b.center)
          .addTo(map)
        markersRef.current.push({ marker, building: b })
      }
      requestAnimationFrame(() => requestAnimationFrame(syncLayout))
    })()
    map.on('move', syncLayout)
    map.on('zoom', syncLayout)
    map.on('idle', syncLayout)
    return () => {
      cancelled = true
      map.off('move', syncLayout)
      map.off('zoom', syncLayout)
      map.off('idle', syncLayout)
    }
  }, [filteredBuildings, selected, category, query, mapReady])

  const toggle3D = () => {
    haptic('light')
    const next = !is3D
    setIs3D(next)
    mapRef.current?.easeTo({ pitch: next ? OVERVIEW.pitch : 0, bearing: next ? OVERVIEW.bearing : 0, duration: 480 })
  }

  const resetCamera = () => {
    haptic('light')
    setSelected(null)
    setFocusHint('')
    const map = mapRef.current
    if (!map) return
    map.flyTo({ ...overviewCamera(map, is3D), duration: 650 })
  }

  const focusTodaySession = (s: Sess) => {
    haptic('light')
    const matched = matchRoomToBuilding(s.room || s.name)
    if (matched) {
      setCampus('kaiyuan')
      setSelected(matched)
      setFocusHint(`今日课程：${s.name} · ${s.room || '教室待定'}`)
      containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } else {
      props.onOpenExternal(buildExternalNavUrl(s.room || s.name))
    }
  }

  const selectedTodayClasses = useMemo(() => {
    if (!selected) return []
    return props.todaySessions.filter((s) => matchRoomToBuilding(s.room || s.name)?.id === selected.id)
  }, [selected, props.todaySessions])

  return (
    <div className="campus-map-page">
      <PageHeader
        title="地图"
        sub={`${CAMPUSES.find((c) => c.id === campus)?.name || '开元校区'} · 纯离线 3D 校园地图`}
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
        onAi={props.onAi}
      />

      <div className="cm-campus-tabs" role="tablist" aria-label="选择校区">
        {CAMPUSES.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={campus === item.id}
            className={`cm-campus-tab${campus === item.id ? ' active' : ''}`}
            onClick={() => {
              haptic('light')
              setCampus(item.id)
              if (item.id !== 'kaiyuan') setSelected(null)
            }}
          >
            <span>{item.name}</span>
            {!item.ready && <small>规划</small>}
          </button>
        ))}
      </div>

      {campus === 'kaiyuan' ? (
        <>
          <div className="cm-map-shell card">
            <div ref={containerRef} className="cm-map-canvas" />
            {!mapReady && !mapError && (
              <div className="cm-map-loading">正在渲染开元校区 3D 离线地图…</div>
            )}
            {mapError && <div className="cm-map-loading">{mapError}</div>}
            <div className="cm-map-overlay-top">
              <span className="cm-offline-chip">纯离线 · 0 流量</span>
            </div>
            <div className="cm-map-controls">
              <button type="button" className="cm-ctrl-btn" onClick={toggle3D} aria-label="切换 2D/3D 视角">
                {is3D ? '3D' : '2D'}
              </button>
              <button type="button" className="cm-ctrl-btn" onClick={resetCamera} aria-label="重置视角">
                <Icon name="pin" />
              </button>
            </div>
          </div>

          {selected && (
            <section className="card cm-selected-card" aria-label="已选楼栋详情">
              <div className="cm-selected-head">
                <div>
                  <span className="pill">{BUILDING_CATEGORY_LABEL[selected.category]}</span>
                  <h3>{selected.name}</h3>
                  {focusHint && <small className="cm-focus-hint">{focusHint}</small>}
                </div>
                <button type="button" className="iconbtn" aria-label="关闭选中" onClick={() => { setSelected(null); setFocusHint('') }}>
                  <Icon name="close" />
                </button>
              </div>
              {selectedTodayClasses.length > 0 && (
                <div className="cm-selected-classes">
                  {selectedTodayClasses.map((s) => (
                    <span key={s.id} className="cm-class-chip">
                      第 {s.start}{s.end > s.start ? `–${s.end}` : ''} 节 · {s.name}（{s.room}）
                    </span>
                  ))}
                </div>
              )}
              <div className="cm-hero-actions">
                <button
                  type="button"
                  className="softbtn"
                  onClick={() => props.onOpenExternal(buildExternalNavUrl(selected.name, selected.center))}
                >
                  <Icon name="external" /> 高德地图导航
                </button>
                <button type="button" className="softbtn" onClick={props.onOpenCharger}>
                  <Icon name="bolt" />
                  {props.chargerFree != null && props.chargerTotal != null
                    ? `充电桩 ${props.chargerFree}/${props.chargerTotal}`
                    : '查看充电桩'}
                </button>
              </div>
            </section>
          )}

          <div className="cm-search-bar">
            <Icon name="search" />
            <input
              type="search"
              placeholder="搜索楼栋（如 博园、工科3、嘉园餐厅、体育馆）"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" className="cm-search-clear" aria-label="清空搜索" onClick={() => setQuery('')}>
                <Icon name="close" />
              </button>
            )}
          </div>

          <div className="cm-campus-tabs" role="group" aria-label="楼栋分类筛选">
            {CATEGORY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`cm-campus-tab${category === f.id ? ' active' : ''}`}
                onClick={() => {
                  haptic('light')
                  setCategory(f.id)
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <SectionHead title="今日上课楼栋" link="完整课表" onLink={props.onOpenSchedule} />
          {props.todaySessions.length > 0 ? (
            <div className="card cm-list">
              {props.todaySessions.map((s) => {
                const [start] = periodTime(s.start)
                const [, end] = periodTime(s.end)
                const matched = matchRoomToBuilding(s.room || s.name)
                return (
                  <button key={s.id} className="cm-row" onClick={() => focusTodaySession(s)}>
                    <span className="cm-row-dot" data-cat={s.cat} aria-hidden="true" />
                    <span className="cm-row-main">
                      <b>{s.name}</b>
                      <small>
                        第 {s.start}{s.end > s.start ? `–${s.end}` : ''} 节（{start}–{end}）· {s.room || '教室待定'}
                      </small>
                    </span>
                    <span className="cm-row-go">
                      {matched ? matched.name : '外部定位'} <Icon name="arrow" />
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="card cm-empty">
              <Icon name="pin" />
              <span>今天没有排课，可直接拖拽上方 3D 校园地图或点选楼栋查看。</span>
            </div>
          )}

          <SectionHead title={`开元校区楼栋目录（${filteredBuildings.length}）`} />
          <div className="cm-landmarks">
            {filteredBuildings.slice(0, query.trim() || category !== 'all' ? 60 : 12).map((b) => (
              <button
                key={b.id}
                className={`card cm-landmark${selected?.id === b.id ? ' is-selected' : ''}`}
                onClick={() => {
                  haptic('light')
                  setSelected(b)
                  setFocusHint('')
                  containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
              >
                <span className="pill">{BUILDING_CATEGORY_LABEL[b.category]}</span>
                <b>{b.name}</b>
                <small>点击在 3D 地图中高亮定位</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <section className="card cm-hero">
          <div className="cm-hero-badge">
            <Icon name="map" />
            <span>校区数据扩展预留</span>
          </div>
          <h2>{CAMPUSES.find((c) => c.id === campus)?.name} 3D 地图规划中</h2>
          <p>当前首批已完成开元校区全量离线 3D 建筑建模，西苑与景华校区将在后续版本按同一离线 GeoJSON 协议接入。</p>
          <div className="cm-hero-actions">
            <button
              className="softbtn"
              onClick={() => props.onOpenExternal(buildExternalNavUrl(CAMPUSES.find((c) => c.id === campus)?.name || ''))}
            >
              <Icon name="external" /> 先用高德地图查看
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
