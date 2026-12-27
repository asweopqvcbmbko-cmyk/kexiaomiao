import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CAMPUS_DATA_MAP, type BuildingCategory, type MapCampusId } from '../campus-map'
import { patchArchitecturalFacadeNight, patchArchitecturalRoofNight, type NightUniform } from './campus-night-shaders'

/**
 * 全校区真实轮廓贴合 3D 建筑超精细化引擎（开元 65 栋 + 西苑 68 栋全覆盖，仅占 ~6 个合并 Draw Call！）
 * 按每一栋楼真实的 GeoJSON 多边形轮廓 + 实测 GLB 精确屋顶高度，生成毫米级贴合建筑构架：
 *  1. 沿真实多边形外框（完美贴合 L/U/H/回字形建筑）：突出石材檐口线脚（Cornice）+ 屋顶女儿墙压顶（Parapet + Coping）
 *  2. 教学/实验/办公/行政楼：1F/2F 基座腰线（String Course）+ 双核心电梯/楼梯机房塔楼 + 钢架玻璃坡屋顶采光天窗脊 + 金属百叶空调设备间 + 悬挑玻璃门厅雨棚
 *  3. 全部学生宿舍楼（西苑 1–11 号公寓 & 开元嘉园/菁园/乾园 35 栋）：南/北立面 3D 立体阳台隔板肋条 + 屋顶双楼梯间塔楼 + 屋顶斜列太阳能集热器与不锈钢保温水箱阵
 *  4. 食堂与浴池：阶梯式暖光高侧窗天窗亭 + 厨房排风帽 + 入口雨棚
 *  5. 所有构件按 6 种共享 PBR 材质通过 mergeGeometries() 静态合并，零额外包体膨胀、极低 GPU 开销！
 */

// 开元 GLB（kaiyuan-v12/buildings.glb）采用 111320 m/deg 球面墨卡托比例，
// 西苑 GLB（xiyuan_campus_rest.glb）采用 110540 m/deg WGS84 纬度比例；按校区精确匹配，消除南北向屋顶漂移。
const DEG_LAT_M_BY_CAMPUS: Record<MapCampusId, number> = {
  kaiyuan: 111320,
  xiyuan: 110540
}
const degLonM = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

type Pt2 = [number, number]

interface ObbInfo {
  cx: number
  cz: number
  w: number // 长边
  d: number // 短边
  ux: number
  uz: number
  vx: number
  vz: number
  yaw: number // rotation.y 使局部 +X 对齐长边 (ux, uz)
}

function ringToMeters(ring: number[][], origin: [number, number], degLatM: number): Pt2[] {
  const lonM = degLonM(origin[1])
  const n =
    ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring.length - 1
      : ring.length
  const pts: Pt2[] = []
  for (let i = 0; i < n; i++) {
    pts.push([(ring[i][0] - origin[0]) * lonM, -(ring[i][1] - origin[1]) * degLatM])
  }
  return pts
}

function signedArea2D(pts: Pt2[]): number {
  let a = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]
  }
  return a * 0.5
}

function pointInPoly(px: number, pz: number, pts: Pt2[]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0]
    const zi = pts[i][1]
    const xj = pts[j][0]
    const zj = pts[j][1]
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function pointInPolyWithHoles(px: number, pz: number, pts: Pt2[], holes: Pt2[][]): boolean {
  if (!pointInPoly(px, pz, pts)) return false
  for (const hole of holes) {
    if (pointInPoly(px, pz, hole)) return false
  }
  return true
}

function rectFitsInside(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  ux: number,
  uz: number,
  vx: number,
  vz: number,
  pts: Pt2[],
  holes: Pt2[][] = []
): boolean {
  const checks: readonly [number, number][] = [
    [0, 0],
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
    [-halfW, 0],
    [halfW, 0],
    [0, -halfD],
    [0, halfD]
  ]
  for (const [lu, lv] of checks) {
    const px = cx + lu * ux + lv * vx
    const pz = cz + lu * uz + lv * vz
    if (!pointInPolyWithHoles(px, pz, pts, holes)) return false
  }
  return true
}

function fitOrientedBox(pts: Pt2[]): ObbInfo | null {
  if (pts.length < 3) return null
  let best: (ObbInfo & { area: number }) | null = null
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const len = Math.hypot(dx, dz)
    if (len < 2.0) continue
    const ux = dx / len
    const uz = dz / len
    const vx = -uz
    const vz = ux
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity
    for (const [x, z] of pts) {
      const u = x * ux + z * uz
      const v = x * vx + z * vz
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    const w = maxU - minU
    const d = maxV - minV
    const area = w * d
    if (!best || area < best.area) {
      const cu = (minU + maxU) * 0.5
      const cv = (minV + maxV) * 0.5
      best = {
        cx: cu * ux + cv * vx,
        cz: cu * uz + cv * vz,
        w,
        d,
        ux,
        uz,
        vx,
        vz,
        yaw: Math.atan2(-uz, ux),
        area
      }
    }
  }
  if (!best) return null
  if (best.d > best.w) {
    const tmp = best.w
    best.w = best.d
    best.d = tmp
    const oux = best.ux
    const ouz = best.uz
    best.ux = best.vx
    best.uz = best.vz
    best.vx = -oux
    best.vz = -ouz
    best.yaw = Math.atan2(-best.uz, best.ux)
  }
  return best
}

type BucketKey = 'stone' | 'darkMetal' | 'steel' | 'bronze' | 'glass' | 'warmGlow'

/** 标准化非索引几何以便安全批量 mergeGeometries */
function makeNormalizedBox(
  w: number,
  h: number,
  d: number,
  tx: number,
  ty: number,
  tz: number,
  rotY = 0,
  rotX = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const nonIdx = g.index ? g.toNonIndexed() : g
  if (nonIdx !== g) g.dispose()
  const mat4 = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0, 'YXZ'))
  mat4.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(1, 1, 1))
  nonIdx.applyMatrix4(mat4)
  return nonIdx
}

function makeNormalizedCylinder(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  tx: number,
  ty: number,
  tz: number,
  rotY = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs)
  const nonIdx = g.index ? g.toNonIndexed() : g
  if (nonIdx !== g) g.dispose()
  const mat4 = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, rotZ, 'YXZ'))
  mat4.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(1, 1, 1))
  nonIdx.applyMatrix4(mat4)
  return nonIdx
}

/** 实测精确 GLB 屋顶基准高度表（严格对齐 xiyuan_campus_rest.glb 与 kaiyuan-v12/buildings.glb 顶点） */
function resolveExactRoofY(
  campusId: MapCampusId,
  id: string,
  category: BuildingCategory,
  geoHeight: number
): number | null {
  if (campusId === 'xiyuan') {
    // 8 栋独立精雕英雄建筑 + 露天泳池由 hero-architecture 专属精雕，跳过通用批处理
    const SKIP_XY = new Set([
      'w-367116323', // 1号楼
      'w-367116407', // 北苑餐厅
      'w-370032572', // 图书馆
      'w-370032573', // 5号楼
      'w-370032574', // 6号楼
      'w-370032576', // 体育馆
      'w-370032580', // 3号楼
      'w-370032632', // 4号楼
      'w-370032528', // 露天游泳池
      'w-370032616'  // xiyuan_campus_rest.glb 中无此体块，跳过以杜绝悬空屋顶框
    ])
    if (SKIP_XY.has(id)) return null
    // xiyuan_campus_rest.glb 实测：建筑主女儿墙顶为 geoHeight + 0.65（+1.78 为屋顶中央楼梯间机房顶高，不能用作整圈挑檐基准）
    if (id === 'w-370032624') return 5.23
    if (id === 'w-370032642') return 9.45
    return geoHeight + 0.65
  }

  // 开元校区（图书馆、会议中心、体育馆由 hero-architecture 专属精雕，公教 1-5 走多边形精雕+天窗脊）
  const SKIP_KY = new Set([
    'r-14261355',   // 图书馆
    'b-953701612',  // 开元会议中心
    'b-953701618',  // 老体育馆
    'w-1071038446', // 新体育馆
    'b-713711594',  // 博园（closeup.glb 已含完整中式屋面）
    'gongjiao-corridor'
  ])
  if (SKIP_KY.has(id)) return null
  if (/^gongjiao-[1-5]$/.test(id)) return 21.40
  if (id === 'r-14295483') return 24.40 // 工科2号楼
  // kaiyuan-v12/buildings.glb 实测：外墙顶为 geoHeight，女儿墙顶为 geoHeight + 1.20（+3.40 为中央楼梯间顶高，曾导致全校整圈屋顶挑檐悬空 2.2m）
  return geoHeight + 1.20
}

export interface CampusDetailBundle {
  group: THREE.Group
  applyDark: (isDark: boolean) => void
  dispose: () => void
}

/**
 * 构建全校区真实多边形贴合建筑超精细化几何包（静态合批，极低 Draw Call）
 */
export function buildCampusArchitecturalDetails(
  campusId: MapCampusId,
  origin: [number, number],
  initialDark: boolean,
  nightUniform: NightUniform
): CampusDetailBundle {
  const root = new THREE.Group()
  root.name = `${campusId}-arch-super-details`

  const buckets: Record<BucketKey, THREE.BufferGeometry[]> = {
    stone: [],
    darkMetal: [],
    steel: [],
    bronze: [],
    glass: [],
    warmGlow: []
  }

  const pushBox = (
    key: BucketKey,
    w: number,
    h: number,
    d: number,
    tx: number,
    ty: number,
    tz: number,
    rotY = 0,
    rotX = 0
  ) => {
    buckets[key].push(makeNormalizedBox(w, h, d, tx, ty, tz, rotY, rotX))
  }

  const pushCyl = (
    key: BucketKey,
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    tx: number,
    ty: number,
    tz: number,
    rotY = 0,
    rotZ = 0
  ) => {
    buckets[key].push(makeNormalizedCylinder(rTop, rBot, h, segs, tx, ty, tz, rotY, rotZ))
  }

  const degLatM = DEG_LAT_M_BY_CAMPUS[campusId]
  const campus = CAMPUS_DATA_MAP[campusId]
  const inCampusFeatures = campus.buildings.features.filter((f) => !f.properties?.context)

  for (const feat of inCampusFeatures) {
    const props = feat.properties
    if (!props) continue
    const roofY = resolveExactRoofY(campusId, props.id, props.category, props.height)
    if (roofY === null) continue

    const rawRings =
      feat.geometry.type === 'Polygon'
        ? feat.geometry.coordinates
        : feat.geometry.coordinates[0]
    const rawRing = rawRings?.[0]
    if (!rawRing || rawRing.length < 4) continue

    const pts = ringToMeters(rawRing, origin, degLatM)
    const holes = (rawRings?.slice(1) ?? [])
      .filter((r) => r && r.length >= 4)
      .map((r) => ringToMeters(r, origin, degLatM))
    const polyArea = Math.abs(signedArea2D(pts))
    if (polyArea < 65) continue

    const obb = fitOrientedBox(pts)
    if (!obb) continue

    // 确定多边形外法线方向（符号面积 > 0 时右手法向向外，否则取反）
    const areaSign = signedArea2D(pts) >= 0 ? 1 : -1
    const isDorm = props.category === 'dorm'
    const isAcademic = props.category === 'teaching' || props.category === 'lab' || props.category === 'admin'
    const isDining = props.category === 'dining' || props.category === 'bath'
    const isGongjiao = /^gongjiao-[1-5]$/.test(props.id)

    // 1. 沿真实多边形每一条边铺设：突出石材挑檐线脚 + 屋顶女儿墙压顶 + 教学楼 1F/2F 腰线 + 宿舍立体阳台隔墙肋条
    let longestEdgeLen = 0
    let entranceEdge: { mx: number; mz: number; nx: number; nz: number; yaw: number; len: number } | null = null

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const len = Math.hypot(dx, dz)
      if (len < 1.8) continue
      const ex = dx / len
      const ez = dz / len
      // 外法线 (nx, nz)
      const nx = ez * areaSign
      const nz = -ex * areaSign
      // 若计算法线指向多边形内部则翻转
      const mx = (a[0] + b[0]) * 0.5
      const mz = (a[1] + b[1]) * 0.5
      const testOut = pointInPoly(mx + nx * 0.6, mz + nz * 0.6, pts)
      const outX = testOut ? -nx : nx
      const outZ = testOut ? -nz : nz
      const edgeYaw = Math.atan2(-ez, ex)

      // (a) 屋顶突出石材檐口线脚（Cornice overhang，立体阴影轮廓来源！）
      pushBox(
        'stone',
        len + 0.55,
        0.38,
        0.72,
        mx + outX * 0.22,
        roofY - 0.14,
        mz + outZ * 0.22,
        edgeYaw
      )

      // (b) 屋顶女儿墙墙体 + 顶盖浅石材压顶（Parapet + Coping）
      const paraH = isAcademic ? 0.78 : 0.62
      pushBox(
        'darkMetal',
        len + 0.12,
        paraH,
        0.44,
        mx - outX * 0.22,
        roofY + paraH * 0.5,
        mz - outZ * 0.22,
        edgeYaw
      )
      pushBox(
        'stone',
        len + 0.28,
        0.18,
        0.58,
        mx - outX * 0.22,
        roofY + paraH + 0.08,
        mz - outZ * 0.22,
        edgeYaw
      )

      // (c) 教学/实验/行政楼：1F/2F 基座突出石材腰线 + 竖向壁柱（仅在长立面，避免杂乱）
      if (isAcademic && roofY >= 16 && len >= 14) {
        pushBox(
          'stone',
          len + 0.32,
          0.34,
          0.42,
          mx + outX * 0.16,
          4.25,
          mz + outZ * 0.16,
          edgeYaw
        )
        // 每 12.5m 一道浅突出建筑壁柱（增强楼宇立面垂直节奏与光影深度）
        if (len >= 22 && !isGongjiao) {
          const bays = Math.min(8, Math.floor(len / 12.5))
          const span = len - 5.0
          for (let k = 0; k <= bays; k++) {
            const t = bays > 0 ? k / bays - 0.5 : 0
            const px = mx + ex * (t * span) + outX * 0.18
            const pz = mz + ez * (t * span) + outZ * 0.18
            pushBox('stone', 0.56, roofY - 4.8, 0.44, px, 4.4 + (roofY - 4.8) * 0.5, pz, edgeYaw)
          }
        }
      }

      // (d) 宿舍楼：立体阳台分户隔板肋条（每 4.6m 一道，真实还原高校宿舍阳台秩序感！）
      if (isDorm && len >= 22 && roofY >= 14) {
        const finCount = Math.min(18, Math.floor((len - 4.0) / 4.8))
        const span = len - 4.8
        for (let k = 0; k <= finCount; k++) {
          const t = finCount > 0 ? k / finCount - 0.5 : 0
          const fx = mx + ex * (t * span) + outX * 0.26
          const fz = mz + ez * (t * span) + outZ * 0.26
          pushBox('stone', 0.28, roofY - 4.2, 0.62, fx, 3.8 + (roofY - 4.2) * 0.5, fz, edgeYaw)
        }
        // 顶层阳台雨棚挑板
        pushBox(
          'stone',
          len - 1.5,
          0.22,
          0.78,
          mx + outX * 0.34,
          roofY - 1.15,
          mz + outZ * 0.34,
          edgeYaw
        )
      }

      // 记录朝南（outZ > 0.25）或最长的门厅入口边
      const score = len * (outZ > 0.2 ? 1.45 : 1.0)
      if (len >= 16 && score > longestEdgeLen) {
        longestEdgeLen = score
        entranceEdge = { mx, mz, nx: outX, nz: outZ, yaw: edgeYaw, len }
      }
    }

    // 2. 主立面 3D 悬挑玻璃-深铜门厅雨棚与对称石材入口柱（让每栋主要教学楼/宿舍/餐厅都有清晰出入口！）
    if (entranceEdge && (isAcademic || isDining || (isDorm && obb.w >= 48)) && props.name) {
      const { mx, mz, nx, nz, yaw, len } = entranceEdge
      const canW = Math.min(len * 0.28, isAcademic ? 11.8 : isDining ? 12.6 : 7.8)
      const canD = isAcademic ? 3.8 : 3.2
      const canY = isDorm ? 3.85 : 4.45
      // 悬挑深铜顶框
      pushBox('bronze', canW, 0.38, canD, mx + nx * (canD * 0.5), canY, mz + nz * (canD * 0.5), yaw)
      // 门厅顶棚透光玻璃嵌板
      pushBox('glass', canW - 0.6, 0.14, canD - 0.5, mx + nx * (canD * 0.5), canY + 0.16, mz + nz * (canD * 0.5), yaw)
      // 檐底暖金灯槽
      pushBox('warmGlow', canW - 1.0, 0.14, 0.24, mx + nx * (canD - 0.2), canY - 0.22, mz + nz * (canD - 0.2), yaw)
      // 左右两根石材方柱
      const tx = Math.cos(yaw)
      const tz = -Math.sin(yaw)
      for (const side of [-1, 1]) {
        const colOff = side * (canW * 0.44)
        pushBox(
          'stone',
          0.55,
          canY,
          0.55,
          mx + tx * colOff + nx * (canD - 0.45),
          canY * 0.5,
          mz + tz * colOff + nz * (canD - 0.45),
          yaw
        )
      }
      // 入口两级花岗岩踏步
      pushBox('stone', canW + 1.4, 0.34, canD + 1.2, mx + nx * ((canD + 1.2) * 0.5), 0.17, mz + nz * ((canD + 1.2) * 0.5), yaw)
    }

    // 3. 屋顶真实建筑构筑物（100% 校验 9 点落入真实多边形内部，绝不悬空越界！）
    const { cx, cz, w, d, ux, uz, vx, vz, yaw } = obb
    if (polyArea < 210 || d < 8.2) continue

    if (isDorm) {
      // (a) 宿舍楼：双楼梯间设备塔楼（沿长轴 ±0.28 处）
      const coreW = Math.min(7.2, w * 0.13)
      const coreD = Math.min(5.2, d * 0.44)
      for (const frac of w >= 42 ? [-0.28, 0.28] : [0]) {
        const px = cx + ux * (w * frac)
        const pz = cz + uz * (w * frac)
        if (rectFitsInside(px, pz, coreW * 0.5 + 0.9, coreD * 0.5 + 0.9, ux, uz, vx, vz, pts, holes)) {
          pushBox('stone', coreW, 2.35, coreD, px, roofY + 1.18, pz, yaw)
          pushBox('darkMetal', coreW + 0.65, 0.32, coreD + 0.65, px, roofY + 2.48, pz, yaw)
          pushBox('warmGlow', coreW * 0.68, 0.24, coreD + 0.08, px, roofY + 1.85, pz, yaw)
        }
      }

      // (b) 宿舍屋顶标志性成排斜置太阳能集热器 + 不锈钢保温水箱（中国高校宿舍最具辨识度的真实细节！）
      const bankSlots = w >= 65 ? [-0.36, -0.12, 0.12, 0.36] : w >= 38 ? [-0.14, 0.14] : [0]
      for (const slot of bankSlots) {
        if (w >= 42 && Math.abs(Math.abs(slot) - 0.28) < 0.07) continue
        const sx = cx + ux * (w * slot)
        const sz = cz + uz * (w * slot)
        const bankW = Math.min(9.5, w * 0.16)
        const bankD = Math.min(3.4, d * 0.34)
        if (rectFitsInside(sx, sz, bankW * 0.5 + 1.2, bankD * 0.5 + 1.2, ux, uz, vx, vz, pts, holes)) {
          // 深蓝黑斜置真空管集热板
          pushBox('darkMetal', bankW, 0.18, bankD, sx, roofY + 0.86, sz, yaw, 0.44)
          // 顶部横置高亮不锈钢圆柱保温水箱（在银白月光与 PMREM 下闪现金属高光！）
          pushCyl('steel', 0.36, 0.36, bankW * 0.92, 8, sx - vx * (bankD * 0.36), roofY + 1.48, sz - vz * (bankD * 0.36), yaw, Math.PI / 2)
        }
      }
    } else if (isAcademic || isDining) {
      // (a) 教学楼 / 实验楼 / 餐厅：中央钢架坡面玻璃采光天窗脊（带深铜结构肋 + 柔和中庭暖内透）
      const skyW = Math.min(w * 0.44, isGongjiao ? 38.0 : isDining ? 28.0 : 32.0)
      const skyD = Math.min(d * 0.34, isDining ? 9.2 : 6.4)
      if (skyW >= 10 && skyD >= 3.2 && rectFitsInside(cx, cz, skyW * 0.5 + 1.4, skyD * 0.5 + 1.4, ux, uz, vx, vz, pts, holes)) {
        // 天窗基座墙与暖光中庭带
        pushBox('darkMetal', skyW, 0.95, skyD, cx, roofY + 0.48, cz, yaw)
        pushBox('warmGlow', skyW - 0.6, 0.36, skyD + 0.08, cx, roofY + 0.62, cz, yaw)
        // 双坡玻璃采光顶面
        const slopeH = skyD * 0.54
        const pitch = 0.32
        for (const side of [-1, 1]) {
          const off = side * (skyD * 0.25)
          pushBox(
            'glass',
            skyW - 0.3,
            0.14,
            slopeH,
            cx + vx * off,
            roofY + 1.28,
            cz + vz * off,
            yaw,
            side * pitch
          )
        }
        // 中央屋脊梁与 5–9 道外部深铜天窗钢结构肋
        pushBox('bronze', skyW + 0.2, 0.26, 0.28, cx, roofY + 1.72, cz, yaw)
        const ribs = Math.max(4, Math.min(9, Math.round(skyW / 4.2)))
        for (let r = 0; r <= ribs; r++) {
          const ru = (r / ribs - 0.5) * skyW
          pushBox('bronze', 0.22, 0.88, skyD + 0.16, cx + ux * ru, roofY + 1.24, cz + uz * ru, yaw)
        }
      }

      // (b) 两侧对称石材电梯机房塔楼 + 金属百叶空调冷却机组
      const pentW = Math.min(8.2, w * 0.14)
      const pentD = Math.min(6.0, d * 0.36)
      for (const side of [-1, 1]) {
        const px = cx + ux * (side * w * 0.33)
        const pz = cz + uz * (side * w * 0.33)
        if (rectFitsInside(px, pz, pentW * 0.5 + 1.2, pentD * 0.5 + 1.2, ux, uz, vx, vz, pts, holes)) {
          pushBox('stone', pentW, 2.55, pentD, px, roofY + 1.28, pz, yaw)
          pushBox('darkMetal', pentW + 0.72, 0.34, pentD + 0.72, px, roofY + 2.68, pz, yaw)
          // 空调百叶散热箱（拉丝钢材质）
          const hvacX = px - ux * (side * (pentW * 0.68))
          const hvacZ = pz - uz * (side * (pentW * 0.68))
          if (rectFitsInside(hvacX, hvacZ, 2.2, 1.8, ux, uz, vx, vz, pts, holes)) {
            pushBox('steel', 2.8, 1.35, 2.2, hvacX, roofY + 0.68, hvacZ, yaw)
            pushBox('bronze', 2.9, 0.22, 2.3, hvacX, roofY + 1.38, hvacZ, yaw)
          }
        }
      }
    } else {
      // 其他综合楼/实验辅楼/医院/宾馆：简洁楼梯机房 + 屋顶金属空调单元
      const boxW = Math.min(7.0, w * 0.24)
      const boxD = Math.min(5.2, d * 0.38)
      if (rectFitsInside(cx, cz, boxW * 0.5 + 1.2, boxD * 0.5 + 1.2, ux, uz, vx, vz, pts, holes)) {
        pushBox('stone', boxW, 1.95, boxD, cx, roofY + 0.98, cz, yaw)
        pushBox('darkMetal', boxW + 0.55, 0.28, boxD + 0.55, cx, roofY + 2.06, cz, yaw)
      }
    }
  }

  // 构建 6 种共享 PBR 材质（移除冗余 map/normalMap 复用全校唯一 Facade/Roof 着色器变体，避免重复编译）
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xa49c8e,
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.28
  })
  patchArchitecturalFacadeNight(stoneMat, nightUniform, { style: 'stone', warmStrength: 0.24, isLandmark: false, eaveHeight: 22.0 })

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c384a,
    roughness: 0.68,
    metalness: 0.12,
    envMapIntensity: 0.56
  })
  patchArchitecturalRoofNight(darkMetalMat, nightUniform, { isPitched: false, isLandmark: false })

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x7e94ad,
    roughness: 0.26,
    metalness: 0.82,
    envMapIntensity: 2.10
  })

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x483628,
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 1.35
  })

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1b304a,
    emissive: 0x8f6232,
    emissiveIntensity: initialDark ? 0.34 : 0.0,
    roughness: 0.08,
    metalness: 0.24,
    envMapIntensity: 2.20
  })

  const warmGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffd082,
    transparent: true,
    opacity: 0.68,
    toneMapped: false
  })

  const matMap: Record<BucketKey, THREE.Material> = {
    stone: stoneMat,
    darkMetal: darkMetalMat,
    steel: steelMat,
    bronze: bronzeMat,
    glass: glassMat,
    warmGlow: warmGlowMat
  }

  const ownedGeos: THREE.BufferGeometry[] = []
  const ownedMats: THREE.Material[] = Object.values(matMap)
  let warmGlowMesh: THREE.Mesh | null = null

  for (const key of Object.keys(buckets) as BucketKey[]) {
    const list = buckets[key]
    if (!list.length) continue
    const merged = mergeGeometries(list, false)
    for (const g of list) g.dispose()
    if (!merged) continue
    ownedGeos.push(merged)
    const mesh = new THREE.Mesh(merged, matMap[key])
    mesh.name = `${campusId}-detail-${key}`
    mesh.castShadow = key === 'stone' || key === 'darkMetal'
    mesh.receiveShadow = key !== 'warmGlow'
    // 置入 Layer 2：主相机与静态阴影全量渲染，平面镜面反射通道跳过细小屋顶/阳台构件，免编译 6 套重复镜像着色器！
    mesh.layers.set(2)
    mesh.frustumCulled = true
    if (key === 'warmGlow') {
      mesh.visible = initialDark
      warmGlowMesh = mesh
    }
    root.add(mesh)
  }

  const applyDark = (isDark: boolean) => {
    if (warmGlowMesh) warmGlowMesh.visible = isDark
    glassMat.emissiveIntensity = isDark ? 0.34 : 0.0
    glassMat.color.setHex(isDark ? 0x1b304a : 0x7ea7c8)
    steelMat.color.setHex(isDark ? 0x7e94ad : 0xc0cad4)
  }
  applyDark(initialDark)

  return {
    group: root,
    applyDark,
    dispose() {
      ownedGeos.forEach((g) => g.dispose())
      ownedMats.forEach((m) => m.dispose())
    }
  }
}
