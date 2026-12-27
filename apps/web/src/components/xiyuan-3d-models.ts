import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import { MercatorCoordinate } from 'maplibre-gl'
import { XIYUAN_TREES } from './xiyuan-3d-trees-data'
import { XIYUAN_REST_IDS } from './xiyuan-3d-rest-ids'
import { XIYUAN_WUTONG_TREES, XIYUAN_SNACK_LANTERNS } from './xiyuan-3d-extras-data'
import {
  buildMagnoliaPlazaLamps,
  buildStadiumFloodlights,
  createSoftGlowTexture,
  patchArchitecturalFacadeNight,
  patchArchitecturalGlassNight,
  patchArchitecturalRoofNight,
  patchPoolWaterNight,
  type NightUniform
} from './campus-night-shaders'
import { buildCampusEnvironmentMap } from './campus-pbr-textures'
import { buildXiyuanHeroArchitecture } from './campus-hero-architecture'
import { KaiyuanReflections, syncCampusCamera } from './kaiyuan-reflections'
import { addPathLighting, applyLeafCardMaterial, createPineCrown, createTreeCrown, shadeCanopy } from './kaiyuan-landscape'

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

function isSignBlueMaterial(name: string): boolean {
  return /gatesignblue/i.test(name)
}

function isSignGoldMaterial(name: string): boolean {
  return /signgold|signaccent|westsigngold/i.test(name)
}

function isPoolWaterMaterial(name: string): boolean {
  return /poolwater/i.test(name)
}

function isXiyuanBrickMaterial(name: string): boolean {
  return /brick|ky_base|ky_dining|academicrose|vehpeach|adminrose/i.test(name)
}

function isXiyuanStoneFacadeMaterial(name: string): boolean {
  return /stone|trim|base|ivory|oat|sand|rose|dining|honey|white|academic|libwarm|concrete|band|cream|wall|plinth|cap|steps|mullion|seam|canopy|eave/i.test(name)
}

function isXiyuanRoofMaterial(name: string): boolean {
  return /roof|slate|ky_skyblue|canopyblue|alum/i.test(name)
}

/** 西苑核心广场玉兰景观灯柱（1号主楼正门广场 / 图书馆广场 / 3号楼国旗广场） */
const XIYUAN_MAGNOLIA_LAMPS: readonly [number, number][] = [
  [-102, -195], [-72, -203], [-92, -184], [-64, -192],
  [-108, 36], [-80, 28],
  [12, 92], [40, 98]
]

/** 西苑南院田径场夜间高杆泛光照明 */
const XIYUAN_STADIUMS = [{ cx: 120.5, cz: 223.1, halfW: 38, halfD: 58 }] as const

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

/** 构建西苑 1,064 棵有机多簇 GPU 实例化校园树林（零塑料光泽 + 静态软阴影 + 烘焙 AO） */
function buildXiyuanTrees(initialDark: boolean, nightUniform: NightUniform): {
  group: THREE.Group
  applyTheme: (isDark: boolean) => void
} {
  const group = new THREE.Group()
  group.name = 'xiyuan-lowpoly-trees'

  const broadleaf = XIYUAN_TREES.filter((t) => t[3] === 0)
  const pines = XIYUAN_TREES.filter((t) => t[3] === 1)
  const totalCount = XIYUAN_TREES.length

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 2.8, 6)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f5743, roughness: 0.94, metalness: 0.0 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, totalCount)
  trunks.frustumCulled = false
  trunks.layers.set(2)

  // 12 片轻量化体积透明镂空植物叶卡阔叶树冠（置入 Layer 2：主相机+静态阴影可见，平面镜面通道跳过，大幅降低移动端过度绘制！）
  const broadGeo = createTreeCrown()
  const broadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14
  })
  applyLeafCardMaterial(broadMat)
  shadeCanopy(broadMat, nightUniform)
  const broadMesh = new THREE.InstancedMesh(broadGeo, broadMat, broadleaf.length)
  broadMesh.frustumCulled = false
  broadMesh.castShadow = true
  broadMesh.layers.set(2)

  // 10 片轻量化雪松/松柏针叶树冠
  const pineCrownGeo = createPineCrown()
  const pineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14
  })
  applyLeafCardMaterial(pineMat)
  shadeCanopy(pineMat, nightUniform)
  const pineMesh = new THREE.InstancedMesh(pineCrownGeo, pineMat, pines.length)
  pineMesh.frustumCulled = false
  pineMesh.castShadow = true
  pineMesh.layers.set(2)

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
    // createTreeCrown 树冠中心已位于 y≈5.4m，按 0.78 比例微调贴紧树干
    dummy.position.set(ex, -0.42 * sc, sz)
    dummy.rotation.set(0, (i * 1.73) % (Math.PI * 2), 0)
    dummy.scale.set(sc * 0.78, sc * 0.80, sc * 0.78)
    dummy.updateMatrix()
    broadMesh.setMatrixAt(i, dummy.matrix)
  }
  broadMesh.instanceMatrix.needsUpdate = true

  for (let i = 0; i < pines.length; i++) {
    const [ex, sz, sc] = pines[i]
    dummy.position.set(ex, 0.35 * sc, sz)
    dummy.rotation.set(0, (i * 0.91) % (Math.PI * 2), 0)
    dummy.scale.set(sc * 0.98, sc * 1.04, sc * 0.98)
    dummy.updateMatrix()
    pineMesh.setMatrixAt(i, dummy.matrix)
  }
  pineMesh.instanceMatrix.needsUpdate = true

  const DAY_BROAD = [new THREE.Color('#78B05B'), new THREE.Color('#5F9B52'), new THREE.Color('#8CC068')]
  const DAY_PINE = [new THREE.Color('#3F7E52'), new THREE.Color('#2E6A47'), new THREE.Color('#4B8A5A')]
  const NIGHT_BROAD = [new THREE.Color('#728a60'), new THREE.Color('#617852'), new THREE.Color('#7f986a')]
  const NIGHT_PINE = [new THREE.Color('#567050'), new THREE.Color('#496144'), new THREE.Color('#627e5a')]

  const applyTheme = (isDark: boolean) => {
    trunkMat.color.setHex(isDark ? 0x38302c : 0x6f5743)
    const bPal = isDark ? NIGHT_BROAD : DAY_BROAD
    const pPal = isDark ? NIGHT_PINE : DAY_PINE
    for (let i = 0; i < broadleaf.length; i++) {
      broadMesh.setColorAt(i, bPal[broadleaf[i][4] % 3])
    }
    if (broadMesh.instanceColor) broadMesh.instanceColor.needsUpdate = true
    for (let i = 0; i < pines.length; i++) {
      pineMesh.setColorAt(i, pPal[pines[i][4] % 3])
    }
    if (pineMesh.instanceColor) pineMesh.instanceColor.needsUpdate = true
  }
  applyTheme(initialDark)

  group.add(trunks, broadMesh, pineMesh)
  return { group, applyTheme }
}

/** 西苑路法国梧桐大道：136 棵轻量化体积叶卡高大法国梧桐（通透月色叶冠 + 跳过镜面通道减负） */
function buildWutongAvenue(initialDark: boolean, nightUniform: NightUniform): {
  group: THREE.Group
  applyTheme: (isDark: boolean) => void
} {
  const group = new THREE.Group()
  group.name = 'xiyuan-wutong-avenue'
  const n = XIYUAN_WUTONG_TREES.length
  const trunkGeo = new THREE.CylinderGeometry(0.30, 0.48, 4.6, 6)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x766452, roughness: 0.94, metalness: 0.0 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n)
  trunks.frustumCulled = false
  trunks.layers.set(2)

  const crownGeo = createTreeCrown()
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14
  })
  applyLeafCardMaterial(crownMat)
  shadeCanopy(crownMat, nightUniform)
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, n)
  crowns.frustumCulled = false
  crowns.castShadow = true
  crowns.layers.set(2)

  const dummy = new THREE.Object3D()
  for (let i = 0; i < n; i++) {
    const [ex, sz] = XIYUAN_WUTONG_TREES[i]
    const sc = 0.88 + ((i * 37) % 10) * 0.032
    dummy.position.set(ex, 2.25 * sc, sz)
    dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0)
    dummy.scale.set(sc, sc, sc)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 0.35 * sc, sz)
    dummy.scale.set(sc * 1.16, sc * 0.96, sc * 1.16)
    dummy.updateMatrix()
    crowns.setMatrixAt(i, dummy.matrix)
  }
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true

  const DAY_WUTONG = [new THREE.Color('#86B04B'), new THREE.Color('#97BA54'), new THREE.Color('#74A148')]
  const NIGHT_WUTONG = [new THREE.Color('#758c5f'), new THREE.Color('#839b6a'), new THREE.Color('#657c53')]
  const applyTheme = (isDark: boolean) => {
    trunkMat.color.setHex(isDark ? 0x38302c : 0x766452)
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

/** 3D 国旗广场（3号楼北侧玉兰路南端）与太极拳广场（露天泳池南侧，接入石材 PBR 夜间着色） */
function buildXiyuanPlazas(nightUniform: NightUniform): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-plazas'
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb5afa3, roughness: 0.72 })
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xcdc6b8, roughness: 0.62 })
  patchArchitecturalFacadeNight(stoneMat, nightUniform, { style: 'stone', warmStrength: 0.28, isLandmark: true, eaveHeight: 4.0 })
  patchArchitecturalFacadeNight(marbleMat, nightUniform, { style: 'stone', warmStrength: 0.34, isLandmark: true, eaveHeight: 4.0 })
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.25, metalness: 0.75 })
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xb82424,
    emissive: 0x4a0b0b,
    emissiveIntensity: 0.30,
    roughness: 0.65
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

/** 构建西苑夜景 GPU 实例化路灯群（铁艺灯杆 + 物理双通道 addPathLighting 辉光与暖池 + 克制广场微光） */
function buildNightStreetlamps(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-night-lamps'
  const count = XIYUAN_STREETLAMPS.length
  const dummy = new THREE.Object3D()

  const poleGeo = new THREE.CylinderGeometry(0.10, 0.14, 5.2, 6)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.55, metalness: 0.55 })
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, count)
  poles.frustumCulled = false

  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 6)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad })
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count)
  bulbs.frustumCulled = false

  const lampHaloPoints: Array<[number, number, number]> = []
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

    lampHaloPoints.push([ex, 5.4, sz])
  }

  poles.instanceMatrix.needsUpdate = true
  bulbs.instanceMatrix.needsUpdate = true

  const glowTex = createLampGlowTexture()
  // 6 座核心地标广场克制暖金柔光（避免冲淡湿石板镜面倒影）
  const washGeo = new THREE.PlaneGeometry(1, 1)
  washGeo.rotateX(-Math.PI / 2)
  const washMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc670,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const washes = new THREE.InstancedMesh(washGeo, washMat, XIYUAN_PLAZA_WASHES.length)
  washes.frustumCulled = false
  washes.layers.set(1)
  for (let i = 0; i < XIYUAN_PLAZA_WASHES.length; i++) {
    const [ex, sz, diam] = XIYUAN_PLAZA_WASHES[i]
    dummy.position.set(ex, 0.30, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(diam, 1, diam)
    dummy.updateMatrix()
    washes.setMatrixAt(i, dummy.matrix)
  }
  washes.instanceMatrix.needsUpdate = true

  addPathLighting(group, lampHaloPoints, 0.92)
  const snackLights = buildSnackStreetLights(glowTex)
  const magnoliaLamps = buildMagnoliaPlazaLamps(XIYUAN_MAGNOLIA_LAMPS, glowTex ?? createSoftGlowTexture(), 7.6)
  const stadiumLights = buildStadiumFloodlights(XIYUAN_STADIUMS)
  group.add(poles, bulbs, washes, snackLights, magnoliaLamps, stadiumLights)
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
  let envNightTex: THREE.Texture | null = null
  let envDayTex: THREE.Texture | null = null
  const loader = new GLTFLoader()
  const nightUniform = { value: darkMode ? 1.0 : 0.0 }
  const skylightMats: THREE.MeshStandardMaterial[] = []
  const signBlueMats: THREE.MeshStandardMaterial[] = []
  const signGoldMats: THREE.MeshStandardMaterial[] = []
  const poolLineMats: THREE.MeshStandardMaterial[] = []

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  camera.layers.enable(1)
  camera.layers.enable(2)
  const reflections = new KaiyuanReflections()
  const rootGroup = new THREE.Group()
  rootGroup.name = 'xiyuan-3d-root'
  rootGroup.visible = false
  scene.add(rootGroup)

  let heroArch: ReturnType<typeof buildXiyuanHeroArchitecture> | null = null
  let trees: ReturnType<typeof buildXiyuanTrees> | null = null
  let wutong: ReturnType<typeof buildWutongAvenue> | null = null
  let nightLampsGroup: THREE.Group | null = null

  // 全校区 2048px 静态软阴影承接地面（仅主相机层 1 可见，不干扰平面镜面反射通道）
  const shadowCatcherGeo = new THREE.PlaneGeometry(920, 1080)
  shadowCatcherGeo.rotateX(-Math.PI / 2)
  const shadowCatcherMat = new THREE.ShadowMaterial({ color: 0x050e1c, opacity: 0.52, depthWrite: false })
  const shadowCatcher = new THREE.Mesh(shadowCatcherGeo, shadowCatcherMat)
  shadowCatcher.position.set(0, 0.06, -20)
  shadowCatcher.receiveShadow = true
  shadowCatcher.frustumCulled = false
  shadowCatcher.layers.set(1)
  shadowCatcher.renderOrder = -1
  rootGroup.add(shadowCatcher)

  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0xd4dde8, 1.15)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 1.15)
  const shadowRes = typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048
  sunLight.position.set(-260, 290, 220)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(shadowRes, shadowRes)
  sunLight.shadow.camera.left = -380
  sunLight.shadow.camera.right = 380
  sunLight.shadow.camera.top = 480
  sunLight.shadow.camera.bottom = -480
  sunLight.shadow.camera.near = 40
  sunLight.shadow.camera.far = 1150
  sunLight.shadow.camera.layers.enable(2)
  sunLight.shadow.camera.updateProjectionMatrix()
  sunLight.shadow.bias = -0.00022
  sunLight.shadow.normalBias = 0.24
  sunLight.shadow.radius = 1.6
  scene.add(sunLight)

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.45)
  fillLight.position.set(220, 110, -240)
  scene.add(fillLight)

  const applyLighting = (isDark: boolean) => {
    nightUniform.value = isDark ? 1.0 : 0.0
    if (nightLampsGroup) nightLampsGroup.visible = isDark
    heroArch?.applyDark(isDark)
    trees?.applyTheme(isDark)
    wutong?.applyTheme(isDark)
    shadowCatcherMat.opacity = isDark ? 0.42 : 0.24
    if (renderer) {
      if (isDark && !envNightTex) envNightTex = buildCampusEnvironmentMap(renderer, true)
      if (!isDark && !envDayTex) envDayTex = buildCampusEnvironmentMap(renderer, false)
      scene.environment = isDark ? envNightTex : envDayTex
      scene.environmentIntensity = isDark ? 1.24 : 0.72
    }
    if (isDark) {
      // 高级蓝调通透夜景布光（与开元统一电影级通透质感，零塑料蓝与死黑感）
      hemiLight.color.setHex(0x7aa4da)
      hemiLight.groundColor.setHex(0x3a2c20)
      hemiLight.intensity = 0.84
      sunLight.color.setHex(0xe4f0ff)
      sunLight.intensity = 1.62
      fillLight.color.setHex(0xffca86)
      fillLight.intensity = 0.48
      if (renderer) renderer.toneMappingExposure = 1.28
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
      sm.emissive.setHex(isDark ? 0x123a62 : 0x000000)
      sm.emissiveIntensity = isDark ? 0.34 : 0.0
    }
    for (const bm of signBlueMats) {
      bm.emissive.setHex(isDark ? 0x3b82f6 : 0x000000)
      bm.emissiveIntensity = isDark ? 1.45 : 0.0
    }
    for (const gm of signGoldMats) {
      gm.emissive.setHex(isDark ? 0xe6a84c : 0x000000)
      gm.emissiveIntensity = isDark ? 1.05 : 0.0
    }
    for (const lm of poolLineMats) {
      lm.color.setHex(isDark ? 0x164166 : 0xf5f7fa)
      lm.opacity = isDark ? 0.34 : 0.92
    }
  }
  applyLighting(darkMode)

  const prepareMountedGroup = (group: THREE.Group, isHero = true) => {
    // 复用相同源材质克隆，避免 68 栋建筑 GLB 产生数百份冗余着色器实例导致开图卡顿
    const matCloneCache = new Map<THREE.Material, THREE.Material>()
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = true
      const isPoolMesh = !Array.isArray(mesh.material) && isPoolWaterMaterial(mesh.material?.name || '')
      const firstMName = (!Array.isArray(mesh.material) ? mesh.material?.name : mesh.material?.[0]?.name) || ''
      if (isPoolMesh || isSignBlueMaterial(firstMName) || isSignGoldMaterial(firstMName) || /ky_whiteline/i.test(firstMName)) {
        mesh.layers.set(2)
      }
      mesh.castShadow = !isPoolMesh
      mesh.receiveShadow = !isPoolMesh
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const clonedMats = origMats.map((m) => {
        if (!m) return m
        const cached = matCloneCache.get(m)
        if (cached) return cached
        const std = (m as THREE.MeshStandardMaterial).clone()
        matCloneCache.set(m, std)
        ownedMaterials.add(std)
        const mName = std.name || ''
        if (isGlassOrEntryMaterial(mName)) {
          const isEntry = /door|entry|curtain/i.test(mName)
          const isLibrary = /libglass/i.test(mName)
          patchArchitecturalGlassNight(std, nightUniform, {
            isEntry,
            isLibrary,
            isDorm: !isHero,
            floorHeight: isLibrary ? 4.0 : isHero ? 3.8 : 3.3,
            bayWidth: isHero ? 3.2 : 3.4
          })
        } else if (isSignBlueMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0x3b82f6 : 0x000000)
          std.emissiveIntensity = darkMode ? 1.35 : 0.0
          signBlueMats.push(std)
        } else if (isSignGoldMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0xf0b24d : 0x000000)
          std.emissiveIntensity = darkMode ? 1.10 : 0.0
          signGoldMats.push(std)
        } else if (isPoolWaterMaterial(mName)) {
          patchPoolWaterNight(std, nightUniform)
        } else if (/ky_whiteline/i.test(mName)) {
          std.color.setHex(darkMode ? 0x164166 : 0xf5f7fa)
          std.transparent = true
          std.opacity = darkMode ? 0.34 : 0.92
          std.depthWrite = false
          std.roughness = 0.22
          poolLineMats.push(std)
        } else if (isXiyuanRoofMaterial(mName)) {
          // 全部斜坡瓦顶 + 体育馆/宿舍金属直立锁边屋面统一走零平涂发光深炭石板/金属 PBR 屋顶
          const pitched = /slate|libroof|sky|canopyblue|alum/i.test(mName)
          patchArchitecturalRoofNight(std, nightUniform, { isPitched: pitched, isLandmark: isHero })
        } else if (isXiyuanBrickMaterial(mName)) {
          patchArchitecturalFacadeNight(std, nightUniform, {
            style: 'brick',
            warmStrength: isHero ? 0.56 : 0.34,
            isLandmark: isHero,
            eaveHeight: 16.5
          })
        } else if (isXiyuanStoneFacadeMaterial(mName)) {
          patchArchitecturalFacadeNight(std, nightUniform, {
            style: 'stone',
            warmStrength: isHero ? 0.46 : 0.28,
            isLandmark: isHero,
            eaveHeight: isHero ? 20.5 : 16.0
          })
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
  const clipMatrix = new THREE.Matrix4()
  let buildingsReady = false

  const xiyuanClip = (renderOptions: CustomRenderMethodInput) => {
    const mainMatrix = renderOptions.defaultProjectionData?.mainMatrix ?? renderOptions.modelViewProjectionMatrix
    return clipMatrix.multiplyMatrices(mvpMatrix.fromArray(mainMatrix as unknown as number[]), modelMatrix)
  }

  const yieldFrame = () =>
    new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
      else setTimeout(resolve, 0)
    })

  const precompileAsync = async (obj: THREE.Object3D) => {
    if (disposed || !renderer || typeof renderer.compileAsync !== 'function') return
    try {
      await renderer.compileAsync(obj, camera, scene)
    } catch {}
  }

  const onMapMoveEnd = () => {
    if (disposed) return
    reflections.invalidate()
    mapInstance?.triggerRepaint()
  }

  const startLoading = async () => {
    try {
      // 第 0 步：立刻并行发起 10 栋核心地标与 68 栋全校楼栋的 GLB 读取，同时将 CPU 构建分帧打散杜绝单帧卡顿
      const restTemplatePromise = loadModelGroup(loader, XIYUAN_REST_PACK_FILE).catch(() => null)
      const heroFetchPromise = Promise.allSettled(
        XIYUAN_3D_PLACEMENTS.map(async (item) => {
          const tpl = await loadModelGroup(loader, item.file)
          return { item, group: tpl.clone(true) }
        })
      )

      await yieldFrame()
      if (disposed) return
      heroArch = buildXiyuanHeroArchitecture(darkMode, nightUniform, reflections)
      rootGroup.add(heroArch.group)
      rootGroup.add(buildXiyuanPlazas(nightUniform))

      await yieldFrame()
      if (disposed) return
      trees = buildXiyuanTrees(darkMode, nightUniform)
      rootGroup.add(trees.group)
      wutong = buildWutongAvenue(darkMode, nightUniform)
      wutong.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.layers.set(2)
      })
      rootGroup.add(wutong.group)

      await yieldFrame()
      if (disposed) return
      nightLampsGroup = buildNightStreetlamps()
      nightLampsGroup.visible = darkMode
      nightLampsGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (!Array.isArray(obj.material) && obj.material?.blending === THREE.AdditiveBlending) obj.layers.set(1)
          else obj.layers.set(2)
        }
      })
      rootGroup.add(nightLampsGroup)

      const baseWarmTask = precompileAsync(rootGroup)
      const heroResults = await heroFetchPromise
      if (disposed) return
      const loadedIds: string[] = []
      const heroBatch = new THREE.Group()
      const heroGroups: THREE.Group[] = []
      for (const r of heroResults) {
        if (r.status !== 'fulfilled') continue
        const { item, group } = r.value
        prepareMountedGroup(group)
        group.position.set(item.eastM, 0, item.southM)
        group.rotation.set(0, (item.rotYDeg * Math.PI) / 180, 0)
        if (item.scale && item.scale !== 1) {
          group.scale.setScalar(item.scale)
        }
        heroBatch.add(group)
        heroGroups.push(group)
        if (item.id.startsWith('w-')) loadedIds.push(item.id)
      }

      await Promise.all([baseWarmTask, precompileAsync(heroBatch)])
      if (disposed) return

      for (const g of heroGroups) rootGroup.add(g)
      rootGroup.visible = true
      if (loadedIds.length > 0) {
        buildingsReady = true
        if (renderer) renderer.shadowMap.needsUpdate = true
        options.onBuildingsReady([...loadedIds])
        mapInstance?.triggerRepaint()
      }

      const restTpl = await restTemplatePromise
      if (disposed) return
      let restResult: THREE.Group | null = null
      if (restTpl) {
        await yieldFrame()
        if (disposed) return
        restResult = restTpl.clone(true)
        prepareMountedGroup(restResult, false)
        await precompileAsync(restResult)
        if (disposed) return
        rootGroup.add(restResult)
        loadedIds.push(...XIYUAN_REST_IDS)
      }
      if (loadedIds.length === 0) {
        options.onFallbackError(new Error('No Xiyuan 3D models loaded'))
        return
      }
      buildingsReady = true
      if (renderer) renderer.shadowMap.needsUpdate = true
      options.onBuildingsReady(loadedIds)
      mapInstance?.triggerRepaint()

      // 首帧楼宇展示完毕后再异步挂载全校 68 栋多边形超精细构件包（Layer 2，零首帧阻塞）
      await yieldFrame()
      if (disposed) return
      const detailGroup = heroArch.mountCampusDetails?.()
      if (detailGroup) {
        await precompileAsync(detailGroup)
        if (disposed) return
        mapInstance?.triggerRepaint()
      }

      // 仅对 Layer 0 核心地标与楼栋异步预编译反射着色器后再平滑开启地面湿石板倒影
      if (renderer) {
        const mirrorTargets: THREE.Object3D[] = [...(heroArch.mirrorTargets ?? []), ...heroGroups]
        if (restResult) mirrorTargets.push(restResult)
        void reflections.warmCompileAsync(renderer, mirrorTargets, scene).then(() => {
          if (!disposed) mapInstance?.triggerRepaint()
        })
      }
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
        antialias: true
      })
      renderer.debug.checkShaderErrors = Boolean(import.meta.env.DEV)
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = false
      applyLighting(darkMode)
      map.on('moveend', onMapMoveEnd)
      void startLoading()
    },
    prerender(_gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || !buildingsReady || !mapInstance) return
      reflections.render(renderer, scene, xiyuanClip(renderOptions), mapInstance.getZoom(), 15.2)
    },
    render(gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || rootGroup.children.length === 0) return
      if (!syncCampusCamera(camera, xiyuanClip(renderOptions))) return
      renderer.resetState()
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      renderer.render(scene, camera)
    },
    onRemove() {
      disposed = true
      mapInstance?.off('moveend', onMapMoveEnd)
      heroArch?.dispose()
      heroArch = null
      reflections.dispose()
      sunLight.shadow.dispose()
      shadowCatcherGeo.dispose()
      shadowCatcherMat.dispose()
      // envNightTex / envDayTex 按 gl 上下文缓存于 WeakMap 中，切换校区复用免重编译 PMREM
      envNightTex = null
      envDayTex = null
      scene.environment = null
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      skylightMats.length = 0
      signBlueMats.length = 0
      signGoldMats.length = 0
      poolLineMats.length = 0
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
      reflections.invalidate()
      mapInstance?.triggerRepaint()
    },
    dispose() {
      disposed = true
      heroArch?.dispose()
      heroArch = null
      reflections.dispose()
      shadowCatcherGeo.dispose()
      shadowCatcherMat.dispose()
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      skylightMats.length = 0
      signBlueMats.length = 0
      signGoldMats.length = 0
      poolLineMats.length = 0
    }
  }
}
