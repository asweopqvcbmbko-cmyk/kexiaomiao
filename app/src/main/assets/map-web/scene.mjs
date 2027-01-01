import { m as gl } from "./assets/map-vendor-Bw7kvJN5.js"
import { styleFor, campusSources, repaint, buildingFilter } from "./style.mjs"
import { modes, focusCamera, viewport } from "./layout.mjs"
import { labelLayer } from "./labels.mjs"

gl.setWorkerUrl(new URL("./assets/maplibre-gl-worker-CLgqgpg1.mjs", import.meta.url).href)
const bridge = window.AndroidMapBridge
const canvas = document.getElementById("map")
const labels = document.getElementById("labels")
const message = document.getElementById("message")
const campuses = new Map()
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
const ease = (t) => 1 - (1 - t) ** 3
const hitLayers = ["buildings-hit", "buildings-3d", "building-roofs"]
let state = {
  campusId: "kaiyuan",
  viewMode: "2.5d",
  dark: document.documentElement.dataset.theme === "dark",
  focusPoi: null,
  focusCoord: null,
  focusCoordSeq: 0,
  resetSeq: 0,
  focusSeq: 0,
  paused: false,
  topPaddingPx: 68,
  bottomPaddingPx: 108,
  rightPaddingPx: 56,
}
let map,
  data,
  lookup,
  overlay,
  model,
  rendered,
  disposed = false,
  ready = false,
  modelJob = 0,
  loading,
  loadJob = 0

function campusData(id) {
  if (!campuses.has(id)) {
    campuses.set(
      id,
      fetch("./map/" + id + "-campus.json").then((response) => {
        if (!response.ok) throw Error("Missing campus geometry")
        return response.json()
      }),
    )
  }
  return campuses.get(id)
}
function pick(poi, point) {
  if (rendered?.campusId !== state.campusId || state.paused) return
  if (poi.group) {
    move(focusCamera(state.viewMode, poi.center, map.getZoom() + 0.65, padding()), false)
  } else {
    bridge?.onSelectPoi(
      JSON.stringify({
        campusId: data.campusId,
        id: poi.id,
        name: poi.name,
        category: poi.category,
        height: poi.height,
        lng: poi.center[0],
        lat: poi.center[1],
        desc: poi.desc ?? "",
        badge: poi.badge ?? "",
        touchX: point ? point.x / canvas.clientWidth : undefined,
        touchY: point ? point.y / canvas.clientHeight : undefined,
      }),
    )
  }
}
function selectAt(event) {
  if (state.paused || !ready || data.campusId !== state.campusId) return
  const hits = map.queryRenderedFeatures(event.point, { layers: hitLayers })
  for (const hit of hits) {
    const place = lookup.get(hit.properties.id)
    if (place) {
      pick(place, event.point)
      return
    }
  }
  bridge?.onTapEmpty()
}
function padding() {
  return viewport(state, canvas.clientWidth, canvas.clientHeight)
}
function overview(insets) {
  const mode = modes[state.viewMode]
  const west = data.campusId === "xiyuan"
  const fit = map.cameraForBounds(data.bounds, { bearing: mode.bearing, padding: insets })
  const modelView = state.viewMode === "3d"
  const center = modelView ? (west ? [112.3674, 34.6634] : [112.4148, 34.6042]) : data.center
  const available = Math.min(
    canvas.clientWidth - insets.left - insets.right,
    (canvas.clientHeight - insets.top - insets.bottom) * 0.66,
  )
  const minimum = (west ? 15.78 : 14.2) + Math.log2(Math.max(available, 120) / 320)
  const zoom = Math.max(minimum, fit?.zoom ?? (west ? 16 : 15))
  return {
    center,
    zoom: modelView ? Math.max(west ? 16.32 : 15.55, zoom + 0.45) : zoom + (mode.pitch ? 0.14 : 0),
    padding: insets,
    ...mode,
  }
}
function move(camera, instant, fly = true) {
  if (instant || reducedMotion.matches) map.jumpTo(camera)
  else if (fly) map.flyTo({ ...camera, duration: 525, easing: ease, curve: 1.18 })
  else map.easeTo({ ...camera, duration: 360, easing: ease })
}
function highlight(id, active) {
  if (!id || !lookup.has(id)) return
  for (const source of ["buildings", "roofs"]) map.setFeatureState({ source, id }, { selected: active })
}
function resetModels() {
  modelJob++
  if (!model) return
  if (map.getLayer(model.layer.id)) map.removeLayer(model.layer.id)
  else model.dispose()
  model = null
  for (const layer of ["buildings-3d", "building-roofs", "elevated-3d", "selected-outline", "footprints"]) {
    map.setLayoutProperty(layer, "visibility", "visible")
  }
  map.setFilter("buildings-3d", buildingFilter)
  map.setFilter("building-roofs", null)
  map.setLayoutProperty("buildings-hit", "visibility", "none")
}

// Keep procedural buildings visible until the GLB loader confirms that replacements are present.
async function requestModels() {
  const ticket = ++modelJob
  const west = data.campusId === "xiyuan"
  const active = () => !disposed && ticket === modelJob
  const fail = () => {
    if (active()) resetModels()
  }
  try {
    const create = west
      ? (await import("./assets/xiyuan-3d-models-DJxCd2LE.js")).createXiyuan3DLayer
      : (await import("./assets/kaiyuan-3d-models-Dmcvy2bG.js")).createKaiyuan3DLayer
    if (!active()) return
    model = create({
      dark: state.dark,
      onFallbackError: fail,
      onBuildingsReady(ids) {
        if (!active()) return
        if (west) {
          if (!ids?.length) return
          const keep = ["!", ["in", ["get", "id"], ["literal", ids]]]
          map.setFilter("buildings-3d", ["all", buildingFilter, keep])
          map.setFilter("building-roofs", keep)
        } else {
          for (const id of ["buildings-3d", "building-roofs"]) map.setLayoutProperty(id, "visibility", "none")
        }
        for (const layer of ["selected-outline", "footprints", "elevated-3d"])
          map.setLayoutProperty(layer, "visibility", "none")
        map.setLayoutProperty("buildings-hit", "visibility", "visible")
      },
    })
    map.addLayer(model.layer, "buildings-hit")
  } catch {
    fail()
  }
}

function setCampus(next) {
  const places = next.buildings.features
    .filter((f) => f.properties.name && !f.properties.context)
    .map((f) => {
      const p = f.properties
      let span = 0
      const rings =
        f.geometry.type === "Polygon"
          ? [f.geometry.coordinates[0]]
          : f.geometry.coordinates.map((poly) => poly[0])
      for (const ring of rings)
        for (const [x, y] of ring) {
          span = Math.max(
            span,
            Math.abs(x - p.center[0]),
            Math.abs(y - p.center[1]) / Math.cos((p.center[1] * Math.PI) / 180),
          )
        }
      return { ...p, diameter: 2 * span }
    })
  const names = new Set(places.map((p) => p.name))
  for (const extra of JSON.parse(bridge?.extraPlaces(next.campusId) ?? "[]")) {
    if (!names.has(extra.name)) places.push(extra)
  }
  if (data) {
    resetModels()
    highlight(rendered?.focusPoi?.id, false)
    map.removeLayer(overlay.layer.id)
    const sources = campusSources(next)
    for (const id of Object.keys(sources)) map.getSource(id).setData(sources[id].data)
  }
  data = next
  const [[w, s], [e, n]] = data.bounds
  map.setMaxBounds([
    [w - 0.006, s - 0.006],
    [e + 0.006, n + 0.006],
  ])
  lookup = new Map(places.map((p) => [p.id, p]))
  overlay = labelLayer(gl, map, labels, next, places, pick)
  map.addLayer(overlay.layer)
}
function applyState(resized = false) {
  if (!ready || disposed || data?.campusId !== state.campusId) return
  const previous = rendered
  const first = !previous || previous.campusId !== state.campusId
  const modeChanged = first || previous.viewMode !== state.viewMode
  const selected = state.focusPoi
  const poi = selected && (lookup.get(selected.id) ?? { ...selected, center: [selected.lng, selected.lat] })
  const changed = first || selected?.id !== previous.focusPoi?.id
  const insets = padding()
  if (!previous || previous.dark !== state.dark) {
    if (mapDark !== state.dark) {
      repaint(map, state.dark)
      mapDark = state.dark
    }
    model?.setDark(state.dark)
  }
  if (changed) {
    if (!first) highlight(previous.focusPoi?.id, false)
    highlight(selected?.id, true)
  }
  if (modeChanged) {
    resetModels()
    if (state.viewMode === "3d") requestModels()
  }
  overlay.update(state, insets, poi)
  rendered = state
  if (state.paused) {
    map.stop()
    return
  }
  const resizedPanel =
    resized ||
    first ||
    previous.topPaddingPx !== state.topPaddingPx ||
    previous.bottomPaddingPx !== state.bottomPaddingPx ||
    previous.rightPaddingPx !== state.rightPaddingPx
  if (!first && previous.resetSeq !== state.resetSeq) {
    move(overview(insets), false)
  } else if (
    state.focusCoord &&
    state.focusCoordSeq &&
    (first || state.focusCoordSeq !== previous.focusCoordSeq)
  ) {
    move(focusCamera(state.viewMode, state.focusCoord, map.getZoom(), insets), false)
  } else if (poi && (changed || modeChanged || resizedPanel || state.focusSeq !== previous.focusSeq)) {
    const space = Math.min(
      canvas.clientWidth - insets.left - insets.right,
      canvas.clientHeight - insets.top - insets.bottom,
    )
    const limit = poi.diameter ? Math.log2((Math.max(88, space * 0.55) * 360) / (512 * poi.diameter)) : 18.8
    move(
      focusCamera(state.viewMode, poi.center, map.getZoom(), insets, limit),
      first,
      changed || !modeChanged,
    )
  } else if (first) {
    move(overview(insets), true)
  } else if (modeChanged || resizedPanel) {
    move(
      {
        padding: insets,
        ...(modeChanged ? modes[state.viewMode] : {}),
        ...(modeChanged && state.viewMode === "3d"
          ? { zoom: Math.max(map.getZoom(), data.campusId === "xiyuan" ? 16.32 : 15.55) }
          : {}),
      },
      false,
      false,
    )
  }
}

let mapDark
function init(initial) {
  mapDark = state.dark
  map = new gl.Map({
    container: canvas,
    style: styleFor(initial, state.dark),
    center: initial.center,
    zoom: 15,
    minZoom: 13.5,
    maxZoom: 18.8,
    ...modes[state.viewMode],
    pixelRatio: Math.min(devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 2),
    fadeDuration: 0,
    maxTileCacheSize: 24,
    attributionControl: false,
    dragPan: { linearity: 0.32, maxSpeed: 1500, deceleration: 2900 },
    touchZoomRotate: true,
    bearingSnap: 6,
    canvasContextAttributes: { antialias: true, powerPreference: "high-performance" },
  })
  map.on("click", selectAt)
  map.on("resize", () => applyState(true))
  map.once("load", () => {
    if (disposed) return
    ready = true
    setCampus(initial)
    if (initial.campusId === state.campusId) applyState()
    else sync()
    bridge?.onMapLoaded()
  })
}
async function sync() {
  const id = state.campusId
  document.documentElement.dataset.theme = state.dark ? "dark" : "light"
  if (disposed || loading === id || (map && !ready)) return
  if (data?.campusId === id) {
    loading = null
    loadJob++
    applyState()
    return
  }
  const ticket = ++loadJob
  loading = id
  try {
    const next = await campusData(id)
    if (disposed || ticket !== loadJob) return
    loading = null
    message.hidden = true
    if (!map) init(next)
    else {
      setCampus(next)
      applyState()
    }
  } catch {
    if (disposed || ticket !== loadJob) return
    campuses.delete(id)
    loading = null
    message.hidden = false
    message.textContent = "离线地图暂时无法显示，请更新系统 WebView 后重试"
    bridge?.onMapLoaded()
  }
}
function dispose() {
  if (disposed) return
  disposed = true
  loadJob++
  modelJob++
  map?.remove()
  labels.replaceChildren()
  overlay = model = map = null
}
window.__kxmMap = {
  updateState(value) {
    if (disposed) return
    const next = typeof value === "string" ? JSON.parse(value) : value
    state = { ...state, ...next }
    sync()
  },
  dispose,
}
window.addEventListener("pagehide", dispose, { once: true })
if (bridge) bridge.onReady()
else sync()
