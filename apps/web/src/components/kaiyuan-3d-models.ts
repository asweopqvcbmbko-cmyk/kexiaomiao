import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import { MercatorCoordinate } from 'maplibre-gl'

export const KAIYUAN_3D_LAYER_ID = 'kaiyuan-v12-3d-models'

/**
 * 开元校区 V12 模型原点（与 out/kaiyuan-v12/manifest.json 完全一致）
 * axes: ["east", "up", "south"], units: "m"
 */
export const KAIYUAN_V12_ORIGIN: [number, number] = [112.4152, 34.6032]

/** 1a 核心底包：最先加载，完成后立即隐藏原有挤出楼体 */
const STAGE_1A_PACKAGES = ['water', 'buildings'] as const
/** 1b 总览常驻包：地标、体育场、广场、红砖立面、GPU 实例化树林 */
const STAGE_1B_PACKAGES = ['landmarks', 'sports', 'square', 'facades', 'landscape'] as const
/** 2a 中近景包（zoom >= 15.8）：图书馆/连廊特写、户外路灯与设施 */
const MID_ZOOM_PACKAGES = ['closeup', 'outdoor'] as const
/** 2b 近景宿舍细节包（zoom >= 16.3）：嘉园/菁园/乾园阳台与空调外机 */
const CLOSE_ZOOM_PACKAGES = ['jia', 'jing', 'qian'] as const
/** 夜景发光包（深色模式自动亮灯）：暖白光窗户与 589 盏路灯 */
const NIGHT_PACKAGES = ['evening'] as const

const MID_LOD_ZOOM = 15.8
const CLOSE_LOD_ZOOM = 16.3

type PackageName =
  | (typeof STAGE_1A_PACKAGES)[number]
  | (typeof STAGE_1B_PACKAGES)[number]
  | (typeof MID_ZOOM_PACKAGES)[number]
  | (typeof CLOSE_ZOOM_PACKAGES)[number]
  | (typeof NIGHT_PACKAGES)[number]

/** 缓存已解析的 GLB 场景，避免 2.5D ↔ 3D 或深浅色切换时重复下载/解析 */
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
            if (pkg === 'evening' && 'emissiveIntensity' in mat) {
              const std = mat as THREE.MeshStandardMaterial
              // 确保夜景发光窗与路灯在移动端 WebGL 下通透醒目
              if (std.emissive && (std.emissive.r > 0 || std.emissive.g > 0 || std.emissive.b > 0)) {
                std.emissiveIntensity = Math.max(std.emissiveIntensity || 1, 1.35)
              }
            }
          }
        })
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
  const ownedMaterials = new Set<THREE.Material>()
  let disposed = false
  let coreReady = false
  let mapInstance: MapLibreMap | null = null
  let renderer: THREE.WebGLRenderer | null = null
  const loader = new GLTFLoader()

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const rootGroup = new THREE.Group()
  rootGroup.name = 'kaiyuan-v12-root'
  scene.add(rootGroup)

  // 光照配置（在模型局部坐标系中：+X 东，+Y 上，+Z 南）
  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0xd4dde8, 1.15)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 1.15)
  sunLight.position.set(-220, 360, 260)
  scene.add(sunLight)

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.45)
  fillLight.position.set(240, 180, -220)
  scene.add(fillLight)

  const mountedGroups = new Map<PackageName, THREE.Group>()
  const loadingPackages = new Set<PackageName>()

  const applyLighting = (isDark: boolean) => {
    if (isDark) {
      hemiLight.color.setHex(0x7ca2d6)
      hemiLight.groundColor.setHex(0x1f3640)
      hemiLight.intensity = 0.85
      sunLight.color.setHex(0x9ec0f2)
      sunLight.intensity = 0.65
      fillLight.color.setHex(0x43628e)
      fillLight.intensity = 0.35
    } else {
      // 对齐 GPT Blender day.png 的柔和天光 + 暖白日光，避免屋顶和砖墙发暗
      hemiLight.color.setHex(0xf4f9ff)
      hemiLight.groundColor.setHex(0xdce6d9)
      hemiLight.intensity = 1.75
      sunLight.color.setHex(0xfffaf0)
      sunLight.intensity = 1.35
      fillLight.color.setHex(0xdceaff)
      fillLight.intensity = 0.62
    }
    // 同步调亮 water.glb 水面颜色（浅色清透天青、深色夜湖蓝）
    const waterGroup = mountedGroups.get('water')
    if (waterGroup) {
      waterGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial
          if (std?.color) {
            std.color.setHex(isDark ? 0x165173 : 0x52a8ca)
            std.roughness = 0.45
            std.metalness = 0.05
          }
        }
      })
    }
  }
  applyLighting(darkMode)

  // 预计算原点与米制缩放矩阵：GLB (X东, Y上, Z南) -> MapLibre Mercator (X东, Y南, Z上)
  const originMerc = MercatorCoordinate.fromLngLat(KAIYUAN_V12_ORIGIN, 0)
  const meterScale = originMerc.meterInMercatorCoordinateUnits()
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX)

  const mvpMatrix = new THREE.Matrix4()

  const shouldPackageBeVisible = (pkg: PackageName, zoom: number): boolean => {
    if (pkg === 'evening') return darkMode
    if (pkg === 'outdoor') return darkMode || zoom >= MID_LOD_ZOOM
    if (pkg === 'closeup') return zoom >= MID_LOD_ZOOM
    if (pkg === 'jia' || pkg === 'jing' || pkg === 'qian') return zoom >= CLOSE_LOD_ZOOM
    return true
  }

  const mountPackage = (pkg: PackageName, template: THREE.Group) => {
    if (disposed || mountedGroups.has(pkg)) return
    const cloned = template.clone(true)
    if (pkg === 'water') {
      // 略微抬升 4cm 避免与底图平面发生 Z-fighting，并克隆独立材质应用 GPT 水体配色
      cloned.position.y = 0.04
      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        const cloneMat = (m: THREE.Material) => {
          const copy = m.clone() as THREE.MeshStandardMaterial
          ownedMaterials.add(copy)
          if (copy.color) {
            copy.color.setHex(darkMode ? 0x165173 : 0x52a8ca)
            copy.roughness = 0.45
            copy.metalness = 0.05
          }
          return copy
        }
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneMat) : cloneMat(mesh.material)
      })
    }
    const zoom = mapInstance?.getZoom() ?? 15.4
    cloned.visible = shouldPackageBeVisible(pkg, zoom)
    mountedGroups.set(pkg, cloned)
    rootGroup.add(cloned)
    mapInstance?.triggerRepaint()
  }

  const ensureOptionalPackage = async (pkg: PackageName) => {
    if (disposed || mountedGroups.has(pkg) || loadingPackages.has(pkg)) return
    loadingPackages.add(pkg)
    try {
      const group = await loadPackageGroup(loader, pkg)
      if (!disposed) mountPackage(pkg, group)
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
    if (changed) mapInstance.triggerRepaint()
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
      // evening.json 依赖 outdoor（路灯杆），深色模式下确保 outdoor 与 evening 同时就绪
      void ensureOptionalPackage('outdoor')
      for (const pkg of NIGHT_PACKAGES) void ensureOptionalPackage(pkg)
    }
  }

  const onMapZoom = () => syncLodVisibility()
  const onMapZoomEnd = () => syncLodPackages()

  const startLoading = async () => {
    try {
      // 1a: 先加载水体与建筑主体，就绪后通知地图隐藏原有挤出楼体
      const [waterGroup, buildingsGroup] = await Promise.all(
        STAGE_1A_PACKAGES.map((pkg) => loadPackageGroup(loader, pkg))
      )
      if (disposed) return
      mountPackage('water', waterGroup)
      mountPackage('buildings', buildingsGroup)
      coreReady = true
      options.onBuildingsReady()

      // 1b: 逐个异步叠加地标、体育场、广场、立面和 GPU 实例化树林
      for (const pkg of STAGE_1B_PACKAGES) {
        if (disposed) return
        await ensureOptionalPackage(pkg)
      }

      // 核心与总览分包加载完后，按当前视距与深浅色模式补充近景/夜景分包
      syncLodPackages()
    } catch (err) {
      if (!disposed) {
        console.error('[Kaiyuan3D] core GLB load failed, falling back to MapLibre extrusions:', err)
        options.onFallbackError(err)
      }
    }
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
        antialias: false
      })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.18
      map.on('zoom', onMapZoom)
      map.on('zoomend', onMapZoomEnd)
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
    onRemove(map) {
      disposed = true
      map.off('zoom', onMapZoom)
      map.off('zoomend', onMapZoomEnd)
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      mountedGroups.clear()
      loadingPackages.clear()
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
      syncLodPackages()
      mapInstance?.triggerRepaint()
    },
    dispose() {
      disposed = true
      if (mapInstance) {
        mapInstance.off('zoom', onMapZoom)
        mapInstance.off('zoomend', onMapZoomEnd)
      }
      ownedMaterials.forEach(material => material.dispose())
      ownedMaterials.clear()
      rootGroup.clear()
      mountedGroups.clear()
      loadingPackages.clear()
    }
  }
}
