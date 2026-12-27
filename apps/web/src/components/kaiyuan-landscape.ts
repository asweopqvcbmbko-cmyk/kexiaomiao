import * as THREE from 'three'
import { getCampusPbrTextures } from './campus-pbr-textures'

type Point = [number, number, number]

/** V12 路灯每个灯头有五个面，取最低面的中心，和原始灯罩位置保持一致。 */
export function lampCenters(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Point[] {
  const points: Point[] = []
  for (let i = 0; i + 19 < position.count; i += 20) {
    const x = (position.getX(i) + position.getX(i+2)) * .5
    const y = position.getY(i)
    const z = (position.getZ(i) + position.getZ(i+2)) * .5
    points.push([x, y, z])
  }
  return points
}

// 两次实例绘制覆盖整条路网。近处灯芯有过渡，远处可辨灯点，无需数百个点光源。
export function addPathLighting(group: THREE.Group, points: Point[], size = 1) {
  if (!points.length) return
  const transform = new THREE.Matrix4()
  for (const halo of [false, true]) {
    const material = new THREE.ShaderMaterial({
      name: halo ? 'kaiyuan-lamp-halo' : 'kaiyuan-light-pool',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uSize: { value: size } },
      defines: halo ? { HALO: 1 } : {},
      vertexShader: `
        varying vec2 vPoint;
        uniform float uSize;
        void main() {
          vPoint = position.xy * 2.0;
          vec4 center = modelViewMatrix * instanceMatrix[3];
          #ifdef HALO
            // 近处灯晕按米缩放，远处维持可见的小光点。
            center.xy += vPoint * (2.8 * uSize + max(-center.z, 0.) * .0035);
            center.z += .32;
            gl_Position = projectionMatrix * center;
          #else
            gl_Position = projectionMatrix * modelViewMatrix *
              (instanceMatrix[3] + vec4(vPoint.x*12.0*uSize,0.,vPoint.y*12.0*uSize,0.));
          #endif
        }`,
      fragmentShader: `
        varying vec2 vPoint;
        void main() {
          float r = dot(vPoint, vPoint);
          #ifdef HALO
            vec3 energy = vec3(1.,.74,.39) * (.34 * exp(-5.5*r) + .93 * exp(-88.*r));
          #else
            vec3 energy = vec3(1.,.68,.34) * (.22 * exp(-4.6*r) + .125 * exp(-13.*r));
          #endif
          gl_FragColor = vec4(energy, 1. - smoothstep(.68,1.,r));
        }`
    })
    const batch = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, points.length)
    points.forEach(([x,y,z], i) => batch.setMatrixAt(i, transform.makeTranslation(x, halo ? y : .24, z)))
    batch.layers.set(1)
    batch.frustumCulled = false
    batch.renderOrder = halo ? 5 : 2
    group.add(batch)
  }
}

/**
 * 体积化透明镂空植物叶卡树冠（22 片空间交错树叶簇 + 球面外向法线 + 烘焙内部 AO）
 * 彻底根除低模 20 面体塑料西兰花球！叶片外缘真实镂空透出建筑灯光与夜空。
 */
function buildVolumetricLeafCardCrown(
  cards: ReadonlyArray<{ x: number; y: number; z: number; size: number; yaw: number; tilt: number }>,
  centerY: number,
  maxRadius: number
): THREE.BufferGeometry {
  const pos: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const color: number[] = []

  const quadCorners: readonly [number, number, number, number][] = [
    [-0.5, -0.5, 0, 0],
    [0.5, -0.5, 1, 0],
    [0.5, 0.5, 1, 1],
    [-0.5, -0.5, 0, 0],
    [0.5, 0.5, 1, 1],
    [-0.5, 0.5, 0, 1]
  ]
  const euler = new THREE.Euler()
  const quat = new THREE.Quaternion()
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()

  for (let c = 0; c < cards.length; c++) {
    const card = cards[c]
    euler.set(card.tilt, card.yaw, ((c * 37) % 10) * 0.12 - 0.5, 'YXZ')
    quat.setFromEuler(euler)

    for (let k = 0; k < 6; k++) {
      const [qx, qy, u, vt] = quadCorners[k]
      v.set(qx * card.size, qy * card.size, 0).applyQuaternion(quat)
      v.x += card.x
      v.y += card.y
      v.z += card.z
      pos.push(v.x, v.y, v.z)
      uv.push(u, vt)

      // 关键视觉秘技：用树冠整体球面外向法线替代平面法线，彻底消除叶卡交叉折痕！
      n.set(v.x, (v.y - centerY) * 1.15, v.z).normalize()
      normal.push(n.x, n.y, n.z)

      const radial = Math.min(1.0, Math.hypot(v.x, (v.y - centerY) * 0.9, v.z) / maxRadius)
      const topBias = THREE.MathUtils.clamp((v.y - (centerY - maxRadius)) / (maxRadius * 2.0), 0.0, 1.0)
      const ao = 0.34 + 0.44 * radial + 0.28 * topBias
      const varTint = 0.92 + 0.16 * Math.sin(c * 2.7 + k * 0.4)
      color.push(ao * varTint, ao * varTint, ao * varTint * 0.92)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  return geo
}

/** 复用 GLB 的树干、位置和缩放，替换阔叶乔木为 12 片轻量化体积透明镂空叶卡树冠（减半 alphaTest 过度绘制且更蓬松通透）。 */
export function createTreeCrown() {
  const cards: Array<{ x: number; y: number; z: number; size: number; yaw: number; tilt: number }> = []
  // 中央 3 片立交枝叶核心
  for (let i = 0; i < 3; i++) {
    cards.push({ x: 0, y: 5.35, z: 0, size: 5.0, yaw: (i * Math.PI) / 3, tilt: 0.16 })
  }
  // 中层 6 片黄金角舒展叶簇
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996
    const r = 1.12 + (i % 2) * 0.42
    cards.push({
      x: Math.cos(a) * r,
      y: 4.82 + Math.sin(i * 3.1) * 0.55,
      z: Math.sin(a) * r,
      size: 4.25 + (i % 2) * 0.45,
      yaw: a + 0.6,
      tilt: i % 2 === 0 ? 0.50 : -0.44
    })
  }
  // 顶冠 3 片宽幅斜铺蓬松叶蓬（俯视丰满零纸片感）
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.5
    const r = i === 0 ? 0.15 : 0.78
    cards.push({
      x: Math.cos(a) * r,
      y: 6.32 + (i === 0 ? 0.42 : 0.08),
      z: Math.sin(a) * r,
      size: 4.15,
      yaw: a,
      tilt: 1.12 + i * 0.08
    })
  }
  return buildVolumetricLeafCardCrown(cards, 5.4, 3.2)
}

/** 体积化雪松/松柏针叶树冠（10 片逐层收窄交错针叶枝卡，低绘制负载 + 饱满轮廓） */
export function createPineCrown() {
  const cards: Array<{ x: number; y: number; z: number; size: number; yaw: number; tilt: number }> = []
  const tiers = [
    { y: 2.35, r: 0.80, count: 3, size: 3.15 },
    { y: 3.65, r: 0.58, count: 3, size: 2.75 },
    { y: 4.90, r: 0.34, count: 2, size: 2.25 },
    { y: 5.95, r: 0.08, count: 2, size: 1.70 }
  ]
  let idx = 0
  for (const t of tiers) {
    for (let i = 0; i < t.count; i++) {
      const a = (i / t.count) * Math.PI * 2 + idx * 0.7
      cards.push({
        x: Math.cos(a) * t.r,
        y: t.y,
        z: Math.sin(a) * t.r,
        size: t.size,
        yaw: a + 0.4,
        tilt: 0.62 + (idx % 2) * 0.35
      })
      idx++
    }
  }
  return buildVolumetricLeafCardCrown(cards, 3.8, 2.4)
}

/** 绑定植物叶卡透明镂空材质（仅用于 createTreeCrown / createPineCrown 体积叶卡） */
export function applyLeafCardMaterial(mat: THREE.MeshStandardMaterial): void {
  const pack = getCampusPbrTextures()
  if (pack?.botanicalLeafCard) {
    mat.map = pack.botanicalLeafCard
    mat.alphaTest = 0.34
    mat.side = THREE.DoubleSide
    mat.needsUpdate = true
  }
}

/** 自然暗橄榄夜树与草木着色器（彻底去除荧光青绿塑料味 + 叠加深夜大气透视薄雾） */
export function shadeCanopy(mat: THREE.MeshStandardMaterial, night: { value: number }) {
  mat.roughness = .96
  mat.metalness = 0
  if ('envMapIntensity' in mat) mat.envMapIntensity = 0.12
  mat.customProgramCacheKey = () => 'kaiyuan-canopy-v3-matte'
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNight = night
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFoliage;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 treePoint = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          treePoint = instanceMatrix * treePoint;
        #endif
        vFoliage = (modelMatrix * treePoint).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight;
        varying vec3 vFoliage;
        float leafHash(vec3 p) {
          p = fract(floor(p) * vec3(.1031,.1030,.0973));
          p += dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fine = 1.0 - smoothstep(.15,.8,length(fwidth(vFoliage)));
        float leaf = mix(.5, leafHash(vFoliage * 2.8), fine);
        float shade = .68 + .48*leaf + .18*(leafHash(vFoliage * 1.1)-.5)*fine;
        // 通透月光松绿叶色（自然清透不黑沉，同时彻底绝缘薄荷荧光塑料味）
        vec3 leafTint = mix(vec3(.92, .98, .86), vec3(.78, .86, .74), uNight);
        diffuseColor.rgb *= shade * leafTint;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 n = transformDirectionByInverseViewMatrix(normal, viewMatrix);
        float upward = .5 + .5 * n.y;
        float rim = 1. - abs(dot(normal, normalize(vViewPosition)));
        // 通透清冷月光顶冠微辉 + 树冠底端受路灯暖照
        vec3 moon = vec3(.020,.034,.054) * (upward*upward + rim*.55);
        vec3 warm = vec3(.044,.028,.010) * (1.-upward) * smoothstep(1.,4.,vFoliage.y);
        totalEmissiveRadiance += (moon + warm) * uNight * shade;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uNight > 0.01) {
          float tDist = length(cameraPosition - vFoliage);
          float tFog = (1.0 - exp(-max(0.0, tDist - 175.0) * 0.00105)) * 0.46 * uNight;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.068, 0.108, 0.175), tFog);
        }`)
  }
}


// GLB 的同类树木共用全校范围的 InstancedMesh。近景仅提交视锥内的实例，
// 保留完整矩阵供静态阴影烘焙，且不改动 GLB 缓存中的模板。
export function campusTreeVisibility(group: THREE.Group) {
  group.updateWorldMatrix(true, true)
  const frustum = new THREE.Frustum()
  const reflected = new THREE.Sphere()
  const transform = new THREE.Matrix4()
  const batches: Array<(all: boolean) => void> = []
  group.traverse(mesh => {
    if (!(mesh instanceof THREE.InstancedMesh) || mesh.instanceColor || mesh.count < 32) return
    const source = mesh.instanceMatrix.array.slice()
    mesh.geometry.computeBoundingSphere()
    const spheres: THREE.Sphere[] = []
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, transform)
      transform.premultiply(mesh.matrixWorld)
      spheres.push(mesh.geometry.boundingSphere.clone().applyMatrix4(transform))
    }
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    batches.push(all => {
      const dst = mesh.instanceMatrix.array
      let count = 0
      for (let i = 0; i < spheres.length; i++) {
        if (!all && !frustum.intersectsSphere(spheres[i])) {
          // 主镜头外的树梢仍可能出现在水中。
          reflected.copy(spheres[i])
          reflected.center.y = .30 - reflected.center.y
          if (!frustum.intersectsSphere(reflected)) continue
        }
        for (let j = 0; j < 16; j++) dst[count*16+j] = source[i*16+j]
        count++
      }
      mesh.count = count
      mesh.instanceMatrix.clearUpdateRanges()
      if (count) {
        mesh.instanceMatrix.addUpdateRange(0, count*16)
        mesh.instanceMatrix.needsUpdate = true
      }
    })
  })
  const previous = new THREE.Matrix4()
  let full = true
  return (clip: THREE.Matrix4, all: boolean) => {
    if (all ? full : !full && previous.equals(clip)) return
    full = all
    previous.copy(clip)
    frustum.setFromProjectionMatrix(clip)
    batches.forEach(update => update(all))
  }
}
