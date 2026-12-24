import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import { MercatorCoordinate } from 'maplibre-gl'
import { XIYUAN_TREES } from './xiyuan-3d-trees-data'
import { XIYUAN_REST_IDS } from './xiyuan-3d-rest-ids'
import { XIYUAN_WUTONG_TREES, XIYUAN_SNACK_LANTERNS } from './xiyuan-3d-extras-data'

export const XIYUAN_3D_LAYER_ID = 'xiyuan-v1-3d-models'

/**
 * 西苑校区 3D 模型原点（与 xiyuan-campus.json center 一致）
 * axes: ["east", "up", "south"], units: "m"
 */
export const XIYUAN_3D_ORIGIN: [number, number] = [112.3674, 34.6634]

export interface XiyuanModelPlacement {
  id: string
  file: string
  eastM: number
  southM: number
  rotYDeg: number
  scale?: number
}

/**
 * 西苑首批 10 栋核心地标建筑摆放表（坐标由 xiyuan-campus.json 真实轮廓中心换算）
 * 所有 GLB 在 Blender 中正面朝 -Y（glTF 导出后正面朝 +Z 即正南），rotYDeg 按校园路网方位角对齐。
 */
export const XIYUAN_3D_PLACEMENTS: readonly XiyuanModelPlacement[] = [
  { id: 'w-367116323', file: 'w-367116323_main_building.glb', eastM: -87.26, southM: -216.09, rotYDeg: -18.37 },
  { id: 'w-367116407', file: 'w-367116407_food_plaza.glb', eastM: 22.58, southM: -243.50, rotYDeg: -19.43 },
  { id: 'w-370032572', file: 'w-370032572_library.glb', eastM: -95.01, southM: 15.93, rotYDeg: -19.06 },
  { id: 'w-370032573', file: 'w-370032573_vehicle_college.glb', eastM: -128.76, southM: 171.01, rotYDeg: -17.69 },
  { id: 'w-370032574', file: 'w-370032574_corner_stairs_b6.glb', eastM: 124.22, southM: 116.93, rotYDeg: -19.59 },
  { id: 'w-370032576', file: 'w-370032576_gymnasium.glb', eastM: -167.69, southM: 258.48, rotYDeg: 70.47, scale: 0.90 },
  { id: 'w-370032580', file: 'w-370032580_academic_b3.glb', eastM: 17.99, southM: 125.13, rotYDeg: 160.62 },
  { id: 'w-370032632', file: 'w-370032632_admin_building.glb', eastM: -124.84, southM: 113.03, rotYDeg: -18.73 },
  // 校门独立地标（西苑南院北门：西苑路 × 玉兰路交口 [112.36820, 34.66389]）
  { id: 'poi-xiyuan-gate-south-north', file: 'xiyuan_main_gate.glb', eastM: 73.24, southM: -54.16, rotYDeg: 161.50 },
  // 西苑北院北门 / 西苑公寓门区 [112.36685, 34.66732]
  { id: 'poi-xiyuan-gate-north-north', file: 'xiyuan_west_gate.glb', eastM: -50.35, southM: -433.32, rotYDeg: 161.50 }
]

/** 按 xiyuan-campus.json 真实轮廓批量生成的剩余 68 栋校内全部建筑（北苑实验楼群、南苑实验楼群、1–11 号公寓、南苑餐厅、2/7/8/9/10/11 号楼、游泳馆、澡堂、图书馆配楼等） */
export const XIYUAN_REST_PACK_FILE = 'xiyuan_campus_rest.glb'
export { XIYUAN_REST_IDS }

/** 已由精细 3D 模型替换的全部 76 栋西苑校内 OSM 楼栋 ID（3D 模式下隐藏对应 2.5D 挤出避免重影） */
export const XIYUAN_3D_REPLACED_IDS: string[] = [
  ...XIYUAN_3D_PLACEMENTS.filter((p) => p.id.startsWith('w-')).map((p) => p.id),
  ...XIYUAN_REST_IDS
]

/** 西苑主干道与核心广场景观路灯坐标 [eastM, southM]（深色夜景模式自动点亮） */
const XIYUAN_STREETLAMPS: readonly [number, number][] = [
  [-315.9, 297.5], [-285.1, 308.5], [-254.3, 319.3], [-223.6, 329.8], [-193.8, 340.1],
  [-165.1, 350.2], [-136.4, 360.3], [-107.6, 370.4], [-78.9, 380.5], [-306.9, 36.5],
  [-297.2, 8.3], [-287.6, -19.9], [-277.9, -48.1], [-267.3, -78.8], [-255.8, -111.9],
  [-244.2, -145.0], [105.9, -68.1], [63.1, -82.5], [27.6, -94.6], [-6.0, -106.1],
  [-37.6, -117.0], [-69.3, -127.9], [-101.0, -138.8], [-132.7, -149.5], [61.7, -56.9],
  [87.8, -48.1], [118.7, -37.8], [149.7, -27.5], [180.6, -17.1], [211.5, -6.8],
  [240.6, 3.2], [267.9, 13.0], [295.1, 22.8], [282.1, -8.2], [253.5, -18.1],
  [-270.8, -98.6], [-225.0, -156.8], [-198.2, -147.1], [-171.4, -137.5], [-144.6, -127.9],
  [-116.2, -117.9], [-86.1, -107.6], [-56.1, -97.3], [-234.7, -172.3], [-226.4, -196.7],
  [-217.2, -224.1], [-208.0, -251.6], [-198.7, -279.0], [-157.1, -157.8], [-186.6, -167.9],
  [-216.2, -177.9], [215.6, -31.1], [181.7, -42.6], [147.9, -54.1], [-19.7, -84.9],
  [26.3, -69.1], [-254.7, -190.9], [-282.4, -200.4], [-310.1, -209.8],
  // 广场核心景观氛围灯（主楼广场、图书馆前、国旗广场、3号楼前、体育馆前、北苑餐厅前）
  [-92.0, -196.0], [-74.0, -202.0], [-104.0, 36.0], [-82.0, 29.0],
  [65.0, -28.0], [50.0, 12.0], [34.0, 56.0], [18.0, 96.0],
  [-155.0, 222.0], [-178.0, 228.0], [16.0, -224.0], [32.0, -230.0]
]

/** 核心地标广场建筑级暖光泛光池 [eastM, southM, diameterM] */
const XIYUAN_PLAZA_WASHES: readonly [number, number, number][] = [
  [-83.0, -199.0, 44.0], // 1号主楼前广场
  [-93.0, 34.0, 38.0],   // 西苑图书馆前广场
  [26.0, 96.0, 46.0],    // 3号楼国旗广场
  [-130.0, 268.0, 44.0], // 西苑体育馆东侧正门广场
  [73.2, -54.2, 34.0],   // 西苑南院北门入口
  [22.6, -226.0, 32.0]   // 美食广场（北苑餐厅）前
]

const glbCache = new Map<string, Promise<THREE.Group>>()

function resolveModelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/')
  return `${base}models/xiyuan/${file}`
}

function isGlassOrEntryMaterial(name: string): boolean {
  return /glass|window|door|entry|curtain/i.test(name)
}

function isAccentSkylightMaterial(name: string): boolean {
  return /skyblue|roof_blue/i.test(name)
}

function isSignBlueMaterial(name: string): boolean {
  return /gatesignblue/i.test(name)
}

function isSignGoldMaterial(name: string): boolean {
  return /signgold|signaccent|westsigngold/i.test(name)
}

function isPoolWaterMaterial(name: string): boolean {
  return /poolwater/i.test(name)
}

/**
 * 为玻璃/门厅材质注入程序化建筑「内透」着色器：
 * - 按真实米制房间网格（3.4m × 3.6m）有机随机亮灯（底层大厅 ~82%，楼上房间 ~62%）
 * - 2700K 暖琥珀 / 3200K 书房金 / 3800K 暖象牙白三阶建筑色温自然混搭
 * - 室内由上至下柔和光强渐变，呈现真实建筑模型「内透」纵深层次，日间 uNightMix=0 零影响
 */
function patchMaterialForNightInterior(
  mat: THREE.MeshStandardMaterial,
  nightUniform: { value: number },
  isEntry: boolean
) {
  if (mat.userData.__xiyuanNightPatched) return
  mat.userData.__xiyuanNightPatched = true
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uIsEntry = { value: isEntry ? 1.0 : 0.0 }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vXiyuanWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vXiyuanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uIsEntry;
varying vec3 vXiyuanWorldPos;
float xyHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec3 roomCell = vec3(
    floor((vXiyuanWorldPos.x + 512.0) / 3.4),
    floor(max(0.0, vXiyuanWorldPos.y) / 3.6),
    floor((vXiyuanWorldPos.z + 512.0) / 3.4)
  );
  float h1 = xyHash(roomCell);
  float h2 = xyHash(roomCell + vec3(19.3, 7.1, 31.7));
  float isGround = 1.0 - step(4.6, vXiyuanWorldPos.y);
  float threshold = mix(0.38, 0.16, max(isGround, uIsEntry));
  float lit = step(threshold, h1);

  // 房间内部纵深渐变：靠近天花板灯带略亮、窗台下方柔和衰减（真内透质感）
  float fy = fract(max(0.0, vXiyuanWorldPos.y) / 3.6);
  float vertGrad = 0.54 + 0.46 * smoothstep(0.10, 0.88, fy);
  float horzVar = 0.85 + 0.15 * sin((vXiyuanWorldPos.x + vXiyuanWorldPos.z) * 1.45 + h2 * 6.2831);

  // 三阶高级建筑色温：暖琥珀(2700K) / 书房暖金(3200K) / 柔象牙白(3800K)
  vec3 warmAmber = vec3(1.00, 0.65, 0.28);
  vec3 warmGold  = vec3(1.00, 0.82, 0.50);
  vec3 softIvory = vec3(1.00, 0.92, 0.74);
  vec3 tint = h2 < 0.42
    ? mix(warmAmber, warmGold, h2 / 0.42)
    : mix(warmGold, softIvory, (h2 - 0.42) / 0.58);

  float boost = mix(1.18, 1.62, max(isGround, uIsEntry)) * (0.78 + 0.44 * h1);
  vec3 unlitSheen = vec3(0.025, 0.065, 0.115);
  vec3 interiorGlow = mix(unlitSheen, tint * vertGrad * horzVar * boost, lit);
  totalEmissiveRadiance += interiorGlow * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => (isEntry ? 'xiyuan-night-entry-v2' : 'xiyuan-night-glass-v2')
  mat.needsUpdate = true
}

/** 创建柔和径向光晕贴图，用于夜景路灯与广场地面暖光池（0 外部图片依赖） */
function createLampGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
  grad.addColorStop(0.0, 'rgba(255, 214, 140, 0.66)')
  grad.addColorStop(0.28, 'rgba(255, 192, 104, 0.32)')
  grad.addColorStop(0.65, 'rgba(255, 168, 76, 0.09)')
  grad.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/** 构建西苑 1,064 棵 GPU 实例化低多边形校园树林（与开元同款几何折面树冠，日夜自动换色） */
function buildXiyuanTrees(initialDark: boolean): {
  group: THREE.Group
  applyTheme: (isDark: boolean) => void
} {
  const group = new THREE.Group()
  group.name = 'xiyuan-lowpoly-trees'

  const broadleaf = XIYUAN_TREES.filter((t) => t[3] === 0)
  const pines = XIYUAN_TREES.filter((t) => t[3] === 1)
  const totalCount = XIYUAN_TREES.length

  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 2.8, 5)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f5743, roughness: 0.9, flatShading: true })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, totalCount)
  trunks.frustumCulled = false

  const broadGeo = new THREE.IcosahedronGeometry(2.35, 0)
  const broadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true })
  const broadMesh = new THREE.InstancedMesh(broadGeo, broadMat, broadleaf.length)
  broadMesh.frustumCulled = false

  const pineGeo1 = new THREE.ConeGeometry(2.1, 4.4, 6)
  const pineGeo2 = new THREE.ConeGeometry(1.55, 3.6, 6)
  const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true })
  const pineBotMesh = new THREE.InstancedMesh(pineGeo1, pineMat, pines.length)
  const pineTopMesh = new THREE.InstancedMesh(pineGeo2, pineMat, pines.length)
  pineBotMesh.frustumCulled = false
  pineTopMesh.frustumCulled = false

  const dummy = new THREE.Object3D()
  for (let i = 0; i < totalCount; i++) {
    const [ex, sz, sc] = XIYUAN_TREES[i]
    dummy.position.set(ex, 1.35 * sc, sz)
    dummy.rotation.set(0, (i * 1.17) % (Math.PI * 2), 0)
    dummy.scale.set(sc, sc, sc)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
  }
  trunks.instanceMatrix.needsUpdate = true

  for (let i = 0; i < broadleaf.length; i++) {
    const [ex, sz, sc] = broadleaf[i]
    dummy.position.set(ex, 4.15 * sc, sz)
    dummy.rotation.set((i % 5) * 0.12, (i * 1.73) % (Math.PI * 2), 0)
    dummy.scale.set(sc * 1.02, sc * 1.15, sc * 1.02)
    dummy.updateMatrix()
    broadMesh.setMatrixAt(i, dummy.matrix)
  }
  broadMesh.instanceMatrix.needsUpdate = true

  for (let i = 0; i < pines.length; i++) {
    const [ex, sz, sc] = pines[i]
    dummy.position.set(ex, 3.6 * sc, sz)
    dummy.rotation.set(0, (i * 0.91) % (Math.PI * 2), 0)
    dummy.scale.set(sc, sc, sc)
    dummy.updateMatrix()
    pineBotMesh.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 5.4 * sc, sz)
    dummy.updateMatrix()
    pineTopMesh.setMatrixAt(i, dummy.matrix)
  }
  pineBotMesh.instanceMatrix.needsUpdate = true
  pineTopMesh.instanceMatrix.needsUpdate = true

  const DAY_BROAD = [new THREE.Color('#78B05B'), new THREE.Color('#5F9B52'), new THREE.Color('#8CC068')]
  const DAY_PINE = [new THREE.Color('#3F7E52'), new THREE.Color('#2E6A47'), new THREE.Color('#4B8A5A')]
  const NIGHT_BROAD = [new THREE.Color('#264E49'), new THREE.Color('#1F413F'), new THREE.Color('#2D5A52')]
  const NIGHT_PINE = [new THREE.Color('#1B3B3A'), new THREE.Color('#163234'), new THREE.Color('#214543')]

  const applyTheme = (isDark: boolean) => {
    trunkMat.color.setHex(isDark ? 0x2a2528 : 0x6f5743)
    const bPal = isDark ? NIGHT_BROAD : DAY_BROAD
    const pPal = isDark ? NIGHT_PINE : DAY_PINE
    for (let i = 0; i < broadleaf.length; i++) {
      broadMesh.setColorAt(i, bPal[broadleaf[i][4] % 3])
    }
    if (broadMesh.instanceColor) broadMesh.instanceColor.needsUpdate = true
    for (let i = 0; i < pines.length; i++) {
      const c = pPal[pines[i][4] % 3]
      pineBotMesh.setColorAt(i, c)
      pineTopMesh.setColorAt(i, c)
    }
    if (pineBotMesh.instanceColor) pineBotMesh.instanceColor.needsUpdate = true
    if (pineTopMesh.instanceColor) pineTopMesh.instanceColor.needsUpdate = true
  }
  applyTheme(initialDark)

  group.add(trunks, broadMesh, pineBotMesh, pineTopMesh)
  return { group, applyTheme }
}

/** 西苑路法国梧桐大道：136 棵高大冠幅折面法国梧桐（日间暖绿叶冠，夜间受路灯微染） */
function buildWutongAvenue(initialDark: boolean): {
  group: THREE.Group
  applyTheme: (isDark: boolean) => void
} {
  const group = new THREE.Group()
  group.name = 'xiyuan-wutong-avenue'
  const n = XIYUAN_WUTONG_TREES.length
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 4.4, 5)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x766452, roughness: 0.9, flatShading: true })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n)
  trunks.frustumCulled = false

  const crownGeo = new THREE.IcosahedronGeometry(3.55, 1)
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.80, flatShading: true })
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, n)
  crowns.frustumCulled = false

  const dummy = new THREE.Object3D()
  for (let i = 0; i < n; i++) {
    const [ex, sz] = XIYUAN_WUTONG_TREES[i]
    const sc = 0.92 + ((i * 37) % 10) * 0.032
    dummy.position.set(ex, 2.2 * sc, sz)
    dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0)
    dummy.scale.set(sc, sc, sc)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 6.2 * sc, sz)
    dummy.scale.set(sc * 1.18, sc * 0.88, sc * 1.18)
    dummy.updateMatrix()
    crowns.setMatrixAt(i, dummy.matrix)
  }
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true

  const DAY_WUTONG = [new THREE.Color('#86B04B'), new THREE.Color('#97BA54'), new THREE.Color('#74A148')]
  const NIGHT_WUTONG = [new THREE.Color('#305446'), new THREE.Color('#375B49'), new THREE.Color('#28483E')]
  const applyTheme = (isDark: boolean) => {
    trunkMat.color.setHex(isDark ? 0x2c282b : 0x766452)
    const pal = isDark ? NIGHT_WUTONG : DAY_WUTONG
    for (let i = 0; i < n; i++) crowns.setColorAt(i, pal[i % 3])
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
  }
  applyTheme(initialDark)
  group.add(trunks, crowns)
  return { group, applyTheme }
}

/** 青滇路小吃街夜景暖橘灯笼与夜宵街市暖光带 */
function buildSnackStreetLights(glowTex: THREE.CanvasTexture | null): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-snack-street'
  const n = XIYUAN_SNACK_LANTERNS.length
  const dummy = new THREE.Object3D()

  // 双排红橘色灯笼串
  const lanGeo = new THREE.SphereGeometry(0.62, 8, 6)
  const lanMat = new THREE.MeshBasicMaterial({ color: 0xff7b3a })
  const lanterns = new THREE.InstancedMesh(lanGeo, lanMat, n * 2)
  lanterns.frustumCulled = false

  // 街市热腾腾的暖橘地面漫反射光带
  const poolGeo = new THREE.PlaneGeometry(16.0, 16.0)
  poolGeo.rotateX(-Math.PI / 2)
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xff8c42,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, n)
  pools.frustumCulled = false

  for (let i = 0; i < n; i++) {
    const [ex, sz] = XIYUAN_SNACK_LANTERNS[i]
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1.25, 1)
    dummy.position.set(ex - 4.2, 4.4, sz)
    dummy.updateMatrix()
    lanterns.setMatrixAt(i * 2, dummy.matrix)

    dummy.position.set(ex + 4.2, 4.4, sz)
    dummy.updateMatrix()
    lanterns.setMatrixAt(i * 2 + 1, dummy.matrix)

    dummy.scale.set(1, 1, 1)
    dummy.position.set(ex, 0.28, sz)
    dummy.updateMatrix()
    pools.setMatrixAt(i, dummy.matrix)
  }
  lanterns.instanceMatrix.needsUpdate = true
  pools.instanceMatrix.needsUpdate = true
  group.add(lanterns, pools)
  return group
}

/** 3D 国旗广场（3号楼北侧玉兰路南端）与太极拳广场（露天泳池南侧） */
function buildXiyuanPlazas(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-plazas'
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xdad5ca, roughness: 0.85 })
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xefece4, roughness: 0.70 })
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.30, metalness: 0.6 })
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xd62828,
    emissive: 0x6b1010,
    emissiveIntensity: 0.35,
    roughness: 0.55
  })

  // 1. 国旗广场 (eastM=26.0, southM=94.0)
  const flagBaseDisk = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.8, 0.32, 24), stoneMat)
  flagBaseDisk.position.set(26.0, 0.16, 94.0)
  const flagStep1 = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.65, 5.8), marbleMat)
  flagStep1.position.set(26.0, 0.55, 94.0)
  flagStep1.rotation.y = (-18.5 * Math.PI) / 180
  const flagStep2 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.75, 3.6), marbleMat)
  flagStep2.position.set(26.0, 1.15, 94.0)
  flagStep2.rotation.y = (-18.5 * Math.PI) / 180
  const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 16.5, 8), poleMat)
  flagpole.position.set(26.0, 9.6, 94.0)
  const redFlag = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 0.12), flagMat)
  redFlag.position.set(27.7, 16.4, 94.0)
  redFlag.rotation.y = (-18.5 * Math.PI) / 180

  // 2. 太极拳广场 (eastM=-56.0, southM=-16.0, 露天泳池南侧)
  const taijiDeck = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 11.4, 0.32, 24), stoneMat)
  taijiDeck.position.set(-56.0, 0.16, -16.0)
  const taijiRing = new THREE.Mesh(new THREE.RingGeometry(5.5, 6.4, 24), marbleMat)
  taijiRing.rotation.x = -Math.PI / 2
  taijiRing.position.set(-56.0, 0.35, -16.0)

  for (const m of [flagBaseDisk, flagStep1, flagStep2, flagpole, redFlag, taijiDeck, taijiRing]) {
    m.frustumCulled = false
    group.add(m)
  }
  return group
}

/** 构建西苑夜景 GPU 实例化路灯群（灯杆 + 暖金灯珠 + 地面柔光池 + 6 座核心广场建筑级泛光洗墙） */
function buildNightStreetlamps(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-night-lamps'
  const count = XIYUAN_STREETLAMPS.length
  const dummy = new THREE.Object3D()

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 5.2, 6)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.7, metalness: 0.3 })
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, count)
  poles.frustumCulled = false

  const bulbGeo = new THREE.SphereGeometry(0.48, 8, 6)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 })
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count)
  bulbs.frustumCulled = false

  const glowTex = createLampGlowTexture()
  const poolGeo = new THREE.PlaneGeometry(17.5, 17.5)
  poolGeo.rotateX(-Math.PI / 2)
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc978,
    transparent: true,
    opacity: 0.80,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, count)
  pools.frustumCulled = false

  for (let i = 0; i < count; i++) {
    const [ex, sz] = XIYUAN_STREETLAMPS[i]
    dummy.position.set(ex, 2.6, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    poles.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 5.35, sz)
    dummy.updateMatrix()
    bulbs.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 0.25, sz)
    dummy.updateMatrix()
    pools.setMatrixAt(i, dummy.matrix)
  }

  poles.instanceMatrix.needsUpdate = true
  bulbs.instanceMatrix.needsUpdate = true
  pools.instanceMatrix.needsUpdate = true

  // 6 座核心地标广场暖金泛光地面柔光池（主楼/图书馆/3号楼/体育馆/北门/美食广场）
  const washGeo = new THREE.PlaneGeometry(1, 1)
  washGeo.rotateX(-Math.PI / 2)
  const washMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc670,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const washes = new THREE.InstancedMesh(washGeo, washMat, XIYUAN_PLAZA_WASHES.length)
  washes.frustumCulled = false
  for (let i = 0; i < XIYUAN_PLAZA_WASHES.length; i++) {
    const [ex, sz, diam] = XIYUAN_PLAZA_WASHES[i]
    dummy.position.set(ex, 0.30, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(diam, 1, diam)
    dummy.updateMatrix()
    washes.setMatrixAt(i, dummy.matrix)
  }
  washes.instanceMatrix.needsUpdate = true

  const snackLights = buildSnackStreetLights(glowTex)
  group.add(poles, bulbs, pools, washes, snackLights)
  return group
}

function loadModelGroup(loader: GLTFLoader, file: string): Promise<THREE.Group> {
  const cached = glbCache.get(file)
  if (cached) return cached
  const task = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      resolveModelUrl(file),
      (gltf) => {
        const group = gltf.scene
        group.name = `xiyuan-${file}`
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.frustumCulled = false
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const mat of mats) {
            if (!mat) continue
            if ('envMapIntensity' in mat) {
              ;(mat as THREE.MeshStandardMaterial).envMapIntensity = 0.75
            }
          }
        })
        resolve(group)
      },
      undefined,
      (err) => {
        glbCache.delete(file)
        reject(err)
      }
    )
  })
  glbCache.set(file, task)
  return task
}

export interface Xiyuan3DLayerHandle {
  layer: CustomLayerInterface
  setDark: (dark: boolean) => void
  dispose: () => void
}

export function createXiyuan3DLayer(options: {
  dark: boolean
  onBuildingsReady: (replacedIds: string[]) => void
  onFallbackError: (err: unknown) => void
}): Xiyuan3DLayerHandle {
  let darkMode = options.dark
  const ownedMaterials = new Set<THREE.Material>()
  let disposed = false
  let mapInstance: MapLibreMap | null = null
  let renderer: THREE.WebGLRenderer | null = null
  const loader = new GLTFLoader()
  const nightUniform = { value: darkMode ? 1.0 : 0.0 }
  const skylightMats: THREE.MeshStandardMaterial[] = []
  const signBlueMats: THREE.MeshStandardMaterial[] = []
  const signGoldMats: THREE.MeshStandardMaterial[] = []
  const poolWaterMats: THREE.MeshStandardMaterial[] = []

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const rootGroup = new THREE.Group()
  rootGroup.name = 'xiyuan-3d-root'
  scene.add(rootGroup)

  const trees = buildXiyuanTrees(darkMode)
  rootGroup.add(trees.group)

  const wutong = buildWutongAvenue(darkMode)
  rootGroup.add(wutong.group)

  const plazas = buildXiyuanPlazas()
  rootGroup.add(plazas)

  const nightLampsGroup = buildNightStreetlamps()
  nightLampsGroup.visible = darkMode
  rootGroup.add(nightLampsGroup)

  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0xd4dde8, 1.15)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 1.15)
  sunLight.position.set(-220, 360, 260)
  scene.add(sunLight)

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.45)
  fillLight.position.set(240, 180, -220)
  scene.add(fillLight)

  const applyLighting = (isDark: boolean) => {
    nightUniform.value = isDark ? 1.0 : 0.0
    nightLampsGroup.visible = isDark
    trees.applyTheme(isDark)
    wutong.applyTheme(isDark)
    if (isDark) {
      // 高级夜景冷月光基调：克制的深靛蓝环境光 + 清冷银蓝月光主光，极致衬托建筑暖金内透
      hemiLight.color.setHex(0x5e82be)
      hemiLight.groundColor.setHex(0x132030)
      hemiLight.intensity = 0.72
      sunLight.color.setHex(0x8cb2ec)
      sunLight.intensity = 0.58
      fillLight.color.setHex(0x365586)
      fillLight.intensity = 0.30
      if (renderer) renderer.toneMappingExposure = 1.26
    } else {
      hemiLight.color.setHex(0xf4f9ff)
      hemiLight.groundColor.setHex(0xdce6d9)
      hemiLight.intensity = 1.75
      sunLight.color.setHex(0xfffaf0)
      sunLight.intensity = 1.35
      fillLight.color.setHex(0xdceaff)
      fillLight.intensity = 0.62
      if (renderer) renderer.toneMappingExposure = 1.16
    }
    for (const sm of skylightMats) {
      sm.emissive.setHex(isDark ? 0x1b5280 : 0x000000)
      sm.emissiveIntensity = isDark ? 0.52 : 0.0
    }
    for (const bm of signBlueMats) {
      bm.emissive.setHex(isDark ? 0x3b82f6 : 0x000000)
      bm.emissiveIntensity = isDark ? 1.45 : 0.0
    }
    for (const gm of signGoldMats) {
      gm.emissive.setHex(isDark ? 0xe6a84c : 0x000000)
      gm.emissiveIntensity = isDark ? 1.05 : 0.0
    }
    for (const pm of poolWaterMats) {
      pm.emissive.setHex(isDark ? 0x0ea5e9 : 0x0284c7)
      pm.emissiveIntensity = isDark ? 0.72 : 0.12
    }
  }
  applyLighting(darkMode)

  const prepareMountedGroup = (group: THREE.Group) => {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const clonedMats = origMats.map((m) => {
        if (!m) return m
        const std = (m as THREE.MeshStandardMaterial).clone()
        ownedMaterials.add(std)
        const mName = std.name || ''
        if (isGlassOrEntryMaterial(mName)) {
          const isEntry = /door|entry|curtain/i.test(mName)
          patchMaterialForNightInterior(std, nightUniform, isEntry)
        } else if (isAccentSkylightMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0x1b5280 : 0x000000)
          std.emissiveIntensity = darkMode ? 0.52 : 0.0
          skylightMats.push(std)
        } else if (isSignBlueMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0x3b82f6 : 0x000000)
          std.emissiveIntensity = darkMode ? 1.45 : 0.0
          signBlueMats.push(std)
        } else if (isSignGoldMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0xe6a84c : 0x000000)
          std.emissiveIntensity = darkMode ? 1.05 : 0.0
          signGoldMats.push(std)
        } else if (isPoolWaterMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0x0ea5e9 : 0x0284c7)
          std.emissiveIntensity = darkMode ? 0.72 : 0.12
          poolWaterMats.push(std)
        }
        return std
      })
      mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0]
    })
  }

  const originMerc = MercatorCoordinate.fromLngLat(XIYUAN_3D_ORIGIN, 0)
  const meterScale = originMerc.meterInMercatorCoordinateUnits()
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX)

  const mvpMatrix = new THREE.Matrix4()

  const startLoading = async () => {
    try {
      const [heroResults, restResult] = await Promise.all([
        Promise.allSettled(
          XIYUAN_3D_PLACEMENTS.map(async (item) => {
            const tpl = await loadModelGroup(loader, item.file)
            return { item, group: tpl.clone(true) }
          })
        ),
        loadModelGroup(loader, XIYUAN_REST_PACK_FILE)
          .then((tpl) => tpl.clone(true))
          .catch(() => null)
      ])
      if (disposed) return
      const loadedIds: string[] = []
      for (const r of heroResults) {
        if (r.status !== 'fulfilled') continue
        const { item, group } = r.value
        prepareMountedGroup(group)
        group.position.set(item.eastM, 0, item.southM)
        group.rotation.set(0, (item.rotYDeg * Math.PI) / 180, 0)
        if (item.scale && item.scale !== 1) {
          group.scale.setScalar(item.scale)
        }
        rootGroup.add(group)
        if (item.id.startsWith('w-')) loadedIds.push(item.id)
      }
      if (restResult) {
        prepareMountedGroup(restResult)
        rootGroup.add(restResult)
        loadedIds.push(...XIYUAN_REST_IDS)
      }
      if (loadedIds.length === 0) {
        options.onFallbackError(new Error('No Xiyuan 3D models loaded'))
        return
      }
      options.onBuildingsReady(loadedIds)
      mapInstance?.triggerRepaint()
    } catch (err) {
      if (!disposed) {
        console.error('[Xiyuan3D] GLB load failed, falling back to MapLibre extrusions:', err)
        options.onFallbackError(err)
      }
    }
  }

  const layer: CustomLayerInterface = {
    id: XIYUAN_3D_LAYER_ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      mapInstance = map
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: false
      })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = darkMode ? 1.26 : 1.16
      void startLoading()
    },
    render(_gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || rootGroup.children.length === 0) return
      const mainMatrix = renderOptions.defaultProjectionData?.mainMatrix ?? renderOptions.modelViewProjectionMatrix
      mvpMatrix.fromArray(mainMatrix as unknown as number[])
      camera.projectionMatrix.copy(mvpMatrix).multiply(modelMatrix)
      renderer.resetState()
      renderer.render(scene, camera)
    },
    onRemove() {
      disposed = true
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      skylightMats.length = 0
      signBlueMats.length = 0
      signGoldMats.length = 0
      renderer?.dispose()
      renderer = null
      mapInstance = null
    }
  }

  return {
    layer,
    setDark(nextDark: boolean) {
      darkMode = nextDark
      applyLighting(nextDark)
      mapInstance?.triggerRepaint()
    },
    dispose() {
      disposed = true
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      skylightMats.length = 0
      signBlueMats.length = 0
      signGoldMats.length = 0
    }
  }
}
