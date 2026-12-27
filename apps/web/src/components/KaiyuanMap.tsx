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
export type MapTone = 'night' | 'day'

export const MAP_VIEW_CAMERA: Record<MapViewMode, { pitch: number; bearing: number; label: string }> = {
  '2.5d': { pitch: 28, bearing: 0, label: '2.5D' },
  '3d': { pitch: 56, bearing: -14, label: '3D' },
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

const DETAIL_ZOOM = 16.95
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
  const w = map.getContainer().clientWidth || 393
  const h = map.getContainer().clientHeight || 720
  const safePadBottom = Math.min(Math.max(0, bottomPaddingPx), Math.floor(h * 0.52))
  const fit = map.cameraForBounds(campus.bounds, {
    bearing,
    padding: { top: 42, bottom: safePadBottom + 16, left: 6, right: 6 },
    maxZoom: campusId === 'xiyuan' ? 16.95 : 16.45
  })
  // 3D 模式紧致聚焦校园核心建筑群（开元：琴湖+图书馆+公教；西苑：1号楼+梧桐大道+图书馆+3号楼），满屏立体呈现无大面积空黑边
  const heroCenter: [number, number] =
    mode === '3d'
      ? campusId === 'kaiyuan'
        ? [112.4148, 34.6042]
        : [112.3674, 34.6634]
      : ((fit?.center as [number, number] | undefined) ?? campus.center)
  const baseZoom = fit?.zoom ?? (campusId === 'xiyuan' ? 16.0 : 15.4)
  const min3DZoom = campusId === 'xiyuan' ? (w < 600 ? 16.32 : 16.48) : (w < 600 ? 15.55 : 15.82)
  const modeZoom =
    mode === '3d'
      ? Math.max(min3DZoom, baseZoom + (campusId === 'kaiyuan' ? 0.68 : 0.52))
      : baseZoom + (mode === '2.5d' ? 0.16 : 0)
  return {
    center: heroCenter,
    zoom: Math.min(campusId === 'xiyuan' ? 16.9 : 16.35, modeZoom),
    pitch,
    bearing,
    padding: { top: 24, bottom: safePadBottom + 8, left: 0, right: 0 }
  }
}

function buildOfflineStyle(dark: boolean, campusId: MapCampusId, fine3D = false): StyleSpecification {
  const campus = CAMPUS_DATA_MAP[campusId]
  const details = getCampusMapDetails(campusId, campus)
  // 仅保留校内建筑与屋顶轮廓，彻底过滤全部校外周边建筑（context: true）
  const campusBuildingsOnly = {
    ...campus.buildings,
    features: campus.buildings.features.filter((f) => !f.properties?.context)
  }
  const inCampusIds = new Set(campusBuildingsOnly.features.map((f) => f.properties?.id))
  const campusRoofsOnly = {
    ...campus.roofs,
    features: campus.roofs.features.filter((f) => inCampusIds.has(f.properties?.id))
  }
  const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]
  const contextFill = dark ? '#0d1829' : '#e4e8ef'
  const dormFill = dark ? '#1f2d42' : '#efede8'
  const selectedWall = dark ? '#7e76f7' : '#635be2'
  const selectedRoof = dark ? '#a6a0ff' : '#8a83f5'
  const useGptPalette = fine3D

  const roofColor: ExpressionSpecification = [
    'case',
    ['boolean', ['get', 'context'], false], dark ? '#122036' : '#dfe4ec',
    ['match', ['get', 'category'],
      'teaching', dark ? '#243550' : '#cad6f6',
      'lab', dark ? '#2d284a' : '#dcd1f2',
      'library', dark ? '#1c3d5c' : '#bce0fa',
      'dining', dark ? '#443628' : '#f4d9b5',
      'sports', dark ? '#1d3e3a' : '#c4e6d8',
      'bath', dark ? '#1c3c48' : '#bfe8ec',
      dark ? '#1f2d42' : '#e6e4de']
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
        { kind: 'path', wide: 1.1, near: 2.8, color: dark ? '#24344c' : '#eceae2' },
        { kind: 'campus', wide: 2.3, near: 7.2, color: dark ? '#2c3e59' : '#e4e6e1' },
        { kind: 'major', wide: 4.5, near: 14.0, color: dark ? '#354a68' : '#d2d8d9' }
      ]
    : [
        { kind: 'path', wide: 1.0, near: 2.6, color: dark ? '#24344c' : '#f8f9fb' },
        { kind: 'campus', wide: 2.2, near: 7.2, color: dark ? '#2c3e59' : '#ffffff' },
        { kind: 'major', wide: 4.5, near: 14.0, color: dark ? '#354a68' : '#ffffff' }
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
          'line-color': casing ? (useGptPalette ? (dark ? '#141f31' : '#c6d1c8') : (dark ? '#141f31' : '#cfd8e3')) : color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, wide + edge, 18, near + edge * 2]
        }
      })
    }
  }
  // 主干道中央车道分隔虚线（清透银灰标线，清晰指引动线不抢镜）
  roadLayers.push({
    id: 'roads-major-centerline',
    type: 'line',
    source: 'roads',
    filter: ['==', ['get', 'kind'], 'major'],
    minzoom: 15.0,
    layout: { 'line-join': 'round', 'line-cap': 'butt' },
    paint: {
      'line-color': dark ? '#6c85a8' : '#d4dde8',
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.7, 18, 1.3],
      'line-dasharray': [4, 4],
      'line-opacity': dark ? 0.46 : 0.85
    }
  })

  return {
    version: 8,
    sky: dark
      ? {
          'sky-color': '#0b182e',
          'horizon-color': '#223b62',
          'sky-horizon-blend': 0.56,
          'fog-color': '#182c4a',
          'fog-ground-blend': 0.48,
          'horizon-fog-blend': 0.68
        }
      : {
          'sky-color': '#8cc4fa',
          'horizon-color': '#dfeef8',
          'sky-horizon-blend': 0.52,
          'fog-color': '#d8e7f2',
          'fog-ground-blend': 0.5,
          'horizon-fog-blend': 0.65
        },
    light: { anchor: 'viewport', color: dark ? '#d2e4ff' : '#fffaf0', intensity: dark ? 0.48 : 0.5, position: [1.2, 200, 38] },
    sources: {
      campus: { type: 'geojson', data: campus.campus },
      green: { type: 'geojson', data: campus.green },
      water: { type: 'geojson', data: campus.water },
      surfaces: { type: 'geojson', data: campus.surfaces },
      roads: { type: 'geojson', data: campus.roads },
      sportsPads: { type: 'geojson', data: details.sportsPads },
      sportsLines: { type: 'geojson', data: details.sportsLines },
      elevated: { type: 'geojson', data: details.elevated },
      buildings: { type: 'geojson', data: campusBuildingsOnly, promoteId: 'id' },
      roofs: { type: 'geojson', data: campusRoofsOnly, promoteId: 'id' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': useGptPalette ? (dark ? '#101b2c' : '#dbe6de') : (dark ? '#101b2c' : '#edf2f7') } },
      { id: 'campus-ground', type: 'fill', source: 'campus', paint: { 'fill-color': useGptPalette ? (dark ? '#17253a' : '#cde0cb') : (dark ? '#18263c' : '#f1f5f9') } },
      { id: 'campus-outline', type: 'line', source: 'campus', paint: { 'line-color': useGptPalette ? (dark ? '#2b405e' : '#b2c8b4') : (dark ? '#2d4363' : '#c4d0df'), 'line-width': 1.0 } },
      {
        id: 'paved-areas', type: 'fill', source: 'surfaces',
        filter: ['!=', ['get', 'kind'], 'bridge'],
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'parking', useGptPalette ? (dark ? '#1e2d44' : '#dfe2db') : (dark ? '#1f2f47' : '#e4e8ee'),
            'residential', useGptPalette ? (dark ? '#1b293e' : '#e2e5de') : (dark ? '#1c2b42' : '#eaedf2'),
            useGptPalette ? (dark ? '#23334c' : '#e7e3da') : (dark ? '#243550' : '#e9e6df')],
          'fill-outline-color': useGptPalette ? (dark ? '#314768' : '#d5d2c8') : (dark ? '#334a6b' : '#d8dde6')
        }
      },
      // 西苑南院操场补全外圈跑道底面（置于绿地与球场下方）
      {
        id: 'sports-track-pads',
        type: 'fill',
        source: 'sportsPads',
        filter: ['==', ['get', 'kind'], 'track-pad'],
        paint: {
          'fill-color': dark ? '#3e2731' : '#df9f92'
        }
      },
      {
        id: 'green-areas', type: 'fill', source: 'green',
        paint: {
          'fill-color': ['match', ['get', 'kind'],
            'track', dark ? '#402832' : '#df9f92',
            'pitch', dark ? '#1b392f' : '#9ed8b8',
            'stadium', dark ? '#242f40' : '#d7e3dc',
            'bleachers', dark ? '#233146' : '#dfe4ec',
            'island', useGptPalette ? (dark ? '#1b362d' : '#c6dec3') : (dark ? '#1a342c' : '#bce0b6'),
            useGptPalette ? (dark ? '#18312a' : '#bcd7b8') : (dark ? '#172f28' : '#ccead4')]
        }
      },
      // 独立篮球场 / 网球排球场内场底面（清透沉稳蓝灰球场）
      {
        id: 'sports-court-pads',
        type: 'fill',
        source: 'sportsPads',
        filter: ['==', ['get', 'kind'], 'court-pad'],
        paint: {
          'fill-color': dark ? '#1d3d56' : '#76b4d0',
          'fill-opacity': dark ? 0.90 : 0.72
        }
      },
      {
        id: 'sport-outline', type: 'line', source: 'green',
        filter: ['in', ['get', 'kind'], ['literal', ['track', 'pitch', 'stadium']]],
        paint: { 'line-color': dark ? '#4a6b6e' : '#ffffff', 'line-opacity': dark ? 0.44 : 0.78, 'line-width': 0.8 }
      },
      // 精细田径环形跑道线
      {
        id: 'sports-track-lanes',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'track-lane'],
        minzoom: 14.5,
        paint: {
          'line-color': dark ? '#826b74' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, dark ? 0.30 : 0.48, 17, dark ? 0.56 : 0.82],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.55, 17.5, 1.0]
        }
      },
      // 精细足球场标线
      {
        id: 'sports-pitch-lines',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'pitch-line'],
        minzoom: 14.6,
        paint: {
          'line-color': dark ? '#567c70' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, dark ? 0.36 : 0.65, 17, dark ? 0.62 : 0.96],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14.6, 0.65, 17.5, 1.2]
        }
      },
      // 精细篮球场 / 网球排球场标线
      {
        id: 'sports-court-lines',
        type: 'line',
        source: 'sportsLines',
        filter: ['==', ['get', 'kind'], 'court-line'],
        minzoom: 15.0,
        paint: {
          'line-color': dark ? '#5a8198' : '#ffffff',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, dark ? 0.34 : 0.62, 17.5, dark ? 0.60 : 0.96],
          'line-width': ['interpolate', ['linear'], ['zoom'], 15.0, 0.55, 18, 1.1]
        }
      },
      { id: 'water-areas', type: 'fill', source: 'water', paint: { 'fill-color': useGptPalette ? (dark ? '#0f2745' : '#55aacb') : (dark ? '#102948' : '#96cef7') } },
      { id: 'shoreline', type: 'line', source: 'water', paint: { 'line-color': useGptPalette ? (dark ? '#2d527d' : '#b7d0cb') : (dark ? '#2e5480' : '#6db3e6'), 'line-width': 1.1 } },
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
          'line-color': dark ? '#ffd080' : '#5548d9',
          'line-width': dark ? 3.2 : 4.5,
          'line-opacity': dark ? 0.22 : 0.35
        }
      },
      {
        id: 'building-selected-outline', type: 'line', source: 'buildings',
        filter: ['==', ['get', 'id'], '__none__'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': dark ? '#ffe2a6' : '#ffffff',
          'line-width': dark ? 1.2 : 1.8,
          'line-opacity': dark ? 0.55 : 0.95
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
    { left: w - 66, right: w, top: 0, bottom: 256 },
    { left: 0, right: 230, top: 0, bottom: 72 }
  ]

  // 3D 视口保持呼吸感：限制同屏非选中标签数量并加大碰撞间距，不让大片黑胶囊盖住建筑主体
  const maxAmbientLabels = alwaysVisible ? 18 : detail ? 7 : 6
  let ambientShown = 0

  for (const item of labels) {
    const { building, marker } = item
    const element = marker.getElement()
    const active = element.classList.contains('is-selected')
    let show = active || alwaysVisible || detail || KEY_LANDMARK_NAMES.has(building.name)
    if (show && !active && ambientShown >= maxAmbientLabels) {
      show = false
    }
    if (show) {
      const pt = map.project(building.center)
      const halfW = item.width * 0.5 + 14
      const halfH = item.height * 0.5 + 11
      const rect = { left: pt.x - halfW, right: pt.x + halfW, top: pt.y - halfH, bottom: pt.y + halfH }
      const inView = rect.left > 8 && rect.right < w - 8 && rect.top > 12 && rect.bottom < visibleBottom
      if (!active) {
        show = inView && !occupied.some((o) => rect.left < o.right && rect.right > o.left && rect.top < o.bottom && rect.bottom > o.top)
      }
      if (show) {
        occupied.push(rect)
        if (!active) ambientShown += 1
      }
    }
    if (item.visible !== show) {
      item.visible = show
      if (show) {
        element.style.display = 'inline-flex'
        marker.addTo(map)
      } else {
        marker.remove()
        element.style.display = 'none'
      }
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
  tone?: MapTone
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
  const [systemDark, setSystemDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  // 默认 3D 夜景图：当显式传入 tone 或未传时优先使用夜景（可切换 day）
  const dark = props.tone ? props.tone === 'night' : (props.viewMode === '3d' ? true : systemDark)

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
  const appliedStyleKeyRef = useRef<string>('')
  const darkRef = useRef<boolean>(dark)
  const selectedIdRef = useRef<string | null>(null)
  const prevSelectedIdRef = useRef<string | null>(null)
  const bottomPadRef = useRef(props.bottomPaddingPx)
  const pausedRef = useRef(!!props.paused)
  const onSelectRef = useRef(props.onSelect)
  const onTapEmptyRef = useRef(props.onTapEmpty)

  campusIdRef.current = campusId
  darkRef.current = dark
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
      setSystemDark(document.documentElement.dataset.theme === 'dark')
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
        appliedStyleKeyRef.current = `${darkRef.current ? 'd' : 'l'}:${initialCampus}:${initialFine3D ? '3d' : '2d'}`
        const isCompact = typeof window !== 'undefined' && window.innerWidth < 768
        const map = new maplibregl.Map({
          container: containerRef.current,
          style: buildOfflineStyle(darkRef.current, initialCampus, initialFine3D),
          center: campus.center as [number, number],
          zoom: initialCampus === 'xiyuan' ? 15.8 : 15.4,
          minZoom: 14.2,
          maxZoom: 18.8,
          pitch: MAP_VIEW_CAMERA[props.viewMode].pitch,
          bearing: MAP_VIEW_CAMERA[props.viewMode].bearing,
          maxBounds: campusMaxBounds(initialCampus),
          // 桌面端最高 2x Retina，移动端 1.5x MSAA，兼顾锐利边缘与 60fps 丝滑帧率
          pixelRatio: Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, isCompact ? 1.5 : 2),
          fadeDuration: 0,
          maxTileCacheSize: 10,
          canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' },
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

  // 深/浅色切换、开元/西苑校区切换 或 精细 3D 配色切换重绘（首次打开零重复 setStyle，根除开图双重卡顿！）
  const wantGptStyle = props.viewMode === '3d'
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const nextStyleKey = `${dark ? 'd' : 'l'}:${campusId}:${wantGptStyle ? '3d' : '2d'}`
    if (appliedStyleKeyRef.current === nextStyleKey) return
    const campusChanged = appliedCampusRef.current !== campusId
    appliedCampusRef.current = campusId
    appliedStyleKeyRef.current = nextStyleKey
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
            dark: darkRef.current,
            onBuildingsReady: (replacedIds) => {
              if (cancelled || mapRef.current !== map) return
              // 隐藏已由精细 3D GLB 替换的楼栋原挤出与旧版扁平天桥挤出（改由 Three.js PBR 钢结构玻璃天桥呈现）
              setReplacedFilter(replacedIds)
              if (map.getLayer('elevated-3d')) {
                try { map.setLayoutProperty('elevated-3d', 'visibility', 'none') } catch {}
              }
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
          dark: darkRef.current,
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
  }, [campusId, props.viewMode, mapReady, styleSeq])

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
        item.marker.addTo(map)
      }
    }

    focusPinRef.current?.remove()
    focusPinRef.current = null

    if (props.selected && maplibregl) {
      // 仅在 2D 模式显示传统水滴针；3D/2.5D 模式使用精致悬浮选中胶囊（自带微光定位点），绝不双层叠压遮挡建筑立面
      if (props.viewMode === '2d') {
        focusPinRef.current = new maplibregl.Marker({ element: createFocusPinElement(), anchor: 'bottom' })
          .setLngLat(props.selected.center)
          .addTo(map)
      }

      const h = map.getContainer().clientHeight || 720
      const safePadBottom = Math.min(Math.max(0, bottomPadRef.current), Math.floor(h * 0.65))
      map.flyTo({
        center: props.selected.center,
        zoom: Math.max(map.getZoom(), props.viewMode === '3d' ? 17.22 : 16.95),
        pitch: props.viewMode === '2d' ? 0 : Math.max(MAP_VIEW_CAMERA[props.viewMode].pitch, 58),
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

    const runLayout = () => {
      rafId = 0
      if (cancelled || mapRef.current !== map || pausedRef.current) return
      layoutLabels(map, markersRef.current, props.alwaysShowLabels, bottomPadRef.current)
    }

    const scheduleLayout = () => {
      if (cancelled || pausedRef.current) return
      if (rafId) return
      rafId = requestAnimationFrame(runLayout)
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
      markersRef.current.push({
        marker,
        building: b,
        width: estimateLabelWidth(b.name, props.showBadges ? b.badge : undefined),
        height: 24,
        visible: false
      })
    }
    scheduleLayout()

    // 拖拽/缩放期间仅由 MapLibre GPU transform 丝滑平移已挂载胶囊，停稳 moveend/zoomend 再做碰撞显隐，消除移动端拖动 DOM 重排抖动
    map.on('moveend', scheduleLayout)
    map.on('zoomend', scheduleLayout)
    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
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
      roadMarkersRef.current.push({ marker, major: !!r.major, visible: false })
    }

    const syncRoadLabels = () => {
      if (pausedRef.current) return
      const z = map.getZoom()
      for (const item of roadMarkersRef.current) {
        const show = item.major ? z >= 15.1 : z >= 16.0
        if (item.visible !== show) {
          item.visible = show
          if (show) {
            item.marker.getElement().style.display = 'inline-block'
            item.marker.addTo(map)
          } else {
            item.marker.remove()
            item.marker.getElement().style.display = 'none'
          }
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
    <div className="km-stage" data-map-tone={dark ? 'night' : 'day'}>
      <div ref={containerRef} className="km-canvas" />
      {!mapReady && !mapError && <div className="km-loading">正在加载{CAMPUS_SHORT_LABEL[campusId]}校区 3D 夜景地图…</div>}
      {mapError && <div className="km-loading">{mapError}</div>}
    </div>
  )
}
