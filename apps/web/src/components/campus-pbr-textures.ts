import * as THREE from 'three'

/**
 * 电影级程序化 PBR 建筑材质贴图工厂与高动态夜空 PMREM 环境光引擎（全离线，单例缓存）
 * 彻底消除塑料低模感的核心资产：
 *  1. 历史苏式红砖 Albedo + Sobel 法线贴图（真实砖面起伏、深凹灰缝、窑变赤陶色差）
 *  2. 干挂花岗岩 / 米黄石灰岩 Albedo + Sobel 法线贴图（倒角条石、矿物颗粒、风化肌理）
 *  3. 深青石板瓦法线贴图（坡屋顶瓦楞凹凸高光）
 *  4. 建筑防水卷材 / 粗砾石平屋顶法线贴图（配合湿润水膜粗糙度变化，根除光滑蓝塑料平顶）
 *  5. 512×512 16 宫格真实室内纵深图集（图书馆书架、古典多格窗教室、百叶帘、温馨宿舍）
 *  6. 湿润深炭花岗岩 / 雨夜沥青地砖法线贴图（真实镜面石板与马路路灯倒影）
 *  7. 开元图书馆右侧河洛文化线刻圆柱石材贴图
 *  8. 512×256 高动态范围（HDRI 风格）建筑夜景 PMREM IBL 环境光贴图（清冷月光高光瓣 + 暮蓝天际线反光带 + 暖金校园地平漫反射）
 */

export interface CampusPbrTexturePack {
  brickAlbedo: THREE.CanvasTexture
  brickNormal: THREE.CanvasTexture
  stoneAlbedo: THREE.CanvasTexture
  stoneNormal: THREE.CanvasTexture
  slateRoofNormal: THREE.CanvasTexture
  flatRoofNormal: THREE.CanvasTexture
  interiorAtlas: THREE.CanvasTexture
  wetPlazaAlbedo: THREE.CanvasTexture
  wetPlazaNormal: THREE.CanvasTexture
  rotundaRelief: THREE.CanvasTexture
  botanicalLeafCard: THREE.CanvasTexture
}

let cachedPack: CampusPbrTexturePack | null = null

function seededRand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return null
  return [c, ctx]
}

function wrapRepeatTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** 从灰度高度画布通过内联 Sobel 算子高速生成无缝切线空间法线贴图（零闭包分配，耗时 < 2ms） */
function heightCanvasToNormalTexture(heightCanvas: HTMLCanvasElement, strength = 3.0): THREE.CanvasTexture {
  const w = heightCanvas.width
  const h = heightCanvas.height
  const hCtx = heightCanvas.getContext('2d')!
  const src = hCtx.getImageData(0, 0, w, h).data

  const outCanvas = document.createElement('canvas')
  outCanvas.width = w
  outCanvas.height = h
  const oCtx = outCanvas.getContext('2d')!
  const out = oCtx.createImageData(w, h)
  const dst = out.data

  const inv255 = strength / 255
  const wm1 = w - 1
  const hm1 = h - 1

  for (let y = 0; y < h; y++) {
    const yT = (y === 0 ? hm1 : y - 1) * w
    const yM = y * w
    const yB = (y === hm1 ? 0 : y + 1) * w
    for (let x = 0; x < w; x++) {
      const xL = x === 0 ? wm1 : x - 1
      const xR = x === wm1 ? 0 : x + 1

      const tl = src[(yT + xL) << 2]
      const t = src[(yT + x) << 2]
      const tr = src[(yT + xR) << 2]
      const l = src[(yM + xL) << 2]
      const r = src[(yM + xR) << 2]
      const bl = src[(yB + xL) << 2]
      const b = src[(yB + x) << 2]
      const br = src[(yB + xR) << 2]

      const dx = (tr + (r << 1) + br - (tl + (l << 1) + bl)) * inv255
      const dy = (bl + (b << 1) + br - (tl + (t << 1) + tr)) * inv255
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1.0)

      const idx = (yM + x) << 2
      dst[idx] = ((-dx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0
      dst[idx + 1] = ((-dy * invLen * 0.5 + 0.5) * 255 + 0.5) | 0
      dst[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0
      dst[idx + 3] = 255
    }
  }
  oCtx.putImageData(out, 0, 0)
  return wrapRepeatTexture(outCanvas, false)
}

/** 1. 历史苏式红砖 Albedo + Normal（256×256 高速平铺，真实凹缝与烧制砖色差） */
function buildBrickTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 256
  const rand = seededRand(195201)
  const [cA, ctxA] = makeCanvas(S, S)!
  const [cH, ctxH] = makeCanvas(S, S)!

  // 深灰砂浆凹缝
  ctxA.fillStyle = '#534740'
  ctxA.fillRect(0, 0, S, S)
  ctxH.fillStyle = '#1a1a1a'
  ctxH.fillRect(0, 0, S, S)

  const rows = 12
  const cols = 6
  const rowH = S / rows
  const colW = S / cols
  const mortar = 2.2

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (colW * 0.5)
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + stagger
      const by = r * rowH
      const v = rand()
      // 温润厚重的历史红砖窑变色差（暖赭红 / 赤陶砖 / 典雅暗红）
      const red = Math.round(142 + (v - 0.5) * 46 + (rand() - 0.5) * 14)
      const grn = Math.round(54 + (v - 0.5) * 20 + (rand() - 0.5) * 8)
      const blu = Math.round(39 + (v - 0.5) * 14 + (rand() - 0.5) * 6)
      ctxA.fillStyle = `rgb(${red},${grn},${blu})`
      ctxA.fillRect(bx + mortar * 0.5, by + mortar * 0.5, colW - mortar, rowH - mortar)

      const grad = ctxA.createLinearGradient(bx, by, bx, by + rowH)
      grad.addColorStop(0, 'rgba(255,222,190,0.14)')
      grad.addColorStop(0.45, 'rgba(0,0,0,0)')
      grad.addColorStop(1, 'rgba(20,8,5,0.20)')
      ctxA.fillStyle = grad
      ctxA.fillRect(bx + mortar * 0.5, by + mortar * 0.5, colW - mortar, rowH - mortar)

      const hVal = Math.round(192 + (rand() - 0.5) * 44)
      ctxH.fillStyle = `rgb(${hVal},${hVal},${hVal})`
      ctxH.fillRect(bx + mortar * 0.75, by + mortar * 0.75, colW - mortar * 1.5, rowH - mortar * 1.5)
    }
  }

  for (let i = 0; i < 1600; i++) {
    const px = Math.floor(rand() * S)
    const py = Math.floor(rand() * S)
    const a = 0.05 + rand() * 0.09
    ctxA.fillStyle = rand() > 0.5 ? `rgba(255,224,195,${a})` : `rgba(20,8,5,${a})`
    ctxA.fillRect(px, py, 1.5, 1.5)
    ctxH.fillStyle = rand() > 0.5 ? 'rgba(245,245,245,0.14)' : 'rgba(60,60,60,0.14)'
    ctxH.fillRect(px, py, 1.5, 1.5)
  }

  return {
    albedo: wrapRepeatTexture(cA, true),
    normal: heightCanvasToNormalTexture(cH, 3.2)
  }
}

/** 2. 建筑干挂花岗岩 / 米黄石灰岩条石 Albedo + Normal（256×256 高速生成） */
function buildStoneTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 256
  const rand = seededRand(202612)
  const [cA, ctxA] = makeCanvas(S, S)!
  const [cH, ctxH] = makeCanvas(S, S)!

  ctxA.fillStyle = '#655e54'
  ctxA.fillRect(0, 0, S, S)
  ctxH.fillStyle = '#262626'
  ctxH.fillRect(0, 0, S, S)

  const rows = 6
  const cols = 3
  const rowH = S / rows
  const colW = S / cols
  const seam = 2.0

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (colW * 0.5)
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + stagger
      const by = r * rowH
      const v = rand()
      const baseR = Math.round(198 + (v - 0.5) * 30)
      const baseG = Math.round(192 + (v - 0.5) * 28)
      const baseB = Math.round(178 + (v - 0.5) * 26)
      ctxA.fillStyle = `rgb(${baseR},${baseG},${baseB})`
      ctxA.fillRect(bx + seam * 0.5, by + seam * 0.5, colW - seam, rowH - seam)

      const g = ctxA.createLinearGradient(bx, by, bx, by + rowH)
      g.addColorStop(0, 'rgba(255,252,242,0.15)')
      g.addColorStop(0.22, 'rgba(0,0,0,0)')
      g.addColorStop(0.82, 'rgba(0,0,0,0)')
      g.addColorStop(1, 'rgba(32,26,20,0.16)')
      ctxA.fillStyle = g
      ctxA.fillRect(bx + seam * 0.5, by + seam * 0.5, colW - seam, rowH - seam)

      const hVal = Math.round(196 + (rand() - 0.5) * 34)
      ctxH.fillStyle = `rgb(${hVal},${hVal},${hVal})`
      ctxH.fillRect(bx + seam * 0.75, by + seam * 0.75, colW - seam * 1.5, rowH - seam * 1.5)
    }
  }

  for (let i = 0; i < 2400; i++) {
    const px = Math.floor(rand() * S)
    const py = Math.floor(rand() * S)
    const light = rand() > 0.45
    ctxA.fillStyle = light ? 'rgba(250,245,235,0.12)' : 'rgba(54,48,40,0.13)'
    ctxA.fillRect(px, py, 1.5, 1.5)
    ctxH.fillStyle = light ? 'rgba(240,240,240,0.16)' : 'rgba(110,110,110,0.16)'
    ctxH.fillRect(px, py, 1.5, 1.5)
  }

  return {
    albedo: wrapRepeatTexture(cA, true),
    normal: heightCanvasToNormalTexture(cH, 2.7)
  }
}

/** 3. 深青石板瓦 / 坡屋顶法线贴图（128×128 高速平铺） */
function buildSlateRoofNormal(): THREE.CanvasTexture {
  const S = 128
  const rand = seededRand(88317)
  const [cH, ctxH] = makeCanvas(S, S)!
  ctxH.fillStyle = '#808080'
  ctxH.fillRect(0, 0, S, S)

  const cols = 16
  const rows = 8
  const cw = S / cols
  const rh = S / rows
  for (let r = 0; r < rows; r++) {
    const grad = ctxH.createLinearGradient(0, r * rh, 0, (r + 1) * rh)
    grad.addColorStop(0, '#454545')
    grad.addColorStop(0.18, '#dcdcdc')
    grad.addColorStop(0.88, '#929292')
    grad.addColorStop(1, '#2a2a2a')
    ctxH.fillStyle = grad
    ctxH.fillRect(0, r * rh, S, rh)
  }
  for (let c = 0; c < cols; c++) {
    const x = c * cw
    const g = ctxH.createLinearGradient(x, 0, x + cw, 0)
    g.addColorStop(0, 'rgba(20,20,20,0.72)')
    g.addColorStop(0.24, 'rgba(248,248,248,0.52)')
    g.addColorStop(0.55, 'rgba(165,165,165,0.18)')
    g.addColorStop(0.86, 'rgba(30,30,30,0.62)')
    g.addColorStop(1, 'rgba(18,18,18,0.75)')
    ctxH.fillStyle = g
    ctxH.fillRect(x, 0, cw, S)
  }
  for (let i = 0; i < 320; i++) {
    ctxH.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'
    ctxH.fillRect(Math.floor(rand() * S), Math.floor(rand() * S), 1.5, 1.5)
  }
  return heightCanvasToNormalTexture(cH, 2.8)
}

/** 4. 建筑平屋顶（防水卷材接缝 + 粗砾石压层）法线贴图（128×128 高速平铺） */
function buildFlatRoofNormal(): THREE.CanvasTexture {
  const S = 128
  const rand = seededRand(61904)
  const [cH, ctxH] = makeCanvas(S, S)!
  ctxH.fillStyle = '#808080'
  ctxH.fillRect(0, 0, S, S)

  const strips = 8
  const sw = S / strips
  for (let i = 0; i < strips; i++) {
    const tone = 118 + Math.floor((rand() - 0.5) * 26)
    ctxH.fillStyle = `rgb(${tone},${tone},${tone})`
    ctxH.fillRect(i * sw + 1, 0, sw - 2, S)
    ctxH.fillStyle = '#e0e0e0'
    ctxH.fillRect(i * sw + 1, 0, 1.2, S)
    ctxH.fillStyle = '#383838'
    ctxH.fillRect(i * sw, 0, 1, S)
  }
  for (let j = 0; j < 4; j++) {
    ctxH.fillStyle = '#303030'
    ctxH.fillRect(0, j * (S / 4), S, 1.2)
  }
  for (let i = 0; i < 900; i++) {
    const v = Math.floor(82 + rand() * 108)
    ctxH.fillStyle = `rgba(${v},${v},${v},0.34)`
    ctxH.fillRect(Math.floor(rand() * S), Math.floor(rand() * S), 1.5, 1.5)
  }
  return heightCanvasToNormalTexture(cH, 2.2)
}

/** 5. 512×512 4×4 真实建筑室内透视图集（128px/间：高效低显存 + 清晰吊顶、书架、台灯与多格窗棂） */
function buildInteriorAtlasTexture(): THREE.CanvasTexture {
  const S = 512
  const CELL = 128
  const rand = seededRand(202701)
  const [c, ctx] = makeCanvas(S, S)!

  ctx.fillStyle = '#0f0b08'
  ctx.fillRect(0, 0, S, S)

  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const ox = gx * CELL
      const oy = gy * CELL
      ctx.save()
      ctx.beginPath()
      ctx.rect(ox, oy, CELL, CELL)
      ctx.clip()

      // 真实色温分化（2800K 暖钨丝 ~ 3600K 阅览室通透暖白）
      const warmth = (gy === 0 ? 0.62 : gy === 1 ? 0.76 : gy === 2 ? 0.50 : 0.34) + (rand() - 0.5) * 0.14
      const rTop = 255
      const gTop = Math.round(202 + warmth * 36)
      const bTop = Math.round(130 + warmth * 62)
      const rBot = Math.round(202 - (1 - warmth) * 26)
      const gBot = Math.round(136 + warmth * 24)
      const bBot = Math.round(74 + warmth * 30)

      const bg = ctx.createLinearGradient(ox, oy, ox, oy + CELL)
      bg.addColorStop(0.0, `rgb(${Math.round(rTop * 0.54)},${Math.round(gTop * 0.50)},${Math.round(bTop * 0.44)})`)
      bg.addColorStop(0.22, `rgb(${rTop},${gTop},${bTop})`)
      bg.addColorStop(0.64, `rgb(${rBot},${gBot},${bBot})`)
      bg.addColorStop(1.0, `rgb(${Math.round(rBot * 0.36)},${Math.round(gBot * 0.30)},${Math.round(bBot * 0.25)})`)
      ctx.fillStyle = bg
      ctx.fillRect(ox, oy, CELL, CELL)

      const lampCount = gy === 0 ? 3 : 2
      for (let l = 0; l < lampCount; l++) {
        const lx = ox + ((l + 0.5) / lampCount) * CELL
        const rg = ctx.createRadialGradient(lx, oy + 23, 2, lx, oy + 26, 38)
        rg.addColorStop(0, 'rgba(255, 253, 242, 0.98)')
        rg.addColorStop(0.32, 'rgba(255, 228, 178, 0.56)')
        rg.addColorStop(1, 'rgba(255, 196, 120, 0.0)')
        ctx.fillStyle = rg
        ctx.fillRect(ox, oy, CELL, CELL * 0.78)
        ctx.fillStyle = 'rgba(255, 253, 244, 0.94)'
        ctx.fillRect(lx - 9, oy + 18, 18, 2.5)
      }

      const sideL = ctx.createLinearGradient(ox, 0, ox + 26, 0)
      sideL.addColorStop(0, 'rgba(18, 10, 5, 0.64)')
      sideL.addColorStop(1, 'rgba(18, 10, 5, 0)')
      ctx.fillStyle = sideL
      ctx.fillRect(ox, oy, 26, CELL)

      const sideR = ctx.createLinearGradient(ox + CELL - 26, 0, ox + CELL, 0)
      sideR.addColorStop(0, 'rgba(18, 10, 5, 0)')
      sideR.addColorStop(1, 'rgba(18, 10, 5, 0.64)')
      ctx.fillStyle = sideR
      ctx.fillRect(ox + CELL - 26, oy, 26, CELL)

      if (gy === 0) {
        ctx.fillStyle = 'rgba(42, 24, 12, 0.62)'
        for (let sx = 18; sx < CELL - 12; sx += 28) {
          ctx.fillRect(ox + sx, oy + 45, 3.5, 65)
        }
        for (let sy = 56; sy <= 92; sy += 16) {
          ctx.fillStyle = 'rgba(54, 30, 14, 0.54)'
          ctx.fillRect(ox + 9, oy + sy, CELL - 18, 3.5)
          for (let bx = 12; bx < CELL - 14; bx += 4.5) {
            if (rand() > 0.16) {
              const bh = 6 + Math.floor(rand() * 6)
              ctx.fillStyle = rand() > 0.45 ? 'rgba(72, 40, 22, 0.50)' : 'rgba(108, 62, 34, 0.42)'
              ctx.fillRect(ox + bx, oy + sy - bh, 3.2, bh)
            }
          }
        }
        ctx.fillStyle = 'rgba(255, 232, 188, 0.44)'
        ctx.fillRect(ox + 7, oy + 103, CELL - 14, 3.5)
      } else if (gy === 1 || gy === 2) {
        if (rand() > 0.36) {
          const drop = 17 + Math.floor(rand() * 29)
          ctx.fillStyle = 'rgba(26, 16, 10, 0.38)'
          ctx.fillRect(ox, oy, CELL, drop)
          for (let by = 4; by < drop; by += 4) {
            ctx.fillStyle = 'rgba(255, 234, 198, 0.16)'
            ctx.fillRect(ox, oy + by, CELL, 1.2)
          }
        }
        ctx.fillStyle = 'rgba(34, 20, 12, 0.50)'
        ctx.fillRect(ox + 6, oy + 97, CELL - 12, 24)
        for (let dx = 14; dx < CELL - 18; dx += 22) {
          if (rand() > 0.35) {
            ctx.fillStyle = 'rgba(24, 16, 10, 0.54)'
            ctx.fillRect(ox + dx, oy + 84, 11, 13)
          }
        }
      } else {
        const lampX = ox + 32 + rand() * 64
        const dg = ctx.createRadialGradient(lampX, oy + 85, 3, lampX, oy + 85, 48)
        dg.addColorStop(0, 'rgba(255, 238, 190, 0.92)')
        dg.addColorStop(1, 'rgba(255, 165, 72, 0.0)')
        ctx.fillStyle = dg
        ctx.fillRect(ox, oy, CELL, CELL)
        const curW = 12 + Math.floor(rand() * 12)
        ctx.fillStyle = 'rgba(20, 14, 10, 0.58)'
        ctx.fillRect(ox, oy, curW, CELL)
        ctx.fillRect(ox + CELL - curW, oy, curW, CELL)
      }

      const topShadow = ctx.createLinearGradient(0, oy, 0, oy + 16)
      topShadow.addColorStop(0, 'rgba(8, 6, 5, 0.80)')
      topShadow.addColorStop(1, 'rgba(8, 6, 5, 0)')
      ctx.fillStyle = topShadow
      ctx.fillRect(ox, oy, CELL, 16)

      ctx.fillStyle = 'rgba(16, 14, 14, 0.86)'
      ctx.fillRect(ox, oy, CELL, 8)
      ctx.fillRect(ox, oy + CELL - 9, CELL, 9)
      ctx.fillRect(ox, oy, 4, CELL)
      ctx.fillRect(ox + CELL - 4, oy, 4, CELL)
      ctx.fillStyle = 'rgba(22, 20, 19, 0.74)'
      ctx.fillRect(ox + CELL * 0.5 - 1.5, oy, 3, CELL)
      ctx.fillRect(ox, oy + CELL * 0.36 - 1.2, CELL, 2.5)
      if (gy !== 0) {
        ctx.fillRect(ox + CELL * 0.25 - 0.8, oy, 1.6, CELL)
        ctx.fillRect(ox + CELL * 0.75 - 0.8, oy, 1.6, CELL)
        ctx.fillRect(ox, oy + CELL * 0.68 - 1, CELL, 2)
      }

      ctx.restore()
    }
  }

  return wrapRepeatTexture(c, true)
}

/** 8. 256×256 高效透明镂空植物枝叶簇贴图（约 240 片自然阔叶 + 暗色分枝，搭配 12 卡树冠更轻盈通透） */
function buildBotanicalLeafCardTexture(): THREE.CanvasTexture {
  const S = 256
  const rand = seededRand(314159)
  const [c, ctx] = makeCanvas(S, S)!
  ctx.clearRect(0, 0, S, S)

  const cx = S * 0.5
  const cy = S * 0.5

  ctx.strokeStyle = 'rgba(42, 34, 26, 0.90)'
  ctx.lineCap = 'round'
  const twigs = 7
  for (let t = 0; t < twigs; t++) {
    const a = (t / twigs) * Math.PI * 2 + (rand() - 0.5) * 0.4
    const len = 58 + rand() * 38
    const mx = cx + Math.cos(a) * len * 0.55 + (rand() - 0.5) * 13
    const my = cy + Math.sin(a) * len * 0.55 + (rand() - 0.5) * 13
    const ex = cx + Math.cos(a) * len
    const ey = cy + Math.sin(a) * len
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.quadraticCurveTo(mx, my, ex, ey)
    ctx.stroke()

    for (const side of [-1, 1]) {
      const sa = a + side * (0.45 + rand() * 0.35)
      const sl = 22 + rand() * 19
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.moveTo(mx, my)
      ctx.lineTo(mx + Math.cos(sa) * sl, my + Math.sin(sa) * sl)
      ctx.stroke()
    }
  }

  const leafCount = 240
  for (let i = 0; i < leafCount; i++) {
    const clusterAngle = ((i % twigs) / twigs) * Math.PI * 2 + (Math.floor(i / twigs) % 3) * 0.14
    const clusterDist = 13 + Math.pow(rand(), 0.72) * 76
    const jitterAngle = clusterAngle + (rand() - 0.5) * 0.92
    const lx = cx + Math.cos(jitterAngle) * clusterDist + (rand() - 0.5) * 17
    const ly = cy + Math.sin(jitterAngle) * clusterDist + (rand() - 0.5) * 17
    const distNorm = Math.min(1.0, Math.hypot(lx - cx, ly - cy) / 110)
    if (distNorm > 0.96) continue

    const leafLen = (10 + rand() * 11) * (1.10 - distNorm * 0.22)
    const leafWid = leafLen * (0.48 + rand() * 0.18)
    const rot = jitterAngle + (rand() - 0.5) * 1.4

    const shade = 0.60 + 0.44 * distNorm + (rand() - 0.5) * 0.20
    const r = Math.round(Math.min(255, (86 + rand() * 26) * shade))
    const g = Math.round(Math.min(255, (114 + rand() * 30) * shade))
    const b = Math.round(Math.min(255, (72 + rand() * 22) * shade))

    ctx.save()
    ctx.translate(lx, ly)
    ctx.rotate(rot)
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.beginPath()
    ctx.moveTo(-leafLen * 0.5, 0)
    ctx.quadraticCurveTo(0, -leafWid, leafLen * 0.55, 0)
    ctx.quadraticCurveTo(0, leafWid, -leafLen * 0.5, 0)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.anisotropy = 4
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** 6. 湿润深炭花岗岩地砖 Albedo + Normal（128×128 高速生成） */
function buildWetPlazaTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 128
  const rand = seededRand(77419)
  const [cA, ctxA] = makeCanvas(S, S)!
  const [cH, ctxH] = makeCanvas(S, S)!

  ctxA.fillStyle = '#0e1624'
  ctxA.fillRect(0, 0, S, S)
  ctxH.fillStyle = '#181818'
  ctxH.fillRect(0, 0, S, S)

  const grid = 8
  const tile = S / grid
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const v = rand()
      const r = Math.round(34 + v * 16)
      const g = Math.round(42 + v * 18)
      const b = Math.round(58 + v * 20)
      ctxA.fillStyle = `rgb(${r},${g},${b})`
      ctxA.fillRect(x * tile + 1, y * tile + 1, tile - 2, tile - 2)

      const hv = Math.round(176 + v * 42)
      ctxH.fillStyle = `rgb(${hv},${hv},${hv})`
      ctxH.fillRect(x * tile + 1.2, y * tile + 1.2, tile - 2.4, tile - 2.4)
    }
  }
  for (let i = 0; i < 420; i++) {
    ctxH.fillStyle = rand() > 0.5 ? 'rgba(235,235,235,0.14)' : 'rgba(90,90,90,0.14)'
    ctxH.fillRect(Math.floor(rand() * S), Math.floor(rand() * S), 1.5, 1.5)
  }

  return {
    albedo: wrapRepeatTexture(cA, true),
    normal: heightCanvasToNormalTexture(cH, 2.5)
  }
}

/** 7. 开元图书馆右侧浮雕圆柱专属花岗岩线刻贴图（256×128 高速清晰版） */
function buildRotundaReliefTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 128
  const rand = seededRand(99042)
  const [c, ctx] = makeCanvas(W, H)!

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#cfc7b5')
  bg.addColorStop(0.5, '#ddd5c4')
  bg.addColorStop(1, '#c6bcaa')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  for (const y of [8, 37, 69, 99, 121]) {
    ctx.fillStyle = '#2a241f'
    ctx.fillRect(0, y, W, 3)
    ctx.fillStyle = 'rgba(255, 226, 176, 0.30)'
    ctx.fillRect(0, y + 3, W, 1.5)
  }

  ctx.strokeStyle = 'rgba(55, 48, 40, 0.44)'
  ctx.lineWidth = 1.0
  for (let x = 0; x < W; x += 16) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }

  ctx.strokeStyle = 'rgba(72, 62, 50, 0.36)'
  ctx.lineWidth = 1.0
  for (let band = 0; band < 3; band++) {
    const cy = 22 + band * 32
    ctx.beginPath()
    for (let x = 0; x <= W; x += 4) {
      const yy = cy + Math.sin(x * 0.11 + band * 1.7) * 4.5 + Math.cos(x * 0.26) * 2
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
    for (let x = 9; x < W; x += 24) {
      ctx.beginPath()
      ctx.arc(x, cy + (rand() - 0.5) * 5, 3 + rand() * 2.5, 0, Math.PI * 1.4)
      ctx.stroke()
    }
  }

  return wrapRepeatTexture(c, true)
}

export function getCampusPbrTextures(): CampusPbrTexturePack | null {
  if (cachedPack) return cachedPack
  if (typeof document === 'undefined') return null
  const brick = buildBrickTextures()
  const stone = buildStoneTextures()
  const wetPlaza = buildWetPlazaTextures()
  cachedPack = {
    brickAlbedo: brick.albedo,
    brickNormal: brick.normal,
    stoneAlbedo: stone.albedo,
    stoneNormal: stone.normal,
    slateRoofNormal: buildSlateRoofNormal(),
    flatRoofNormal: buildFlatRoofNormal(),
    interiorAtlas: buildInteriorAtlasTexture(),
    wetPlazaAlbedo: wetPlaza.albedo,
    wetPlazaNormal: wetPlaza.normal,
    rotundaRelief: buildRotundaReliefTexture(),
    botanicalLeafCard: buildBotanicalLeafCardTexture()
  }
  return cachedPack
}

/** 按 WebGL 上下文缓存已烘焙的 PMREM 环境光贴图，切换校区与昼夜零重复编译 PMREM 着色器 */
const pmremEnvCache = new WeakMap<WebGLRenderingContext | WebGL2RenderingContext, { dark?: THREE.Texture; light?: THREE.Texture }>()

/**
 * 构建 256×128 高级蓝调通透建筑夜景 PMREM IBL 环境光贴图
 * 清冽通透的暮蓝天际线反光带 + 银白月光高光瓣 + 温润香槟金校园地平漫反光，
 * 让镜面玻璃、湿花岗岩与湖面通透明澈，同时保持哑光砖石的物理雕塑层次！
 */
export function buildCampusEnvironmentMap(renderer: THREE.WebGLRenderer, isDark: boolean): THREE.Texture | null {
  if (typeof document === 'undefined') return null
  const gl = renderer.getContext()
  const key = isDark ? 'dark' : 'light'
  const cachedEntry = pmremEnvCache.get(gl)
  if (cachedEntry?.[key]) return cachedEntry[key]!
  const W = 256
  const H = 128
  const pair = makeCanvas(W, H)
  if (!pair) return null
  const [canvas, ctx] = pair

  const grad = ctx.createLinearGradient(0, 0, 0, H)
  if (isDark) {
    grad.addColorStop(0.0, '#0c182e')   // 清澈深蓝调天顶（拒绝死黑泥泞）
    grad.addColorStop(0.28, '#193056')  // 通透高空暮蓝
    grad.addColorStop(0.45, '#305282')  // 蓝调时刻澄澈空气层
    grad.addColorStop(0.50, '#5a7ea8')  // 银蓝地平天际高光带（玻璃与水面的通透感核心）
    grad.addColorStop(0.55, '#866039')  // 温润香槟金校园灯火地平反射
    grad.addColorStop(0.75, '#2b241e')  // 柔和暖灰地面反弹
    grad.addColorStop(1.0, '#121824')
  } else {
    grad.addColorStop(0.0, '#4b90e2')
    grad.addColorStop(0.45, '#d8ebfb')
    grad.addColorStop(0.52, '#f6efe0')
    grad.addColorStop(1.0, '#96a88e')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  if (isDark) {
    // 1. 清冽银白月光高光瓣（镜面玻璃/金属/水波的清透高光来源）
    const moon = ctx.createRadialGradient(W * 0.22, H * 0.22, 1, W * 0.22, H * 0.22, 26)
    moon.addColorStop(0, 'rgba(248, 252, 255, 0.98)')
    moon.addColorStop(0.28, 'rgba(198, 218, 245, 0.62)')
    moon.addColorStop(0.62, 'rgba(110, 145, 195, 0.20)')
    moon.addColorStop(1, 'rgba(110, 145, 195, 0)')
    ctx.fillStyle = moon
    ctx.fillRect(0, 0, W, H)

    // 2. 地平线温润香槟金校园灯火反光斑
    for (const [fx, fy, fr] of [
      [0.16, 0.54, 24],
      [0.44, 0.56, 28],
      [0.68, 0.54, 26],
      [0.88, 0.55, 22]
    ]) {
      const wg = ctx.createRadialGradient(W * fx, H * fy, 2, W * fx, H * fy, fr)
      wg.addColorStop(0, 'rgba(255, 218, 152, 0.78)')
      wg.addColorStop(0.45, 'rgba(238, 174, 96, 0.28)')
      wg.addColorStop(1, 'rgba(238, 160, 74, 0)')
      ctx.fillStyle = wg
      ctx.fillRect(0, 0, W, H)
    }
  }

  const eqTex = new THREE.CanvasTexture(canvas)
  eqTex.mapping = THREE.EquirectangularReflectionMapping
  eqTex.colorSpace = THREE.SRGBColorSpace
  eqTex.needsUpdate = true

  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envRT = pmrem.fromEquirectangular(eqTex)
  eqTex.dispose()
  pmrem.dispose()
  const nextEntry = cachedEntry ?? {}
  nextEntry[key] = envRT.texture
  pmremEnvCache.set(gl, nextEntry)
  return envRT.texture
}
