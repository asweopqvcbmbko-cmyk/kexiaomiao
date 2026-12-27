import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import { MercatorCoordinate } from 'maplibre-gl'
import {
  buildMagnoliaPlazaLamps,
  buildStadiumFloodlights,
  createSoftGlowTexture,
  patchArchitecturalFacadeNight,
  patchArchitecturalGlassNight,
  patchArchitecturalRoofNight,
  patchNocturnalFoliageNight,
  type NightUniform
} from './campus-night-shaders'
import { buildCampusEnvironmentMap } from './campus-pbr-textures'
import { addPathLighting, applyLeafCardMaterial, campusTreeVisibility, createTreeCrown, lampCenters, shadeCanopy } from './kaiyuan-landscape'
import { KaiyuanReflections, syncCampusCamera } from './kaiyuan-reflections'
import { buildKaiyuanHeroArchitecture } from './campus-hero-architecture'

export const KAIYUAN_3D_LAYER_ID = 'kaiyuan-v12-3d-models'

/**
 * 开元校区 V12 模型原点（与 out/kaiyuan-v12/manifest.json 完全一致）
 * axes: ["east", "up", "south"], units: "m"
 */
export const KAIYUAN_V12_ORIGIN: [number, number] = [112.4152, 34.6032]

/** 1a 核心底包：最先加载，完成后立即隐藏原有挤出楼体 */
const STAGE_1A_PACKAGES = ['water', 'buildings'] as const
/** 1b 总览常驻包：地标、特写(图书馆/连廊)、体育场、广场、立面窗框、GPU 实例化树林 */
const STAGE_1B_PACKAGES = ['landmarks', 'closeup', 'sports', 'square', 'facades', 'landscape'] as const
/** 2a 中近景包（夜景默认加载路灯杆，日间 zoom >= 15.6 加载） */
const MID_ZOOM_PACKAGES = ['outdoor'] as const
/** 2b 近景宿舍细节包（zoom >= 16.0）：嘉园/菁园/乾园阳台与空调外机 */
const CLOSE_ZOOM_PACKAGES = ['jia', 'jing', 'qian'] as const
/** 夜景路灯包（保留 589 盏真实路灯头，关闭旧版平板窗贴避免与 PBR 窗格着色器冲突） */
const NIGHT_PACKAGES = ['evening'] as const

const MID_LOD_ZOOM = 15.6
const CLOSE_LOD_ZOOM = 16.0

type PackageName =
  | (typeof STAGE_1A_PACKAGES)[number]
  | (typeof STAGE_1B_PACKAGES)[number]
  | (typeof MID_ZOOM_PACKAGES)[number]
  | (typeof CLOSE_ZOOM_PACKAGES)[number]
  | (typeof NIGHT_PACKAGES)[number]

/** 缓存已解析的 GLB 场景，避免 2.5D ↔ 3D 或日夜切换时重复下载/解析 */
const glbCache = new Map<PackageName, Promise<THREE.Group>>()

function resolveModelUrl(pkg: PackageName): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/')
  return `${base}models/kaiyuan-v12/${pkg}.glb`
}

function loadPackageGroup(loader: GLTFLoader, pkg: PackageName): Promise<THREE.Group> {
  const cached = glbCache.get(pkg)
  if (cached) return cached
  const task = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      resolveModelUrl(pkg),
      (gltf) => {
        const group = gltf.scene
        group.name = `kaiyuan-v12-${pkg}`
        resolve(group)
      },
      undefined,
      (err) => {
        glbCache.delete(pkg)
        reject(err)
      }
    )
  })
  glbCache.set(pkg, task)
  return task
}

/** 实测对齐 kaiyuan-campus.json 的 14 座核心地标广场建筑级夜景暖金泛光池 [eastM, southM, diameterM] */
const KAIYUAN_PLAZA_WASHES: readonly [number, number, number][] = [
  [-56.0, -525.0, 148],  // 开元图书馆南侧正门广场（严格位于南台阶前方，避免埋入楼体内部）
  [-206.0, -508.0, 108], // 开元会议中心前广场
  [-202.2, -384.5, 88],  // 文科 1 号楼广场
  [84.0, -472.0, 96],    // 琴湖双桥景观带
  [-7.3, 46.0, 144],     // 公教 1–5 中心庭院广场
  [266.5, 59.6, 98],     // 博园中心区
  [464.1, -187.5, 102],  // 工科 1 号楼广场
  [674.1, -233.5, 98],   // 工科 2 号楼广场
  [-282.3, 169.1, 90],   // 致远楼广场
  [-297.1, 435.5, 96],   // 农医教学楼
  [-536.0, -156.7, 94],  // 嘉园餐厅与宿舍大道
  [-485.1, 133.5, 94],   // 菁园餐厅与宿舍大道
  [721.6, -10.2, 92],    // 乾元餐厅
  [148.0, 422.0, 112]    // 新体育馆北门广场
]

/** 开元图书馆南广场（沿南立面 -10.33° 对称布置）、会议中心、公教中心庭院与新体育馆 9 球玉兰灯阵 */
const KAIYUAN_MAGNOLIA_LAMPS: readonly [number, number][] = [
  // 开元图书馆正门前广场对称 9 球玉兰灯阵（严格对齐南广场实测坐标）
  [-112, -522], [-80, -528], [-32, -536], [2, -542],
  [-88, -508], [-24, -519],
  // 开元会议中心前广场
  [-230, -506], [-186, -512],
  // 公教中心庭院广场
  [-44, 34], [32, 34], [-8, 54],
  // 新体育馆正门广场
  [124, 418], [174, 418]
]

/** 开元体育场与运动场夜间高杆照明区域 */
const KAIYUAN_STADIUMS = [
  { cx: 148, cz: 500, halfW: 54, halfD: 74 },
  { cx: -692, cz: 150, halfW: 48, halfD: 64 }
] as const

function buildKaiyuanNightExtras(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'kaiyuan-night-extras'
  const glowTex = createSoftGlowTexture()

  const washGeo = new THREE.PlaneGeometry(1, 1)
  washGeo.rotateX(-Math.PI / 2)
  const washMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc268,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const washes = new THREE.InstancedMesh(washGeo, washMat, KAIYUAN_PLAZA_WASHES.length)
  washes.layers.set(1)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < KAIYUAN_PLAZA_WASHES.length; i++) {
    const [ex, sz, diam] = KAIYUAN_PLAZA_WASHES[i]
    dummy.position.set(ex, 0.34, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(diam, 1, diam)
    dummy.updateMatrix()
    washes.setMatrixAt(i, dummy.matrix)
  }
  washes.instanceMatrix.needsUpdate = true

  group.add(
    washes,
    buildMagnoliaPlazaLamps(KAIYUAN_MAGNOLIA_LAMPS, glowTex, 9.5),
    buildStadiumFloodlights(KAIYUAN_STADIUMS)
  )
  return group
}

type ColorSwitchEntry = { mat: THREE.MeshStandardMaterial; dayHex: number; nightHex: number }
type AccentEntry = { mat: THREE.MeshStandardMaterial; nightHex: number; nightIntensity: number }

function isKaiyuanBrickMaterial(name: string): boolean {
  return /^(brick|rust|teaching|redStone|clay|base)$/i.test(name)
}

function isKaiyuanStoneFacadeMaterial(name: string): boolean {
  return /^(library|limestone|stone|granite|ivory|oat|sand|dining|wall|honey|gardenwall|patina)$/i.test(name)
}

function isKaiyuanRoofMaterial(name: string): boolean {
  return /^(roof|slate|aluminium|sports|blue)$/i.test(name)
}

function isKaiyuanFoliageMaterial(name: string): boolean {
  return /^(pine|leaf\d*|willow|lime|bark|flowers|grass|turf|jade|court)/i.test(name)
}

export interface Kaiyuan3DLayerHandle {
  layer: CustomLayerInterface
  setDark: (dark: boolean) => void
  dispose: () => void
}

export function createKaiyuan3DLayer(options: {
  dark: boolean
  onBuildingsReady: () => void
  onFallbackError: (err: unknown) => void
}): Kaiyuan3DLayerHandle {
  let darkMode = options.dark
  const nightUniform: NightUniform = { value: darkMode ? 1.0 : 0.0 }
  const ownedMaterials = new Set<THREE.Material>()
  const colorSwitchEntries: ColorSwitchEntry[] = []
  const accentEntries: AccentEntry[] = []
  const reflections = new KaiyuanReflections()

  let disposed = false
  let coreReady = false
  let mapInstance: MapLibreMap | null = null
  let renderer: THREE.WebGLRenderer | null = null
  let envNightTex: THREE.Texture | null = null
  let envDayTex: THREE.Texture | null = null
  const loader = new GLTFLoader()

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  camera.layers.enable(1)
  camera.layers.enable(2)
  const rootGroup = new THREE.Group()
  rootGroup.name = 'kaiyuan-v12-root'
  rootGroup.visible = false
  scene.add(rootGroup)

  let heroArch: ReturnType<typeof buildKaiyuanHeroArchitecture> | null = null
  let treeCrown: THREE.BufferGeometry | undefined
  let filterTrees: ReturnType<typeof campusTreeVisibility> | undefined
  let nightExtras: THREE.Group | null = null

  // 电影级建筑夜景三点布光（+X 东，+Y 上，+Z 南）
  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0xd4dde8, 1.15)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 1.15)
  // 全校静态软阴影：桌面端 2048px、移动端 1024px，仅在建筑与树木就绪后烘焙，平移/缩放零开销
  const shadowRes = typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048
  sunLight.position.set(-1150, 1550, 690)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(shadowRes, shadowRes)
  Object.assign(sunLight.shadow.camera, { left: -1170, right: 1170, top: 1080, bottom: -1080, near: 350, far: 3540 })
  sunLight.shadow.camera.layers.enable(2)
  sunLight.shadow.camera.updateProjectionMatrix()
  sunLight.shadow.bias = -.00015
  sunLight.shadow.normalBias = .30
  sunLight.shadow.radius = 1.5
  scene.add(sunLight)

  const shadows = new THREE.Mesh(new THREE.PlaneGeometry(1940, 1750),
    new THREE.ShadowMaterial({ color: 0x081525, depthWrite: false }))
  shadows.rotation.x = -Math.PI / 2
  shadows.position.y = .055
  shadows.receiveShadow = true
  shadows.layers.set(1)
  shadows.renderOrder = -1
  scene.add(shadows)

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.45)
  fillLight.position.set(240, 180, -220)
  scene.add(fillLight)

  const mountedGroups = new Map<PackageName, THREE.Group>()
  const loadingPackages = new Set<PackageName>()

  const applyLighting = (isDark: boolean) => {
    nightUniform.value = isDark ? 1.0 : 0.0
    shadows.material.opacity = isDark ? .42 : .30
    if (nightExtras) nightExtras.visible = isDark
    heroArch?.applyDark(isDark)
    if (renderer) {
      if (isDark && !envNightTex) envNightTex = buildCampusEnvironmentMap(renderer, true)
      if (!isDark && !envDayTex) envDayTex = buildCampusEnvironmentMap(renderer, false)
      scene.environment = isDark ? envNightTex : envDayTex
      scene.environmentIntensity = isDark ? 1.24 : .72
    }
    if (isDark) {
      // 高级蓝调通透夜景布光：清澈天光补暗 + 银白月光塑形 + 温润香槟暖反弹（亮而不漂、通透零塑料！）
      hemiLight.color.setHex(0x7aa4da)
      hemiLight.groundColor.setHex(0x3a2c20)
      hemiLight.intensity = .84
      sunLight.color.setHex(0xe4f0ff)
      sunLight.intensity = 1.62
      fillLight.color.setHex(0xffca86)
      fillLight.intensity = .48
      if (renderer) renderer.toneMappingExposure = 1.28
    } else {
      hemiLight.color.setHex(0xf4f9ff)
      hemiLight.groundColor.setHex(0xdce6d9)
      hemiLight.intensity = 1.04
      sunLight.color.setHex(0xfffaf0)
      sunLight.intensity = 2.10
      fillLight.color.setHex(0xdceaff)
      fillLight.intensity = .34
      if (renderer) renderer.toneMappingExposure = .97
    }

    for (const c of colorSwitchEntries) {
      c.mat.color.setHex(isDark ? c.nightHex : c.dayHex)
    }
    for (const a of accentEntries) {
      a.mat.emissive.setHex(isDark ? a.nightHex : 0x000000)
      a.mat.emissiveIntensity = isDark ? a.nightIntensity : 0.0
    }
    reflections.invalidate()
  }
  applyLighting(darkMode)

  const prepareMountedPackage = (pkg: PackageName, group: THREE.Group) => {
    const isDormPkg = pkg === 'jia' || pkg === 'jing' || pkg === 'qian'
    const isLandmarkPkg = pkg === 'landmarks' || pkg === 'closeup' || pkg === 'square'
    const skipMirrorPass =
      pkg === 'landscape' || pkg === 'outdoor' || pkg === 'sports' || pkg === 'square' || pkg === 'evening'
    // 同包复用克隆后的材质实例，避免重复创建数百份相同着色器与材质对象导致开图卡顿
    const matCloneCache = new Map<THREE.Material, THREE.Material>()

    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      if (pkg === 'water') {
        mesh.material = reflections.surface('lake', nightUniform)
        ownedMaterials.add(mesh.material)
        reflections.register(mesh)
        return
      }
      if (skipMirrorPass) mesh.layers.set(2)
      mesh.castShadow = pkg === 'buildings' || pkg === 'landscape' || pkg === 'landmarks'
      mesh.receiveShadow = pkg !== 'evening'
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const firstMatRawName = ((origMats[0] as THREE.Material | undefined)?.name || mesh.name || '').replace(/\.\d+$/, '')

      // 彻底移除校外周边建筑网格（buildings.glb 的 batch_context），只呈现纯粹的校内 3D 建筑群
      if (/^batch_context$/i.test(mesh.name || '') || /^context$/i.test(firstMatRawName)) {
        mesh.visible = false
        mesh.castShadow = false
        mesh.receiveShadow = false
        return
      }

      // 关键修复：evening.glb 只保留 589 盏路灯头（lamp），隐藏旧版平板窗贴（warm/cool），避免与精细 PBR 窗格打架产生块状噪点
      if (pkg === 'evening') {
        if (firstMatRawName === 'lamp' && nightExtras) {
          addPathLighting(nightExtras, lampCenters(mesh.geometry.getAttribute('position')))
        }
        if (/^(warm|cool)$/i.test(firstMatRawName)) {
          mesh.visible = false
          return
        }
      }

      const clonedMats = origMats.map((m) => {
        if (!m) return m
        const name = (m.name || '').replace(/\.\d+$/, '')
        const isLeafInstance = pkg === 'landscape' && /^leaf/i.test(name) && mesh instanceof THREE.InstancedMesh
        if (isLeafInstance) {
          mesh.geometry.computeBoundingBox()
          if ((mesh.geometry.boundingBox?.min.y ?? 0) > 2) {
            mesh.geometry = treeCrown ??= createTreeCrown()
            mesh.boundingSphere = null
            mesh.boundingBox = null
          }
        }
        const cachedClone = matCloneCache.get(m)
        if (cachedClone) return cachedClone

        const std = (m as THREE.MeshStandardMaterial).clone()
        matCloneCache.set(m, std)
        ownedMaterials.add(std)
        if ('envMapIntensity' in std) std.envMapIntensity = 0.72

        if (pkg === 'evening') {
          std.color.setHex(0xffe4a0)
          std.emissive.setHex(0xffc966)
          std.emissiveIntensity = 1.9
        } else if (/^context$/i.test(name)) {
          // 校外背景楼栋调至通透蓝调石板灰（柔和托起校园主景，彻底消除 r=0.50 塑料感）
          const dayHex = std.color ? std.color.getHex() : 0xaab19f
          const nightHex = 0x203148
          std.color.setHex(darkMode ? nightHex : dayHex)
          std.roughness = 0.90
          std.metalness = 0.0
          std.envMapIntensity = 0.24
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (/^stone[ABC]$/i.test(name)) {
          // 景观假山与驳岸景石走真实石材 PBR 凹凸与微润质感，告别塑料块
          patchArchitecturalFacadeNight(std, nightUniform, { style: 'stone', warmStrength: 0.14, isLandmark: false, eaveHeight: 4.0 })
        } else if (/^(awning|wood)$/i.test(name)) {
          const dayHex = std.color ? std.color.getHex() : 0x5c361c
          const nightHex = /^wood$/i.test(name) ? 0x3f291c : 0x22364f
          std.color.setHex(darkMode ? nightHex : dayHex)
          std.roughness = 0.86
          std.metalness = 0.0
          std.envMapIntensity = 0.26
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (pkg === 'landscape' || isKaiyuanFoliageMaterial(name)) {
          const dayHex = std.color ? std.color.getHex() : 0x5f9b52
          const c = new THREE.Color(dayHex)
          const nightTarget = /^bark/i.test(name)
            ? new THREE.Color(0x362d26)
            : /^flowers/i.test(name)
              ? new THREE.Color(0x523b4a)
              : /^courtBlue/i.test(name)
                ? new THREE.Color(0x1c3d58)
                : /^courtClay/i.test(name)
                  ? new THREE.Color(0x5c302c)
                  : /^(willow|lime|pine)/i.test(name)
                    ? new THREE.Color(0x283e2b)
                    : new THREE.Color(0x496140)
          c.lerp(nightTarget, /^(willow|lime|pine)/i.test(name) ? 0.88 : 0.78)
          const nightHex = c.getHex()
          std.color.setHex(darkMode ? nightHex : dayHex)
          std.roughness = 0.96
          std.metalness = 0.0
          std.envMapIntensity = 0.14
          if (pkg === 'landscape' && /^(leaf|pine|willow|lime)/i.test(name)) {
            if (isLeafInstance) {
              std.vertexColors = true
              applyLeafCardMaterial(std)
            }
            shadeCanopy(std, nightUniform)
          } else if (pkg === 'landscape' && /^flowers/i.test(name)) {
            patchNocturnalFoliageNight(std, nightUniform)
          }
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (/^glass$/i.test(name)) {
          // 玻璃幕墙与图书馆阅览大厅：切线对齐真实室内纵深内透
          const isLibGlass = pkg === 'buildings' || pkg === 'closeup' || pkg === 'landmarks'
          patchArchitecturalGlassNight(std, nightUniform, {
            roomVariation: 1,
            isLibrary: isLibGlass,
            isDorm: isDormPkg,
            isEntry: isLandmarkPkg
          })
        } else if (/^shadow$/i.test(name)) {
          // 关键发现：buildings/facades/jia/jing/qian 中的 shadow 材质是全部窗框背后的凹入窗洞！
          // 给窗洞注入切线对齐室内纵深玻璃着色器，让图书馆、公教 1–5、宿舍每一扇真窗户均匀通透亮灯
          if (pkg === 'landmarks') {
            patchArchitecturalFacadeNight(std, nightUniform, { style: 'stone', warmStrength: 0.42, isLandmark: true })
          } else {
            patchArchitecturalGlassNight(std, nightUniform, {
              roomVariation: 1,
              isLibrary: pkg === 'buildings',
              isDorm: isDormPkg,
              isEntry: false
            })
          }
        } else if (/^graphite$/i.test(name)) {
          // 深铜/深炭色建筑窗挺与框架压稳，反衬暖金室内窗光
          const dayHex = std.color ? std.color.getHex() : 0x162028
          const nightHex = 0x161c26
          std.color.setHex(darkMode ? nightHex : dayHex)
          std.roughness = 0.45
          std.metalness = 0.35
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (/^(bridge|rail)$/i.test(name)) {
          // 彻底消灭奶油色平板桥：改用深花岗岩条石 + 纤细护栏边缘暖光
          patchArchitecturalFacadeNight(std, nightUniform, { style: 'bridge' })
        } else if (/^(gold|starGold|bronze)$/i.test(name)) {
          std.emissive.setHex(darkMode ? 0xe5a43d : 0x000000)
          std.emissiveIntensity = darkMode ? 0.92 : 0.0
          accentEntries.push({ mat: std, nightHex: 0xe5a43d, nightIntensity: 0.92 })
        } else if (/^flagRed$/i.test(name)) {
          std.emissive.setHex(darkMode ? 0xc62828 : 0x000000)
          std.emissiveIntensity = darkMode ? 0.65 : 0.0
          accentEntries.push({ mat: std, nightHex: 0xc62828, nightIntensity: 0.65 })
        } else if (/^chalk$/i.test(name)) {
          const dayHex = std.color ? std.color.getHex() : 0xfff8e0
          const nightHex = 0x5c768e
          std.color.setHex(darkMode ? nightHex : dayHex)
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (/^aluminium$/i.test(name)) {
          // 建筑拉丝银铝收口与结构构件：真实金属度与 PMREM 镜面微光
          const dayHex = std.color ? std.color.getHex() : 0x929ca6
          const nightHex = 0x4b5c70
          std.color.setHex(darkMode ? nightHex : dayHex)
          std.roughness = 0.26
          std.metalness = 0.74
          std.envMapIntensity = 1.85
          colorSwitchEntries.push({ mat: std, dayHex, nightHex })
        } else if (isKaiyuanRoofMaterial(name)) {
          // 解锁全强度屋顶法线与雨洼粗糙度反差（彻底消除死黑无反光平屋顶！）
          patchArchitecturalRoofNight(std, nightUniform, {
            normalStrength: 1.0,
            isPitched: /^(slate|blue|sports)$/i.test(name),
            isLandmark: isLandmarkPkg
          })
        } else if (isKaiyuanBrickMaterial(name)) {
          patchArchitecturalFacadeNight(std, nightUniform, {
            style: 'brick',
            warmStrength: isLandmarkPkg ? 0.48 : 0.34,
            isLandmark: isLandmarkPkg
          })
        } else if (isKaiyuanStoneFacadeMaterial(name)) {
          // 关键修复：library 材质是开元图书馆花岗岩外墙与中庭实墙！必须走石材干挂 PBR + 柱廊洗墙，绝不能贴窗格！
          const isLibStone = /^library$/i.test(name)
          patchArchitecturalFacadeNight(std, nightUniform, {
            style: 'stone',
            warmStrength: isLibStone ? 0.56 : isLandmarkPkg ? 0.48 : 0.30,
            isLandmark: isLibStone || isLandmarkPkg,
            eaveHeight: isLibStone ? 30.5 : 22.0
          })
        }
        return std
      })
      mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0]
    })
  }

  // 预计算原点与米制缩放矩阵：GLB (X东, Y上, Z南) -> MapLibre Mercator (X东, Y南, Z上)
  const originMerc = MercatorCoordinate.fromLngLat(KAIYUAN_V12_ORIGIN, 0)
  const meterScale = originMerc.meterInMercatorCoordinateUnits()
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX)

  const mvpMatrix = new THREE.Matrix4()
  const campusClip = (options: CustomRenderMethodInput) => {
    const matrix = options.defaultProjectionData?.mainMatrix ?? options.modelViewProjectionMatrix
    return mvpMatrix.fromArray(matrix as unknown as number[]).multiply(modelMatrix)
  }

  const shouldPackageBeVisible = (pkg: PackageName, zoom: number): boolean => {
    if (pkg === 'evening') return darkMode
    if (pkg === 'outdoor') return darkMode || zoom >= MID_LOD_ZOOM
    if (pkg === 'jia' || pkg === 'jing' || pkg === 'qian') return zoom >= CLOSE_LOD_ZOOM
    return true
  }

  const precompileAsync = async (obj: THREE.Object3D) => {
    if (disposed || !renderer || typeof renderer.compileAsync !== 'function') return
    try {
      await renderer.compileAsync(obj, camera, scene)
    } catch {}
  }

  const mountPackageAsync = async (pkg: PackageName, template: THREE.Group, deferShadowBake = false) => {
    if (disposed || mountedGroups.has(pkg)) return
    const cloned = template.clone(true)
    if (pkg === 'water') cloned.position.y = 0.04
    prepareMountedPackage(pkg, cloned)
    await precompileAsync(cloned)
    if (disposed || mountedGroups.has(pkg)) return
    const zoom = mapInstance?.getZoom() ?? 15.8
    cloned.visible = shouldPackageBeVisible(pkg, zoom)
    mountedGroups.set(pkg, cloned)
    rootGroup.add(cloned)
    if (pkg === 'landscape') filterTrees = campusTreeVisibility(cloned)
    if (!deferShadowBake && renderer && (pkg === 'buildings' || pkg === 'landscape' || pkg === 'landmarks')) {
      renderer.shadowMap.needsUpdate = true
    }
    reflections.invalidate()
    mapInstance?.triggerRepaint()
  }

  const yieldFrame = () =>
    new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
      else setTimeout(resolve, 0)
    })

  const ensureOptionalPackage = async (pkg: PackageName) => {
    if (disposed || mountedGroups.has(pkg) || loadingPackages.has(pkg)) return
    loadingPackages.add(pkg)
    try {
      const group = await loadPackageGroup(loader, pkg)
      if (!disposed) await mountPackageAsync(pkg, group, true)
    } catch (subErr) {
      console.warn(`[Kaiyuan3D] optional package "${pkg}" skipped:`, subErr)
    } finally {
      loadingPackages.delete(pkg)
    }
  }

  const syncLodVisibility = () => {
    if (disposed || !mapInstance) return
    const zoom = mapInstance.getZoom()
    let changed = false
    for (const [pkg, grp] of mountedGroups) {
      const nextVis = shouldPackageBeVisible(pkg, zoom)
      if (grp.visible !== nextVis) {
        grp.visible = nextVis
        changed = true
      }
    }
    if (changed) {
      reflections.invalidate()
      mapInstance.triggerRepaint()
    }
  }

  const syncLodPackages = () => {
    if (disposed || !coreReady || !mapInstance) return
    const zoom = mapInstance.getZoom()
    syncLodVisibility()

    if (zoom >= MID_LOD_ZOOM) {
      for (const pkg of MID_ZOOM_PACKAGES) void ensureOptionalPackage(pkg)
    }
    if (zoom >= CLOSE_LOD_ZOOM) {
      for (const pkg of CLOSE_ZOOM_PACKAGES) void ensureOptionalPackage(pkg)
    }
    if (darkMode) {
      void ensureOptionalPackage('outdoor')
      for (const pkg of NIGHT_PACKAGES) void ensureOptionalPackage(pkg)
    }
  }

  const onMapZoom = () => syncLodVisibility()
  const onMapZoomEnd = () => syncLodPackages()
  const onMapMoveEnd = () => {
    if (disposed) return
    reflections.invalidate()
    mapInstance?.triggerRepaint()
  }

  const startLoading = async () => {
    try {
      // 第 0 步：立刻并行发起全部 GLB 网络/本地读取，同时把 CPU 构建与 GPU 预编译分帧拆开，杜绝单帧阻塞！
      const stage1aPromise = Promise.all(STAGE_1A_PACKAGES.map((pkg) => loadPackageGroup(loader, pkg)))
      const stage1bTasks = STAGE_1B_PACKAGES.map((pkg) => ({
        pkg,
        promise: loadPackageGroup(loader, pkg).catch(() => null)
      }))

      // 分帧构建核心地标精雕与路灯（不堵塞进入地图的首帧交互）
      await yieldFrame()
      if (disposed) return
      heroArch = buildKaiyuanHeroArchitecture(darkMode, nightUniform, reflections)
      heroArch.group.traverse(obj => {
        obj.frustumCulled = true
        if (obj instanceof THREE.Mesh && obj.material.isMeshStandardMaterial) {
          obj.castShadow = obj.receiveShadow = true
        }
      })
      rootGroup.add(heroArch.group)

      await yieldFrame()
      if (disposed) return
      nightExtras = buildKaiyuanNightExtras()
      addPathLighting(nightExtras, KAIYUAN_MAGNOLIA_LAMPS.map(([x, z]) => [x, 9.9, z]), 1.55)
      nightExtras.visible = darkMode
      nightExtras.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          if (obj.material.blending === THREE.AdditiveBlending) obj.layers.set(1)
          else obj.layers.set(2)
        }
      })
      rootGroup.add(nightExtras)

      const heroWarmTask = precompileAsync(rootGroup)
      const [waterGroup, buildingsGroup] = await stage1aPromise
      if (disposed) return
      const waterCloned = waterGroup.clone(true)
      waterCloned.position.y = 0.04
      prepareMountedPackage('water', waterCloned)
      const buildingsCloned = buildingsGroup.clone(true)
      prepareMountedPackage('buildings', buildingsCloned)

      await Promise.all([heroWarmTask, precompileAsync(waterCloned), precompileAsync(buildingsCloned)])
      if (disposed) return

      mountedGroups.set('water', waterCloned)
      mountedGroups.set('buildings', buildingsCloned)
      rootGroup.add(waterCloned, buildingsCloned)
      rootGroup.visible = true
      if (renderer) renderer.shadowMap.needsUpdate = true
      coreReady = true
      options.onBuildingsReady()
      mapInstance?.triggerRepaint()

      // 首帧核心楼宇亮相后，下一帧无缝挂载全校区 60 栋超精细轮廓构件（Layer 2，零反射开销）
      await yieldFrame()
      if (disposed) return
      const detailGroup = heroArch.mountCampusDetails?.()
      if (detailGroup) {
        await precompileAsync(detailGroup)
        if (disposed) return
        mapInstance?.triggerRepaint()
      }

      for (const { pkg, promise } of stage1bTasks) {
        const grp = await promise
        if (disposed) return
        if (grp) {
          await yieldFrame()
          if (disposed) return
          await mountPackageAsync(pkg, grp, true)
        }
      }
      if (disposed) return
      if (renderer) renderer.shadowMap.needsUpdate = true
      mapInstance?.triggerRepaint()

      // 仅对 Layer 0 核心建筑 + 图书馆主立面异步预编译镜面反射着色器后再平滑开启倒影（零卡顿）
      if (renderer) {
        const mirrorTargets: THREE.Object3D[] = [
          ...(heroArch.mirrorTargets ?? []),
          ...(['buildings', 'landmarks', 'closeup', 'facades'] as const)
            .map((k) => mountedGroups.get(k))
            .filter((g): g is THREE.Group => Boolean(g))
        ]
        void reflections.warmCompileAsync(renderer, mirrorTargets, scene).then(() => {
          if (!disposed) mapInstance?.triggerRepaint()
        })
      }

      syncLodPackages()
    } catch (err) {
      if (!disposed) {
        console.error('[Kaiyuan3D] core GLB load failed, falling back to MapLibre extrusions:', err)
        options.onFallbackError(err)
      }
    }
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    mapInstance?.off('zoom', onMapZoom)
    mapInstance?.off('zoomend', onMapZoomEnd)
    mapInstance?.off('moveend', onMapMoveEnd)
    heroArch?.dispose()
    heroArch = null
    filterTrees = undefined
    treeCrown?.dispose()
    sunLight.shadow.dispose()
    shadows.geometry.dispose()
    shadows.material.dispose()
    const maps = new Set<THREE.Texture>()
    nightExtras?.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.geometry.dispose()
      if (obj.material.map) maps.add(obj.material.map)
      obj.material.dispose()
    })
    nightExtras = null
    maps.forEach(texture => texture.dispose())
    rootGroup.traverse(obj => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose()
    })
    // envNightTex / envDayTex 按 gl 上下文缓存于 WeakMap 中，切换校区复用免重编译 PMREM
    envNightTex = null
    envDayTex = null
    scene.environment = null
    ownedMaterials.forEach((material) => material.dispose())
    ownedMaterials.clear()
    colorSwitchEntries.length = 0
    accentEntries.length = 0
    reflections.dispose()
    rootGroup.clear()
    mountedGroups.clear()
    loadingPackages.clear()
    renderer?.dispose()
    renderer = null
    mapInstance = null
  }

  const layer: CustomLayerInterface = {
    id: KAIYUAN_3D_LAYER_ID,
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
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      applyLighting(darkMode)
      map.on('zoom', onMapZoom)
      map.on('zoomend', onMapZoomEnd)
      map.on('moveend', onMapMoveEnd)
      void startLoading()
    },
    prerender(_gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || !coreReady || !mapInstance) return
      const clip = campusClip(renderOptions)
      const zoom = mapInstance.getZoom()
      filterTrees?.(clip, renderer.shadowMap.needsUpdate || zoom <= 15.5)
      reflections.render(renderer, scene, clip, zoom, 15.4)
    },
    render(gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || !syncCampusCamera(camera, campusClip(renderOptions))) return
      renderer.resetState()
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      renderer.render(scene, camera)
    },
    onRemove: dispose
  }

  return {
    layer,
    setDark(nextDark: boolean) {
      darkMode = nextDark
      applyLighting(nextDark)
      syncLodPackages()
      mapInstance?.triggerRepaint()
    },
    dispose
  }
}
