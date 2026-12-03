import { useEffect, useMemo, useRef, useState } from 'react'
import type { Map as MapLibreMap, Marker as MapLibreMarker, StyleSpecification } from 'maplibre-gl'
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

/** 默认常驻在 3D 地图上的核心地标标签（保持画面清爽不拥挤） */
const KEY_LANDMARK_NAMES = new Set([
  '博园',
  '工科1号楼',
  '工科3号楼',
  '工科4号楼',
  '工科5号楼',
  '工科6号楼',
  '文科1号楼',
  '文科2号楼',
  '农医教学楼',
  '工程试验中心',
  '开元会议中心',
  '体育馆',
  '嘉园餐厅',
  '第二学生食堂',
  '致远楼'
])

function buildOfflineStyle(dark: boolean, selectedId: string | null): StyleSpecification {
  const bg = dark ? '#0b0e16' : '#eef2f7'
  const campusFill = dark ? '#131825' : '#f7f9fc'
  const campusLine = dark ? '#2a334a' : '#d6dfed'
  const parkFill = dark ? '#162822' : '#d9f0e2'
  const sportFill = dark ? '#1d2d3b' : '#cfe7f7'
  const waterFill = dark ? '#112a46' : '#b7dcfa'
  const roadMajor = dark ? '#2d374d' : '#ffffff'
  const roadCampus = dark ? '#232b3d' : '#e3e9f3'
  const roadPath = dark ? '#1c2333' : '#eaeff6'

  const buildingColor: any = [
    'case',
    ['==', ['get', 'id'], selectedId || ''],
    dark ? '#8f84ff' : '#5548d9',
    ['match', ['get', 'category'],
      'teaching', dark ? '#36456b' : '#c7d2fe',
      'lab', dark ? '#4d3659' : '#e9d5ff',
      'library', dark ? '#2d4d5e' : '#bae6fd',
      'dining', dark ? '#5c4329' : '#fde68a',
      'sports', dark ? '#244a42' : '#a7f3d0',
      'dorm', dark ? '#2b3446' : '#dbe3f0',
      dark ? '#283040' : '#d5dde9'
    ]
  ]

  return {
    version: 8,
    sources: {
      campus: { type: 'geojson', data: KAIYUAN_CAMPUS.campus as any },
      green: { type: 'geojson', data: KAIYUAN_CAMPUS.green as any },
      water: { type: 'geojson', data: KAIYUAN_CAMPUS.water as any },
      roads: { type: 'geojson', data: KAIYUAN_CAMPUS.roads as any },
      buildings: { type: 'geojson', data: KAIYUAN_CAMPUS.buildings as any }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': bg } },
      {
        id: 'campus-ground',
        type: 'fill',
        source: 'campus',
        paint: { 'fill-color': campusFill }
      },
      {
        id: 'campus-outline',
        type: 'line',
        source: 'campus',
        paint: { 'line-color': campusLine, 'line-width': 2, 'line-dasharray': [3, 2] }
      },
      {
        id: 'green-areas',
        type: 'fill',
        source: 'green',
        paint: {
          'fill-color': ['match', ['get', 'kind'], 'sport', sportFill, parkFill],
          'fill-opacity': 0.9
        }
      },
      {
        id: 'water-areas',
        type: 'fill',
        source: 'water',
        paint: { 'fill-color': waterFill, 'fill-opacity': 0.95 }
      },
      {
        id: 'roads-path',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'kind'], 'path'],
        paint: { 'line-color': roadPath, 'line-width': 1.4 }
      },
      {
        id: 'roads-campus',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'kind'], 'campus'],
        paint: { 'line-color': roadCampus, 'line-width': 2.8 }
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'kind'], 'major'],
        paint: { 'line-color': roadMajor, 'line-width': 5.2 }
      },
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'buildings',
        paint: {
          'fill-extrusion-color': buildingColor,
          'fill-extrusion-height': [
            'case',
            ['==', ['get', 'id'], selectedId || ''],
            ['+', ['get', 'height'], 8],
            ['get', 'height']
          ],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.92
        }
      }
    ]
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
  const markersRef = useRef<MapLibreMarker[]>([])
  const selectedIdRef = useRef<string | null>(null)
  selectedIdRef.current = selected?.id ?? null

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
    return KAIYUAN_BUILDINGS.filter((b) => {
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
          style: buildOfflineStyle(dark, selectedIdRef.current),
          center: KAIYUAN_CAMPUS.center as [number, number],
          zoom: 15.6,
          minZoom: 14.2,
          maxZoom: 18.8,
          pitch: 52,
          bearing: -14,
          maxBounds: [
            [KAIYUAN_CAMPUS.bounds[0][0] - 0.004, KAIYUAN_CAMPUS.bounds[0][1] - 0.004],
            [KAIYUAN_CAMPUS.bounds[1][0] + 0.004, KAIYUAN_CAMPUS.bounds[1][1] + 0.004]
          ],
          attributionControl: false
        })

        map.on('load', () => {
          if (disposed) return
          setMapReady(true)
          setMapError('')
        })

        map.on('click', 'buildings-3d', (e) => {
          const feat = e.features?.[0]
          const id = feat?.properties?.id
          if (!id) return
          const found = KAIYUAN_BUILDINGS.find((b) => b.id === id)
          if (found) {
            haptic('light')
            setSelected(found)
            setFocusHint('')
          }
        })

        map.on('mouseenter', 'buildings-3d', () => {
          map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', 'buildings-3d', () => {
          map.getCanvas().style.cursor = ''
        })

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
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      mapRef.current?.remove()
      mapRef.current = null
      setMapReady(false)
    }
  }, [campus])

  // 主题变化时更新离线样式
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.setStyle(buildOfflineStyle(dark, selected?.id ?? null))
  }, [dark, mapReady])

  // 选中楼栋变化时：更新 3D 高亮色/高度并平滑飞到目标楼栋
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (map.getLayer('buildings-3d')) {
      const id = selected?.id || ''
      map.setPaintProperty('buildings-3d', 'fill-extrusion-color', [
        'case',
        ['==', ['get', 'id'], id],
        dark ? '#8f84ff' : '#5548d9',
        ['match', ['get', 'category'],
          'teaching', dark ? '#36456b' : '#c7d2fe',
          'lab', dark ? '#4d3659' : '#e9d5ff',
          'library', dark ? '#2d4d5e' : '#bae6fd',
          'dining', dark ? '#5c4329' : '#fde68a',
          'sports', dark ? '#244a42' : '#a7f3d0',
          'dorm', dark ? '#2b3446' : '#dbe3f0',
          dark ? '#283040' : '#d5dde9'
        ]
      ] as any)
      map.setPaintProperty('buildings-3d', 'fill-extrusion-height', [
        'case',
        ['==', ['get', 'id'], id],
        ['+', ['get', 'height'], 8],
        ['get', 'height']
      ] as any)
    }
    if (selected) {
      map.flyTo({
        center: selected.center,
        zoom: Math.max(map.getZoom(), 16.9),
        pitch: is3D ? 56 : 0,
        duration: 750
      })
    }
  }, [selected, dark, mapReady, is3D])

  // 渲染纯离线原生中文字体地标标签（不依赖远程 glyphs 字体服务）
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    let cancelled = false
    ;(async () => {
      const maplibregl = await import('maplibre-gl')
      if (cancelled || mapRef.current !== map) return
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []

      const toShow = new Map<string, CampusBuilding>()
      for (const b of filteredBuildings) {
        if (category !== 'all' || query.trim() || KEY_LANDMARK_NAMES.has(b.name)) {
          toShow.set(b.id, b)
        }
      }
      if (selected) toShow.set(selected.id, selected)

      for (const b of toShow.values()) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = `cm-map-label${selected?.id === b.id ? ' is-selected' : ''}`
        el.textContent = b.name
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          haptic('light')
          setSelected(b)
          setFocusHint('')
        })
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(b.center)
          .addTo(map)
        markersRef.current.push(marker)
      }
    })()
    return () => { cancelled = true }
  }, [filteredBuildings, selected, category, query, mapReady])

  const toggle3D = () => {
    haptic('light')
    const next = !is3D
    setIs3D(next)
    mapRef.current?.easeTo({ pitch: next ? 52 : 0, bearing: next ? -14 : 0, duration: 480 })
  }

  const resetCamera = () => {
    haptic('light')
    setSelected(null)
    setFocusHint('')
    mapRef.current?.flyTo({
      center: KAIYUAN_CAMPUS.center as [number, number],
      zoom: 15.6,
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -14 : 0,
      duration: 650
    })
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
