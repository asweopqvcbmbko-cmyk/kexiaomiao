import * as THREE from 'three'

// 模型的湖面在 0.14 m，广场在 0.16 m。共用一次镜像绘制，误差在 1 cm 以内。
const SURFACE_Y = 0.15
const REFLECT_Y = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * SURFACE_Y, 0)
const FLIP_X = new THREE.Matrix4().makeScale(-1, 1, 1)
const eye = new THREE.Vector4()
const back = new THREE.Vector3()
const right = new THREE.Vector3()
const up = new THREE.Vector3()
const basis = new THREE.Matrix4()

/** 从地图合成矩阵还原米制视点，保留 MapLibre 的偏心投影和深度范围。 */
export function syncCampusCamera(camera: THREE.Camera, clip: THREE.Matrix4): boolean {
  const inverse = camera.projectionMatrixInverse.copy(clip).invert()
  eye.set(0, 0, 1, 0).applyMatrix4(inverse)
  if (!Number.isFinite(eye.w) || Math.abs(eye.w) < 1e-12) return false
  camera.position.set(eye.x, eye.y, eye.z).divideScalar(eye.w)
  const e = clip.elements
  back.set(-e[3], -e[7], -e[11]).normalize()
  right.set(e[0], e[4], e[8])
  right.addScaledVector(back, -right.dot(back)).normalize()
  up.crossVectors(back, right)
  camera.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back))
  camera.updateMatrixWorld(true)
  camera.projectionMatrix.multiplyMatrices(clip, camera.matrixWorld)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  return true
}

const plane = new THREE.Vector4()
const inverseTranspose = new THREE.Matrix4()

/** 横向翻转保持正面绕序。用斜近平面裁掉地面以下的几何，避免再编译一套裁剪材质。 */
export function reflectedClip(clip: THREE.Matrix4, out: THREE.Matrix4): THREE.Matrix4 {
  out.multiplyMatrices(FLIP_X, clip).multiply(REFLECT_Y)
  plane.set(0, 1, 0, -0.20).applyMatrix4(inverseTranspose.copy(out).invert().transpose())
  const denominator = Math.abs(plane.x) + Math.abs(plane.y) + plane.z + plane.w
  if (denominator > 1e-9) {
    const e = out.elements
    const k = 2 / denominator
    e[2] = -e[3]
    e[6] = k - e[7]
    e[10] = -e[11]
    e[14] = -0.20 * k - e[15]
  }
  return out
}

const vertexShader = `
varying vec3 vPositionM;
varying vec2 vTile;
varying vec2 vUv;
varying vec4 vClip;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPositionM = world.xyz;
  vTile = position.xy;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
  vClip = gl_Position;
}`

const fragmentShader = `
uniform sampler2D uReflected;
uniform float uStrength;
uniform float uNight;
uniform float uEdgeFeather;
uniform float uSheenBoost;
varying vec3 vPositionM;
varying vec2 vTile;
varying vec2 vUv;
varying vec4 vClip;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
             mix(hash(i + vec2(0,1)), hash(i + 1.0), f.x), f.y);
}

// 反射贴图使用线性颜色，空白处按覆盖率透出天空，最后统一进行色调映射。
vec3 reflection(vec2 uv, vec2 offset, float lod, vec3 sky) {
  if (uStrength <= 0.0) return sky;
  vec2 q = uv + offset;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.024), min(q, 1.0-q));
  vec4 r = textureLod(uReflected, q, lod);
  return max(vec3(0.0), sky + (r.rgb - sky * r.a) * (edge.x * edge.y * uStrength));
}
void main() {
  vec3 V = normalize(cameraPosition - vPositionM);
  float grazing = 1.0 - clamp(V.y, 0.0, 1.0);
  vec2 uv = 0.5 + vec2(-0.5, 0.5) * vClip.xy / vClip.w;
  vec2 p = vPositionM.xz;
  float footprint = length(fwidth(p));
  float fine = 1.0 - smoothstep(0.18, 1.6, footprint);
  vec3 sky = mix(vec3(.32,.49,.69), vec3(.028,.055,.108), uNight) * (0.76 + grazing);
  vec3 color;
  #ifdef LAKE
    // 米制风纹随地表固定，缩小时逐渐滤除细波，避免镜头移动时出现闪烁。
    float swell = noise(p * vec2(.21,.63));
    float ripple = noise(p * vec2(.73,2.9) + swell) - .5;
    float chop = noise(p * vec2(1.7,6.2)) - .5;
    float wave = .53 * (swell - .5) + (ripple + .42 * chop) * fine;
    vec2 slope = vec2(ripple * .42 + (swell - .5) * .37, wave);
    vec3 R = reflection(uv, slope * vec2(.011,.026), 1.0 + .8 * abs(wave), sky);
    vec3 deep = mix(vec3(.008,.105,.125), vec3(.008,.024,.050), uNight);
    vec3 body = deep * (.78 + .38 * noise(.058*p) + .22 * wave);
    float fresnel = .24 + .68 * pow(grazing, 1.9);
    color = body + R * fresnel * (1.0 + wave * .36);
    vec3 normal = normalize(vec3(slope.x*.25,1.0,slope.y*.22));
    float glitter = pow(max(0.0,dot(reflect(-V,normal),normalize(vec3(-.48,.68,.54)))), 150.0);
    color += vec3(1.0,.93,.78) * glitter * mix(.65,.22,uNight);
  #else
    vec2 tile = vTile / vec2(2.4, 1.2);
    vec2 fw = max(fwidth(tile), vec2(.001));
    vec2 edge = .5 - abs(fract(tile) - .5);
    vec2 joints = 1.0 - smoothstep(vec2(0.0), fw * .82 + .012, edge);
    float seam = max(joints.x,joints.y) * (1.0-smoothstep(.1,.7,max(fw.x,fw.y)));
    float slab = (hash(floor(tile)) - .5) * fine;
    float grain = (noise(vTile * 4.6) - .5) * fine;
    float moisture = smoothstep(.24,.82,noise(.19*vTile) * .64 + noise(.47*vTile) * .36);
    vec2 distort = vec2(slab*.3+grain,grain+slab*.4+noise(.8*vTile)-.5);
    vec3 R = reflection(uv, distort*vec2(.0018,.004), 2.25 - 1.30 * moisture + .26 * grain, sky);
    // 通透雨后湿青花岗岩底色（既保持镜面反差又不发黑发闷，清晰映出建筑液金倒影与暮蓝天光）
    vec3 stone = mix(vec3(.33,.32,.30), vec3(.024,.032,.048), uNight);
    stone *= 1.08 + .24*slab + .32*grain - .32*moisture;
    float sheen = (.105 + .295*moisture + .40*grazing*grazing) * mix(.55,1.0,uNight) * uSheenBoost;
    color = (stone + R * sheen) * (1.0 - .28 * seam);
  #endif
  if (uNight > 0.01) {
    float rDist = length(cameraPosition - vPositionM);
    float rFog = (1.0 - exp(-max(0.0, rDist - 175.0) * 0.00105)) * 0.44 * uNight;
    color = mix(color, vec3(0.012, 0.024, 0.048), rFog);
  }
  float alpha = 1.0;
  if (uEdgeFeather > 0.5) {
    vec2 ef = min(vUv, 1.0 - vUv);
    alpha = smoothstep(0.0, 0.16, ef.x) * smoothstep(0.0, 0.16, ef.y);
  }
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** 一个地图实例只持有一张近景反射纹理。第 1 层只在主相机可见，防止读写同一纹理。 */
export class KaiyuanReflections {
  private readonly mirror = new THREE.Camera()
  private readonly mirrorClip = new THREE.Matrix4()
  private readonly previous = new THREE.Matrix4()
  private readonly frustum = new THREE.Frustum()
  private readonly bounds: THREE.Box3[] = []
  private readonly strength = { value: 0 }
  private readonly sampler = { value: null as THREE.Texture | null }
  private target: THREE.WebGLRenderTarget | null = null
  private dirty = true
  private enabled = false
  private lastRenderMs = 0

  surface(kind: 'lake' | 'granite', night: { value: number }, opts?: { feather?: boolean; sheenBoost?: number }) {
    const feather = Boolean(opts?.feather)
    const sheenBoost = opts?.sheenBoost ?? 1.0
    return new THREE.ShaderMaterial({
      name: 'kaiyuan-' + kind + (feather ? '-feather' : ''),
      defines: kind === 'lake' ? { LAKE: 1 } : {},
      uniforms: {
        uReflected: this.sampler,
        uStrength: this.strength,
        uNight: night,
        uEdgeFeather: { value: feather ? 1.0 : 0.0 },
        uSheenBoost: { value: sheenBoost }
      },
      side: THREE.DoubleSide,
      transparent: feather,
      depthWrite: !feather,
      vertexShader,
      fragmentShader
    })
  }

  register(mesh: THREE.Mesh) {
    mesh.layers.set(1)
    mesh.updateWorldMatrix(true, false)
    // 湖泊是同一批网格，按三角形范围判定，避免在宿舍等无水区域重绘全校。
    const geo = mesh.geometry
    const vertices = geo.getAttribute('position')
    const index = geo.getIndex()
    const point = new THREE.Vector3()
    const count = index?.count ?? vertices.count
    for (let i = 0; i < count; i += 3) {
      const box = new THREE.Box3()
      for (let j = i; j < i + 3; j++) {
        point.fromBufferAttribute(vertices, index ? index.getX(j) : j)
        box.expandByPoint(point.applyMatrix4(mesh.matrixWorld))
      }
      this.bounds.push(box)
    }
  }

  invalidate() { this.dirty = true }

  /** 首帧楼宇绘制完毕并异步预编译反射着色器后，再启用平面镜面反射，杜绝开图首帧卡顿 */
  enable() {
    this.enabled = true
    this.dirty = true
  }

  /** 在后台 GPU 线程并行预编译仅 Layer 0 核心楼宇的反射目标着色器，零主线程卡顿 */
  async warmCompileAsync(renderer: THREE.WebGLRenderer, layer0Targets: THREE.Object3D[], scene: THREE.Scene) {
    if (!layer0Targets.length || typeof renderer.compileAsync !== 'function') {
      this.enable()
      return
    }
    if (!this.target) {
      const gl = renderer.getContext()
      const maxBuf = Math.max(gl.drawingBufferWidth || 800, gl.drawingBufferHeight || 600)
      const targetCap = maxBuf <= 1100 ? 360 : 580
      const scale = Math.min(0.58, targetCap / maxBuf)
      const w = Math.max(64, Math.round((gl.drawingBufferWidth || 800) * scale))
      const h = Math.max(64, Math.round((gl.drawingBufferHeight || 600) * scale))
      this.target = new THREE.WebGLRenderTarget(w, h, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter
      })
      this.sampler.value = this.target.texture
    }
    // 同步踢起 Layer 0 反射着色器编译后立即还原 RenderTarget，仅在微任务/定时器中无阻塞等待 GPU 线程就绪
    const tasks: Promise<unknown>[] = []
    const prev = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(this.target)
      for (const obj of layer0Targets) {
        tasks.push(renderer.compileAsync(obj, this.mirror, scene))
      }
    } finally {
      renderer.setRenderTarget(prev)
    }
    try {
      await Promise.all(tasks)
    } catch {}
    this.enable()
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, clip: THREE.Matrix4, zoom: number, minZoom = 16.25) {
    if (!this.enabled || zoom <= minZoom) {
      this.strength.value = 0
      return
    }
    this.frustum.setFromProjectionMatrix(clip)
    if (!this.bounds.some(box => this.frustum.intersectsBox(box))) {
      this.strength.value = 0
      return
    }
    const gl = renderer.getContext()
    const maxBuf = Math.max(gl.drawingBufferWidth, gl.drawingBufferHeight)
    const isCompact = maxBuf <= 1100
    const targetCap = isCompact ? 360 : 580
    const scale = Math.min(isCompact ? 0.52 : 0.58, targetCap / maxBuf)
    const w = Math.max(1, Math.round(gl.drawingBufferWidth * scale))
    const h = Math.max(1, Math.round(gl.drawingBufferHeight * scale))
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(w, h, {
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter
      })
      this.sampler.value = this.target.texture
    }
    this.strength.value = THREE.MathUtils.smoothstep(zoom, minZoom, minZoom + 0.75)
    const sizeMatch = this.target.width === w && this.target.height === h
    if (!this.dirty && this.previous.equals(clip) && sizeMatch) return
    // 拖拽/缩放连续运动期间按帧率节流刷新反射 FBO（移动端 95ms / 桌面 48ms），松手 moveend 时 invalidate 立即精绘一帧
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const throttleMs = isCompact ? 95 : 48
    if (!this.dirty && sizeMatch && this.lastRenderMs > 0 && now - this.lastRenderMs < throttleMs) return

    this.target.setSize(w, h)
    if (!syncCampusCamera(this.mirror, reflectedClip(clip, this.mirrorClip))) {
      this.strength.value = 0
      return
    }
    const prev = renderer.getRenderTarget()
    renderer.resetState()
    try {
      renderer.setRenderTarget(this.target)
      renderer.setClearColor(0, 0)
      renderer.clear(true, true, false)
      renderer.render(scene, this.mirror)
      this.previous.copy(clip)
      this.lastRenderMs = now
      this.dirty = false
    } finally {
      renderer.setRenderTarget(prev)
    }
  }

  dispose() {
    this.target?.dispose()
    this.target = null
    this.sampler.value = null
    this.bounds.length = 0
  }
}

