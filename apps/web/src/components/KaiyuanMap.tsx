import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap, Marker as MapLibreMarker, ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  KAIYUAN_BUILDINGS,
  KAIYUAN_CAMPUS,
  KAIYUAN_POIS,
  getBuildingGuideTip,
  type CampusBuilding
} from '../campus-map'

export type MapViewMode = '2.5d' | '3d' | '2d'

export const MAP_VIEW_CAMERA: Record<MapViewMode, { pitch: number; bearing: number; label: string }> = {
  '2.5d': { pitch: 26, bearing: 0, label: '2.5D' },
  '3d': { pitch: 50, bearing: -16, label: '3D' },
  '2d': { pitch: 0, bearing: 0, label: '2D' }
}

export const KEY_LANDMARK_ORDER = [
  '图书馆', '公教1教学楼', '公教3教学楼', '公教5教学楼', '博园',
  '工科2号楼', '工科1号楼', '工科6号楼', '体育馆', '开元会议中心',
  '文科1号楼', '致远楼', '农医教学楼', '工程试验中心',
  '菁园餐厅', '嘉园餐厅', '乾元餐厅', '校医院',
  '开元校区北门', '开元校区小北门', '开元校区西门'
]
const KEY_LANDMARK_NAMES = new Set(KEY_LANDMARK_ORDER)

const DETAIL_ZOOM = 16.2
const BUILDING_LAYERS = ['buildings-3d', 'building-roofs']
const BUILDINGS_BY_ID = new Map(KAIYUAN_BUILDINGS.map((b) => [b.id, b]))

function overviewCamera(map: MapLibreMap, mode: MapViewMode, bottomPaddingPx: number) {
  const { pitch, bearing } = MAP_VIEW_CAMERA[mode]
  const h = map.getContainer().clientHeight || 720
  const safePadBottom = Math.min(Math.max(0, bottomPaddingPx), Math.floor(h * 0.62))
  const fit = map.cameraForBounds(KAIYUAN_CAMPUS.bounds, {
    bearing,
    padding: { top: 56, bottom: safePadBottom + 36, left: 14, right: 14 },
    maxZoom: 15.9
  })
  return {
    center: fit?.center ?? KAIYUAN_CAMPUS.center,
    zoom: (fit?.zoom ?? 15.2) + (mode !== '2d' ? 0.12 : 0),
    pitch,
    bearing,
    padding: { top: 44, bottom: safePadBottom + 24, left: 0, right: 0 }
  }
}

function buildOfflineStyle(dark: boolean): StyleSpecification {
  const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
  const contextFill = dark ? '#242b3b' : '#e5e7ec'
  const dormFill = dark ? '#2f374a' : '#efede8'
  const selectedWall = dark ? '#7e76f7' : '#635be2'
  const selectedRoof = dark ? '#a6a0ff' : '#8a83f5'

  const roofColor: ExpressionSpecification = [
    'match', ['get', 'category'],
    'teaching', dark ? '#3c4c70' : '#cad6f6',
    'lab', dark ? '#493d68' : '#dcd1f2',
    'library', dark ? '#2d5578' : '#bce0fa',
    'dining', dark ? '#5c4b39' : '#f4d9b5',
    'sports', dark ? '#2c544b' : '#c4e6d8',
    'bath', dark ? '#2b525c' : '#bfe8ec',
    dark ? '#384158' : '#e6e4de'
  ]
  const buildingColor: ExpressionSpecification = [
    'case', selected, selectedWall,
    ['boolean', ['get', 'context'], false], contextFill,
    ['match', ['get', 'category'],
      'teaching', dark ? '#33415e' : '#dce4fa',
      'lab', dark ? '#3e3558' : '#e7dff6',
      'library', dark ? '#294763' : '#cfe7fa',
      'dining', dark ? '#4d4033' : '#fae6cb',
      'sports', dark ? '#274842' : '#d2ede1',
      'bath', dark ? '#27464f' : '#d2f0f2',
      'dorm', dormFill,
      contextFill]
  ]

  const roadLayers: LayerSpecification[] = []
  const roadWidths = [
    { kind: 'path', wide: 1.0, near: 2.6, color: dark ? '#2d3444' : '#f8f9fb' },
    { kind: 'campus', wide: 2.2, near: 7.0, color: dark ? '#364054' : '#ffffff' },
    { kind: 'major', wide: 4.2, near: 13.0, color: dark ? '#455269' : '#ffffff' }
  ]
  for (const { kind, wide, near, color } of roadWidths) {
    for (const casing of [true, false]) {
      const edge = casing ? 1.0 : 0
      roadLayers.push({
        id: casing ? 'roads-' + kind + '-casing' : 'roads-' + kind,
        type: 'line', source: 'roads',
        filter: ['==', ['get', 'kind'], kind],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': casing ? (dark ? '#1c2230' : '#d5dce6') : color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, wide + edge, 18, near + edge * 2]
        }
      })
    }
  }

  return {
    version: 8,
    light: { anchor: 'viewport', color: dark ? '#dce5ff' : '#fffaf0', intensity: dark ? 0.42 : 0.5, position: [1.2, 200, 38] },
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
      { id: 'bg', type: 'background', paint: { 'background-color': dark ? '#10131b' : '#f2f4f8' } },
      { id: 'campus-ground', type: 'fill', source: 'campus', paint: { 'fill-color': dark ? '#181e2c' : '#edf1f5' } },
      { id: 'campus-outline', type: 'line', source: 'campus', paint: { 'line-color': dark ? '#384660' : '#c6d0df', 'line-width': 1.3 } },
      {
        id: 'paved-areas', type: 'fill', source: 'surfaces',
        filter: ['!=', ['get', 'kind'], 'bridge'],
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'parking', dark ? '#252c3c' : '#e4e8ee',
            'residential', dark ? '#1e2534' : '#eaedf2',
            dark ? '#2b3144' : '#e9e6df'],
          'fill-outline-color': dark ? '#353d52' : '#d8dde6'
        }
      },
      {
        id: 'green-areas', type: 'fill', source: 'green',
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'track', dark ? '#4d3340' : '#e2aba0',
            'pitch', dark ? '#244c42' : '#b2dec4',
            'stadium', dark ? '#254246' : '#c8e6d5',
            'bleachers', dark ? '#34404e' : '#e2e5ea',
            'island', dark ? '#24453c' : '#c2e3ba',
            dark ? '#203834' : '#d2ebd6']
        }
      },
      {
        id: 'sport-outline', type: 'line', source: 'green',
        filter: ['in', ['get', 'kind'], ['literal', ['track', 'pitch', 'stadium']]],
        paint: { 'line-color': dark ? '#7c9689' : '#ffffff', 'line-opacity': 0.72, 'line-width': 0.9 }
      },
      { id: 'water-areas', type: 'fill', source: 'water', paint: { 'fill-color': dark ? '#133052' : '#9bd1f7' } },
      { id: 'shoreline', type: 'line', source: 'water', paint: { 'line-color': dark ? '#305780' : '#74b7e6', 'line-width': 1.1 } },
      ...roadLayers,
      {
        id: 'bridge-decks', type: 'fill', source: 'surfaces',
        filter: ['==', ['get', 'kind'], 'bridge'],
        paint: { 'fill-color': dark ? '#4f5d78' : '#ece4d5', 'fill-outline-color': dark ? '#7e8da8' : '#b9ac96' }
      },
      {
        id: 'building-contact-shadow', type: 'fill', source: 'buildings',
        paint: { 'fill-color': dark ? '#080c14' : '#6b7285', 'fill-opacity': dark ? 0.28 : 0.11, 'fill-translate': [1.5, 2] }
      },
      {
        id: 'building-selected-halo', type: 'line', source: 'buildings',
        filter: ['==', ['get', 'id'], '__none__'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': dark ? '#9a92ff' : '#5548d9',
          'line-width': 4.5,
          'line-opacity': 0.35
        }
      },
      {
        id: 'building-selected-outline', type: 'line', source: 'buildings',
        filter: ['==', ['get', 'id'], '__none__'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': dark ? '#d2ceff' : '#ffffff',
          'line-width': 1.8,
          'line-opacity': 0.95
        }
      },
      {
        id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings',
        paint: {
          'fill-extrusion-color': buildingColor,
          'fill-extrusion-height': ['number', ['get', 'height']],
          'fill-extrusion-vertical-gradient': true
        }
      },
      {
        id: 'building-roofs', type: 'fill-extrusion', source: 'roofs',
        paint: {
          'fill-extrusion-color': ['case', selected, selectedRoof, roofColor],
          'fill-extrusion-base': ['number', ['get', 'base']],
          'fill-extrusion-height': ['number', ['get', 'height']],
          'fill-extrusion-vertical-gradient': true
        }
      }
    ]
  }
}

type CampusMarker = {
  marker: MapLibreMarker
  building: CampusBuilding
  width: number
  height: number
  visible: boolean
}

function estimateLabelWidth(name: string, badge?: string): number {
  let px = 22
  for (const ch of name) px += ch.charCodeAt(0) > 127 ? 11 : 6.5
  if (badge) {
    px += 12
    for (const ch of badge) px += ch.charCodeAt(0) > 127 ? 9.5 : 6
  }
  return Math.ceil(px)
}

function layoutLabels(map: MapLibreMap, labels: CampusMarker[], alwaysVisible: boolean, bottomSafePx: number) {
  const detail = map.getZoom() >= DETAIL_ZOOM
  const container = map.getContainer()
  const w = container.clientWidth
  const h = container.clientHeight
  if (w < 10 || h < 10) return
  const visibleBottom = Math.max(120, h - bottomSafePx - 12)

  const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [
    { left: w - 62, right: w, top: 0, bottom: 168 },
    { left: 0, right: 210, top: 0, bottom: 64 }
  ]

  for (const item of labels) {
    const { building, marker } = item
    const element = marker.getElement()
    const active = element.classList.contains('is-selected')
    let show = active || alwaysVisible || detail || KEY_LANDMARK_NAMES.has(building.name)
    if (show) {
      const pt = map.project(building.center)
      const halfW = item.width * 0.5 + 4
      const halfH = item.height * 0.5 + 3
      const rect = { left: pt.x - halfW, right: pt.x + halfW, top: pt.y - halfH, bottom: pt.y + halfH }
      const inView = rect.left > 4 && rect.right < w - 4 && rect.top > 4 && rect.bottom < visibleBottom
      if (!active) {
        show = inView && !occupied.some((o) => rect.left < o.right && rect.right > o.left && rect.top < o.bottom && rect.bottom > o.top)
      }
      if (show) occupied.push(rect)
    }
    if (item.visible !== show) {
      item.visible = show
      element.style.display = show ? 'inline-flex' : 'none'
    }
  }
}

function createFocusPinElement(): HTMLDivElement {
  const wrap = document.createElement('div')
  wrap.className = 'km-focus-pin'
  wrap.setAttribute('aria-hidden', 'true')
  wrap.innerHTML =
    '<span class="km-focus-pulse"></span>' +
    '<svg class="km-focus-drop" viewBox="0 0 32 40" width="30" height="38">' +
    '<path d="M16 1C8.3 1 2 7.3 2 15c0 9.6 12.1 22.1 13.1 23.1.5.5 1.3.5 1.8 0C17.9 37.1 30 24.6 30 15 30 7.3 23.7 1 16 1z" fill="#5548d9" stroke="#ffffff" stroke-width="2.2"/>' +
    '<circle cx="16" cy="14.5" r="5" fill="#ffffff"/>' +
    '</svg>'
  return wrap
}

function createUserLocationElement(): HTMLDivElement {
  const wrap = document.createElement('div')
  wrap.className = 'km-user-dot'
  wrap.setAttribute('aria-label', '我的当前位置')
  wrap.innerHTML = '<span class="km-user-pulse"></span><span class="km-user-core"></span>'
  return wrap
}

export function KaiyuanMap(props: {
  places: CampusBuilding[]
  selected: CampusBuilding | null
  userLocation?: [number, number] | null
  locateSeq?: number
  alwaysShowLabels: boolean
  showBadges: boolean
  viewMode: MapViewMode
  resetSeq: number
  bottomPaddingPx: number
  paused?: boolean
  onSelect: (building: CampusBuilding) => void
  onTapEmpty?: () => void
}) {
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const maplibreModuleRef = useRef<typeof import('maplibre-gl') | null>(null)
  const markersRef = useRef<CampusMarker[]>([])
  const focusPinRef = useRef<MapLibreMarker | null>(null)
  const userDotRef = useRef<MapLibreMarker | null>(null)
  const selectedIdRef = useRef<string | null>(null)
  const prevSelectedIdRef = useRef<string | null>(null)
  const bottomPadRef = useRef(props.bottomPaddingPx)
  const pausedRef = useRef(!!props.paused)
  const onSelectRef = useRef(props.onSelect)
  const onTapEmptyRef = useRef(props.onTapEmpty)

  selectedIdRef.current = props.selected?.id ?? null
  bottomPadRef.current = props.bottomPaddingPx
  pausedRef.current = !!props.paused
  onSelectRef.current = props.onSelect
  onTapEmptyRef.current = props.onTapEmpty

  const applySelectionState = (map: MapLibreMap, prevId: string | null, nextId: string | null) => {
    for (const source of ['buildings', 'roofs'] as const) {
      if (!map.getSource(source)) continue
      if (prevId && BUILDINGS_BY_ID.has(prevId)) {
        try { map.setFeatureState({ source, id: prevId }, { selected: false }) } catch {}
      }
      if (nextId && BUILDINGS_BY_ID.has(nextId)) {
        try { map.setFeatureState({ source, id: nextId }, { selected: true }) } catch {}
      }
    }
    const outlineFilter: any = ['==', ['get', 'id'], nextId && BUILDINGS_BY_ID.has(nextId) ? nextId : '__none__']
    if (map.getLayer('building-selected-halo')) map.setFilter('building-selected-halo', outlineFilter)
    if (map.getLayer('building-selected-outline')) map.setFilter('building-selected-outline', outlineFilter)
  }

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setDark(document.documentElement.dataset.theme === 'dark')
    })
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  // 初始化 MapLibre GL 离线地图
  useEffect(() => {
    if (!containerRef.current) return
    let disposed = false

    ;(async () => {
      try {
        const maplibregl = await import('maplibre-gl')
        maplibregl.setWorkerUrl(maplibreWorkerUrl)
        maplibreModuleRef.current = maplibregl
        if (disposed || !containerRef.current) return

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: buildOfflineStyle(dark),
          center: KAIYUAN_CAMPUS.center as [number, number],
          zoom: 15.4,
          minZoom: 14.2,
          maxZoom: 18.8,
          pitch: MAP_VIEW_CAMERA[props.viewMode].pitch,
          bearing: MAP_VIEW_CAMERA[props.viewMode].bearing,
          maxBounds: [
            [KAIYUAN_CAMPUS.bounds[0][0] - 0.004, KAIYUAN_CAMPUS.bounds[0][1] - 0.004],
            [KAIYUAN_CAMPUS.bounds[1][0] + 0.004, KAIYUAN_CAMPUS.bounds[1][1] + 0.004]
          ],
          // 限制高分屏像素比上限至 2x 并关闭 MSAA / 瓦片淡入，显著降低中低端机 GPU 填充率卡顿与显存缓存占用
          pixelRatio: Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2),
          fadeDuration: 0,
          maxTileCacheSize: 8,
          canvasContextAttributes: { antialias: false, powerPreference: 'high-performance' },
          attributionControl: false
        })

        map.on('load', () => {
          if (disposed) return
          map.jumpTo(overviewCamera(map, props.viewMode, bottomPadRef.current))
          if (selectedIdRef.current) {
            applySelectionState(map, null, selectedIdRef.current)
            prevSelectedIdRef.current = selectedIdRef.current
          }
          setMapReady(true)
          setMapError('')
        })

        let hitBuilding = false
        const onBuildingClick = (e: any) => {
          const feat = e.features?.[0]
          const id = String(feat?.properties?.id || '')
          if (!id) return
          const found = BUILDINGS_BY_ID.get(id)
          if (found && found.name && !found.context) {
            hitBuilding = true
            const poiMatch = KAIYUAN_POIS.find((p) => p.name === found.name)
            const tip = poiMatch?.desc || getBuildingGuideTip(found.name)
            onSelectRef.current(
              tip || poiMatch?.badge
                ? { ...found, desc: tip, badge: poiMatch?.badge }
                : found
            )
          }
        }
        for (const layerId of BUILDING_LAYERS) {
          map.on('click', layerId, onBuildingClick)
          map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer' })
          map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = '' })
        }
        map.on('click', () => {
          if (hitBuilding) {
            hitBuilding = false
            return
          }
          onTapEmptyRef.current?.()
        })

        mapRef.current = map
      } catch (err) {
        if (!disposed) {
          setMapError('当前设备 WebView 暂不支持 WebGL 地图渲染')
          console.error('[KaiyuanMap] init failed', err)
        }
      }
    })()

    return () => {
      disposed = true
      focusPinRef.current?.remove()
      focusPinRef.current = null
      userDotRef.current?.remove()
      userDotRef.current = null
      markersRef.current.forEach(({ marker }) => marker.remove())
      markersRef.current = []
      prevSelectedIdRef.current = null
      mapRef.current?.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [])

  // 深/浅色切换重绘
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

  // 视角切换（2.5D / 3D / 2D）
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const { pitch, bearing } = MAP_VIEW_CAMERA[props.viewMode]
    map.easeTo({ pitch, bearing, duration: 400 })
  }, [props.viewMode, mapReady])

  // 重置视角（显式坐标 + 缩放，确保 100% 稳定飞回开元校区总览）
  useEffect(() => {
    if (!props.resetSeq) return
    const map = mapRef.current
    if (!map || !mapReady) return
    const cam = overviewCamera(map, props.viewMode, bottomPadRef.current)
    map.flyTo({
      center: KAIYUAN_CAMPUS.center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      padding: cam.padding,
      duration: 520
    })
  }, [props.resetSeq, mapReady])

  // 实时 GPS 蓝色「我的位置」圆点与飞向动画
  useEffect(() => {
    const map = mapRef.current
    const maplibregl = maplibreModuleRef.current
    if (!map || !mapReady || !maplibregl) return

    if (!props.userLocation) {
      userDotRef.current?.remove()
      userDotRef.current = null
      return
    }
    if (!userDotRef.current) {
      userDotRef.current = new maplibregl.Marker({ element: createUserLocationElement(), anchor: 'center' })
        .setLngLat(props.userLocation)
        .addTo(map)
    } else {
      userDotRef.current.setLngLat(props.userLocation)
    }
    if (props.locateSeq) {
      const h = map.getContainer().clientHeight || 720
      const safePadBottom = Math.min(Math.max(0, bottomPadRef.current), Math.floor(h * 0.55))
      map.flyTo({
        center: props.userLocation,
        zoom: Math.max(map.getZoom(), 17.0),
        pitch: props.viewMode === '2d' ? 0 : MAP_VIEW_CAMERA[props.viewMode].pitch,
        padding: { top: 48, bottom: safePadBottom + 20, left: 0, right: 0 },
        duration: 560
      })
    }
  }, [props.userLocation, props.locateSeq, mapReady])

  // 选中建筑/POI：丝绸靛蓝 + 干净轮廓 + 水滴脉冲针 + 自动避让底部抽屉居中
  useEffect(() => {
    const map = mapRef.current
    const maplibregl = maplibreModuleRef.current
    if (!map || !mapReady) return

    const nextId = props.selected?.id ?? null
    applySelectionState(map, prevSelectedIdRef.current, nextId)
    prevSelectedIdRef.current = nextId

    for (const item of markersRef.current) {
      const el = item.marker.getElement()
      const isSel = item.building.id === nextId
      el.classList.toggle('is-selected', isSel)
      if (isSel && !item.visible) {
        item.visible = true
        el.style.display = 'inline-flex'
      }
    }

    focusPinRef.current?.remove()
    focusPinRef.current = null

    if (props.selected && maplibregl) {
      focusPinRef.current = new maplibregl.Marker({ element: createFocusPinElement(), anchor: 'bottom' })
        .setLngLat(props.selected.center)
        .addTo(map)

      const h = map.getContainer().clientHeight || 720
      const safePadBottom = Math.min(Math.max(0, bottomPadRef.current), Math.floor(h * 0.65))
      map.flyTo({
        center: props.selected.center,
        zoom: Math.max(map.getZoom(), 16.8),
        pitch: props.viewMode === '2d' ? 0 : Math.max(MAP_VIEW_CAMERA[props.viewMode].pitch, 32),
        padding: { top: 48, bottom: safePadBottom + 24, left: 0, right: 0 },
        duration: 560
      })
    }
  }, [props.selected, mapReady])

  // 零重排标签层
  useEffect(() => {
    const map = mapRef.current
    const maplibregl = maplibreModuleRef.current
    if (!map || !mapReady || !maplibregl) return

    let cancelled = false
    let rafId = 0
    let throttleTimer = 0
    let lastLayoutAt = 0

    const runLayout = () => {
      rafId = 0
      if (cancelled || mapRef.current !== map || pausedRef.current) return
      lastLayoutAt = performance.now()
      layoutLabels(map, markersRef.current, props.alwaysShowLabels, bottomPadRef.current)
    }

    const scheduleLayout = () => {
      if (cancelled || pausedRef.current) return
      if (rafId) return
      rafId = requestAnimationFrame(runLayout)
    }

    const scheduleThrottledLayout = () => {
      if (cancelled || pausedRef.current) return
      const elapsed = performance.now() - lastLayoutAt
      if (elapsed >= 140) {
        scheduleLayout()
      } else if (!throttleTimer) {
        throttleTimer = window.setTimeout(() => {
          throttleTimer = 0
          scheduleLayout()
        }, 140 - elapsed)
      }
    }

    markersRef.current.forEach(({ marker }) => marker.remove())
    markersRef.current = []

    const priorityOf = (b: CampusBuilding) => {
      if (selectedIdRef.current === b.id) return 1000
      const idx = KEY_LANDMARK_ORDER.indexOf(b.name)
      return idx >= 0 ? 500 - idx : 0
    }
    const ordered = [...props.places].sort((a, b) => priorityOf(b) - priorityOf(a))

    for (const b of ordered) {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = `cm-map-label${selectedIdRef.current === b.id ? ' is-selected' : ''}`
      el.dataset.cat = b.category
      el.style.display = 'none'
      const dot = document.createElement('i')
      dot.className = 'cm-label-dot'
      dot.setAttribute('aria-hidden', 'true')
      const txt = document.createElement('span')
      txt.textContent = b.name
      el.append(dot, txt)
      if (b.badge && (props.showBadges || b.category === 'charger' || b.category === 'express')) {
        const badge = document.createElement('em')
        badge.className = 'cm-label-badge'
        badge.textContent = b.badge
        el.append(badge)
      }
      el.addEventListener('click', (ev) => {
        ev.stopPropagation()
        onSelectRef.current(b)
      })
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(b.center)
        .addTo(map)
      markersRef.current.push({
        marker,
        building: b,
        width: estimateLabelWidth(b.name, props.showBadges ? b.badge : undefined),
        height: 24,
        visible: false
      })
    }
    scheduleLayout()

    map.on('move', scheduleThrottledLayout)
    map.on('zoom', scheduleThrottledLayout)
    map.on('moveend', scheduleLayout)
    map.on('zoomend', scheduleLayout)
    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      if (throttleTimer) window.clearTimeout(throttleTimer)
      map.off('move', scheduleThrottledLayout)
      map.off('zoom', scheduleThrottledLayout)
      map.off('moveend', scheduleLayout)
      map.off('zoomend', scheduleLayout)
    }
  }, [props.places, props.alwaysShowLabels, props.showBadges, mapReady])

  // 抽屉高度切换或恢复可见时同步刷新标签可见边界
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || props.paused) return
    layoutLabels(map, markersRef.current, props.alwaysShowLabels, props.bottomPaddingPx)
  }, [props.bottomPaddingPx, props.alwaysShowLabels, props.paused, mapReady])

  return (
    <div className="km-stage">
      <div ref={containerRef} className="km-canvas" />
      {!mapReady && !mapError && <div className="km-loading">正在加载开元校区离线地图…</div>}
      {mapError && <div className="km-loading">{mapError}</div>}
    </div>
  )
}
