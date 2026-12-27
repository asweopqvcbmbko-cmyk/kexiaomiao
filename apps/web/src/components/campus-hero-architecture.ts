import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { KaiyuanReflections } from './kaiyuan-reflections'
import { addPathLighting, shadeCanopy } from './kaiyuan-landscape'
import * as THREE from 'three'
import {
  createSoftGlowTexture,
  createWetGranitePlazaMaterial,
  patchArchitecturalRoofNight,
  type NightUniform
} from './campus-night-shaders'
import { getCampusPbrTextures } from './campus-pbr-textures'
import { buildCampusArchitecturalDetails } from './campus-architecture-details'

/**
 * 双校区全建筑实景级 3D 地标与湿润广场景观增强引擎
 * 对标参考图（西苑 1 号楼夜景 & 开元图书馆夜景）全覆盖开元与西苑两校区全部核心建筑群：
 *  - 开元全校区：
 *    1. 开元图书馆：浅暖花岗岩三层叠涩挑檐 + 72 根挑梁头 + 36 处梁间暖光投射池 + 深铜左侧门厅 +
 *       512px 河洛文化线刻石材圆柱塔楼 + 克制深铜中庭天窗 + 168m×46m 湿润花岗岩倒影南广场 + 修剪绿篱 + 5 级带灯台阶
 *    2. 开元会议中心 / 公教 1–5 / 文科 1–2 / 工科 1–6 / 致远楼 / 农医教学楼 / 博园 / 三大餐厅 / 新体育馆：
 *       精确对齐实测 GLB 顶高的零悬空屋顶采光脊与设备间 + 湿润石材礼仪广场 + 修剪黄杨绿篱 + 暖光连廊
 *    3. 琴湖双桥：24 柱暗花岗岩桥柱暖金灯笼
 *  - 西苑全校区：
 *    1. 西苑 1 号主楼：1:1 复刻图 1 礼仪中轴湿润石板大道 + 对称修剪黄杨绿篱 + 灌木球 +
 *       2F–4F 中央四柱间暖金洗墙光锥 + 三拱门廊拱门暖光 + 5F 三圆弧高窗暖透 + 6 座复古双球庭院灯
 *    2. 西苑图书馆 / 3 号楼国旗广场 / 2 号楼 / 4 号行政楼 / 5 号车辆学院 / 6 号阶梯楼 / 7/9/11 号楼 / 体育馆 / 南北餐厅：
 *       全校区湿润花岗岩入口广场 + 修剪绿篱 + 门厅雨棚与古典檐底暖灯带 + 复古庭院双球灯群
 */

export interface HeroArchBundle {
  group: THREE.Group
  mirrorTargets?: THREE.Object3D[]
  mountCampusDetails?: () => THREE.Object3D | null
  applyDark: (isDark: boolean) => void
  dispose: () => void
}

function makeLinearGlowMat(color: number, opacity = 0.92): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    toneMapped: false
  })
}

/**
 * 开元校区全建筑精雕与湿润广场增强包
 */
export function buildKaiyuanHeroArchitecture(
  initialDark: boolean,
  nightUniform: NightUniform,
  reflections: KaiyuanReflections
): HeroArchBundle {
  const root = new THREE.Group()
  root.name = 'kaiyuan-hero-architecture'

  const ownedGeos: THREE.BufferGeometry[] = []
  const ownedMats: THREE.Material[] = []
  const nightOnlyNodes: THREE.Object3D[] = []
  const colorSwitched: Array<{ mat: THREE.MeshStandardMaterial; day: number; night: number; nightEmissive: number }> = []

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g)
    return g
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m)
    return m
  }

  const pack = getCampusPbrTextures()
  const glowTex = createSoftGlowTexture()

  // 对标图 2 开元图书馆浅暖花岗岩叠涩挑檐（通透月色凿面石材，彻底消除塑料光泽）
  const corniceGraniteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa29a8c,
      map: pack?.stoneAlbedo ?? null,
      normalMap: pack?.stoneNormal ?? null,
      normalScale: new THREE.Vector2(1.10, 1.10),
      emissive: 0x2e2418,
      emissiveIntensity: 0.12,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.28
    })
  )
  colorSwitched.push({ mat: corniceGraniteMat, day: 0xc8c2b4, night: 0xa29a8c, nightEmissive: 0.12 })

  // 屋顶蓝调深炭直立锁边金属收口（采用世界米制 PBR 屋面着色器，通透立体无塑料感）
  const darkRoofMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x293342,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.70,
      metalness: 0.08,
      envMapIntensity: 0.56
    })
  )
  patchArchitecturalRoofNight(darkRoofMetalMat, nightUniform, { isPitched: false, isLandmark: true })
  colorSwitched.push({ mat: darkRoofMetalMat, day: 0x4b5563, night: 0x293342, nightEmissive: 0.0 })

  const bronzeTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a3728,
      emissive: 0x22170d,
      emissiveIntensity: 0.08,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.45
    })
  )
  colorSwitched.push({ mat: bronzeTrimMat, day: 0x624833, night: 0x4a3728, nightEmissive: 0.08 })

  const graniteStepMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x767f8c,
      map: pack?.stoneAlbedo ?? null,
      normalMap: pack?.stoneNormal ?? null,
      normalScale: new THREE.Vector2(0.92, 0.92),
      emissive: 0x201b16,
      emissiveIntensity: 0.09,
      roughness: 0.80,
      metalness: 0.0,
      envMapIntensity: 0.32
    })
  )
  colorSwitched.push({ mat: graniteStepMat, day: 0xc8c3b7, night: 0x767f8c, nightEmissive: 0.09 })

  // 植物修剪黄杨绿篱材质（通透月色橄榄松绿，零塑料荧光）
  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c6642,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14
    })
  )
  shadeCanopy(hedgeMat, nightUniform)
  colorSwitched.push({ mat: hedgeMat, day: 0x457d42, night: 0x4c6642, nightEmissive: 0.0 })

  // 右侧浮雕圆柱塔楼专属石材线刻材质（哑光凿面石材，保留清晰雕塑凹凸光影）
  const rotundaSkinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb4aa9a,
      map: pack?.rotundaRelief ?? null,
      normalMap: pack?.stoneNormal ?? null,
      normalScale: new THREE.Vector2(1.02, 1.02),
      emissive: 0x66523e,
      emissiveIntensity: 0.28,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.30
    })
  )
  colorSwitched.push({ mat: rotundaSkinMat, day: 0xd4ccb8, night: 0xb4aa9a, nightEmissive: 0.28 })

  rotundaSkinMat.emissiveMap = pack?.rotundaRelief ?? null
  const warmCoveMat = trackMat(makeLinearGlowMat(0xffd488, 0.88))
  const warmAmberMat = trackMat(makeLinearGlowMat(0xffbc5c, 0.72))
  const subtleMonitorGlowMat = trackMat(makeLinearGlowMat(0xffc978, 0.34))
  // 克制高雅的深铜玻璃中庭天窗（不再抢占正立面视觉）
  const atriumGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x162438,
      emissive: 0x9e6e32,
      emissiveIntensity: 0.24,
      roughness: 0.20,
      metalness: 0.32,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 1.2
    })
  )

  // =========================================================================
  // 1. 开元图书馆 1:1 实景精雕（r-14261355: center [-67.37, -597.80], yaw +10.33°）
  // =========================================================================
  const libGroup = new THREE.Group()
  libGroup.name = 'kaiyuan-library-hero-crown'
  libGroup.position.set(-67.37, 0, -597.80)
  libGroup.rotation.y = Math.atan2(26.19, 143.67)

  const W = 148.5
  const D = 114.6

  const addHollowCorniceTier = (y: number, width: number, depth: number, h: number, rim: number, mat: THREE.Material) => {
    const northRim = depth * .5 - 32
    const southRim = depth * .5 - 23.7
    const north = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, h, northRim)), mat)
    north.position.set(0, y, -depth * 0.5 + northRim * 0.5)
    const south = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, h, southRim)), mat)
    south.position.set(0, y, depth * 0.5 - southRim * 0.5)
    const west = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rim, h, 55.7)), mat)
    west.position.set(-width * 0.5 + rim * 0.5, y, -4.15)
    const east = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rim, h, 55.7)), mat)
    east.position.set(width * 0.5 - rim * 0.5, y, -4.15)
    for (const m of [north, south, west, east]) {
      m.frustumCulled = false
      libGroup.add(m)
    }
  }

  // 三层阶梯式叠涩挑檐（浅暖花岗岩下檐 + 中檐 + 深青石板金属顶冠，与参考图 2 层次高度一致）
  addHollowCorniceTier(31.55, W + 2.0, D + 2.0, 0.95, 22.8, corniceGraniteMat)
  addHollowCorniceTier(33.05, W + 5.2, D + 5.2, 1.05, 24.8, corniceGraniteMat)
  addHollowCorniceTier(34.55, W + 8.0, D + 8.0, 0.92, 26.0, darkRoofMetalMat)

  // 精致浅暖花岗岩屋顶外圈窄边压顶女儿墙（四边统一 1.45m 纤细边框，完整露出血统纯正的深青石板屋面，彻底根除拉伸石板条！）
  const dummy = new THREE.Object3D()
  const outerRim = 1.45
  const topW = W + 8.3
  const topD = D + 8.3
  const outerN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(topW, 0.48, outerRim)), corniceGraniteMat)
  outerN.position.set(0, 35.22, -topD * 0.5 + outerRim * 0.5)
  const outerS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(topW, 0.48, outerRim)), corniceGraniteMat)
  outerS.position.set(0, 35.22, topD * 0.5 - outerRim * 0.5)
  const outerW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(outerRim, 0.48, topD - outerRim * 2)), corniceGraniteMat)
  outerW.position.set(-topW * 0.5 + outerRim * 0.5, 35.22, 0)
  const outerE = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(outerRim, 0.48, topD - outerRim * 2)), corniceGraniteMat)
  outerE.position.set(topW * 0.5 - outerRim * 0.5, 35.22, 0)
  libGroup.add(outerN, outerS, outerW, outerE)
  // 内庭天窗四周花岗岩精细压顶框缘
  const innerRimW = 105.6
  const innerRimD = 57.2
  const innerRimN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(innerRimW, 0.56, 1.35)), corniceGraniteMat)
  innerRimN.position.set(0, 35.18, -4.15 - innerRimD * 0.5)
  const innerRimS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(innerRimW, 0.56, 1.35)), corniceGraniteMat)
  innerRimS.position.set(0, 35.18, -4.15 + innerRimD * 0.5)
  const innerRimWBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 0.56, innerRimD)), corniceGraniteMat)
  innerRimWBar.position.set(-innerRimW * 0.5, 35.18, -4.15)
  const innerRimEBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 0.56, innerRimD)), corniceGraniteMat)
  innerRimEBar.position.set(innerRimW * 0.5, 35.18, -4.15)
  libGroup.add(innerRimN, innerRimS, innerRimWBar, innerRimEBar)

  // 南立面 24 根标志性通高浅暖花岗岩外凸壁柱列阵（1:1 复刻图 2 开元图书馆宏伟柱廊韵律！）
  const southPierGeo = trackGeo(new THREE.BoxGeometry(0.68, 28.4, 0.96))
  const southPiers = new THREE.InstancedMesh(southPierGeo, corniceGraniteMat, 24)
  southPiers.frustumCulled = false
  for (let i = 0; i < 24; i++) {
    const px = -24.5 + (68.0 * i) / 23
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.position.set(px, 16.4, D * 0.5 - 3.6)
    dummy.updateMatrix()
    southPiers.setMatrixAt(i, dummy.matrix)
  }
  southPiers.instanceMatrix.needsUpdate = true
  libGroup.add(southPiers)

  // 左侧内凹深铜格栅主入口大门框（对标图 2 左侧深铜沉稳立体框景）
  const leftFrameL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 25.5, 2.4)), corniceGraniteMat)
  leftFrameL.position.set(-55.2, 15.8, D * 0.5 - 3.8)
  const leftFrameR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 25.5, 2.4)), corniceGraniteMat)
  leftFrameR.position.set(-25.8, 15.8, D * 0.5 - 3.8)
  const leftFrameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(31.5, 2.2, 2.4)), corniceGraniteMat)
  leftFrameTop.position.set(-40.5, 28.2, D * 0.5 - 3.8)
  libGroup.add(leftFrameL, leftFrameR, leftFrameTop)

  // 72 根 3D 悬挑梁头斗拱 + 南檐梁间暖金下射灯珠（1:1 复刻图 2 挑檐下逐格亮起的梁头光影）
  const corbelGeo = trackGeo(new THREE.BoxGeometry(0.85, 1.38, 3.8))
  const southN = 22
  const sideN = 14
  const corbels = new THREE.InstancedMesh(corbelGeo, corniceGraniteMat, (southN + sideN) * 2)
  corbels.frustumCulled = false
  const soffitSpotGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.18, 1.2))
  const soffitSpots = new THREE.InstancedMesh(soffitSpotGeo, warmCoveMat, southN - 1)
  soffitSpots.frustumCulled = false
  let cIdx = 0
  for (let i = 0; i < southN; i++) {
    const lx = -W * 0.47 + (W * 0.94 * i) / (southN - 1)
    dummy.scale.set(1, 1, 1)
    dummy.rotation.set(0, 0, 0)
    dummy.position.set(lx, 32.1, D * 0.5 + 1.25)
    dummy.updateMatrix()
    corbels.setMatrixAt(cIdx++, dummy.matrix)

    dummy.position.set(lx, 32.1, -D * 0.5 - 1.25)
    dummy.updateMatrix()
    corbels.setMatrixAt(cIdx++, dummy.matrix)

    if (i < southN - 1) {
      const nextX = -W * 0.47 + (W * 0.94 * (i + 1)) / (southN - 1)
      dummy.position.set((lx + nextX) * 0.5, 31.12, D * 0.5 + 1.1)
      dummy.updateMatrix()
      soffitSpots.setMatrixAt(i, dummy.matrix)
    }
  }
  for (let i = 0; i < sideN; i++) {
    const lz = -D * 0.44 + (D * 0.88 * i) / (sideN - 1)
    dummy.scale.set(1, 1, 1)
    dummy.rotation.set(0, Math.PI / 2, 0)
    dummy.position.set(-W * 0.5 - 1.25, 32.1, lz)
    dummy.updateMatrix()
    corbels.setMatrixAt(cIdx++, dummy.matrix)

    dummy.position.set(W * 0.5 + 1.25, 32.1, lz)
    dummy.updateMatrix()
    corbels.setMatrixAt(cIdx++, dummy.matrix)
  }
  corbels.instanceMatrix.needsUpdate = true
  soffitSpots.instanceMatrix.needsUpdate = true
  libGroup.add(corbels)

  // 双坡采光顶。每片玻璃按自身朝向计算反射，钢架与玻璃共享同一坡度。
  const skylightWidth = 104
  const slopeLength = 28.25
  atriumGlassMat.transparent = false
  atriumGlassMat.opacity = 1
  atriumGlassMat.roughness = .13
  atriumGlassMat.metalness = .48
  atriumGlassMat.envMapIntensity = .85
  atriumGlassMat.customProgramCacheKey = () => 'ky-lib-atrium-glass-v1'
  atriumGlassMat.onBeforeCompile = shader => {
    shader.uniforms.uNight = nightUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = uv * vec2(20.,8.);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec2 vPane;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 cell = floor(vPane);
        float pane = fract(52.982 * fract(dot(cell,vec2(.06711,.00584))));
        vec2 edge = abs(fract(vPane) - .5);
        float frame = 1. - smoothstep(.444,.498,max(edge.x,edge.y));
        float fresnel = pow(1.-abs(dot(normal,normalize(vViewPosition))), 3.);
        float wash = .3 + .23*smoothstep(.52,1.,pane) + .32*sin(cell.x*.7+cell.y*.15);
        vec3 light = mix(vec3(.012,.036,.065),vec3(.157,.066,.02),wash);
        totalEmissiveRadiance = frame * (light * uNight + vec3(.035,.076,.12)*fresnel);
        diffuseColor.rgb *= mix(.34,.78+.22*pane,frame);
      `)
  }
  const panes = trackGeo(new THREE.PlaneGeometry(skylightWidth, slopeLength))
  const chord = trackGeo(new THREE.BoxGeometry(.33, slopeLength, .55))
  const purlin = trackGeo(new THREE.BoxGeometry(skylightWidth, .29, .38))
  for (const side of [-1, 1]) {
    const roof = new THREE.Group()
    const pitch = Math.atan2(3.2, 28.07)
    roof.rotation.x = -Math.PI / 2 + side * pitch
    roof.position.set(0, 31.86, -4.15 + side * 14.035)
    roof.add(new THREE.Mesh(panes, atriumGlassMat))
    const beams = new THREE.InstancedMesh(chord, bronzeTrimMat, 11)
    for (let i = 0; i <= 10; i++) {
      beams.setMatrixAt(i, new THREE.Matrix4().makeTranslation(skylightWidth * (i/10 - .5), 0, .18))
    }
    const rails = new THREE.InstancedMesh(purlin, bronzeTrimMat, 5)
    for (let i = 0; i <= 4; i++) {
      rails.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, slopeLength * (i/4 - .5), .15))
    }
    roof.add(beams, rails)
    roof.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(2) })
    libGroup.add(roof)
  }

  // 檐底灯槽 + 左侧深铜门厅雨棚 + 5 级仪式大台阶 + 湿润花岗岩倒影南广场 + 修剪绿篱
  const libNightLights = new THREE.Group()
  libNightLights.add(soffitSpots)

  const eaveStrips: Array<[number, number, number, number, number]> = [
    [0, 32.48, D * 0.5 + 2.4, W + 4.8, 0.42],
    [0, 31.02, -D * 0.5 - 0.9, W + 2.0, 0.50],
    [-W * 0.5 - 0.9, 31.02, 0, 0.50, D + 2.0],
    [W * 0.5 + 0.9, 31.02, 0, 0.50, D + 2.0]
  ]
  for (const [ex, ey, ez, sw, sd] of eaveStrips) {
    const s = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, 0.30, sd)), warmCoveMat)
    s.position.set(ex, ey, ez)
    s.frustumCulled = false
    libNightLights.add(s)
  }

  // 门厅、侧柱与台阶连成一体。批量提交重复构件，避免每道窗挺单独绘制。
  const landing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(116, 2.05, 12.6)), graniteStepMat)
  landing.position.set(-8, 1.05, 52.15)
  libGroup.add(landing)
  const entryX = -39.2
  const portalGlass = trackMat(new THREE.MeshStandardMaterial({
    color: 0x244a63, emissive: 0xffb962, roughness: .14, metalness: .36, envMapIntensity: 1.25
  }))
  const doors = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(23, 6.1, .45)), portalGlass)
  doors.position.set(entryX, 5.13, 53.74)
  libGroup.add(doors)
  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(30, .74, 8.5)), bronzeTrimMat)
  canopy.position.set(entryX, 8.65, 56.2)
  libGroup.add(canopy)
  const front = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29.5, .18, .22)), warmCoveMat)
  front.position.set(entryX, 8.44, 60.53)
  libNightLights.add(front)
  const columns = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(.78, 6.35, .78)), corniceGraniteMat, 4)
  for (const [index, offset] of [-13.8, -6.9, 6.9, 13.8].entries()) {
    columns.setMatrixAt(index, new THREE.Matrix4().makeTranslation(entryX + offset, 5.18, 58))
  }
  libGroup.add(columns)
  const jambs = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(.22, 6.1, .32)), bronzeTrimMat, 13)
  for (let i = 0; i <= 12; i++) {
    jambs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(entryX - 11.5 + i * 23 / 12, 5.13, 54.1))
  }
  libGroup.add(jambs)
  const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.9, 17.6, .64)), bronzeTrimMat)
  panel.position.set(entryX, 17.55, 50.1)
  libGroup.add(panel)
  const flutes = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(.22, 17.5, .4)), bronzeTrimMat, 14)
  for (let i = 0; i < 14; i++) {
    const side = i < 7 ? -1 : 1
    flutes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(entryX + side * (2.85 + (i % 7) * .42), 17.55, 50.48))
  }
  libGroup.add(flutes)
  let lettering: THREE.CanvasTexture | undefined
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 512
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#fff0be'
      ctx.font = 'bold 128px KaiTi, STKaiti, serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      Array.from('图书馆').forEach((char, i) => ctx.fillText(char, 80, 92 + i * 164))
      lettering = new THREE.CanvasTexture(canvas)
      lettering.colorSpace = THREE.SRGBColorSpace
      const face = trackMat(new THREE.MeshBasicMaterial({
        map: lettering, toneMapped: false, transparent: true, depthWrite: false
      }))
      const plaque = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.3, 14.7)), face)
      plaque.position.set(entryX, 17.55, 50.46)
      libGroup.add(plaque)
    }
  }

  // 南广场宽阔花岗岩仪式大台阶（5 级逐层退台 + 阶梯暖灯）
  for (let s = 0; s < 5; s++) {
    const stepW = 116.0 + s * 2.2
    const stepZ = D * 0.5 + 1.8 + s * 1.45
    const stepY = 1.9 - s * 0.37
    const tread = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(stepW, 0.4, 1.55)), graniteStepMat)
    tread.position.set(-8.0, stepY, stepZ)
    tread.frustumCulled = false
    libGroup.add(tread)
    if (s % 2 === 0) {
      const riserGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(stepW - 2.0, 0.095, 0.16)), warmAmberMat)
      riserGlow.position.set(-8.0, stepY + 0.07, stepZ + 0.8)
      riserGlow.frustumCulled = false
      libNightLights.add(riserGlow)
    }
  }

  // 图书馆南广场 174m × 46m 柔边羽化湿润花岗岩镜面地砖广场（对标图 2 雨后金色倒影地砖，无缝融入夜景！）
  const libPlazaMat = trackMat(reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.15 }))
  const libPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(174, 46)), libPlazaMat)
  libPlaza.rotation.x = -Math.PI / 2
  libPlaza.position.set(-6.0, 0.16, D * 0.5 + 25.0)
  libGroup.add(libPlaza)
  reflections.register(libPlaza)

  // 台阶两侧规整修剪黄杨绿篱石砌花坛 + 有机造型灌木丛（斑驳翠绿 shadeCanopy，彻底根除黑块！）
  const kyShrubGeo = trackGeo(new THREE.IcosahedronGeometry(1.0, 1))
  for (const side of [-1, 1]) {
    const hx = side < 0 ? -74.0 : 58.0
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22.6, 0.36, 4.1)), graniteStepMat)
    curb.position.set(hx, 0.22, D * 0.5 + 10.5)
    curb.frustumCulled = false
    const hedge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21.6, 0.92, 3.3)), hedgeMat)
    hedge.position.set(hx, 0.78, D * 0.5 + 10.5)
    hedge.castShadow = true
    hedge.receiveShadow = true
    hedge.frustumCulled = false
    libGroup.add(curb, hedge)
    for (const dx of [-6.5, 0.0, 6.5]) {
      const bush = new THREE.Mesh(kyShrubGeo, hedgeMat)
      bush.scale.set(1.65, 0.92, 1.45)
      bush.position.set(hx + dx, 1.05, D * 0.5 + 13.8)
      bush.rotation.y = dx * 0.6 + side
      bush.castShadow = true
      bush.frustumCulled = false
      libGroup.add(bush)
    }
  }

  // 右侧标志性河洛文化浮雕「上宽下收倒圆台」塔楼（1:1 复刻图 2 开元图书馆标志性外倾弧面石材圆柱！）
  const rotundaX = 62.42
  const rotundaZ = 38.77
  const rotundaDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(15.45, 13.72, 21.2, 64, 1, true)),
    rotundaSkinMat
  )
  rotundaDrum.position.set(rotundaX, 16.9, rotundaZ)
  rotundaDrum.frustumCulled = false
  libGroup.add(rotundaDrum)

  // 逐层外扩的深铜腰带与暖金内嵌光环（精准贴合倒圆台斜率）
  const rotundaBands: Array<[number, number]> = [
    [7.2, 13.95],
    [13.6, 14.48],
    [20.0, 15.02],
    [26.4, 15.56]
  ]
  for (const [ry, rr] of rotundaBands) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(rr, 0.25, 8, 64)), bronzeTrimMat)
    ring.rotation.x = Math.PI / 2
    ring.position.set(rotundaX, ry, rotundaZ)
    ring.frustumCulled = false
    libGroup.add(ring)

    const glowRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(rr + 0.08, 0.13, 6, 64)), warmCoveMat)
    glowRing.rotation.x = Math.PI / 2
    glowRing.position.set(rotundaX, ry - 0.36, rotundaZ)
    glowRing.frustumCulled = false
    libNightLights.add(glowRing)
  }
  const rotundaCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(16.1, 15.65, 1.45, 48)), darkRoofMetalMat)
  rotundaCap.position.set(rotundaX, 28.0, rotundaZ)
  rotundaCap.frustumCulled = false
  libGroup.add(rotundaCap)

  nightOnlyNodes.push(libNightLights)
  libGroup.add(libNightLights)
  root.add(libGroup)

  // =========================================================================
  // 2. 琴湖双桥精雕：暗花岗岩桥柱 + 24 柱暖金桥灯
  // =========================================================================
  const bridgesGroup = new THREE.Group()
  bridgesGroup.name = 'kaiyuan-qinhu-bridges-lamps'
  const bridgeSpecs = [
    { cx: 95.70, cz: -477.89, len: 46.08, halfW: 4.15, yaw: 0.169, rise: 2.03 },
    { cx: 71.83, cz: -474.44, len: 44.79, halfW: 4.15, yaw: 0.177, rise: 1.96 }
  ]
  const bridgePostGeo = trackGeo(new THREE.BoxGeometry(0.65, 2.2, 0.65))
  const bridgeBulbGeo = trackGeo(new THREE.SphereGeometry(0.42, 8, 6))
  const postBulbMat = trackMat(makeLinearGlowMat(0xffda8c, 1.0))
  const bridgePoolGeo = trackGeo(new THREE.PlaneGeometry(7.6, 8.4))
  bridgePoolGeo.rotateX(-Math.PI / 2)
  const bridgePoolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: glowTex ?? undefined,
      color: 0xffbe64,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  )

  const lampsPerSide = 6
  const totalBridgePosts = bridgeSpecs.length * lampsPerSide * 2
  const bridgePosts = new THREE.InstancedMesh(bridgePostGeo, corniceGraniteMat, totalBridgePosts)
  const bridgeBulbs = new THREE.InstancedMesh(bridgeBulbGeo, postBulbMat, totalBridgePosts)
  const bridgePools = new THREE.InstancedMesh(bridgePoolGeo, bridgePoolMat, totalBridgePosts)
  bridgePosts.frustumCulled = false
  bridgeBulbs.frustumCulled = false
  bridgePools.layers.set(1)

  let bpIdx = 0
  for (const b of bridgeSpecs) {
    const cosY = Math.cos(b.yaw)
    const sinY = Math.sin(b.yaw)
    for (const side of [-1, 1]) {
      for (let i = 0; i < lampsPerSide; i++) {
        const along = -b.len * 0.44 + (b.len * 0.88 * i) / (lampsPerSide - 1)
        const across = side * b.halfW
        const wx = b.cx + across * cosY + along * sinY
        const wz = b.cz - across * sinY + along * cosY

        dummy.rotation.set(0, b.yaw, 0)
        dummy.scale.set(1, 1, 1)
        // landmarks.glb 的拱面以桥端 0.18 m 为基准，按抛物线升至桥心。
        const deck = 0.18 + b.rise * (1 - (2 * along / b.len) ** 2)
        dummy.position.set(wx, deck + 1.08, wz)
        dummy.updateMatrix()
        bridgePosts.setMatrixAt(bpIdx, dummy.matrix)

        dummy.position.set(wx, deck + 2.44, wz)
        dummy.updateMatrix()
        bridgeBulbs.setMatrixAt(bpIdx, dummy.matrix)

        dummy.rotation.set(Math.atan(8 * b.rise * along / (b.len * b.len)), b.yaw, 0, 'YXZ')
        dummy.position.set(wx - side * 1.1 * cosY, deck + 0.06, wz + side * 1.1 * sinY)
        dummy.updateMatrix()
        bridgePools.setMatrixAt(bpIdx, dummy.matrix)
        bpIdx += 1
      }
    }
  }
  bridgePosts.instanceMatrix.needsUpdate = true
  bridgeBulbs.instanceMatrix.needsUpdate = true
  bridgePools.instanceMatrix.needsUpdate = true
  bridgesGroup.add(bridgePosts)
  const bridgeNightGroup = new THREE.Group()
  bridgeNightGroup.add(bridgeBulbs, bridgePools)
  nightOnlyNodes.push(bridgeNightGroup)
  bridgesGroup.add(bridgeNightGroup)
  root.add(bridgesGroup)

  // =========================================================================
  // 3. 开元核心地标专项 1:1 精雕（会议中心穹顶 + 公教钢架玻璃悬空连廊 + 新/老体育馆大跨拱肋 + 博园合院挑檐）
  //    其余全部 60 栋校内楼宇接入多边形贴合超精细引擎（女儿墙/挑檐/腰线/天窗/机房/宿舍太阳能与阳台肋）
  // =========================================================================
  const rooftopDetails = new THREE.Group()
  const rooftopNightGlows = new THREE.Group()
  const brushedSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c92ac,
      roughness: 0.26,
      metalness: 0.82,
      envMapIntensity: 2.15
    })
  )
  colorSwitched.push({ mat: brushedSteelMat, day: 0xc2ccd6, night: 0x7c92ac, nightEmissive: 0.0 })

  // (3a) 开元会议中心（b-953701612, cx=-211.0, cz=-548.1, y=26.6）：24 肋钛锌放射穹顶 + 采光天窗冠 + 环形柱廊与入口雨棚
  const confGroup = new THREE.Group()
  confGroup.position.set(-211.0, 26.6, -548.1)
  const confGlowGroup = new THREE.Group()
  confGlowGroup.position.set(-211.0, 26.6, -548.1)

  const confOuterCrown = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(28.5, 0.72, 10, 48)), corniceGraniteMat)
  confOuterCrown.rotation.x = Math.PI / 2
  confOuterCrown.position.y = 0.2
  const confInnerCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(21.6, 0.55, 8, 48)), bronzeTrimMat)
  confInnerCollar.rotation.x = Math.PI / 2
  confInnerCollar.position.y = 0.65
  // 阶梯式低弧钛锌采光穹顶
  const confDomeBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(16.8, 21.5, 2.4, 36)), darkRoofMetalMat)
  confDomeBase.position.y = 1.6
  const confDomeMid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(10.2, 16.5, 1.9, 36)), atriumGlassMat)
  confDomeMid.position.y = 3.55
  const confOculusCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(7.2, 10.2, 0.95, 32)), brushedSteelMat)
  confOculusCap.position.y = 4.9
  confGroup.add(confOuterCrown, confInnerCollar, confDomeBase, confDomeMid, confOculusCap)

  // 24 根放射状穹顶钢结构肋
  const confRibGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.42, 18.5))
  const confRibs = new THREE.InstancedMesh(confRibGeo, brushedSteelMat, 24)
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2
    dummy.position.set(Math.sin(ang) * 14.2, 2.65, Math.cos(ang) * 14.2)
    dummy.rotation.set(-0.22, ang, 0, 'YXZ')
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    confRibs.setMatrixAt(i, dummy.matrix)
  }
  confRibs.instanceMatrix.needsUpdate = true
  confGroup.add(confRibs)

  // 会议中心双层暖金天际环灯
  const confGlow1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(28.7, 0.22, 6, 48)), warmCoveMat)
  confGlow1.rotation.x = Math.PI / 2
  confGlow1.position.y = -0.35
  const confGlow2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(16.9, 0.20, 6, 36)), subtleMonitorGlowMat)
  confGlow2.rotation.x = Math.PI / 2
  confGlow2.position.y = 2.75
  confGlowGroup.add(confGlow1, confGlow2)
  rooftopDetails.add(confGroup)
  rooftopNightGlows.add(confGlowGroup)

  // (3b) 开元老体育馆（b-953701618）大跨抛物线拉丝钢拱屋面 + 南操场看台（w-1071038446）悬挑弧形钢结构挑棚
  const addStadiumArchRoof = (cx: number, cz: number, baseY: number, spanX: number, lenZ: number, yaw: number, rise: number, archCount: number) => {
    const sg = new THREE.Group()
    sg.position.set(cx, baseY, cz)
    sg.rotation.y = yaw
    const sng = new THREE.Group()
    sng.position.copy(sg.position)
    sng.rotation.copy(sg.rotation)

    // 屋面周边深铜挑檐收口
    const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.85, lenZ + 0.8)), corniceGraniteMat)
    sideL.position.set(-spanX * 0.5, 0.3, 0)
    const sideR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.85, lenZ + 0.8)), corniceGraniteMat)
    sideR.position.set(spanX * 0.5, 0.3, 0)
    sg.add(sideL, sideR)

    // 沿纵向布置多榀分段式抛物线钢拱桁架
    const segs = 6
    for (let a = 0; a < archCount; a++) {
      const az = archCount > 1 ? ((a / (archCount - 1)) - 0.5) * (lenZ * 0.86) : 0
      for (let s = 0; s < segs; s++) {
        const t0 = -1 + (2 * s) / segs
        const t1 = -1 + (2 * (s + 1)) / segs
        const x0 = t0 * (spanX * 0.49)
        const x1 = t1 * (spanX * 0.49)
        const y0 = rise * (1 - t0 * t0) + 0.35
        const y1 = rise * (1 - t1 * t1) + 0.35
        const chordLen = Math.hypot(x1 - x0, y1 - y0)
        const angZ = Math.atan2(y1 - y0, x1 - x0)
        const chord = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(chordLen + 0.25, 0.72, 0.68)), brushedSteelMat)
        chord.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, az)
        chord.rotation.z = angZ
        sg.add(chord)
      }
    }
    // 顶部通长脊梁与柔和天窗灯带
    const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.48, lenZ * 0.88)), darkRoofMetalMat)
    ridge.position.y = rise + 0.58
    sg.add(ridge)
    for (const sx of [-spanX * 0.22, spanX * 0.22]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.16, lenZ * 0.84)), subtleMonitorGlowMat)
      strip.position.set(sx, rise * 0.78 + 0.35, 0)
      sng.add(strip)
    }
    rooftopDetails.add(sg)
    rooftopNightGlows.add(sng)
  }
  addStadiumArchRoof(-700.0, 147.7, 23.6, 52.0, 86.0, (33.3 * Math.PI) / 180, 4.2, 7) // 开元老体育馆

  // 开元南操场西侧看台（w-1071038446）：精准贴合原生 21.0m×65.0m 挑棚顶面（cx=151.05, cz=496.54, Y=17.4m, yaw=+8.78°）的银钛空间钢桁架弧形采光棚
  const grandstand = new THREE.Group()
  grandstand.position.set(151.05, 17.42, 496.54)
  grandstand.rotation.y = Math.atan2(9.92, 64.24)
  const gsGlow = new THREE.Group()
  gsGlow.position.copy(grandstand.position)
  gsGlow.rotation.copy(grandstand.rotation)
  // 亮银钛金属屋面外缘收边（完整包覆 21.0×65.0 原生暗石墨屋面边框，消除发黑塑料块感）
  const gsTrimE = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.72, 65.4)), brushedSteelMat)
  gsTrimE.position.set(10.55, -0.32, 0)
  const gsTrimW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.72, 65.4)), brushedSteelMat)
  gsTrimW.position.set(-10.55, -0.32, 0)
  const gsTrimN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21.4, 0.72, 0.55)), brushedSteelMat)
  gsTrimN.position.set(0, -0.32, -32.55)
  const gsTrimS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21.4, 0.72, 0.55)), brushedSteelMat)
  gsTrimS.position.set(0, -0.32, 32.55)
  // 屋面张拉膜银灰反射面板（高光洁度微拱饰面）
  const gsMembrane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19.6, 0.24, 63.4)), corniceGraniteMat)
  gsMembrane.position.set(0, 0.14, 0)
  grandstand.add(gsTrimE, gsTrimW, gsTrimN, gsTrimS, gsMembrane)
  // 7 榀空间抛物线银钛钢拱肋（对齐 5 柱跨 + 两端山墙）
  const gsSegs = 6
  for (let i = 0; i < 7; i++) {
    const gz = ((i / 6) - 0.5) * 61.6
    for (let s = 0; s < gsSegs; s++) {
      const t0 = -1 + (2 * s) / gsSegs
      const t1 = -1 + (2 * (s + 1)) / gsSegs
      const x0 = t0 * 10.2
      const x1 = t1 * 10.2
      const y0 = 2.15 * (1 - t0 * t0) + 0.18
      const y1 = 2.15 * (1 - t1 * t1) + 0.18
      const chord = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.16, 0.42, 0.44)),
        brushedSteelMat
      )
      chord.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, gz)
      chord.rotation.z = Math.atan2(y1 - y0, x1 - x0)
      grandstand.add(chord)
    }
  }
  // 屋脊通长采光带 + 面向足球场前檐暖光洗墙灯带
  const gsSpine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.34, 62.6)), brushedSteelMat)
  gsSpine.position.set(0, 2.38, 0)
  grandstand.add(gsSpine)
  const gsRoofGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.16, 61.2)), subtleMonitorGlowMat)
  gsRoofGlow.position.set(0, 2.52, 0)
  const gsFrontGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.18, 63.8)), warmCoveMat)
  gsFrontGlow.position.set(10.35, -1.28, 0)
  gsGlow.add(gsRoofGlow, gsFrontGlow)
  grandstand.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(2) })
  gsGlow.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(2) })
  rooftopDetails.add(grandstand)
  rooftopNightGlows.add(gsGlow)

  // (3d) 开元博园（b-713711594）新中式坡檐与暖光游廊
  const boyuan = new THREE.Group()
  boyuan.position.set(266.5, 13.3, 53.2)
  boyuan.rotation.y = (10.8 * Math.PI) / 180
  const byEaveN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(66.0, 0.58, 3.6)), darkRoofMetalMat)
  byEaveN.position.set(0, 0.28, -22.5)
  const byEaveS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(66.0, 0.58, 3.6)), darkRoofMetalMat)
  byEaveS.position.set(0, 0.28, 22.5)
  const byRidge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.0, 1.45, 7.2)), corniceGraniteMat)
  byRidge.position.set(0, 0.72, 0)
  boyuan.add(byEaveN, byEaveS, byRidge)
  rooftopDetails.add(boyuan)

  // (3e) 延迟按帧挂载开元全校区 60 栋建筑真实多边形贴合超精细构件包（仅 6 个静态合并 Draw Call，不阻塞首帧！）
  let kaiyuanCampusDetails: ReturnType<typeof buildCampusArchitecturalDetails> | null = null
  let latestDark = initialDark
  const mountCampusDetails = (): THREE.Object3D | null => {
    if (kaiyuanCampusDetails) return kaiyuanCampusDetails.group
    kaiyuanCampusDetails = buildCampusArchitecturalDetails('kaiyuan', [112.4152, 34.6032], latestDark, nightUniform)
    root.add(kaiyuanCampusDetails.group)
    return kaiyuanCampusDetails.group
  }

  // 公教中心庭院柔边羽化湿润花岗岩镜面广场（无缝衔接周围步道）
  const gjPlazaMat = trackMat(reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.25 }))
  const gjPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(106, 72)), gjPlazaMat)
  gjPlaza.rotation.x = -Math.PI / 2
  gjPlaza.rotation.z = -0.14
  gjPlaza.position.set(-6.5, 0.16, 48.0)
  root.add(gjPlaza)
  reflections.register(gjPlaza)

  // 开元全校核心教学/会议/餐厅/体育馆湿润花岗岩柔边镜面倒影广场（零硬边矩形感）
  const extraPlazas: Array<[number, number, number, number, number]> = [
    [-208, -508, 72, 34, 0.18],   // 开元会议中心前广场
    [-202, -358, 70, 26, 0.18],   // 文科 1 号楼广场
    [464, -152, 88, 28, 0.18],    // 工科 1 号楼前广场
    [502, -38, 78, 26, 0.18],     // 工科 3 号楼前广场
    [-536, -138, 70, 26, 0.16],   // 嘉园餐厅前广场
    [-485, 152, 70, 26, 0.16],    // 菁园餐厅前广场
    [266, 78, 62, 24, 0.16],      // 博园临湖广场
    [148, 410, 86, 32, 0.16]      // 新体育馆广场
  ]
  for (const [px, pz, pw, pd, yaw] of extraPlazas) {
    const pMat = trackMat(reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.32 }))
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pw, pd)), pMat)
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = -yaw
    mesh.position.set(px, 0.16, pz)
    root.add(mesh)
    reflections.register(mesh)
  }

  // 将静态盒体按材质、昼夜分组，避免每根金属压条和每间屋面设备房都单独提交。
  const batchBoxes = (group: THREE.Group) => {
    group.updateWorldMatrix(true, true)
    const toLocal = group.matrixWorld.clone().invert()
    const buckets = new Map<THREE.Material, THREE.Mesh[]>()
    group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh ||
          !(obj.geometry instanceof THREE.BoxGeometry) || Array.isArray(obj.material)) return
      const list = buckets.get(obj.material) ?? []
      list.push(obj)
      buckets.set(obj.material, list)
    })
    for (const [material, meshes] of buckets) {
      if (meshes.length < 2) continue
      const parts = meshes.map(m => m.geometry.clone().applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(toLocal, m.matrixWorld)
      ))
      const merged = mergeGeometries(parts)
      parts.forEach(g => g.dispose())
      meshes.forEach(m => m.removeFromParent())
      group.add(new THREE.Mesh(trackGeo(merged), material))
    }
  }
  batchBoxes(rooftopDetails)
  batchBoxes(rooftopNightGlows)
  batchBoxes(libNightLights)
  batchBoxes(libGroup)
  // 合批之后再把高空屋顶构件、桥柱与绿篱/采光顶置入 Layer 2（主相机+阴影全量可见，模糊镜面反射跳过，免编冗余 noTM 着色器）
  rooftopDetails.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(2) })
  rooftopNightGlows.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(2) })
  bridgePosts.layers.set(2)
  const libMirrorTargets: THREE.Object3D[] = []
  libGroup.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    if (o.material === hedgeMat || o.material === atriumGlassMat) {
      o.layers.set(2)
    } else if (o.layers.isEnabled(0)) {
      libMirrorTargets.push(o)
    }
  })
  nightOnlyNodes.push(rooftopNightGlows)
  root.add(rooftopDetails, rooftopNightGlows)

  const applyDark = (isDark: boolean) => {
    latestDark = isDark
    for (const node of nightOnlyNodes) node.visible = isDark
    for (const entry of colorSwitched) {
      entry.mat.color.setHex(isDark ? entry.night : entry.day)
      entry.mat.emissiveIntensity = isDark ? entry.nightEmissive : 0.0
    }
    kaiyuanCampusDetails?.applyDark(isDark)
    portalGlass.emissiveIntensity = isDark ? .59 : 0
    atriumGlassMat.color.setHex(isDark ? 0x162438 : 0x82acc8)
  }
  applyDark(initialDark)

  return {
    group: root,
    mirrorTargets: libMirrorTargets,
    mountCampusDetails,
    applyDark,
    dispose() {
      kaiyuanCampusDetails?.dispose()
      ownedGeos.forEach((g) => g.dispose())
      ownedMats.forEach((m) => m.dispose())
      lettering?.dispose()
      glowTex?.dispose()
    }
  }
}

/**
 * 西苑校区全建筑实景级夜景与湿润礼仪广场增强包
 */
export function buildXiyuanHeroArchitecture(
  initialDark: boolean,
  nightUniform: NightUniform,
  reflections?: KaiyuanReflections
): HeroArchBundle {
  const root = new THREE.Group()
  root.name = 'xiyuan-hero-architecture'

  const ownedGeos: THREE.BufferGeometry[] = []
  const ownedMats: THREE.Material[] = []
  const nightOnlyNodes: THREE.Object3D[] = []
  const colorSwitched: Array<{ mat: THREE.MeshStandardMaterial; day: number; night: number }> = []

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g)
    return g
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m)
    return m
  }

  const glowTex = createSoftGlowTexture()
  const pack = getCampusPbrTextures()
  const warmCoveMat = trackMat(makeLinearGlowMat(0xffd286, 0.80))
  const warmArchMat = trackMat(makeLinearGlowMat(0xffbf62, 0.78))
  const subtleSkyGlowMat = trackMat(makeLinearGlowMat(0xffca78, 0.42))
  const warmPillarGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: glowTex ?? undefined,
      color: 0xffc974,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  )
  const lampBulbMat = trackMat(makeLinearGlowMat(0xfff1ca, 1.0))
  const ironPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.34, metalness: 0.82, envMapIntensity: 1.4 }))
  const classicStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb6aea0,
      map: pack?.stoneAlbedo ?? null,
      normalMap: pack?.stoneNormal ?? null,
      normalScale: new THREE.Vector2(1.0, 1.0),
      emissive: 0x2a2117,
      emissiveIntensity: 0.08,
      roughness: 0.85,
      metalness: 0.0,
      envMapIntensity: 0.28
    })
  )
  colorSwitched.push({ mat: classicStoneMat, day: 0xd8d1c4, night: 0xb6aea0 })

  const slateCrownMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3546,
      roughness: 0.68,
      metalness: 0.10,
      envMapIntensity: 0.56
    })
  )
  patchArchitecturalRoofNight(slateCrownMat, nightUniform, { isPitched: true, isLandmark: true })
  colorSwitched.push({ mat: slateCrownMat, day: 0x455366, night: 0x2a3546 })

  const heroBronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a3728,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.45
    })
  )
  colorSwitched.push({ mat: heroBronzeMat, day: 0x624833, night: 0x4a3728 })

  const heroSkylightGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a304a,
      emissive: 0x9b6b34,
      emissiveIntensity: initialDark ? 0.34 : 0.0,
      roughness: 0.08,
      metalness: 0.28,
      envMapIntensity: 2.25
    })
  )

  // =========================================================================
  // 1. 西苑 1 号教学主楼（1:1 复刻参考图 1：古典 5F 宝瓶石栏冠冕、四根科林斯石柱、2F 阳台上栏、三拱门廊、6 级礼仪大台阶与两翼挑檐）
  // =========================================================================
  const b1 = new THREE.Group()
  b1.name = 'xiyuan-b1-hero-night'
  b1.position.set(-87.26, 0, -216.09)
  b1.rotation.y = (-18.37 * Math.PI) / 180

  const b1Sculpt = new THREE.Group()
  // (a) 5F 中央主塔古典外挑叠涩石檐 + 石材宝瓶栏杆女儿墙 + 中央雕花匾额山花（紧密贴合 5F 顶檐，对标图 1 最高冠冕）
  const b1CrownF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18.0, 0.54, 1.45)), classicStoneMat)
  b1CrownF.position.set(0, 21.75, 7.22)
  const b1CrownB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18.0, 0.54, 1.45)), classicStoneMat)
  b1CrownB.position.set(0, 21.75, -11.02)
  const b1CrownL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.54, 18.8)), classicStoneMat)
  b1CrownL.position.set(-8.45, 21.75, -1.9)
  const b1CrownR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.54, 18.8)), classicStoneMat)
  b1CrownR.position.set(8.45, 21.75, -1.9)
  // 顶冠石材栏板扶手 + 雕花中央匾额框（高耸醒目）
  const b1ParapetRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.4, 0.24, 0.52)), classicStoneMat)
  b1ParapetRail.position.set(0, 22.92, 7.38)
  const b1Cartouche = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 1.45, 0.72)), classicStoneMat)
  b1Cartouche.position.set(0, 22.76, 7.42)
  for (const bx of [-7.6, -5.8, -4.0, 4.0, 5.8, 7.6]) {
    const baluster = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.88, 0.42)), classicStoneMat)
    baluster.position.set(bx, 22.42, 7.38)
    b1Sculpt.add(baluster)
  }
  b1Sculpt.add(b1CrownF, b1CrownB, b1CrownL, b1CrownR, b1ParapetRail, b1Cartouche)

  // (b) 2F–4F 中央四根古典巨柱（带柱础与柱头，挺立于中央石面之前，真实投射建筑阴影！）
  const colGeo = trackGeo(new THREE.CylinderGeometry(0.40, 0.46, 11.1, 12))
  for (const px of [-5.4, -1.8, 1.8, 5.4]) {
    const col = new THREE.Mesh(colGeo, classicStoneMat)
    col.position.set(px, 10.15, 7.52)
    col.castShadow = true
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 0.46, 1.16)), classicStoneMat)
    cap.position.set(px, 15.85, 7.52)
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 0.55, 1.12)), classicStoneMat)
    plinth.position.set(px, 4.72, 7.52)
    b1Sculpt.add(col, cap, plinth)
  }

  // (c) 2F 古典阳台石栏板 + 1F 外挑三拱门廊顶板与四根门廊石柱 + 6 级礼仪大台阶与台阶石栏墙
  const porticoSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.8, 0.48, 2.75)), classicStoneMat)
  porticoSlab.position.set(0, 4.46, 8.28)
  const balcRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.6, 0.22, 0.36)), classicStoneMat)
  balcRail.position.set(0, 5.42, 9.48)
  b1Sculpt.add(porticoSlab, balcRail)
  for (let i = -6; i <= 6; i++) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.72, 0.24)), classicStoneMat)
    post.position.set(i * 1.12, 5.02, 9.48)
    b1Sculpt.add(post)
  }
  const groundColGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.38, 3.65, 10))
  for (const gx of [-5.4, -1.85, 1.85, 5.4]) {
    const gc = new THREE.Mesh(groundColGeo, classicStoneMat)
    gc.position.set(gx, 2.52, 9.28)
    gc.castShadow = true
    b1Sculpt.add(gc)
  }
  // 6 级礼仪花岗岩大台阶与两侧石砌栏板
  for (let s = 0; s < 6; s++) {
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2 + s * 0.35, 0.22, 0.62)), classicStoneMat)
    step.position.set(0, 0.92 - s * 0.16, 9.45 + s * 0.56)
    b1Sculpt.add(step)
  }
  for (const sx of [-6.0, 6.0]) {
    const cheek = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 1.55, 3.6)), classicStoneMat)
    cheek.position.set(sx, 0.85, 10.65)
    const pierHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 2.05, 0.95)), classicStoneMat)
    pierHead.position.set(sx, 1.05, 11.45)
    b1Sculpt.add(cheek, pierHead)
  }

  // (d) 5F 三扇标志性圆弧高窗石材拱券窗框 + 两翼古典挑檐线脚与东西端头壁柱
  for (const ax of [-3.6, 0, 3.6]) {
    const archRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.08, 0.16, 6, 16, Math.PI)), classicStoneMat)
    archRim.position.set(ax, 19.35, 7.26)
    b1Sculpt.add(archRim)
  }
  for (const side of [-1, 1]) {
    const wingCornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34.6, 0.52, 1.15)), classicStoneMat)
    wingCornice.position.set(side * 25.6, 16.36, 6.62)
    const wingCorniceB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34.6, 0.52, 1.15)), classicStoneMat)
    wingCorniceB.position.set(side * 25.6, 16.36, -10.52)
    // 两翼外端经典转角石材壁柱框
    const endCorner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 16.4, 17.6)), classicStoneMat)
    endCorner.position.set(side * 42.35, 8.2, -2.0)
    // 两翼坡屋顶暗青屋脊梁
    const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(30.5, 0.44, 0.62)), slateCrownMat)
    ridge.position.set(side * 25.5, 20.15, -2.0)
    b1Sculpt.add(wingCornice, wingCorniceB, endCorner, ridge)
  }
  b1Sculpt.traverse((o) => { o.frustumCulled = false })
  b1.add(b1Sculpt)

  const b1Lights = new THREE.Group()
  // 两翼与中央 5F 古典白檐底暗藏暖金灯带
  const wingEaveL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(33.2, 0.26, 0.34)), warmCoveMat)
  wingEaveL.position.set(-25.6, 16.02, 6.52)
  const wingEaveR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(33.2, 0.26, 0.34)), warmCoveMat)
  wingEaveR.position.set(25.6, 16.02, 6.52)
  const centerCornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.4, 0.30, 0.40)), warmCoveMat)
  centerCornice.position.set(0, 21.25, 7.55)
  const balconyGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.6, 0.24, 0.46)), warmArchMat)
  balconyGlow.position.set(0, 4.35, 8.85)

  // 中央 2F–4F 四根古典石柱之间的竖向上射暖光锥（精确复刻图 1 中央立面柱廊洗墙感！）
  for (const px of [-4.6, -1.55, 1.55, 4.6]) {
    const beam = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.2, 10.5)), warmPillarGlowMat)
    beam.position.set(px, 9.8, 7.38)
    b1Lights.add(beam)
  }

  // 三拱门廊内部 3 处暖金拱门与扇形气窗光（对标图 1 三扇发光木拱门）
  for (const ax of [-2.9, 0, 2.9]) {
    const archWash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 2.9, 0.22)), warmArchMat)
    archWash.position.set(ax, 2.25, 7.46)
    b1Lights.add(archWash)
  }

  // 5F 标志性三圆弧高窗冠顶暖金内透
  for (const ax of [-3.6, 0, 3.6]) {
    const atticGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.95, 2.25, 0.22)), warmCoveMat)
    atticGlow.position.set(ax, 18.45, 7.38)
    b1Lights.add(atticGlow)
  }

  // 门前花岗岩台阶栏板柱头 2 颗圆球门柱灯（对标图 1 台阶两翼立柱灯球）
  for (const sx of [-5.8, 5.8]) {
    const pillarOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.36, 8, 6)), lampBulbMat)
    pillarOrb.position.set(sx, 2.35, 11.4)
    b1Lights.add(pillarOrb)
  }

  for (const m of [wingEaveL, wingEaveR, centerCornice, balconyGlow]) b1Lights.add(m)
  b1Lights.traverse((o) => { o.frustumCulled = false })
  nightOnlyNodes.push(b1Lights)
  b1.add(b1Lights)

  // 对标图 1 西苑 1 号楼前景规整修剪黄杨绿篱（通透月色松绿，零塑料青绿味）
  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c6642,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14
    })
  )
  shadeCanopy(hedgeMat, nightUniform)
  colorSwitched.push({ mat: hedgeMat, day: 0x457d42, night: 0x4c6642 })

  // 1 号楼门前 94m × 34m 雨后真实镜面倒影花岗岩礼仪广场（1:1 复刻参考图 1 湿石板倒映红砖与暖灯！）
  const b1PlazaMat = trackMat(
    reflections
      ? reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.38 })
      : createWetGranitePlazaMaterial(nightUniform, {
          tileScale: 12,
          warmSources: [
            [-87.2, -203.0, 22, 1.25],
            [-100.0, -198.0, 16, 0.95],
            [-74.0, -206.0, 16, 0.95],
            [-83.0, -192.0, 22, 0.90],
            [-94.0, -194.0, 15, 0.82],
            [-72.0, -196.0, 15, 0.82]
          ]
        })
  )
  const b1Plaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(94, 34)), b1PlazaMat)
  b1Plaza.rotation.x = -Math.PI / 2
  b1Plaza.position.set(0, 0.15, 21.5)
  b1Plaza.frustumCulled = false
  b1.add(b1Plaza)
  if (reflections) reflections.register(b1Plaza)

  // 连续精致修剪黄杨低矮绿篱带 + 庭院草坪花坛 + 造型灌木丛（月色翠松草坪，精准框出中轴湿石板礼仪大道！）
  const lawnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x375034,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.12
    })
  )
  shadeCanopy(lawnMat, nightUniform)
  colorSwitched.push({ mat: lawnMat, day: 0x528c4b, night: 0x375034 })

  const hedgeSegGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1))
  const shrubGeo = trackGeo(new THREE.IcosahedronGeometry(1.0, 1))
  for (const side of [-1, 1]) {
    // 绿篱框内深翠修剪草坪（压住湿石板反光，精准留出中央礼仪石板大道！）
    const lawn = new THREE.Mesh(hedgeSegGeo, lawnMat)
    lawn.scale.set(23.2, 0.12, 11.2)
    lawn.position.set(side * 25.0, 0.18, 19.5)
    lawn.receiveShadow = true
    lawn.frustumCulled = false
    b1.add(lawn)

    // 贴建筑基座前横向矮篱（长 24m × 高 0.82m × 宽 1.45m）
    const hFront = new THREE.Mesh(hedgeSegGeo, hedgeMat)
    hFront.scale.set(24.0, 0.82, 1.45)
    hFront.position.set(side * 25.2, 0.44, 13.6)
    hFront.castShadow = true
    hFront.receiveShadow = true
    hFront.frustumCulled = false
    // 广场前缘横向矮篱
    const hOuter = new THREE.Mesh(hedgeSegGeo, hedgeMat)
    hOuter.scale.set(24.0, 0.74, 1.35)
    hOuter.position.set(side * 25.2, 0.40, 25.4)
    hOuter.castShadow = true
    hOuter.receiveShadow = true
    hOuter.frustumCulled = false
    // 中轴礼仪大道两侧纵向矮篱
    const hAxis = new THREE.Mesh(hedgeSegGeo, hedgeMat)
    hAxis.scale.set(1.35, 0.74, 11.4)
    hAxis.position.set(side * 12.6, 0.40, 19.5)
    hAxis.castShadow = true
    hAxis.receiveShadow = true
    hAxis.frustumCulled = false
    b1.add(hFront, hOuter, hAxis)

    // 庭院造型低矮灌木丛
    for (const bx of [17.8, 26.2, 33.8]) {
      const bush = new THREE.Mesh(shrubGeo, hedgeMat)
      bush.scale.set(1.75, 1.05, 1.55)
      bush.position.set(side * bx, 0.85, 16.8)
      bush.rotation.y = bx * 0.7
      bush.castShadow = true
      bush.frustumCulled = false
      b1.add(bush)
    }
  }

  // 主楼前 6 座复古铁艺双球庭院路灯（台阶两侧 + 中轴大道两侧，配物理级 addPathLighting 光晕与暖池）
  const b1Lamps: Array<[number, number]> = [
    [-19.5, 14.5], [-10.5, 16.5], [10.5, 16.5], [19.5, 14.5],
    [-11.5, 24.5], [11.5, 24.5]
  ]
  const b1LampHaloPoints: Array<[number, number, number]> = []
  const b1LampNightGroup = new THREE.Group()
  for (const [lx, lz] of b1Lamps) {
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.14, 4.7, 6)), ironPoleMat)
    pole.position.set(lx, 2.35, lz)
    pole.castShadow = true
    pole.frustumCulled = false
    b1.add(pole)

    for (const dx of [-0.42, 0.42]) {
      const globe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 8, 6)), lampBulbMat)
      globe.position.set(lx + dx, 4.82, lz)
      globe.frustumCulled = false
      b1LampNightGroup.add(globe)
    }
    b1LampHaloPoints.push([lx, 4.85, lz])
  }
  addPathLighting(b1LampNightGroup, b1LampHaloPoints, 0.88)
  nightOnlyNodes.push(b1LampNightGroup)
  b1.add(b1LampNightGroup)
  root.add(b1)

  // =========================================================================
  // 2. 西苑图书馆 / 3 号楼国旗广场 / 4 号行政楼 / 5 号车辆学院 / 体育馆 / 北苑餐厅：全地标 1:1 精雕 + 湿润广场
  // =========================================================================
  const xLib = new THREE.Group()
  xLib.name = 'xiyuan-library-hero-night'
  xLib.position.set(-95.01, 0, 15.93)
  xLib.rotation.y = (-19.06 * Math.PI) / 180

  // 西苑图书馆 1:1 精雕：四边经典外挑石材冠檐 + 屋顶阶梯式玻璃采光阅览亭 + 正门四柱门廊雨棚与大台阶
  const xLibSculpt = new THREE.Group()
  const xlEaveF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(56.4, 0.65, 1.4)), classicStoneMat)
  xlEaveF.position.set(0, 23.65, 9.45)
  const xlEaveB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(56.4, 0.65, 1.4)), classicStoneMat)
  xlEaveB.position.set(0, 23.65, -14.35)
  const xlEaveL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.65, 24.4)), classicStoneMat)
  xlEaveL.position.set(-27.6, 23.65, -2.45)
  const xlEaveR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.65, 24.4)), classicStoneMat)
  xlEaveR.position.set(27.6, 23.65, -2.45)
  // 屋顶玻璃采光中庭亭 + 深铜钢架
  const xlLanternBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28.4, 1.45, 11.4)), classicStoneMat)
  xlLanternBase.position.set(0, 25.15, -5.0)
  const xlLanternGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(27.2, 1.25, 10.4)), heroSkylightGlassMat)
  xlLanternGlass.position.set(0, 26.35, -5.0)
  const xlLanternCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29.8, 0.52, 12.6)), slateCrownMat)
  xlLanternCap.position.set(0, 27.15, -5.0)
  // 正门四柱深铜玻璃门廊雨棚
  const xlPortico = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.8, 0.56, 4.2)), heroBronzeMat)
  xlPortico.position.set(0, 5.15, 11.2)
  const xlPorticoGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.0, 0.16, 3.6)), heroSkylightGlassMat)
  xlPorticoGlass.position.set(0, 5.45, 11.2)
  xLibSculpt.add(xlEaveF, xlEaveB, xlEaveL, xlEaveR, xlLanternBase, xlLanternGlass, xlLanternCap, xlPortico, xlPorticoGlass)
  for (const lx of [-6.8, -2.6, 2.6, 6.8]) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.42, 4.8, 10)), classicStoneMat)
    col.position.set(lx, 2.65, 12.85)
    col.castShadow = true
    xLibSculpt.add(col)
  }
  xLibSculpt.traverse((o) => { o.frustumCulled = false })
  xLib.add(xLibSculpt)

  const libGlow = new THREE.Group()
  for (const sx of [-7.4, 7.4]) {
    const vStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 16.2, 0.28)), warmCoveMat)
    vStrip.position.set(sx, 12.0, 9.52)
    vStrip.frustumCulled = false
    libGlow.add(vStrip)
  }
  const libTopStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.2, 0.30, 0.34)), warmCoveMat)
  libTopStrip.position.set(0, 20.6, 9.55)
  libTopStrip.frustumCulled = false
  const libLanternStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(27.5, 0.26, 10.6)), subtleSkyGlowMat)
  libLanternStrip.position.set(0, 26.35, -5.0)
  libLanternStrip.frustumCulled = false
  const libCanopyStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.2, 0.24, 0.38)), warmArchMat)
  libCanopyStrip.position.set(0, 4.85, 13.15)
  libCanopyStrip.frustumCulled = false
  libGlow.add(libTopStrip, libLanternStrip, libCanopyStrip)
  nightOnlyNodes.push(libGlow)
  xLib.add(libGlow)

  const xLibPlazaMat = trackMat(
    reflections
      ? reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.38 })
      : createWetGranitePlazaMaterial(nightUniform, {
          tileScale: 8,
          warmSources: [
            [-93, 34, 24, 1.05],
            [-108, 36, 18, 0.85],
            [-80, 28, 18, 0.85],
            [0, 0, 1, 0],
            [0, 0, 1, 0],
            [0, 0, 1, 0]
          ]
        })
  )
  const xLibPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(60, 26)), xLibPlazaMat)
  xLibPlaza.rotation.x = -Math.PI / 2
  xLibPlaza.position.set(0, 0.15, 22.0)
  xLibPlaza.frustumCulled = false
  xLib.add(xLibPlaza)
  if (reflections) reflections.register(xLibPlaza)
  root.add(xLib)

  // 西苑 3 号楼（125m 南院宏伟苏式主楼 1:1 精雕：中央阶梯古典山花冠冕 + 六柱门廊 + 通长挑檐 + 屋顶老虎窗群）
  const b3 = new THREE.Group()
  b3.name = 'xiyuan-b3-hero-night'
  b3.position.set(17.99, 0, 125.13)
  b3.rotation.y = (160.62 * Math.PI) / 180

  const b3Sculpt = new THREE.Group()
  // 中央高塔阶梯山花冠顶与石材栏板
  const b3CrownBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34.8, 0.62, 20.6)), classicStoneMat)
  b3CrownBase.position.set(0, 23.65, -1.1)
  const b3Pediment = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.4, 1.75, 1.2)), classicStoneMat)
  b3Pediment.position.set(0, 24.85, 8.95)
  const b3PedimentCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.8, 0.42, 1.6)), classicStoneMat)
  b3PedimentCap.position.set(0, 25.88, 8.95)
  // 通长两翼古典白色挑檐线脚 + 屋顶暗青脊梁
  const b3WingEaveF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(125.4, 0.56, 1.25)), classicStoneMat)
  b3WingEaveF.position.set(0, 18.25, 9.05)
  const b3WingEaveB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(125.4, 0.56, 1.25)), classicStoneMat)
  b3WingEaveB.position.set(0, 18.25, -11.25)
  const b3Ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(120.0, 0.52, 0.85)), slateCrownMat)
  b3Ridge.position.set(0, 24.45, -1.1)
  // 国旗广场正面 6 根三层高古典通柱 + 宏伟门廊雨棚与大台阶
  const b3PorticoTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.6, 0.68, 4.4)), classicStoneMat)
  b3PorticoTop.position.set(0, 15.85, 10.65)
  const b3EntryCanopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18.2, 0.45, 3.6)), heroBronzeMat)
  b3EntryCanopy.position.set(0, 4.85, 11.4)
  b3Sculpt.add(b3CrownBase, b3Pediment, b3PedimentCap, b3WingEaveF, b3WingEaveB, b3Ridge, b3PorticoTop, b3EntryCanopy)
  for (const bx of [-8.8, -5.4, -2.0, 2.0, 5.4, 8.8]) {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 15.2, 10)), classicStoneMat)
    col.position.set(bx, 8.0, 11.45)
    col.castShadow = true
    b3Sculpt.add(col)
  }
  // 两翼屋面 6 座经典欧式老虎窗采光亭
  for (const dx of [-46, -30, -18, 18, 30, 46]) {
    const dormer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 1.85, 4.2)), classicStoneMat)
    dormer.position.set(dx, 20.6, 3.2)
    const dormerCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.9, 0.34, 4.7)), slateCrownMat)
    dormerCap.position.set(dx, 21.65, 3.2)
    b3Sculpt.add(dormer, dormerCap)
  }
  b3Sculpt.traverse((o) => { o.frustumCulled = false })
  b3.add(b3Sculpt)

  const b3Glow = new THREE.Group()
  const b3Center = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34.0, 0.30, 0.34)), warmCoveMat)
  b3Center.position.set(0, 23.0, 9.12)
  const b3Canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.6, 0.26, 0.45)), warmArchMat)
  b3Canopy.position.set(0, 4.65, 13.0)
  for (const m of [b3Center, b3Canopy]) {
    m.frustumCulled = false
    b3Glow.add(m)
  }
  nightOnlyNodes.push(b3Glow)
  b3.add(b3Glow)

  const flagPlazaMat = trackMat(
    reflections
      ? reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.38 })
      : createWetGranitePlazaMaterial(nightUniform, {
          tileScale: 10,
          warmSources: [
            [26, 94, 28, 1.1],
            [12, 92, 18, 0.88],
            [40, 98, 18, 0.88],
            [18, 112, 26, 0.78],
            [0, 0, 1, 0],
            [0, 0, 1, 0]
          ]
        })
  )
  const flagPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(78, 38)), flagPlazaMat)
  flagPlaza.rotation.x = -Math.PI / 2
  flagPlaza.position.set(0, 0.15, 28.0)
  flagPlaza.frustumCulled = false
  b3.add(flagPlaza)
  if (reflections) reflections.register(flagPlaza)

  // 3 号楼南侧沿街湿石板步行带（让 3 号楼正视镜头地面也倒映暖红砖与亮窗）
  const b3SouthPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(98, 22)), flagPlazaMat)
  b3SouthPlaza.rotation.x = -Math.PI / 2
  b3SouthPlaza.position.set(0, 0.15, -20.5)
  b3SouthPlaza.frustumCulled = false
  b3.add(b3SouthPlaza)
  if (reflections) reflections.register(b3SouthPlaza)
  root.add(b3)

  // =========================================================================
  // 2b. 西苑体育馆大跨度拉丝钛钢拱肋屋面 + 4 号行政楼 / 5 号车辆学院 / 北苑餐厅精雕冠冕
  // =========================================================================
  const xGymSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c92ac,
      roughness: 0.25,
      metalness: 0.84,
      envMapIntensity: 2.25
    })
  )
  colorSwitched.push({ mat: xGymSteelMat, day: 0xc2ccd6, night: 0x7c92ac })

  const xGym = new THREE.Group()
  xGym.name = 'xiyuan-gym-arches'
  xGym.position.set(-167.69, 0, 258.48)
  xGym.rotation.y = (70.47 * Math.PI) / 180
  xGym.scale.setScalar(0.90)
  const xGymLights = new THREE.Group()
  // 7 榀大跨抛物线拉丝钢拱桁架飞跃体育馆屋面
  const gymSegs = 6
  const gymSpanX = 72.0
  const gymRise = 3.8
  for (let a = 0; a < 7; a++) {
    const az = -28.0 + (a * 46.0) / 6
    for (let s = 0; s < gymSegs; s++) {
      const t0 = -1 + (2 * s) / gymSegs
      const t1 = -1 + (2 * (s + 1)) / gymSegs
      const x0 = t0 * (gymSpanX * 0.49)
      const x1 = t1 * (gymSpanX * 0.49)
      const y0 = 19.2 + gymRise * (1 - t0 * t0)
      const y1 = 19.2 + gymRise * (1 - t1 * t1)
      const chord = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.3, 0.78, 0.72)),
        xGymSteelMat
      )
      chord.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, az)
      chord.rotation.z = Math.atan2(y1 - y0, x1 - x0)
      xGym.add(chord)
    }
  }
  for (const sx of [-16.0, 0, 16.0]) {
    const skyRib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.22, 46.0)), subtleSkyGlowMat)
    skyRib.position.set(sx, sx === 0 ? 23.1 : 22.2, -5.0)
    xGymLights.add(skyRib)
  }
  // 体育馆正门悬挑大钢玻璃雨棚
  const gymCanopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26.0, 0.55, 6.2)), xGymSteelMat)
  gymCanopy.position.set(0, 6.1, 27.2)
  const gymCanopyGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24.5, 0.20, 0.36)), warmCoveMat)
  gymCanopyGlow.position.set(0, 5.75, 29.8)
  xGym.add(gymCanopy)
  xGymLights.add(gymCanopyGlow)
  xGym.traverse((o) => { o.frustumCulled = false })
  xGymLights.traverse((o) => { o.frustumCulled = false })
  nightOnlyNodes.push(xGymLights)
  xGym.add(xGymLights)
  root.add(xGym)

  // 西苑 4 号行政楼（w-370032632）+ 5 号车辆学院（w-370032573）+ 北苑餐厅（w-367116407）冠冕与门廊精雕
  const addSecondaryHeroCrown = (
    cx: number,
    cz: number,
    rotDeg: number,
    w: number,
    d: number,
    roofY: number,
    frontZ: number
  ) => {
    const g = new THREE.Group()
    g.position.set(cx, 0, cz)
    g.rotation.y = (rotDeg * Math.PI) / 180
    const ng = new THREE.Group()
    // 顶部石材挑檐与玻璃采光脊
    const eaveF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 1.0, 0.52, 1.1)), classicStoneMat)
    eaveF.position.set(0, roofY, frontZ)
    const eaveB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 1.0, 0.52, 1.1)), classicStoneMat)
    eaveB.position.set(0, roofY, frontZ - d)
    const skyBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.42, 1.35, 5.2)), slateCrownMat)
    skyBase.position.set(0, roofY + 0.72, frontZ - d * 0.5)
    const skyGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.38, 0.75, 4.4)), heroSkylightGlassMat)
    skyGlass.position.set(0, roofY + 1.52, frontZ - d * 0.5)
    // 门厅深铜雨棚 + 两根石柱
    const can = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.4, 0.42, 3.6)), heroBronzeMat)
    can.position.set(0, 4.65, frontZ + 1.8)
    const canGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.6, 0.18, 0.28)), warmArchMat)
    canGlow.position.set(0, 4.38, frontZ + 3.4)
    g.add(eaveF, eaveB, skyBase, skyGlass, can)
    for (const sx of [-5.2, 5.2]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 4.5, 8)), classicStoneMat)
      col.position.set(sx, 2.25, frontZ + 3.1)
      g.add(col)
    }
    ng.add(canGlow)
    g.traverse((o) => { o.frustumCulled = false })
    ng.traverse((o) => { o.frustumCulled = false })
    nightOnlyNodes.push(ng)
    g.add(ng)
    root.add(g)
  }
  addSecondaryHeroCrown(-124.84, 113.03, -18.73, 56.8, 15.0, 21.1, 3.7)   // 西苑 4 号楼
  addSecondaryHeroCrown(-128.76, 171.01, -17.69, 64.0, 19.5, 19.05, 8.6)  // 西苑 5 号楼（车辆学院）
  addSecondaryHeroCrown(22.58, -243.50, -19.43, 37.5, 28.0, 13.75, 14.2)  // 西苑北苑餐厅

  // (2c) 延迟按帧挂载西苑全区 68 栋建筑真实多边形贴合超精细构件包（仅 6 个静态合并 Draw Call，不阻塞首帧！）
  let xiyuanCampusDetails: ReturnType<typeof buildCampusArchitecturalDetails> | null = null
  let xyLatestDark = initialDark
  const mountCampusDetails = (): THREE.Object3D | null => {
    if (xiyuanCampusDetails) return xiyuanCampusDetails.group
    xiyuanCampusDetails = buildCampusArchitecturalDetails('xiyuan', [112.3674, 34.6634], xyLatestDark, nightUniform)
    root.add(xiyuanCampusDetails.group)
    return xiyuanCampusDetails.group
  }

  // =========================================================================
  // 3. 真实 PBR 拉丝钛钢 + 反光玻璃护栏「西苑人行天桥」（精确对齐 OSM w-1033172216..2220）
  // =========================================================================
  const overpass = new THREE.Group()
  overpass.name = 'xiyuan-pbr-overpass'
  const bridgeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x768ca6,
      roughness: 0.24,
      metalness: 0.84,
      envMapIntensity: 2.25
    })
  )
  const bridgeConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x52647a,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.65
    })
  )
  const bridgeGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6ea0d0,
      roughness: 0.05,
      metalness: 0.28,
      transparent: true,
      opacity: 0.54,
      envMapIntensity: 2.35
    })
  )
  const bridgeDeckGlow = trackMat(makeLinearGlowMat(0xffda94, 0.96))

  // 主桥轴线：(-87.81, -157.41) -> (-108.23, -98.93)
  const opDx = -108.23 - -87.81
  const opDz = -98.93 - -157.41
  const opSpan = Math.hypot(opDx, opDz)
  const opYaw = Math.atan2(opDx, opDz)
  const opMain = new THREE.Group()
  opMain.position.set((-87.81 + -108.23) * 0.5, 0, (-157.41 + -98.93) * 0.5)
  opMain.rotation.y = opYaw

  // 钢结构箱梁主桥面（长 opSpan，宽 4.2m，底高 4.7m）
  const deckMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.78, opSpan + 0.6)), bridgeSteelMat)
  deckMesh.position.set(0, 5.1, 0)
  deckMesh.castShadow = true
  deckMesh.receiveShadow = true
  opMain.add(deckMesh)

  // 两侧通透反光玻璃护栏 + 顶部不锈钢扶手 + 桥腹暖金线性灯带
  const opNightLights = new THREE.Group()
  for (const side of [-1, 1]) {
    const gx = side * 1.96
    const railGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.10, 1.15, opSpan)), bridgeGlassMat)
    railGlass.position.set(gx, 6.08, 0)
    const topCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.12, opSpan + 0.4)), bridgeSteelMat)
    topCap.position.set(gx, 6.68, 0)
    opMain.add(railGlass, topCap)

    const ledUnder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.22, opSpan - 0.8)), bridgeDeckGlow)
    ledUnder.position.set(gx + side * 0.12, 4.92, 0)
    const ledHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, opSpan - 0.8)), bridgeDeckGlow)
    ledHand.position.set(gx, 6.60, 0)
    opNightLights.add(ledUnder, ledHand)
  }
  // 3 组双柱式深灰混凝土桥墩
  for (const pz of [-opSpan * 0.42, 0, opSpan * 0.42]) {
    for (const px of [-1.25, 1.25]) {
      const pier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 4.75, 10)), bridgeConcreteMat)
      pier.position.set(px, 2.38, pz)
      pier.castShadow = true
      opMain.add(pier)
    }
    const capBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.48, 1.2)), bridgeConcreteMat)
    capBeam.position.set(0, 4.58, pz)
    opMain.add(capBeam)
  }
  opNightLights.traverse((o) => { o.frustumCulled = false })
  nightOnlyNodes.push(opNightLights)
  opMain.add(opNightLights)
  overpass.add(opMain)

  // 4 条精确实测阶梯匝道
  const stairLines: Array<[[number, number], [number, number]]> = [
    [[-87.81, -157.41], [-72.06, -152.21]],
    [[-91.29, -147.57], [-75.45, -142.26]],
    [[-108.23, -98.93], [-93.12, -93.63]],
    [[-104.65, -109.21], [-89.18, -103.80]]
  ]
  for (const [[x0, z0], [x1, z1]] of stairLines) {
    const sdx = x1 - x0
    const sdz = z1 - z0
    const sLen = Math.hypot(sdx, sdz)
    const sYaw = Math.atan2(sdx, sdz)
    const sPitch = Math.atan2(4.75, sLen)
    const ramp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.55, Math.hypot(sLen, 4.75))), bridgeSteelMat)
    ramp.position.set((x0 + x1) * 0.5, 2.45, (z0 + z1) * 0.5)
    ramp.rotation.order = 'YXZ'
    ramp.rotation.y = sYaw
    ramp.rotation.x = sPitch
    ramp.castShadow = true
    overpass.add(ramp)
  }
  overpass.traverse((o) => {
    o.frustumCulled = false
    if (o instanceof THREE.Mesh) o.layers.set(2)
  })
  root.add(overpass)

  // =========================================================================
  // 4. 西苑路雨夜微湿路面真实倒影带 + 体育馆/美食广场/4号楼/5号楼/9号楼湿石板镜面广场
  // =========================================================================
  const xiyuanRoadWetMat = trackMat(
    reflections
      ? reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.32 })
      : createWetGranitePlazaMaterial(nightUniform, {
          tileScale: 16,
          warmSources: [
            [-101.0, -138.8, 28, 0.92],
            [-69.3, -127.9, 28, 0.92],
            [-37.6, -117.0, 28, 0.88],
            [-6.0, -106.1, 28, 0.88],
            [27.6, -94.6, 28, 0.85],
            [63.1, -82.5, 30, 0.92]
          ]
        })
  )
  const xiyuanRoadWet = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(280, 22)), xiyuanRoadWetMat)
  xiyuanRoadWet.rotation.x = -Math.PI / 2
  xiyuanRoadWet.rotation.z = (-19.0 * Math.PI) / 180
  xiyuanRoadWet.position.set(-28.0, 0.15, -113.0)
  xiyuanRoadWet.frustumCulled = false
  root.add(xiyuanRoadWet)
  if (reflections) reflections.register(xiyuanRoadWet)

  // 西苑全校核心广场与教学楼前湿润石板镜面倒影带（柔和羽化边界，零硬边）
  const xyExtraPlazas: Array<[number, number, number, number, number]> = [
    [-132.0, 266.0, 52, 32, -0.32],  // 西苑体育馆东门广场
    [22.6, -222.0, 46, 22, -0.34],   // 美食广场（北苑餐厅）前
    [-125.0, 132.0, 64, 22, -0.32],  // 4 号楼前广场
    [-128.0, 192.0, 62, 22, -0.31],  // 5 号楼前广场
    [-22.0, -172.0, 64, 22, -0.33]   // 9 号楼沿西苑路广场
  ]
  for (const [px, pz, pw, pd, yaw] of xyExtraPlazas) {
    const pMat = trackMat(
      reflections
        ? reflections.surface('granite', nightUniform, { feather: true, sheenBoost: 1.38 })
        : createWetGranitePlazaMaterial(nightUniform, {
            tileScale: 7,
            warmSources: [
              [px, pz, Math.max(pw, pd) * 0.48, 0.92],
              [px - 12, pz, 16, 0.75],
              [px + 12, pz, 16, 0.75],
              [0, 0, 1, 0],
              [0, 0, 1, 0],
              [0, 0, 1, 0]
            ]
          })
    )
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pw, pd)), pMat)
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = -yaw
    mesh.position.set(px, 0.15, pz)
    mesh.frustumCulled = false
    root.add(mesh)
    if (reflections) reflections.register(mesh)
  }

  // 西苑地标附着细节（绿篱/天窗/冠饰）统一置入 Layer 2，平面湿石板倒影专注反射主楼立面与亮窗
  const xyMirrorTargets: THREE.Object3D[] = []
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    if (o.layers.isEnabled(1)) return
    if (o.material === hedgeMat || o.material === heroSkylightGlassMat) {
      o.layers.set(2)
    } else if (o.layers.isEnabled(0)) {
      xyMirrorTargets.push(o)
    }
  })

  const applyDark = (isDark: boolean) => {
    xyLatestDark = isDark
    for (const node of nightOnlyNodes) node.visible = isDark
    for (const entry of colorSwitched) entry.mat.color.setHex(isDark ? entry.night : entry.day)
    xiyuanCampusDetails?.applyDark(isDark)
    heroSkylightGlassMat.emissiveIntensity = isDark ? 0.34 : 0.0
    heroSkylightGlassMat.color.setHex(isDark ? 0x1a304a : 0x7ea7c8)
  }
  applyDark(initialDark)

  return {
    group: root,
    mirrorTargets: xyMirrorTargets,
    mountCampusDetails,
    applyDark,
    dispose() {
      xiyuanCampusDetails?.dispose()
      ownedGeos.forEach((g) => g.dispose())
      ownedMats.forEach((m) => m.dispose())
      glowTex?.dispose()
    }
  }
}
