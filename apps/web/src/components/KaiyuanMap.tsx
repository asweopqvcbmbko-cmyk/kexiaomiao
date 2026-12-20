import { useEffect, useRef, useState } from 'react'
import type { Map as MapLibreMap, Marker as MapLibreMarker, ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  CAMPUS_DATA_MAP,
  CAMPUS_SHORT_LABEL,
  KAIYUAN_BUILDINGS,
  XIYUAN_BUILDINGS,
  getCampusPois,
  getBuildingGuideTip,
  type CampusBuilding,
  type MapCampusId
} from '../campus-map'
import { getCampusMapDetails } from '../map-details'

export type MapViewMode = '2.5d' | '3d' | '2d'

export const MAP_VIEW_CAMERA: Record<MapViewMode, { pitch: number; bearing: number; label: string }> = {
  '2.5d': { pitch: 26, bearing: 0, label: '2.5D' },
  '3d': { pitch: 50, bearing: -16, label: '3D' },
  '2d': { pitch: 0, bearing: 0, label: '2D' }
}

export const KEY_LANDMARK_ORDER = [
  // 开元校区核心地标
  '图书馆', '公教1教学楼', '公教3教学楼', '公教5教学楼', '博园',
  '工科2号楼', '工科1号楼', '工科6号楼', '体育馆', '新体育馆', '开元会议中心',
  '文科1号楼', '致远楼', '农医教学楼', '工程试验中心', '龙门实验室',
  '菁园餐厅', '嘉园餐厅', '乾元餐厅', '校医院', '嘉园17号楼', '菁园15号楼',
  '开元校区北门', '开元校区小北门', '开元校区西门',
  // 西苑校区核心地标（北院 + 南院，按平面图简洁命名）
  '3号楼', '2号楼', '1号楼', '10号楼', '9号楼', '4号楼', '5号楼',
  '南苑餐厅', '北苑餐厅', '科大游泳馆', '南九音乐厅', '中国轴承陈列馆',
  '西苑澡堂', '西苑南院北门', '西苑北院南门', '西苑南院南门'
]
const KEY_LANDMARK_NAMES = new Set(KEY_LANDMARK_ORDER)

const DETAIL_ZOOM = 16.2
const BUILDING_LAYERS = ['buildings-hit', 'buildings-3d', 'building-roofs']
const EXTRUDED_BUILDING_LAYERS = ['buildings-3d', 'building-roofs', 'elevated-3d'] as const
const KAIYUAN_3D_LAYER_ID = 'kaiyuan-v12-3d-models'
const XIYUAN_3D_LAYER_ID = 'xiyuan-v1-3d-models'
const BUILDINGS_BY_CAMPUS: Record<MapCampusId, Map<string, CampusBuilding>> = {
  kaiyuan: new Map(KAIYUAN_BUILDINGS.map((b) => [b.id, b])),
  xiyuan: new Map(XIYUAN_BUILDINGS.map((b) => [b.id, b]))
}

function campusMaxBounds(campusId: MapCampusId): [[number, number], [number, number]] {
  const b = CAMPUS_DATA_MAP[campusId].bounds
  return [
    [b[0][0] - 0.004, b[0][1] - 0.004],
    [b[1][0] + 0.004, b[1][1] + 0.004]
  ]
}

function overviewCamera(map: MapLibreMap, campusId: MapCampusId, mode: MapViewMode, bottomPaddingPx: number) {
  const campus = CAMPUS_DATA_MAP[campusId]
  const { pitch, bearing } = MAP_VIEW_CAMERA[mode]
  const h = map.getContainer().clientHeight || 720
  const safePadBottom = Math.min(Math.max(0, bottomPaddingPx), Math.floor(h * 0.62))
  const fit = map.cameraForBounds(campus.bounds, {
    bearing,
    padding: { top: 56, bottom: safePadBottom + 36, left: 14, right: 14 },
    maxZoom: campusId === 'xiyuan' ? 16.3 : 15.9
  })
  return {
    center: fit?.center ?? campus.center,
    zoom: (fit?.zoom ?? (campusId === 'xiyuan' ? 15.7 : 15.2)) + (mode !== '2d' ? 0.12 : 0),
    pitch,
    bearing,
    padding: { top: 44, bottom: safePadBottom + 24, left: 0, right: 0 }
  }
}

function buildOfflineStyle(dark: boolean, campusId: MapCampusId, fine3D = false): StyleSpecification {
  const campus = CAMPUS_DATA_MAP[campusId]
  const details = getCampusMapDetails(campusId, campus)
  const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
  const contextFill = dark ? '#202c3d' : '#e4e8ef'
  const dormFill = dark ? '#2a384d' : '#efede8'
  const selectedWall = dark ? '#7e76f7' : '#635be2'
  const selectedRoof = dark ? '#a6a0ff' : '#8a83f5'
  const useGptPalette = fine3D

  const roofColor: ExpressionSpecification = [
    'match', ['get', 'category'],
    'teaching', dark ? '#3b5073' : '#cad6f6',
    'lab', dark ? '#4a4070' : '#dcd1f2',
    'library', dark ? '#2c5a80' : '#bce0fa',
    'dining', dark ? '#5e4c3a' : '#f4d9b5',
    'sports', dark ? '#2c5a50' : '#c4e6d8',
    'bath', dark ? '#2b5663' : '#bfe8ec',
    dark ? '#34445c' : '#e6e4de'
  ]
  const buildingColor: ExpressionSpecification = [
    'case', selected, selectedWall,
    ['boolean', ['get', 'context'], false], contextFill,
    ['match', ['get', 'category'],
      'teaching', dark ? '#314463' : '#dce4fa',
      'lab', dark ? '#3e365c' : '#e7dff6',
      'library', dark ? '#264969' : '#cfe7fa',
      'dining', dark ? '#4d3f32' : '#fae6cb',
      'sports', dark ? '#244a44' : '#d2ede1',
      'bath', dark ? '#244854' : '#d2f0f2',
      'dorm', dormFill,
      contextFill]
  ]

  const roadLayers: LayerSpecification[] = []
  const roadWidths = useGptPalette
    ? [
        { kind: 'path', wide: 1.1, near: 2.8, color: dark ? '#324852' : '#eceae2' },
        { kind: 'campus', wide: 2.3, near: 7.2, color: dark ? '#384e58' : '#e4e6e1' },
        { kind: 'major', wide: 4.5, near: 14.0, color: dark ? '#3f5662' : '#d2d8d9' }
      ]
    : [
        { kind: 'path', wide: 1.0, near: 2.6, color: dark ? '#213044' : '#f8f9fb' },
        { kind: 'campus', wide: 2.2, near: 7.2, color: dark ? '#26384f' : '#ffffff' },
        { kind: 'major', wide: 4.5, near: 14.0, color: dark ? '#2e435e' : '#ffffff' }
      ]
  for (const { kind, wide, near, color } of roadWidths) {
    for (const casing of [true, false]) {
      const edge = casing ? (useGptPalette ? 0.6 : 1.2) : 0
      roadLayers.push({
        id: casing ? 'roads-' + kind + '-casing' : 'roads-' + kind,
        type: 'line', source: 'roads',
        filter: ['==', ['get', 'kind'], kind],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': casing ? (useGptPalette ? (dark ? '#23363f' : '#c6d1c8') : (dark ? '#0d1520' : '#cfd8e3')) : color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, wide + edge, 18, near + edge * 2]
        }
      })
    }
  }
  // 主干道中央车道分隔虚线（高德同款路网细节）
  roadLayers.push({
    id: 'roads-major-centerline',
    type: 'line',
    source: 'roads',
    filter: ['==', ['get', 'kind'], 'major'],
    minzoom: 15.0,
    layout: { 'line-join': 'round', 'line-cap': 'butt' },
    paint: {
      'line-color': dark ? '#557091' : '#d4dde8',
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.7, 18, 1.3],
      'line-dasharray': [4, 4],
      'line-opacity': dark ? 0.65 : 0.85
    }
  })

  return {
    version: 8,
    light: { anchor: 'viewport', color: dark ? '#dce8ff' : '#fffaf0', intensity: dark ? 0.45 : 0.5, position: [1.2, 200, 38] },
    sources: {
      campus: { type: 'geojson', data: campus.campus },
      green: { type: 'geojson', data: campus.green },
      water: { type: 'geojson', data: campus.water },
      surfaces: { type: 'geojson', data: campus.surfaces },
      roads: { type: 'geojson', data: campus.roads },
      sportsPads: { type: 'geojson', data: details.sportsPads },
      sportsLines: { type: 'geojson', data: details.sportsLines },
      elevated: { type: 'geojson', data: details.elevated },
      buildings: { type: 'geojson', data: campus.buildings, promoteId: 'id' },
      roofs: { type: 'geojson', data: campus.roofs, promoteId: 'id' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': useGptPalette ? (dark ? '#172a32' : '#dbe6de') : (dark ? '#111b28' : '#edf2f7') } },
      { id: 'campus-ground', type: 'fill', source: 'campus', paint: { 'fill-color': useGptPalette ? (dark ? '#243e44' : '#cde0cb') : (dark ? '#192738' : '#f1f5f9') } },
      { id: 'campus-outline', type: 'line', source: 'campus', paint: { 'line-color': useGptPalette ? (dark ? '#34535c' : '#b2c8b4') : (dark ? '#314763' : '#c4d0df'), 'line-width': 1.2 } },
      {
        id: 'paved-areas', type: 'fill', source: 'surfaces',
        filter: ['!=', ['get', 'kind'], 'bridge'],
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'parking', useGptPalette ? (dark ? '#2c414a' : '#dfe2db') : (dark ? '#203044' : '#e4e8ee'),
            'residential', useGptPalette ? (dark ? '#283d44' : '#e2e5de') : (dark ? '#1b2839' : '#eaedf2'),
            useGptPalette ? (dark ? '#31464f' : '#e7e3da') : (dark ? '#223146' : '#e9e6df')],
          'fill-outline-color': useGptPalette ? (dark ? '#3b535e' : '#d5d2c8') : (dark ? '#30435c' : '#d8dde6')
        }
      },
      // 西苑南院操场补全外圈跑道底面（置于绿地与球场下方）
      {
        id: 'sports-track-pads',
        type: 'fill',
        source: 'sportsPads',
        filter: ['==', ['get', 'kind'], 'track-pad'],
        paint: {
          'fill-color': dark ? '#3d2f3a' : '#df9f92'
        }
      },
      {
        id: 'green-areas', type: 'fill', source: 'green',
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'track', dark ? '#3d2f3a' : '#df9f92',
            'pitch', dark ? '#1b474d' : '#9ed8b8',
            'stadium', dark ? '#362e3a' : '#d7e3dc',
            'bleachers', dark ? '#2c3d52' : '#dfe4ec',
            'island', useGptPalette ? (dark ? '#254444' : '#c6dec3') : (dark ? '#16453c' : '#bce0b6'),
            useGptPalette ? (dark ? '#214242' : '#bcd7b8') : (dark ? '#113c34' : '#ccead4')]
        }
      },
      // 独立篮球场 / 网球排球场内场底面（高德同款青蓝底色）
      {
        id: 'sports-court-pads',
        type: 'fill',
        source: 'sportsPads',
        filter: ['==', ['get', 'kind'], 'court-pad'],
        paint: {
          'fill-color': dark ? '#1a4952' : '#76b4d0',
          'fill-opacity': dark ? 0.92 : 0.72
        }
      },
      {
        id: 'sport-outline', type: 'line', source: 'green',
        filter: ['in', ['get', 'kind'], ['literal', ['track', 'pitch', 'stadium']]],
        paint: { 'line-color': dark ? '#4c8f99' : '#ffffff', 'line-opacity': dark ? 0.45 : 0.78, 'line-width': 0.85 }
      },
      // 精细田径环形跑道线（4 道同心跑道）
      {
        id: 'sports-track-lanes',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'track-lane'],
        minzoom: 14.5,
        paint: {
          'line-color': dark ? '#649fa8' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, dark ? 0.32 : 0.48, 17, dark ? 0.68 : 0.82],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.55, 17.5, 1.1]
        }
      },
      // 精细足球场标线（中线 / 中圈 / 大禁区 / 小禁区 / 罚球弧）
      {
        id: 'sports-pitch-lines',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'pitch-line'],
        minzoom: 14.6,
        paint: {
          'line-color': dark ? '#58b8c4' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, dark ? 0.45 : 0.65, 17, dark ? 0.88 : 0.96],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14.6, 0.7, 17.5, 1.35]
        }
      },
      // 精细篮球场 / 网球排球场标线（三分线 / 三秒区 / 中圈 / 球网）
      {
        id: 'sports-court-lines',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'court-line'],
        minzoom: 15.0,
        paint: {
          'line-color': dark ? '#62c4d0' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, dark ? 0.42 : 0.62, 17.5, dark ? 0.9 : 0.96],
          'line-width': ['interpolate', ['linear'], ['zoom'], 15.0, 0.6, 18, 1.2]
        }
      },
      { id: 'water-areas', type: 'fill', source: 'water', paint: { 'fill-color': useGptPalette ? (dark ? '#174969' : '#55aacb') : (dark ? '#113357' : '#96cef7') } },
      { id: 'shoreline', type: 'line', source: 'water', paint: { 'line-color': useGptPalette ? (dark ? '#255f7e' : '#b7d0cb') : (dark ? '#2d5c8a' : '#6db3e6'), 'line-width': 1.0 } },
      ...roadLayers,
      {
        id: 'bridge-decks', type: 'fill', source: 'surfaces',
        filter: ['==', ['get', 'kind'], 'bridge'],
        layout: { visibility: useGptPalette ? 'none' : 'visible' },
        paint: { 'fill-color': dark ? '#3e5370' : '#ece4d5', 'fill-outline-color': dark ? '#6883a8' : '#b9ac96' }
      },
      {
        id: 'building-contact-shadow', type: 'fill', source: 'buildings',
        paint: { 'fill-color': useGptPalette ? (dark ? '#0c1820' : '#6a7c70') : (dark ? '#050a12' : '#6b7285'), 'fill-opacity': useGptPalette ? (dark ? 0.3 : 0.16) : (dark ? 0.34 : 0.12), 'fill-translate': [2.2, 2.8] }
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
        id: 'buildings-hit',
        type: 'fill-extrusion',
        source: 'buildings',
        filter: ['!=', ['get', 'id'], 'gongjiao-corridor'],
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': '#000000',
          'fill-extrusion-height': ['number', ['get', 'height']],
          'fill-extrusion-opacity': 0.001
        }
      },
      {
        id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings',
        filter: ['!=', ['get', 'id'], 'gongjiao-corridor'],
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
      },
      // 真 3D 悬空架空结构（西苑人行天桥：桥墩/阶梯/悬空桥面/护栏；开元湖上桥梁与公教悬空连廊）
      {
        id: 'elevated-3d',
        type: 'fill-extrusion',
        source: 'elevated',
        paint: {
          'fill-extrusion-color': [
            'match', ['get', 'kind'],
            'overpass-deck', dark ? '#4d678a' : '#d9e2ef',
            'overpass-rail', dark ? '#79a8d6' : '#94b3d8',
            'overpass-pier', dark ? '#32455e' : '#aeb9c7',
            'overpass-stair', dark ? '#445c7c' : '#ced8e6',
            'bridge-deck', dark ? '#425978' : '#e8dfd0',
            'bridge-rail', dark ? '#6e8bb0' : '#c7baa4',
            'corridor', dark ? '#475c82' : '#cfd9f2',
            dark ? '#445a78' : '#d5dee8'
          ],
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
  campusId?: MapCampusId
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
  const campusId: MapCampusId = props.campusId ?? 'kaiyuan'
  const [mapReady, setMapReady] = useState(false)
  const [styleSeq, setStyleSeq] = useState(0)
  const [mapError, setMapError] = useState('')
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const maplibreModuleRef = useRef<typeof import('maplibre-gl') | null>(null)
  const kaiyuan3dHandleRef = useRef<{ setDark: (dark: boolean) => void; dispose: () => void } | null>(null)
  const markersRef = useRef<CampusMarker[]>([])
  const roadMarkersRef = useRef<Array<{ marker: MapLibreMarker; major: boolean; visible: boolean }>>([])
  const focusPinRef = useRef<MapLibreMarker | null>(null)
  const userDotRef = useRef<MapLibreMarker | null>(null)
  const campusIdRef = useRef<MapCampusId>(campusId)
  const appliedCampusRef = useRef<MapCampusId>(campusId)
  const selectedIdRef = useRef<string | null>(null)
  const prevSelectedIdRef = useRef<string | null>(null)
  const bottomPadRef = useRef(props.bottomPaddingPx)
  const pausedRef = useRef(!!props.paused)
  const onSelectRef = useRef(props.onSelect)
  const onTapEmptyRef = useRef(props.onTapEmpty)

  campusIdRef.current = campusId
  selectedIdRef.current = props.selected?.id ?? null
  bottomPadRef.current = props.bottomPaddingPx
  pausedRef.current = !!props.paused
  onSelectRef.current = props.onSelect
  onTapEmptyRef.current = props.onTapEmpty

  const applySelectionState = (map: MapLibreMap, prevId: string | null, nextId: string | null) => {
    const byId = BUILDINGS_BY_CAMPUS[campusIdRef.current]
    for (const source of ['buildings', 'roofs'] as const) {
      if (!map.getSource(source)) continue
      if (prevId && byId.has(prevId)) {
        try { map.setFeatureState({ source, id: prevId }, { selected: false }) } catch {}
      }
      if (nextId && byId.has(nextId)) {
        try { map.setFeatureState({ source, id: nextId }, { selected: true }) } catch {}
      }
    }
    const outlineFilter: any = ['==', ['get', 'id'], nextId && byId.has(nextId) ? nextId : '__none__']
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

        const initialCampus = campusIdRef.current
        const campus = CAMPUS_DATA_MAP[initialCampus]
        appliedCampusRef.current = initialCampus
        const initialFine3D = props.viewMode === '3d'
        const map = new maplibregl.Map({
          container: containerRef.current,
          style: buildOfflineStyle(dark, initialCampus, initialFine3D),
          center: campus.center as [number, number],
          zoom: initialCampus === 'xiyuan' ? 15.8 : 15.4,
          minZoom: 14.2,
          maxZoom: 18.8,
          pitch: MAP_VIEW_CAMERA[props.viewMode].pitch,
          bearing: MAP_VIEW_CAMERA[props.viewMode].bearing,
          maxBounds: campusMaxBounds(initialCampus),
          // 限制高分屏像素比上限至 1.5x 并关闭 MSAA / 瓦片淡入，GPU 像素填充量较 2x 降低 44%，显著提升手机端 3D 拖动流畅度
          pixelRatio: Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 1.5),
          fadeDuration: 0,
          maxTileCacheSize: 8,
          canvasContextAttributes: { antialias: false, powerPreference: 'high-performance' },
          attributionControl: false
        })

        map.on('load', () => {
          if (disposed) return
          map.jumpTo(overviewCamera(map, campusIdRef.current, props.viewMode, bottomPadRef.current))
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
          const activeCampus = campusIdRef.current
          const found = BUILDINGS_BY_CAMPUS[activeCampus].get(id)
          if (found && found.name && !found.context) {
            hitBuilding = true
            const poiMatch = getCampusPois(activeCampus).find((p) => p.name === found.name)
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
      roadMarkersRef.current.forEach(({ marker }) => marker.remove())
      roadMarkersRef.current = []
      prevSelectedIdRef.current = null
      mapRef.current?.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [])

  // 深/浅色切换、开元/西苑校区切换 或 精细 3D 配色切换重绘
  const wantGptStyle = props.viewMode === '3d'
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const campusChanged = appliedCampusRef.current !== campusId
    appliedCampusRef.current = campusId
    map.setStyle(buildOfflineStyle(dark, campusId, wantGptStyle))
    if (campusChanged) {
      map.setMaxBounds(campusMaxBounds(campusId))
      prevSelectedIdRef.current = null
      map.jumpTo(overviewCamera(map, campusId, props.viewMode, bottomPadRef.current))
    }
    const reapply = () => {
      if (selectedIdRef.current) {
        applySelectionState(map, null, selectedIdRef.current)
        prevSelectedIdRef.current = selectedIdRef.current
      }
      layoutLabels(map, markersRef.current, props.alwaysShowLabels, bottomPadRef.current)
      setStyleSeq((n) => n + 1)
    }
    map.once('styledata', reapply)
    return () => { map.off('styledata', reapply) }
  }, [dark, campusId, wantGptStyle, mapReady])

  // 开元校区 3D 模式按需挂载 V12 精细 Three.js GLB 模型层（2D / 2.5D / 西苑 / 加载失败自动回退原挤出）
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    const setExtrudedVisible = (visible: boolean) => {
      const value = visible ? 'visible' : 'none'
      for (const layerId of EXTRUDED_BUILDING_LAYERS) {
        if (map.getLayer(layerId)) {
          try { map.setLayoutProperty(layerId, 'visibility', value) } catch {}
        }
      }
      // 原挤出隐藏时开启透明 3D 命中层，保证点屋顶或墙面任意处都能精准选楼
      if (map.getLayer('buildings-hit')) {
        try { map.setLayoutProperty('buildings-hit', 'visibility', visible ? 'none' : 'visible') } catch {}
      }
    }

    const setReplacedFilter = (replacedIds: string[] | null) => {
      const expr = replacedIds && replacedIds.length > 0
        ? (['!', ['in', ['get', 'id'], ['literal', replacedIds]]] as unknown as FilterSpecification)
        : null
      for (const layerId of ['buildings-3d', 'building-roofs'] as const) {
        if (map.getLayer(layerId)) {
          try { map.setFilter(layerId, expr) } catch {}
        }
      }
      if (map.getLayer('buildings-hit')) {
        try { map.setLayoutProperty('buildings-hit', 'visibility', replacedIds && replacedIds.length > 0 ? 'visible' : 'none') } catch {}
      }
    }

    const cleanupCustomLayer = () => {
      kaiyuan3dHandleRef.current?.dispose()
      kaiyuan3dHandleRef.current = null
      for (const id of [KAIYUAN_3D_LAYER_ID, XIYUAN_3D_LAYER_ID]) {
        if (map.getLayer(id)) {
          try { map.removeLayer(id) } catch {}
        }
      }
      setReplacedFilter(null)
      setExtrudedVisible(true)
    }

    const wantFine3D = props.viewMode === '3d'
    if (!wantFine3D) {
      cleanupCustomLayer()
      return
    }

    let cancelled = false
    ;(async () => {
      try {
        if (campusId === 'xiyuan') {
          const mod = await import('./xiyuan-3d-models')
          if (cancelled || mapRef.current !== map) return
          cleanupCustomLayer()
          const handle = mod.createXiyuan3DLayer({
            dark,
            onBuildingsReady: (replacedIds) => {
              if (cancelled || mapRef.current !== map) return
              // 仅隐藏已由精细 3D GLB 替换的地标原挤出，保留其余楼栋与 buildings-hit 点击选楼
              setReplacedFilter(replacedIds)
            },
            onFallbackError: () => {
              if (cancelled || mapRef.current !== map) return
              cleanupCustomLayer()
            }
          })
          kaiyuan3dHandleRef.current = handle
          if (!map.getLayer(mod.XIYUAN_3D_LAYER_ID)) {
            map.addLayer(handle.layer, map.getLayer('buildings-hit') ? 'buildings-hit' : undefined)
          }
          return
        }

        const mod = await import('./kaiyuan-3d-models')
        if (cancelled || mapRef.current !== map) return
        cleanupCustomLayer()
        const handle = mod.createKaiyuan3DLayer({
          dark,
          onBuildingsReady: () => {
            if (cancelled || mapRef.current !== map) return
            // 核心楼体就绪后隐藏原挤出楼体避免重影，同时保留透明 buildings-hit 点击选楼与标签
            setExtrudedVisible(false)
          },
          onFallbackError: () => {
            if (cancelled || mapRef.current !== map) return
            cleanupCustomLayer()
          }
        })
        kaiyuan3dHandleRef.current = handle
        if (!map.getLayer(mod.KAIYUAN_3D_LAYER_ID)) {
          // 置于透明 3D 命中层 buildings-hit 之前渲染，避免 buildings-hit 的深度缓冲裁切真实 GLB 屋顶
          map.addLayer(handle.layer, map.getLayer('buildings-hit') ? 'buildings-hit' : undefined)
        }
      } catch (err) {
        console.warn('[KaiyuanMap] failed to load 3D model module, keeping fallback extrusions:', err)
        if (!cancelled) cleanupCustomLayer()
      }
    })()

    return () => {
      cancelled = true
      cleanupCustomLayer()
    }
  }, [campusId, props.viewMode, mapReady, dark, styleSeq])

  // 视角切换（2.5D / 3D / 2D）
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const { pitch, bearing } = MAP_VIEW_CAMERA[props.viewMode]
    map.easeTo({ pitch, bearing, duration: 400 })
  }, [props.viewMode, mapReady])

  // 重置视角（显式坐标 + 缩放，确保 100% 稳定飞回当前校区总览）
  useEffect(() => {
    if (!props.resetSeq) return
    const map = mapRef.current
    if (!map || !mapReady) return
    const cam = overviewCamera(map, campusId, props.viewMode, bottomPadRef.current)
    map.flyTo({
      center: CAMPUS_DATA_MAP[campusId].center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      padding: cam.padding,
      duration: 520
    })
  }, [props.resetSeq, campusId, mapReady])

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

  // 离线中文路名标签层（放大后显示主干道与校内路名，零字体 PBF 依赖、不拦截点击）
  useEffect(() => {
    const map = mapRef.current
    const maplibregl = maplibreModuleRef.current
    if (!map || !mapReady || !maplibregl) return

    roadMarkersRef.current.forEach(({ marker }) => marker.remove())
    roadMarkersRef.current = []

    const { roadLabels } = getCampusMapDetails(campusId, CAMPUS_DATA_MAP[campusId])
    for (const r of roadLabels) {
      const el = document.createElement('span')
      el.className = `cm-road-label${r.major ? ' is-major' : ''}`
      el.textContent = r.name
      el.style.display = 'none'
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(r.center)
        .addTo(map)
      roadMarkersRef.current.push({ marker, major: !!r.major, visible: false })
    }

    const syncRoadLabels = () => {
      if (pausedRef.current) return
      const z = map.getZoom()
      for (const item of roadMarkersRef.current) {
        const show = item.major ? z >= 15.1 : z >= 16.0
        if (item.visible !== show) {
          item.visible = show
          item.marker.getElement().style.display = show ? 'inline-block' : 'none'
        }
      }
    }
    syncRoadLabels()
    map.on('zoomend', syncRoadLabels)
    return () => {
      map.off('zoomend', syncRoadLabels)
      roadMarkersRef.current.forEach(({ marker }) => marker.remove())
      roadMarkersRef.current = []
    }
  }, [campusId, mapReady])

  // 抽屉高度切换或恢复可见时同步刷新标签可见边界
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || props.paused) return
    layoutLabels(map, markersRef.current, props.alwaysShowLabels, props.bottomPaddingPx)
  }, [props.bottomPaddingPx, props.alwaysShowLabels, props.paused, mapReady])

  return (
    <div className="km-stage">
      <div ref={containerRef} className="km-canvas" />
      {!mapReady && !mapError && <div className="km-loading">正在加载{CAMPUS_SHORT_LABEL[campusId]}校区离线地图…</div>}
      {mapError && <div className="km-loading">{mapError}</div>}
    </div>
  )
}
