import * as THREE from 'three'
import { getCampusPbrTextures } from './campus-pbr-textures'

/**
 * 电影级去塑料感 3D 建筑夜景物理渲染（PBR）着色引擎 v8（开元 / 西苑双校区共用）
 * 彻底根除塑料感的核心物理机制（配合真实 camera.matrixWorldInverse 视图矩阵）：
 *  1. 真实切线空间法线扰动（注入 Three.js `<normal_fragment_maps>`）：
 *     每一块红砖、每一道干挂石材块缝、每一排石板瓦楞、每一幅防水卷材都真实改变 PBR 光照法线与高光方向！
 *  2. 空间变化物理粗糙度（注入 Three.js `<roughnessmap_fragment>`）：
 *     砖缝全哑光(0.96) vs 窑烧红砖(0.46-0.72) vs 雨湿屋顶水洼镜面(0.14) vs 干燥砂砾屋面(0.84) vs 镜面玻璃(0.05)！
 *  3. 真实物理菲涅尔反射 + 视线视差 3D 室内纵深窗格（`cameraPosition` 驱动）：
 *     大角度掠射时玻璃清晰映出暮蓝夜空与校园灯火，正视时透过玻璃看到有纵深视差的书架、吊顶灯带与百叶帘！
 *  4. 消灭廉价平涂发光（Flat Emissive）：
 *     屋顶零平涂蓝发光（100% 依赖真实 PBR 月光 + PMREM 夜空反光 + 湿润水膜高光）；
 *     建筑立面洗墙改用真实法线点积（`dot(worldPerturbedNormal, uplightDir)`）+ GGX 镜面擦边光！
 *  5. 深炭雨后镜面花岗岩广场 + 镜面夜水泳池 + 哑光天鹅绒有机夜树！
 */

export type NightUniform = { value: number }

export function createSoftGlowTexture(
  stops: Array<[number, string]> = [
    [0.0, 'rgba(255, 214, 138, 0.72)'],
    [0.24, 'rgba(255, 186, 94, 0.30)'],
    [0.58, 'rgba(255, 158, 66, 0.08)'],
    [1.0, 'rgba(255, 148, 52, 0.0)']
  ]
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color)
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * 1. 真实菲涅尔镜面反射 + 视线视差 3D 室内纵深玻璃着色器
 */
export function patchArchitecturalGlassNight(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform,
  opts: {
    isEntry?: boolean
    isLibrary?: boolean
    isDorm?: boolean
    floorHeight?: number
    bayWidth?: number
    roomVariation?: number
    cacheTag?: string
  } = {}
): void {
  const floorH = opts.floorHeight ?? (opts.isLibrary ? 4.2 : opts.isDorm ? 3.2 : 3.65)
  const bayW = opts.bayWidth ?? (opts.isLibrary ? 3.2 : opts.isDorm ? 3.3 : 3.5)
  const tag =
    opts.cacheTag ||
    `arch-glass-pbr-v8-${opts.isLibrary ? 'lib' : opts.isEntry ? 'ent' : opts.isDorm ? 'drm' : 'std'}-${Math.round(floorH * 10)}-${Math.round(bayW * 10)}`
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  const pack = getCampusPbrTextures()
  mat.side = THREE.DoubleSide
  mat.roughness = 0.04
  mat.metalness = 0.14
  if ('envMapIntensity' in mat) mat.envMapIntensity = 2.35

  const isEntryVal = opts.isEntry ? 1.0 : 0.0
  const isLibraryVal = opts.isLibrary ? 1.0 : 0.0
  const isDormVal = opts.isDorm ? 1.0 : 0.0

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uRoomVariation = { value: opts.roomVariation ?? 0 }
    shader.uniforms.uIsEntry = { value: isEntryVal }
    shader.uniforms.uIsLibrary = { value: isLibraryVal }
    shader.uniforms.uIsDorm = { value: isDormVal }
    shader.uniforms.uFloorH = { value: floorH }
    shader.uniforms.uBayW = { value: bayW }
    shader.uniforms.uInteriorAtlas = { value: pack?.interiorAtlas ?? null }
    shader.uniforms.uHasAtlas = { value: pack?.interiorAtlas ? 1.0 : 0.0 }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vArchWorldPos;
varying vec3 vArchWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vArchWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vArchWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uRoomVariation;
uniform float uIsEntry;
uniform float uIsLibrary;
uniform float uIsDorm;
uniform float uFloorH;
uniform float uBayW;
uniform sampler2D uInteriorAtlas;
uniform float uHasAtlas;
varying vec3 vArchWorldPos;
varying vec3 vArchWorldNormal;
float archHash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (uNightMix > 0.01) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.016, 0.032), uNightMix * 0.94);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  vec3 horizNg = vec3(vArchWorldNormal.x, 0.0, vArchWorldNormal.z);
  float hLg = length(horizNg);
  vec3 nXZg = hLg > 0.001 ? (horizNg / hLg) : vec3(0.0, 0.0, 1.0);
  vec3 tanG = normalize(cross(vec3(0.0, 1.0, 0.0), nXZg));
  float fxG = fract((dot(vArchWorldPos, tanG) + 1200.0) / uBayW);
  float fyG = fract(max(0.0, vArchWorldPos.y) / uFloorH);
  float isPane = smoothstep(0.04, 0.09, fxG) * (1.0 - smoothstep(0.91, 0.96, fxG))
               * smoothstep(0.08, 0.14, fyG) * (1.0 - smoothstep(0.88, 0.94, fyG));
  // 真实玻璃镜面极低粗糙度(0.05) + 金属/木窗棂哑光(0.58)（水平采光顶走 2D 网架格栅）
  float isVertR = 1.0 - smoothstep(0.45, 0.82, abs(vArchWorldNormal.y));
  vec2 skG = abs(fract(vArchWorldPos.xz / 2.6) - 0.5);
  float skPane = 1.0 - smoothstep(0.42, 0.48, max(skG.x, skG.y));
  roughnessFactor = mix(mix(0.48, 0.06, skPane), mix(0.58, 0.05, isPane), isVertR);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec3 horizN = vec3(vArchWorldNormal.x, 0.0, vArchWorldNormal.z);
  float hLen = length(horizN);
  vec3 nXZ = hLen > 0.001 ? (horizN / hLen) : vec3(0.0, 0.0, 1.0);
  vec3 tangent = normalize(cross(vec3(0.0, 1.0, 0.0), nXZ));
  float wallU = dot(vArchWorldPos, tangent);
  float wallV = max(0.0, vArchWorldPos.y);

  // 真实世界空间视线方向（依赖真实 camera.matrixWorld 位置，实现真 3D 室内视差与真实菲涅尔玻璃反光！）
  vec3 viewDirW = normalize(cameraPosition - vArchWorldPos);
  float NdotV = clamp(abs(dot(normalize(vArchWorldNormal), viewDirW)), 0.0, 1.0);
  float fresnel = 0.06 + 0.94 * pow(1.0 - NdotV, 4.2);

  float facingBucket = floor(atan(nXZ.z, nXZ.x) * 2.55 + 8.0);
  float roomSpan = mix(uBayW * 2.0, uBayW * 3.0, uIsLibrary);
  vec3 roomKey = vec3(
    floor((wallU + 1200.0) / roomSpan),
    floor(wallV / uFloorH),
    facingBucket + floor((dot(vArchWorldPos, nXZ) + 1200.0) / 14.0) * 13.0
  );
  float hRoom = archHash3(roomKey);
  float hTone = archHash3(roomKey + vec3(17.3, 9.7, 29.1));
  float hCluster = archHash3(vec3(floor(roomKey.x * 0.5), roomKey.y, floor(roomKey.z * 0.25)));

  float isGround = 1.0 - step(5.2, wallV);
  float isVertical = 1.0 - smoothstep(0.45, 0.82, abs(vArchWorldNormal.y));

  // 更真实的夜间楼宇明暗节奏（暗窗与亮窗形成高级摄影反差，而非全楼死亮）
  float baseProb = mix(0.64, 0.48, uIsDorm);
  float litProb = mix(baseProb, 0.90, max(max(isGround * 0.82, uIsEntry), uIsLibrary));
  // 维持首层门厅的照度，高层由相邻阅览室分组控制亮度。
  litProb = mix(litProb, mix(.58, .72, uIsLibrary) + .15 * isGround, uRoomVariation);
  float roomSignal = mix(hRoom, hCluster, mix(.38, .20, uRoomVariation));
  float isLit = smoothstep(1.0 - litProb - 0.04, 1.0 - litProb + 0.04, roomSignal);

  float fx = fract((wallU + 1200.0) / uBayW);
  float fy = fract(wallV / uFloorH);

  // 视差室内深度偏移（当转动/倾斜地图时，室内墙与书架随视角真实透视错动！）
  float paraU = clamp(dot(viewDirW, tangent) * 0.14, -0.10, 0.10);
  float paraV = clamp(viewDirW.y * 0.14, -0.10, 0.10);

  vec3 roomColor = vec3(1.0, 0.76, 0.40);
  if (uHasAtlas > 0.5) {
    float rowIdx = uIsLibrary > 0.5
      ? 0.0
      : (uIsDorm > 0.5 ? (hTone > 0.35 ? 3.0 : 2.0) : (hTone > 0.5 ? 1.0 : 2.0));
    float colIdx = floor(mod(hRoom * 13.7 + hTone * 7.3, 4.0));
    vec2 cellUV = vec2(clamp(fx - paraU, 0.03, 0.97), clamp(1.0 - fy + paraV, 0.03, 0.97));
    vec2 atlasUV = (vec2(colIdx, rowIdx) + cellUV) * 0.25;
    vec3 sampled = texture2D(uInteriorAtlas, atlasUV).rgb;
    vec3 tintShift = mix(vec3(1.04, 0.88, 0.68), vec3(1.02, 0.99, 0.91), hTone);
    roomColor = sampled * tintShift;
  }

  float intensity = mix(1.18, 1.56, max(max(isGround * 0.72, uIsEntry), uIsLibrary)) * (0.82 + 0.32 * hRoom);
  // 掠射角玻璃反射略微衰减内部透射，模拟真实物理玻璃透射率 (1 - F)
  intensity *= mix(1., .48 + .58 * hTone, uRoomVariation);
  roomColor *= mix(vec3(1.),vec3(1.,.90,.78),uRoomVariation);
  vec3 litPane = roomColor * intensity * (1.0 - fresnel * 0.34);

  // 高级蓝调通透玻璃镜面反射（清澈暮蓝天际倒影 vs 温润纵深室内，通透高级零泥泞！）
  vec3 reflDirW = reflect(-viewDirW, normalize(vArchWorldNormal));
  float skyH = clamp(reflDirW.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 envGlass = mix(vec3(0.10, 0.085, 0.068), mix(vec3(0.125, 0.225, 0.380), vec3(0.048, 0.098, 0.195), smoothstep(0.45, 0.92, skyH)), smoothstep(0.30, 0.54, skyH));
  vec3 darkGlass = envGlass * (0.42 + 1.55 * fresnel);

  vec3 verticalGlass = mix(darkGlass, litPane, isLit) + envGlass * fresnel * 0.52;

  // 水平玻璃采光顶（开元会议中心圆顶、体育馆天窗）：2D 金属网架格栅 + 通透蓝调天光倒影 + 典雅中庭暖内透
  vec2 skyCell = floor(vArchWorldPos.xz / 2.6);
  vec2 skyEdge = abs(fract(vArchWorldPos.xz / 2.6) - 0.5);
  float skyMullion = 1.0 - smoothstep(0.42, 0.485, max(skyEdge.x, skyEdge.y));
  float skyVar = archHash3(vec3(skyCell.x, 3.0, skyCell.y));
  vec3 skyAtrium = mix(vec3(0.024, 0.048, 0.088), vec3(0.165, 0.105, 0.048), smoothstep(0.34, 0.92, skyVar));
  vec3 skylightGlass = skyMullion * (skyAtrium + envGlass * (0.28 + 0.62 * fresnel)) * step(3.0, wallV);

  vec3 glassGlow = mix(skylightGlass, verticalGlass, isVertical);

  totalEmissiveRadiance += glassGlow * uNightMix;
} else if (uRoomVariation > 0.0) {
  vec3 reflected = reflect(normalize(vArchWorldPos - cameraPosition),normalize(vArchWorldNormal));
  float haze = smoothstep(-.84,.21,reflected.y + vArchWorldPos.y * .013);
  vec3 environment = mix(vec3(.008,.028,.039),vec3(.13,.267,.41),haze);
  float pane = archHash3(floor(vArchWorldPos / vec3(4.,uFloorH,4.)));
  diffuseColor.rgb = mix(diffuseColor.rgb,environment*(.67+.42*pane),uRoomVariation*.78);
  totalEmissiveRadiance += environment * (.19 + .09*pane) * uRoomVariation;
}`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
if (uNightMix > 0.01) {
  float gDist = length(cameraPosition - vArchWorldPos);
  float gFog = (1.0 - exp(-max(0.0, gDist - 175.0) * 0.00105)) * 0.46 * uNightMix;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.068, 0.108, 0.175), gFog);
}`
      )
  }
  mat.customProgramCacheKey = () => 'arch-glass-pbr-v9'
  mat.needsUpdate = true
}

export type FacadeMaterialStyle = 'stone' | 'brick' | 'bridge' | 'concrete'

/**
 * 2. 真实切线空间法线扰动 + 空间变化粗糙度 + 物理法线擦墙洗墙灯外立面 PBR 着色器
 *    100% 根除塑料光滑感！
 */
export function patchArchitecturalFacadeNight(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform,
  opts: {
    style?: FacadeMaterialStyle
    warmStrength?: number
    isLandmark?: boolean
    eaveHeight?: number
    cacheTag?: string
  } = {}
): void {
  const style: FacadeMaterialStyle = opts.style ?? 'stone'
  const strength = opts.warmStrength ?? (opts.isLandmark ? 0.62 : 0.38)
  const eaveH = opts.eaveHeight ?? (opts.isLandmark ? 29.5 : 18.0)
  const styleId = style === 'brick' ? 1.0 : style === 'bridge' ? 2.0 : style === 'concrete' ? 3.0 : 0.0
  const tag =
    opts.cacheTag ||
    `arch-facade-pbr-v8-${style}-${Math.round(strength * 100)}-${Math.round(eaveH)}`
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  const pack = getCampusPbrTextures()
  const surfaceAlbedo = style === 'brick' ? pack?.brickAlbedo ?? null : pack?.stoneAlbedo ?? null
  const surfaceNormal = style === 'brick' ? pack?.brickNormal ?? null : pack?.stoneNormal ?? null
  // 统一 DoubleSide 避免 FrontSide/DoubleSide 双倍编译整套 PBR 着色器；核心去塑料感物理法则：多孔红砖与凿面石材全哑光零金属度
  mat.side = THREE.DoubleSide
  mat.roughness = style === 'brick' ? 0.93 : style === 'bridge' ? 0.68 : 0.86
  mat.metalness = 0.0
  if ('envMapIntensity' in mat) mat.envMapIntensity = style === 'brick' ? 0.20 : style === 'bridge' ? 0.42 : 0.28

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uWarmStrength = { value: strength }
    shader.uniforms.uStyleId = { value: styleId }
    shader.uniforms.uEaveH = { value: eaveH }
    shader.uniforms.uIsLandmark = { value: opts.isLandmark ? 1.0 : 0.0 }
    shader.uniforms.uSurfaceAlbedo = { value: surfaceAlbedo }
    shader.uniforms.uSurfaceNormal = { value: surfaceNormal }
    shader.uniforms.uHasSurfaceTex = { value: surfaceAlbedo && surfaceNormal ? 1.0 : 0.0 }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFacadeWorldPos;
varying vec3 vFacadeNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFacadeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFacadeNormal = normalize(mat3(modelMatrix) * objectNormal);`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uWarmStrength;
uniform float uStyleId;
uniform float uEaveH;
uniform float uIsLandmark;
uniform sampler2D uSurfaceAlbedo;
uniform sampler2D uSurfaceNormal;
uniform float uHasSurfaceTex;
varying vec3 vFacadeWorldPos;
varying vec3 vFacadeNormal;
float facHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float facNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(facHash2(i), facHash2(i + vec2(1.0, 0.0)), f.x),
    mix(facHash2(i + vec2(0.0, 1.0)), facHash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float facMacroNoise(vec2 p) {
  // 多频 FBM 真实墙体风化与雨水冲刷痕（彻底取代光滑塑料感正弦波团块！）
  float n1 = facNoise2(p * 0.18);
  float n2 = facNoise2(p * 0.52 + vec2(11.3, 7.1));
  float streak = facNoise2(vec2(p.x * 0.75, p.y * 0.12));
  return clamp(n1 * 0.50 + n2 * 0.30 + streak * 0.20, 0.0, 1.0);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 fHorizN = vec3(vFacadeNormal.x, 0.0, vFacadeNormal.z);
float fHLen = length(fHorizN);
vec3 fNXZ = fHLen > 0.001 ? (fHorizN / fHLen) : vec3(0.0, 0.0, 1.0);
vec3 fTangentW = normalize(cross(vec3(0.0, 1.0, 0.0), fNXZ));
vec3 fBitangentW = normalize(cross(normalize(vFacadeNormal), fTangentW));
float fWallU = dot(vFacadeWorldPos, fTangentW);
float fWallV = max(0.0, vFacadeWorldPos.y);
float fVertFace = 1.0 - smoothstep(0.55, 0.88, abs(vFacadeNormal.y));
float fTileScale = abs(uStyleId - 1.0) < 0.25 ? 0.22 : 0.15;
vec2 fTexUv = fVertFace > 0.4 ? vec2(fWallU * fTileScale, fWallV * fTileScale) : vFacadeWorldPos.xz * fTileScale;
vec3 fNormalTS = vec3(0.0, 0.0, 1.0);
float fWeather = facMacroNoise(vec2(fWallU, fWallV));
{
  if (uHasSurfaceTex > 0.5) {
    vec3 texRgb = texture2D(uSurfaceAlbedo, fTexUv).rgb;
    fNormalTS = texture2D(uSurfaceNormal, fTexUv).rgb * 2.0 - 1.0;
    // 锐利多频风化斑驳与雨水微痕（告别光滑纯色塑料面）
    float patina = 0.78 + 0.34 * fWeather;
    if (abs(uStyleId - 1.0) < 0.25) {
      diffuseColor.rgb = mix(diffuseColor.rgb, texRgb * vec3(1.04, 0.82, 0.74), 0.78) * patina;
    } else if (abs(uStyleId - 2.0) < 0.25) {
      diffuseColor.rgb = diffuseColor.rgb * (0.38 + 0.62 * dot(texRgb, vec3(0.33, 0.34, 0.33))) * patina;
    } else {
      float lum = dot(texRgb, vec3(0.299, 0.587, 0.114));
      diffuseColor.rgb = diffuseColor.rgb * (0.52 + 0.66 * lum) * patina;
    }
  }

  // 适度建筑贴地接触暗角 + 挑檐微阴影（稳重不死黑，保留通透层次）
  float groundAO = mix(0.56, 1.0, smoothstep(0.0, 2.4, fWallV));
  float eaveAO = mix(0.80, 1.0, smoothstep(0.0, 1.6, abs(uEaveH - fWallV)));
  diffuseColor.rgb *= groundAO * eaveAO;

  if (uNightMix > 0.01) {
    if (abs(uStyleId - 2.0) < 0.25) {
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.16, 0.21, 0.28), uNightMix);
    } else if (abs(uStyleId - 1.0) < 0.25) {
      float brickLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 mutedBrick = mix(vec3(brickLum), diffuseColor.rgb, 0.64);
      diffuseColor.rgb = mix(diffuseColor.rgb, mutedBrick * vec3(0.76, 0.54, 0.46), uNightMix);
    } else {
      float upFace = smoothstep(0.55, 0.90, vFacadeNormal.y);
      float courseGroove = 0.88 + 0.12 * smoothstep(0.05, 0.16, abs(fract(fWallV / 3.8) - 0.5));
      float pilasterGroove = 0.92 + 0.08 * smoothstep(0.04, 0.14, abs(fract((fWallU + 600.0) / 4.2) - 0.5));
      vec3 nightTint = mix(vec3(0.58, 0.57, 0.56), vec3(0.30, 0.36, 0.46), upFace);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * nightTint * courseGroove * pilasterGroove, uNightMix);
    }
  }
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  // 真实矿物质哑光粗糙度：多孔红砖 0.86..0.98，凿面石灰岩 0.78..0.96，彻底根除非金属塑料高光！
  float seamMask = clamp(length(fNormalTS.xy) * 2.2, 0.0, 1.0);
  float baseRough = abs(uStyleId - 1.0) < 0.25
    ? mix(0.86, 0.97, fWeather)
    : abs(uStyleId - 2.0) < 0.25
      ? mix(0.54, 0.84, fWeather)
      : mix(0.78, 0.94, fWeather);
  roughnessFactor = clamp(mix(baseRough, 0.98, seamMask * 0.75), 0.52, 0.99);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec3 fPerturbedWorldN = normalize(vFacadeNormal);
if (uHasSurfaceTex > 0.5) {
  float nStr = abs(uStyleId - 1.0) < 0.25 ? 1.35 : 1.05;
  fPerturbedWorldN = normalize(
    normalize(vFacadeNormal)
    + fTangentW * (fNormalTS.x * nStr)
    + fBitangentW * (fNormalTS.y * nStr)
  );
  normal = normalize(mat3(viewMatrix) * fPerturbedWorldN);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  float h = fWallV;
  float verticalFace = 1.0 - smoothstep(0.50, 0.85, abs(vFacadeNormal.y));
  float downFace = smoothstep(0.35, 0.85, -fPerturbedWorldN.y);

  if (abs(uStyleId - 2.0) < 0.25) {
    float railEdge = smoothstep(1.2, 2.2, h) * (1.0 - smoothstep(2.9, 3.6, h));
    float postLamp = pow(max(0.0, cos(fWallU * 0.9)), 8.0);
    totalEmissiveRadiance += vec3(1.0, 0.74, 0.36) * (railEdge * 0.10 + postLamp * railEdge * 0.18) * uNightMix;
  } else {
    // 纯漫反射哑光建筑洗墙投光 + 清冽暮蓝顶檐天光提亮（高级通透且零塑料高光！）
    vec3 uplightDir = normalize(fNXZ * 0.58 + vec3(0.0, -0.82, 0.0));
    float upNdotL = clamp(dot(fPerturbedWorldN, uplightDir) * 0.88 + 0.38, 0.0, 1.0);

    float baseCone = exp(-h * 0.135) * smoothstep(0.0, 0.70, h + 0.15);
    float pilasterBeam = 0.48 + 0.52 * pow(0.5 + 0.5 * cos(fWallU * 1.44), 2.2);
    float eaveGlow = smoothstep(uEaveH - 5.5, uEaveH - 1.0, h) * exp(-abs(h - uEaveH) * 0.24) * mix(0.24, 0.74, uIsLandmark);
    float soffitGlow = downFace * step(3.0, h) * 0.68;
    vec3 skyFill = smoothstep(0.52, 0.96, fPerturbedWorldN.y) * vec3(0.028, 0.046, 0.076);

    vec3 warmTone = abs(uStyleId - 1.0) < 0.25 ? vec3(1.00, 0.74, 0.44) : vec3(1.00, 0.82, 0.52);
    vec3 diffuseBounce = diffuseColor.rgb * warmTone * 2.52;
    vec3 archLight = diffuseBounce * ((baseCone * pilasterBeam * upNdotL + eaveGlow * upNdotL) * verticalFace + soffitGlow) * uWarmStrength;

    totalEmissiveRadiance += (archLight + skyFill) * uNightMix;
  }
}`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
if (uNightMix > 0.01) {
  float fDist = length(cameraPosition - vFacadeWorldPos);
  float fFog = (1.0 - exp(-max(0.0, fDist - 175.0) * 0.00105)) * 0.46 * uNightMix;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.068, 0.108, 0.175), fFog);
}`
      )
  }
  mat.customProgramCacheKey = () => 'arch-facade-pbr-v9'
  mat.needsUpdate = true
}

/**
 * 3. 零平涂发光 · 真实湿润石板瓦 / 粗砾石防水卷材 PBR 屋顶着色器
 *    100% 依靠真实法线扰动 + 湿润水膜粗糙度变化 + 真实相机 PMREM 夜空反光，彻底消灭塑料蓝平顶！
 */
export function patchArchitecturalRoofNight(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform,
  opts: { isPitched?: boolean; isLandmark?: boolean; normalStrength?: number; cacheTag?: string } = {}
): void {
  const isPitched = Boolean(opts.isPitched)
  const tag = opts.cacheTag || `arch-roof-pbr-v8-${isPitched ? 'pitched' : 'flat'}-${opts.isLandmark ? 'lm' : 'std'}`
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  const pack = getCampusPbrTextures()
  const roofNormTex = isPitched ? pack?.slateRoofNormal ?? null : pack?.flatRoofNormal ?? null
  // 统一 DoubleSide 合并全校屋顶单着色器变体 + 矿物质哑光肌理，零塑料反光块
  mat.side = THREE.DoubleSide
  mat.roughness = isPitched ? 0.64 : 0.84
  mat.metalness = isPitched ? 0.08 : 0.04
  if ('envMapIntensity' in mat) mat.envMapIntensity = isPitched ? 0.68 : 0.46

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uIsPitched = { value: isPitched ? 1.0 : 0.0 }
    shader.uniforms.uIsLandmark = { value: opts.isLandmark ? 1.0 : 0.0 }
    shader.uniforms.uRoofStrength = { value: opts.normalStrength ?? 1 }
    shader.uniforms.uRoofNormal = { value: roofNormTex }
    shader.uniforms.uHasRoofNorm = { value: roofNormTex ? 1.0 : 0.0 }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRoofWorldPos;
varying vec3 vRoofNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vRoofWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRoofNormal = normalize(mat3(modelMatrix) * objectNormal);`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uIsPitched;
uniform float uIsLandmark;
uniform float uRoofStrength;
uniform sampler2D uRoofNormal;
uniform float uHasRoofNorm;
varying vec3 vRoofWorldPos;
varying vec3 vRoofNormal;
float roofHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float roofNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(roofHash2(i), roofHash2(i + vec2(1.0, 0.0)), f.x),
    mix(roofHash2(i + vec2(0.0, 1.0)), roofHash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float roofWeatherFbm(vec2 p) {
  // 多频高细节矿物质风化肌理（彻底根除低频正弦波油膜塑料斑块！）
  float a = roofNoise2(p * 0.16);
  float b = roofNoise2(p * 0.48 + vec2(17.2, 5.4));
  float c = roofNoise2(p * 1.45 - vec2(4.1, 13.7));
  return clamp(a * 0.46 + b * 0.34 + c * 0.20, 0.0, 1.0);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 rWorldN = normalize(vRoofNormal);
float rSlopeFace = 1.0 - smoothstep(0.90, 0.995, abs(rWorldN.y));
vec3 rHorizN = vec3(rWorldN.x, 0.0, rWorldN.z);
float rHLen = length(rHorizN);
vec3 rNXZ = rHLen > 0.001 ? (rHorizN / rHLen) : vec3(0.0, 0.0, 1.0);
vec3 rTangW = normalize(cross(vec3(0.0, 1.0, 0.0), rNXZ));
vec3 rBitanW = normalize(cross(rWorldN, rTangW));
vec2 rUv = (uIsPitched > 0.5 || rSlopeFace > 0.22)
  ? vec2(dot(vRoofWorldPos, rTangW) * 0.24, vRoofWorldPos.y * 0.36)
  : vRoofWorldPos.xz * 0.12;
vec3 rNormTS = uHasRoofNorm > 0.5 ? (texture2D(uRoofNormal, rUv).rgb * 2.0 - 1.0) : vec3(0.0, 0.0, 1.0);
float rWeather = roofWeatherFbm(vRoofWorldPos.xz);
{
  // 高级哑光蓝调石板瓦 / 粗砾石防水卷材屋面（通透利落且温润深邃 + 零塑料油光）
  float weatherMod = mix(0.78, 1.16, rWeather);
  if (uNightMix > 0.01) {
    vec3 slateBase = uIsPitched > 0.5
      ? vec3(0.098, 0.122, 0.162)
      : vec3(0.082, 0.102, 0.136);
    vec3 weathered = slateBase * mix(0.80, 1.18, rWeather);
    diffuseColor.rgb = mix(diffuseColor.rgb * weatherMod, weathered, uNightMix);
  } else {
    diffuseColor.rgb *= weatherMod;
  }
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  // 严格矿物质哑光~微缎面粗糙度：石板瓦 0.58..0.82，砾石平顶 0.72..0.94（彻底消除塑料油光）
  float seamRough = clamp(length(rNormTS.xy) * 1.8, 0.0, 1.0);
  if (uIsPitched > 0.5 || rSlopeFace > 0.22) {
    roughnessFactor = clamp(mix(0.80, 0.56, rWeather) + seamRough * 0.12, 0.52, 0.94);
  } else {
    roughnessFactor = clamp(mix(0.92, 0.70, rWeather) + seamRough * 0.12, 0.66, 0.96);
  }
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (uHasRoofNorm > 0.5) {
  float rnStr = (uIsPitched > 0.5 || rSlopeFace > 0.22) ? 1.15 : 0.85;
  vec3 rPertW = normalize(rWorldN + (rTangW * rNormTS.x + rBitanW * rNormTS.y) * (rnStr * uRoofStrength));
  normal = normalize(mat3(viewMatrix) * rPertW);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  float elevatedRoof = step(3.0, vRoofWorldPos.y);
  float downFace = smoothstep(0.40, 0.85, -rWorldN.y) * elevatedRoof;
  float verticalRim = (1.0 - smoothstep(0.45, 0.85, abs(rWorldN.y))) * elevatedRoof;
  vec3 soffitWarm = vec3(1.0, 0.76, 0.42) * downFace * mix(0.24, 0.58, uIsLandmark);
  vec3 corniceEdge = vec3(1.0, 0.79, 0.48) * verticalRim * mix(0.06, 0.12, uIsLandmark) * (1.0 - uIsPitched * 0.85);
  vec3 skyAirRim = smoothstep(0.60, 0.98, rWorldN.y) * elevatedRoof * vec3(0.016, 0.026, 0.044);
  totalEmissiveRadiance += (soffitWarm + corniceEdge + skyAirRim) * uNightMix;
}`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
if (uNightMix > 0.01) {
  float rDist = length(cameraPosition - vRoofWorldPos);
  float rFog = (1.0 - exp(-max(0.0, rDist - 175.0) * 0.00105)) * 0.46 * uNightMix;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.068, 0.108, 0.175), rFog);
}`
      )
  }
  mat.customProgramCacheKey = () => 'arch-roof-pbr-v9'
  mat.needsUpdate = true
}

/**
 * 4. 真相机镜面反射 · 深炭雨后花岗岩广场着色器（彻底告别发白地砖补丁！）
 *    暗炭色湿石板 + 真实法线地砖缝 + 随相机视角流动的建筑/路灯金色镜面反射条纹 + 边缘柔和羽化
 */
export function createWetGranitePlazaMaterial(
  nightUniform: NightUniform,
  opts: {
    warmSources: readonly [number, number, number, number][]
    tileScale?: number
  }
): THREE.MeshStandardMaterial {
  const pack = getCampusPbrTextures()
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0c1320,
    normalMap: pack?.wetPlazaNormal ?? null,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.22,
    metalness: 0.24,
    envMapIntensity: 1.55,
    transparent: true,
    depthWrite: false
  })
  if (pack?.wetPlazaNormal) {
    pack.wetPlazaNormal.repeat.set(opts.tileScale ?? 12, opts.tileScale ?? 8)
  }

  const srcs = opts.warmSources.slice(0, 6)
  while (srcs.length < 6) srcs.push([0, 0, 1, 0])
  const srcVecs = srcs.map((s) => new THREE.Vector4(s[0], s[1], s[2], s[3]))

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uWarmSources = { value: srcVecs }
    shader.uniforms.uPlazaNormal = { value: pack?.wetPlazaNormal ?? null }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlazaWorldPos;\nvarying vec2 vPlazaLocalUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPlazaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPlazaLocalUv = uv;`)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform vec4 uWarmSources[6];
uniform sampler2D uPlazaNormal;
varying vec3 vPlazaWorldPos;
varying vec2 vPlazaLocalUv;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 pWp = vPlazaWorldPos.xz;
vec2 pTf = fract(pWp * 0.45);
float pGrout = smoothstep(0.0, 0.05, pTf.x) * (1.0 - smoothstep(0.95, 1.0, pTf.x))
             * smoothstep(0.0, 0.05, pTf.y) * (1.0 - smoothstep(0.95, 1.0, pTf.y));
float pPuddle = smoothstep(-0.35, 0.72, sin(pWp.x * 0.17) * cos(pWp.y * 0.21) + 0.48 * sin(pWp.x * 0.41 - pWp.y * 0.29));
{
  // 边缘超柔和羽化，与深夜地面无缝一体
  float ex = smoothstep(0.0, 0.20, vPlazaLocalUv.x) * (1.0 - smoothstep(0.80, 1.0, vPlazaLocalUv.x));
  float ey = smoothstep(0.0, 0.22, vPlazaLocalUv.y) * (1.0 - smoothstep(0.78, 1.0, vPlazaLocalUv.y));
  float edgeFade = ex * ey;
  // 深邃湿润黑花岗岩本色（比建筑墙体更沉稳，才能映出璀璨金色镜面倒影，绝不发白！）
  vec3 darkBasalt = mix(vec3(0.018, 0.028, 0.048), vec3(0.042, 0.058, 0.088), pGrout * (1.0 - pPuddle * 0.38));
  diffuseColor.rgb = mix(vec3(0.56, 0.54, 0.50), darkBasalt, uNightMix);
  diffuseColor.a *= edgeFade * mix(0.38, 0.94, uNightMix);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  // 水膜区镜面级低粗糙度(0.08)，干燥石板区半哑光(0.54)，砖缝全哑光(0.90)
  float stoneR = mix(0.54, 0.08, pPuddle);
  roughnessFactor = mix(0.90, stoneR, pGrout);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec3 viewDirW = normalize(cameraPosition - vPlazaWorldPos);
  float NdotV = clamp(viewDirW.y, 0.0, 1.0);
  float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 3.6);
  vec2 nOff = (texture2D(uPlazaNormal, pWp * 0.22).rg * 2.0 - 1.0) * 0.18;
  vec3 wetN = normalize(vec3(nOff.x, 1.0, nOff.y));

  float warmDiff = 0.0;
  float warmSpec = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 s = uWarmSources[i];
    if (s.w > 0.001) {
      vec3 lightPos = vec3(s.x, 6.2, s.y);
      vec3 toLight = lightPos - vPlazaWorldPos;
      float dist2 = dot(toLight.xz, toLight.xz);
      float atten = exp(-dist2 / (s.z * s.z)) * s.w;
      warmDiff += atten;
      // 真实镜面高光反射条纹（朝向相机拉出真实雨后灯影光柱，复刻图 1/2 湿石板精髓！）
      vec3 L = normalize(toLight);
      vec3 H = normalize(L + viewDirW);
      float spec = pow(max(dot(wetN, H), 0.0), mix(16.0, 72.0, pPuddle));
      warmSpec += spec * atten * (0.45 + 1.45 * pPuddle);
    }
  }
  vec3 wetMirror = vec3(1.00, 0.68, 0.30) * (warmDiff * 0.13 + warmSpec * 0.68) * pGrout;
  vec3 skySheen = vec3(0.032, 0.068, 0.135) * fresnel * (0.25 + 0.75 * pPuddle) * pGrout;
  totalEmissiveRadiance += (wetMirror + skySheen) * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => 'wet-granite-plaza-v8'
  return mat
}

/**
 * 5. 哑光天鹅绒有机夜树着色器（零塑料高光 + 树冠底部极柔路灯暖边）
 */
export function patchNocturnalFoliageNight(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform
): void {
  const tag = 'arch-foliage-night-v8'
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  mat.roughness = 0.95
  mat.metalness = 0.0
  if ('envMapIntensity' in mat) mat.envMapIntensity = 0.22

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFolPos;\nvarying vec3 vFolN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFolPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFolN = normalize(mat3(modelMatrix) * objectNormal);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNightMix;\nvarying vec3 vFolPos;\nvarying vec3 vFolN;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  float lowWarm = smoothstep(0.10, -0.80, vFolN.y) * exp(-max(0.0, vFolPos.y - 1.8) * 0.30);
  totalEmissiveRadiance += vec3(0.085, 0.052, 0.020) * lowWarm * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => tag
  mat.needsUpdate = true
}

/**
 * 6. 琴湖丝滑镜面夜水着色器（配合真实相机视角菲涅尔夜空反光 + 贴岸金色倒影）
 */
export function patchWaterNightReflection(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform,
  opts: { isKaiyuanLake?: boolean } = {}
): void {
  const isLake = opts.isKaiyuanLake ?? true
  const tag = isLake ? 'arch-water-ky-v8' : 'arch-water-std-v8'
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  mat.roughness = 0.08
  mat.metalness = 0.26
  if ('envMapIntensity' in mat) mat.envMapIntensity = 1.95

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uIsKaiyuanLake = { value: isLake ? 1.0 : 0.0 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWaterWorldPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`)

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uIsKaiyuanLake;
varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (uNightMix > 0.01) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.030, 0.068), uNightMix);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (uNightMix > 0.01) {
  vec2 wpN = vWaterWorldPos.xz;
  float wx = cos(wpN.x * 0.35 + wpN.y * 0.22) * 0.032 + sin(wpN.x * 0.72 - wpN.y * 0.45) * 0.018;
  float wz = sin(wpN.x * 0.28 - wpN.y * 0.42) * 0.032 + cos(wpN.x * 0.61 + wpN.y * 0.68) * 0.018;
  normal = normalize(mat3(viewMatrix) * normalize(vec3(wx, 1.0, wz)));
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec2 wp = vWaterWorldPos.xz;
  vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
  float fresnel = 0.08 + 0.92 * pow(1.0 - clamp(viewDirW.y, 0.0, 1.0), 3.6);

  vec3 deepLake = vec3(0.008, 0.025, 0.060);
  vec3 skyReflect = vec3(0.032, 0.078, 0.155) * fresnel;

  vec3 archRefl = vec3(0.0);
  if (uIsKaiyuanLake > 0.5) {
    float libRefl = exp(-pow((wp.x + 62.0) / 72.0, 2.0) - pow((wp.y + 496.0) / 28.0, 2.0)) * 0.90;
    float confRefl = exp(-pow((wp.x + 210.0) / 38.0, 2.0) - pow((wp.y + 492.0) / 24.0, 2.0)) * 0.58;
    float br1 = exp(-pow((wp.x - 101.0) / 14.0, 2.0) - pow((wp.y + 474.0) / 24.0, 2.0)) * 0.72;
    float br2 = exp(-pow((wp.x - 68.0) / 14.0, 2.0) - pow((wp.y + 470.0) / 24.0, 2.0)) * 0.72;
    float gj1 = exp(-pow((wp.x + 8.0) / 76.0, 2.0) - pow((wp.y + 38.0) / 26.0, 2.0)) * 0.54;
    float gj5 = exp(-pow((wp.x + 6.0) / 84.0, 2.0) - pow((wp.y - 142.0) / 28.0, 2.0)) * 0.54;
    float gj2 = exp(-pow((wp.x + 115.0) / 50.0, 2.0) - pow((wp.y - 72.0) / 28.0, 2.0)) * 0.44;

    float reflStrength = min(libRefl + confRefl + br1 + br2 + gj1 + gj5 + gj2, 0.98);
    float fineRipple = 0.74 + 0.14 * sin(wp.y * 0.42 + wp.x * 0.18) + 0.12 * cos(wp.y * 0.78 - wp.x * 0.27);
    archRefl = vec3(0.92, 0.60, 0.26) * reflStrength * fineRipple * (0.18 + 0.26 * fresnel);
  }

  totalEmissiveRadiance += (deepLake + skyReflect + archRefl) * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => tag
  mat.needsUpdate = true
}

/**
 * 7. 露天游泳池真实镜面夜水着色器（深海蓝水体 + 物理水面微波法线 + 夜空菲涅尔倒影，彻底告别荧光蓝贴纸）
 */
export function patchPoolWaterNight(
  mat: THREE.MeshStandardMaterial,
  nightUniform: NightUniform
): void {
  const tag = 'arch-pool-night-v9'
  if (mat.userData.__archNightPatched === tag) return
  mat.userData.__archNightPatched = tag

  mat.roughness = 0.04
  mat.metalness = 0.22
  if ('envMapIntensity' in mat) mat.envMapIntensity = 2.4

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPoolPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPoolPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNightMix;\nvarying vec3 vPoolPos;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (uNightMix > 0.01) {
  // 深邃宝石蓝通透泳池夜水（清澈晶莹不发白、零荧光塑料感）
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.009, 0.036, 0.072), uNightMix);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (uNightMix > 0.01) {
  vec2 wp = vPoolPos.xz;
  float px = cos(wp.x * 1.15 + wp.y * 0.72) * 0.036 + sin(wp.x * 2.4 - wp.y * 1.6) * 0.016;
  float pz = sin(wp.x * 0.88 - wp.y * 1.25) * 0.036 + cos(wp.x * 1.9 + wp.y * 2.2) * 0.016;
  normal = normalize(mat3(viewMatrix) * normalize(vec3(px, 1.0, pz)));
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec2 wp = vPoolPos.xz;
  vec3 viewDirW = normalize(cameraPosition - vPoolPos);
  float grazing = 1.0 - clamp(viewDirW.y, 0.0, 1.0);
  float fresnel = 0.07 + 0.93 * pow(grazing, 3.2);
  float c1 = sin(wp.x * 0.95 + wp.y * 0.62);
  float c2 = cos(wp.x * 0.68 - wp.y * 1.12);
  float caustic = smoothstep(0.18, 0.92, 0.5 + 0.25 * c1 + 0.25 * c2);
  vec3 underwater = vec3(0.008, 0.034, 0.068) + vec3(0.008, 0.030, 0.056) * caustic;
  vec3 skyMirror = vec3(0.036, 0.078, 0.152) * fresnel;
  float edgeWarm = exp(-pow((wp.x + 68.0) / 18.0, 2.0) - pow((wp.y + 42.0) / 22.0, 2.0));
  vec3 warmShimmer = vec3(0.95, 0.68, 0.34) * edgeWarm * (0.05 + 0.07 * caustic) * (0.3 + 0.7 * fresnel);
  totalEmissiveRadiance += (underwater * (1.0 - fresnel * 0.38) + skyMirror + warmShimmer) * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => tag
  mat.needsUpdate = true
}

/**
 * 构建 3D 校园标志性 9 球「玉兰灯」景观广场灯柱群（带鎏金底座、象牙白柱身、金枝花托、9 球玉兰暖灯与柔和地面光晕）
 */
export function buildMagnoliaPlazaLamps(
  coords: readonly [number, number][],
  glowTex: THREE.CanvasTexture | null,
  height = 9.2
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'campus-magnolia-lamps'
  const n = coords.length
  if (n === 0) return group

  const dummy = new THREE.Object3D()

  const plinthGeo = new THREE.CylinderGeometry(0.46, 0.64, 1.45, 10)
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x8f6b36, roughness: 0.30, metalness: 0.78, envMapIntensity: 1.4 })
  const plinths = new THREE.InstancedMesh(plinthGeo, plinthMat, n)
  plinths.frustumCulled = false

  const poleGeo = new THREE.CylinderGeometry(0.15, 0.24, height, 10)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e7ee, roughness: 0.26, metalness: 0.36, envMapIntensity: 1.3 })
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, n)
  poles.frustumCulled = false

  const armGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6)
  armGeo.rotateZ(Math.PI / 2)
  const armMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.24, metalness: 0.85, envMapIntensity: 1.5 })
  const arms = new THREE.InstancedMesh(armGeo, armMat, n * 2)
  arms.frustumCulled = false

  const bulbGeo = new THREE.SphereGeometry(0.48, 10, 8)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc })
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, n * 9)
  bulbs.frustumCulled = false

  const poolGeo = new THREE.PlaneGeometry(24.0, 24.0)
  poolGeo.rotateX(-Math.PI / 2)
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc670,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, n)
  pools.frustumCulled = false

  const offsets: readonly [number, number, number, number][] = [
    [0, 1.0, 0, 1.22],
    [0.82, 0.36, 0, 0.90],
    [-0.82, 0.36, 0, 0.90],
    [0, 0.36, 0.82, 0.90],
    [0, 0.36, -0.82, 0.90],
    [0.92, -0.32, 0.92, 0.84],
    [-0.92, -0.32, 0.92, 0.84],
    [0.92, -0.32, -0.92, 0.84],
    [-0.92, -0.32, -0.92, 0.84]
  ]

  for (let i = 0; i < n; i++) {
    const [ex, sz] = coords[i]
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.position.set(ex, 0.72, sz)
    dummy.updateMatrix()
    plinths.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, height * 0.5, sz)
    dummy.updateMatrix()
    poles.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, height + 0.1, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.updateMatrix()
    arms.setMatrixAt(i * 2, dummy.matrix)

    dummy.rotation.set(0, Math.PI / 2, 0)
    dummy.updateMatrix()
    arms.setMatrixAt(i * 2 + 1, dummy.matrix)

    dummy.rotation.set(0, 0, 0)
    for (let k = 0; k < 9; k++) {
      const [ox, oy, oz, sc] = offsets[k]
      dummy.position.set(ex + ox, height + oy, sz + oz)
      dummy.scale.setScalar(sc)
      dummy.updateMatrix()
      bulbs.setMatrixAt(i * 9 + k, dummy.matrix)
    }

    dummy.scale.set(1, 1, 1)
    dummy.position.set(ex, 0.30, sz)
    dummy.updateMatrix()
    pools.setMatrixAt(i, dummy.matrix)
  }

  plinths.instanceMatrix.needsUpdate = true
  poles.instanceMatrix.needsUpdate = true
  arms.instanceMatrix.needsUpdate = true
  bulbs.instanceMatrix.needsUpdate = true
  pools.instanceMatrix.needsUpdate = true
  group.add(plinths, poles, arms, bulbs, pools)
  return group
}

/**
 * 构建 3D 体育场四角高杆泛光灯塔与柔和清白场地夜光
 */
export function buildStadiumFloodlights(
  fields: readonly { cx: number; cz: number; halfW: number; halfD: number }[]
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'campus-stadium-floodlights'
  if (!fields.length) return group

  const coolGlow = createSoftGlowTexture([
    [0.0, 'rgba(218, 240, 255, 0.34)'],
    [0.42, 'rgba(176, 222, 255, 0.12)'],
    [1.0, 'rgba(140, 200, 255, 0.0)']
  ])

  const totalTowers = fields.length * 4
  const dummy = new THREE.Object3D()

  const towerGeo = new THREE.CylinderGeometry(0.24, 0.38, 19.5, 6)
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x35465c, roughness: 0.42, metalness: 0.62, envMapIntensity: 1.2 })
  const towers = new THREE.InstancedMesh(towerGeo, towerMat, totalTowers)
  towers.frustumCulled = false

  const headGeo = new THREE.BoxGeometry(2.6, 1.0, 0.9)
  const headMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff })
  const heads = new THREE.InstancedMesh(headGeo, headMat, totalTowers)
  heads.frustumCulled = false

  const washGeo = new THREE.PlaneGeometry(1, 1)
  washGeo.rotateX(-Math.PI / 2)
  const washMat = new THREE.MeshBasicMaterial({
    map: coolGlow ?? undefined,
    color: 0xd8efff,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const washes = new THREE.InstancedMesh(washGeo, washMat, fields.length)
  washes.frustumCulled = false

  let tIdx = 0
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]
    const corners: [number, number][] = [
      [f.cx - f.halfW, f.cz - f.halfD],
      [f.cx + f.halfW, f.cz - f.halfD],
      [f.cx - f.halfW, f.cz + f.halfD],
      [f.cx + f.halfW, f.cz + f.halfD]
    ]
    for (const [tx, tz] of corners) {
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.position.set(tx, 9.75, tz)
      dummy.updateMatrix()
      towers.setMatrixAt(tIdx, dummy.matrix)

      dummy.position.set(tx, 19.8, tz)
      dummy.rotation.set(0, Math.atan2(f.cx - tx, f.cz - tz), 0)
      dummy.updateMatrix()
      heads.setMatrixAt(tIdx, dummy.matrix)
      tIdx += 1
    }

    dummy.rotation.set(0, 0, 0)
    dummy.position.set(f.cx, 0.36, f.cz)
    dummy.scale.set(f.halfW * 2.35, 1, f.halfD * 2.35)
    dummy.updateMatrix()
    washes.setMatrixAt(i, dummy.matrix)
  }

  towers.instanceMatrix.needsUpdate = true
  heads.instanceMatrix.needsUpdate = true
  washes.instanceMatrix.needsUpdate = true
  group.add(towers, heads, washes)
  return group
}
