import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson'
import type { ExpressionSpecification, FillExtrusionLayerSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import type { CampusBuilding, CampusData } from '../campus-map'

type Part = 'podium' | 'parapet' | 'upper-tier' | 'crown' | 'shadow'
type PartProperties = Pick<CampusBuilding, 'id' | 'category'> & { base: number; height: number; part: Part }
type CampusParts = FeatureCollection<Polygon | MultiPolygon, PartProperties>
type Campus3DGeometry = {
  podiums: CampusParts
  upperTiers: CampusParts
  roofAccents: CampusParts
  buildingShadows: CampusParts
}

const landmarkNames: Partial<Record<CampusData['campusId'], RegExp>> = {
  kaiyuan: /^(图书馆|开元会议中心|体育馆|博园|公教[1-5]教学楼|工科[1-6]号楼|文科[12]号楼|致远楼|农医教学楼|龙门实验室|嘉园17号楼|菁园1[56]号楼)$/,
  xiyuan: /^((1|2|3|4|5|9|10)号楼|图书馆|体育馆|科大游泳馆|南九音乐厅|南院食堂（南苑餐厅）|北苑餐厅|中国轴承陈列馆)$/
}

type CampusModel = { geometry: Campus3DGeometry; buildings: CampusData['buildings']; roofs: CampusParts }
const modelCache = new Map<CampusData['campusId'], CampusModel>()

const samePoint = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1]
const cross = (a: Position, b: Position, c: Position) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

function ringMetrics(ring: Position[]) {
  // Work in local coordinates to avoid cancellation at longitude 112°.
  const origin = ring[0]
  let area = 0
  let x = 0
  let y = 0
  for (let i = 1; i < ring.length - 1; i++) {
    const a = ring[i]
    const b = ring[i + 1]
    const weight = cross(origin, a, b)
    area += weight
    x += weight * (a[0] + b[0] - 2 * origin[0])
    y += weight * (a[1] + b[1] - 2 * origin[1])
  }
  if (area === 0) return
  return { area: Math.abs(area), center: [origin[0] + x / (3 * area), origin[1] + y / (3 * area)] }
}

function closeRing(positions: Position[]) {
  const ring: Position[] = []
  for (const point of positions) {
    if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return
    if (!ring.length || !samePoint(ring[ring.length - 1], point)) ring.push(point)
  }
  if (ring.length > 1 && samePoint(ring[0], ring[ring.length - 1])) ring.pop()
  if (ring.length < 3) return
  ring.push(ring[0])
  return ringMetrics(ring) ? ring : undefined
}

function containsPoint(ring: Position[], [x, y]: Position) {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside
  }
  return inside
}

function containsRing(polygon: Position[][], ring: Position[]) {
  for (const [index, boundary] of polygon.entries()) {
    if (ring.some((point) => containsPoint(boundary, point) !== (index === 0))) return false
    if (index > 0 && containsPoint(ring, boundary[0])) return false
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]
      const b = ring[i]
      for (let j = 1; j < boundary.length; j++) {
        const c = boundary[j - 1]
        const d = boundary[j]
        if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
            Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue
        if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return false
      }
    }
  }
  return true
}

function scaleRing(ring: Position[], [x, y]: Position, scale: number) {
  const inset = ring.slice(0, -1).map(([a, b]) => [x + (a - x) * scale, y + (b - y) * scale])
  inset.push(inset[0])
  return inset
}

function roundCorners(ring: Position[]) {
  const rounded: Position[] = []
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1]
    const [a, b] = ring[i]
    rounded.push([x * 0.74 + a * 0.26, y * 0.74 + b * 0.26], [x * 0.26 + a * 0.74, y * 0.26 + b * 0.74])
  }
  rounded.push(rounded[0])
  return rounded
}

function distanceToEdge([x, y]: Position, [ax, ay]: Position, [bx, by]: Position) {
  const dx = bx - ax
  const dy = by - ay
  const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - ax - along * dx, y - ay - along * dy)
}

function insetRing(polygon: Position[][], scale: number, dome = false): Position[] | undefined {
  const [outer, ...holes] = polygon
  const shell = ringMetrics(outer)
  if (!shell) return
  let [x, y] = shell.center.map((value) => value * shell.area)
  let area = shell.area
  for (const hole of holes) {
    const metrics = ringMetrics(hole)
    if (!metrics) continue
    x -= metrics.center[0] * metrics.area
    y -= metrics.center[1] * metrics.area
    area -= metrics.area
  }
  const center = area > 0 ? [x / area, y / area] : shell.center
  const outline = dome && outer.length <= 9 ? roundCorners(outer) : outer
  const inset = scaleRing(outline, center, scale)
  if (containsRing(polygon, inset)) return inset

  // A courtyard or a concave wing can catch a scaled outline. Fit the tier to a solid roof bay.
  const xs = outer.map(([longitude]) => longitude)
  const ys = outer.map(([, latitude]) => latitude)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const dx = (Math.max(...xs) - minX) / 8
  const dy = (Math.max(...ys) - minY) / 8
  let bestPoint = center
  let clearance = 0
  for (let i = 1; i < 8; i++) {
    for (let j = 1; j < 8; j++) {
      const point = [minX + i * dx, minY + j * dy]
      if (!containsPoint(outer, point) || holes.some((hole) => containsPoint(hole, point))) continue
      let distance = Infinity
      for (const ring of polygon) {
        for (let k = 1; k < ring.length; k++) distance = Math.min(distance, distanceToEdge(point, ring[k - 1], ring[k]))
      }
      if (distance > clearance) {
        bestPoint = point
        clearance = distance
      }
    }
  }
  if (clearance === 0) return
  const [cx, cy] = bestPoint
  const half = clearance * scale / Math.SQRT2
  const corner = [cx - half, cy - half]
  const bay = [corner, [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half], corner]
  return dome ? roundCorners(bay) : bay
}

function polygonParts(geometry: Polygon | MultiPolygon) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return polygons.flatMap(([outer, ...holes]) => {
    const shell = outer && closeRing(outer)
    return shell ? [[shell, ...holes.map(closeRing).filter((ring) => ring !== undefined)]] : []
  })
}

function areas(polygons: Position[][][]): Polygon | MultiPolygon {
  return polygons.length === 1
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons }
}

function addPart(collection: CampusParts, building: Pick<CampusBuilding, 'id' | 'category'>,
  geometry: Polygon | MultiPolygon, part: Part, base: number, height: number) {
  collection.features.push({
    type: 'Feature', geometry,
    properties: { id: building.id, category: building.category, part, base, height }
  })
}

const collection = (): CampusParts => ({ type: 'FeatureCollection', features: [] })

function getCampusModel(campus: CampusData): CampusModel {
  const cached = modelCache.get(campus.campusId)
  if (cached) return cached

  const geometry: Campus3DGeometry = {
    podiums: collection(), upperTiers: collection(), roofAccents: collection(), buildingShadows: collection()
  }
  const buildings: CampusData['buildings'] = { type: 'FeatureCollection', features: [] }
  const roofs = collection()
  const modeled = new Set<string>()
  for (const feature of campus.buildings.features) {
    const building = feature.properties
    const { id, name, height } = building
    const polygons = polygonParts(feature.geometry)
    if (!polygons.length || !Number.isFinite(height) || height <= 0) continue
    const footprint = areas(polygons)
    addPart(geometry.buildingShadows, building, footprint, 'shadow', 0, height)

    let base = 0
    if (!building.context && landmarkNames[campus.campusId]?.test(name)) {
      const dome = name === '体育馆' || name === '开元会议中心'
      const tierPolygons: Position[][][] = []
      const crownPolygons: Position[][][] = []
      for (const polygon of polygons) {
        const tier = insetRing(polygon, dome ? 0.84 : 0.78, dome)
        if (!tier) continue
        tierPolygons.push([tier])
        const crown = insetRing([tier], dome ? 0.48 : 2 / 3)
        if (crown) crownPolygons.push([crown])
      }
      if (tierPolygons.length) {
        modeled.add(id)
        base = height * 0.2
        const capTop = height + Math.min(0.8, height * 0.05)
        const tierTop = capTop + height * (dome ? 0.2 : 0.15)
        addPart(geometry.podiums, building, footprint, 'podium', 0, base)
        addPart(roofs, building, footprint, 'parapet', height, capTop)
        addPart(geometry.upperTiers, building, areas(tierPolygons), 'upper-tier', capTop, tierTop)
        if (crownPolygons.length) {
          addPart(geometry.roofAccents, building, areas(crownPolygons), 'crown', tierTop, tierTop + height * 0.08)
        }
      }
    }
    const properties = { ...building, base }
    buildings.features.push({ ...feature, geometry: footprint, properties })
  }

  for (const roof of campus.roofs.features) {
    const properties: typeof roof.properties & { parentId?: string } = roof.properties
    const id = properties.parentId ?? properties.id
    if (!modeled.has(id)) roofs.features.push({ ...roof, properties: { ...properties, id, part: 'parapet' } })
  }
  roofs.features.push(...geometry.podiums.features, ...geometry.upperTiers.features, ...geometry.roofAccents.features)
  const model = { geometry, buildings, roofs }
  modelCache.set(campus.campusId, model)
  return model
}

export function buildCampus3DGeometry(campus: CampusData): Campus3DGeometry {
  return getCampusModel(campus).geometry
}

const lightPalette = {
  background: '#f1eee8', ground: '#f8f5ee', boundary: '#dedbd1', paving: '#eee8de', parking: '#e8e5df', bridge: '#eee4d4',
  green: '#dce8d1', island: '#cddfbe', track: '#cf8d7d', pitch: '#9bc497', stadium: '#b2cbb1', bleachers: '#d6d7ce', sportLine: '#fff9ee',
  water: '#a8d4ee', shallows: '#d0e9f5', shoreline: '#83b9da',
  path: '#f9f5ee', local: '#fffdf8', major: '#ffffff', roadEdge: '#dcd7cf', shadow: '#5a554e',
  context: '#dedbd3', wall: '#e6dfd3', civicWall: '#e5dac8', sportsWall: '#d4dfd7',
  podium: '#d3c8b9', roof: '#f4f0e7', tier: '#eee6d7', civicTier: '#e9ddc8', sportsTier: '#dce7df', crown: '#faf6ee',
  selectedWall: '#6c8ee5', selectedRoof: '#9ab8fb', selectedTier: '#83a3f1', halo: '#597bde', outline: '#fafcff'
}

const darkPalette: typeof lightPalette = {
  background: '#181f28', ground: '#232c36', boundary: '#3c4853', paving: '#303943', parking: '#2a333f', bridge: '#414852',
  green: '#293e39', island: '#314a41', track: '#68404a', pitch: '#315a4c', stadium: '#364c4b', bleachers: '#404952', sportLine: '#aab6ae',
  water: '#1c3b57', shallows: '#305773', shoreline: '#416482',
  path: '#39434e', local: '#45505d', major: '#535f70', roadEdge: '#202730', shadow: '#080c12',
  context: '#3e4651', wall: '#4f5966', civicWall: '#58606b', sportsWall: '#405b5c',
  podium: '#414955', roof: '#697583', tier: '#626e7d', civicTier: '#6b7480', sportsTier: '#537271', crown: '#81909e',
  selectedWall: '#547bdd', selectedRoof: '#9cb8fc', selectedTier: '#7a9bf2', halo: '#7798f1', outline: '#cbdcff'
}

const kind: ExpressionSpecification = ['get', 'kind']
const part: ExpressionSpecification = ['get', 'part']
const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false]

function extrusion(id: string, source: string, color: ExpressionSpecification,
  opacity: number | ExpressionSpecification = 1): FillExtrusionLayerSpecification {
  return {
    id, source, type: 'fill-extrusion',
    paint: {
      'fill-extrusion-color': color,
      'fill-extrusion-base': ['number', ['get', 'base'], 0],
      'fill-extrusion-height': ['number', ['get', 'height']],
      'fill-extrusion-opacity': opacity,
      'fill-extrusion-vertical-gradient': true
    }
  }
}

function roadLayers(palette: typeof lightPalette): LayerSpecification[] {
  const hierarchy = [
    { kind: 'path', far: 0.8, near: 2.6, color: palette.path },
    { kind: 'campus', far: 1.8, near: 6.5, color: palette.local },
    { kind: 'major', far: 3.7, near: 12.5, color: palette.major }
  ]
  return hierarchy.flatMap((road) => [true, false].map((casing): LayerSpecification => ({
    id: `roads-${road.kind}${casing ? '-casing' : ''}`,
    type: 'line', source: 'roads', filter: ['==', kind, road.kind],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': casing ? palette.roadEdge : road.color,
      'line-width': ['interpolate', ['linear'], ['zoom'], 14, road.far + (casing ? 0.6 : 0), 18, road.near + (casing ? 1.5 : 0)]
    }
  })))
}

export function buildCampus3DStyle(dark: boolean, campus: CampusData): StyleSpecification {
  const { geometry, buildings, roofs } = getCampusModel(campus)
  const p = dark ? darkPalette : lightPalette
  const buildingLayer = extrusion('buildings-3d', 'buildings', ['case', selected, p.selectedWall,
    ['boolean', ['get', 'context'], false], p.context,
    ['match', ['get', 'category'], ['library', 'admin'], p.civicWall, ['sports', 'bath'], p.sportsWall, p.wall]])
  // MapLibre indexes zero-opacity extrusions for hit testing. Keep all roof parts in the layer
  // KaiyuanMap listens to, while the dedicated layers paint the upper tiers and crowns.
  const roofLayer = extrusion('building-roofs', 'roofs', ['case', selected,
    ['case', ['==', part, 'podium'], p.selectedWall, p.selectedRoof],
    ['case', ['==', part, 'podium'], p.podium, p.roof]], ['match', part, ['upper-tier', 'crown'], 0, 1])

  return {
    version: 8,
    light: { anchor: 'map', color: dark ? '#e2ecff' : '#fff8ec', position: [1.2, 315, 43], intensity: dark ? 0.4 : 0.48 },
    sources: {
      campus: { type: 'geojson', data: campus.campus },
      green: { type: 'geojson', data: campus.green },
      surfaces: { type: 'geojson', data: campus.surfaces },
      water: { type: 'geojson', data: campus.water },
      roads: { type: 'geojson', data: campus.roads },
      'building-shadows': { type: 'geojson', data: geometry.buildingShadows },
      buildings: { type: 'geojson', data: buildings, promoteId: 'id' },
      // Feature state is source-local. Sharing roofs also lets the current selection handler color every tier.
      roofs: { type: 'geojson', data: roofs, promoteId: 'id' }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.background } },
      { id: 'campus-ground', type: 'fill', source: 'campus', paint: { 'fill-color': p.ground } },
      { id: 'campus-outline', type: 'line', source: 'campus', paint: { 'line-color': p.boundary, 'line-width': 1 } },
      {
        id: 'paved-areas', type: 'fill', source: 'surfaces', filter: ['!=', kind, 'bridge'],
        paint: { 'fill-color': ['match', kind, 'parking', p.parking, p.paving], 'fill-outline-color': p.boundary }
      },
      {
        id: 'green-areas', type: 'fill', source: 'green',
        paint: { 'fill-color': ['match', kind, 'track', p.track, 'pitch', p.pitch, 'stadium', p.stadium,
          'bleachers', p.bleachers, 'island', p.island, p.green] }
      },
      {
        id: 'sport-outline', type: 'line', source: 'green', filter: ['match', kind, ['track', 'pitch', 'stadium'], true, false],
        paint: { 'line-color': p.sportLine, 'line-opacity': 0.75, 'line-width': 0.9 }
      },
      { id: 'water-areas', type: 'fill', source: 'water', paint: { 'fill-color': p.water } },
      {
        id: 'water-shallows', type: 'line', source: 'water', layout: { 'line-join': 'round' },
        paint: { 'line-color': p.shallows, 'line-offset': 1.5, 'line-width': 2.2, 'line-opacity': 0.72 }
      },
      { id: 'shoreline', type: 'line', source: 'water', paint: { 'line-color': p.shoreline, 'line-width': 0.9 } },
      ...roadLayers(p),
      {
        id: 'bridge-decks', type: 'fill', source: 'surfaces', filter: ['==', kind, 'bridge'],
        paint: { 'fill-color': p.bridge, 'fill-outline-color': p.boundary }
      },
      {
        id: 'building-contact-shadow', type: 'line', source: 'building-shadows', layout: { 'line-join': 'round' },
        paint: { 'line-color': p.shadow, 'line-opacity': dark ? 0.36 : 0.20, 'line-width': 3,
          'line-blur': 1.2, 'line-translate': [1.2, 1.7], 'line-translate-anchor': 'map' }
      },
      {
        id: 'building-selected-halo', type: 'line', source: 'buildings', filter: ['==', ['get', 'id'], '__none__'],
        layout: { 'line-join': 'round' }, paint: { 'line-color': p.halo, 'line-width': 5, 'line-blur': 1, 'line-opacity': 0.54 }
      },
      {
        id: 'building-selected-outline', type: 'line', source: 'buildings', filter: ['==', ['get', 'id'], '__none__'],
        layout: { 'line-join': 'round' }, paint: { 'line-color': p.outline, 'line-width': 1.5 }
      },
      buildingLayer,
      roofLayer,
      {
        ...extrusion('landmarks-upper-tier', 'roofs', ['case', selected, p.selectedTier,
          ['match', ['get', 'category'], ['library', 'admin'], p.civicTier, 'sports', p.sportsTier, p.tier]]),
        filter: ['==', part, 'upper-tier']
      },
      {
        ...extrusion('landmarks-crown', 'roofs', ['case', selected, p.selectedRoof, p.crown]),
        filter: ['==', part, 'crown']
      }
    ]
  }
}
