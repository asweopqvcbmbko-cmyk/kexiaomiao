export type ShellType = 'willow' | 'pistil' | 'heart' | 'star' | 'chrysanthemum'

type Palette = {
core: string
mid: string
glow: [number, number, number]
}

const PALETTES: Palette[] = [
{ core: '#fffef5', mid: '#ffe08a', glow: [255, 214, 118] }, // 0 鎏金香槟
{ core: '#fff6f5', mid: '#ff7b7b', glow: [255, 108, 108] }, // 1 盛世绯红
{ core: '#ffffff', mid: '#8ecbff', glow: [130, 198, 255] }, // 2 冰雾琉璃蓝
{ core: '#fff7fb', mid: '#ff99cc', glow: [255, 146, 204] }, // 3 桃花粉金
{ core: '#faf5ff', mid: '#c49bff', glow: [190, 142, 255] }, // 4 星云紫晶
{ core: '#f4fff8', mid: '#7cf0b2', glow: [110, 236, 170] }  // 5 翡翠青金
]

// 把星点、飘雪、火星和在途的烟花也计入总上限，连点不会冲破预算。
const MAX_PARTICLES = 780
const MAX_ROCKETS = 8
const MAX_FLASHES = 6

export function createFireworks(
  skyCanvas: HTMLCanvasElement,
  fgCanvas: HTMLCanvasElement,
  palace: HTMLElement,
  squad: HTMLElement
) {
  const sctx = skyCanvas.getContext('2d')
  const fctx = fgCanvas.getContext('2d')
  if (!sctx || !fctx) return null

  let W = 1
  let H = 1
  let tick = 0
  let slowFrames = 0
  let lowPower = false
  let sparkLimit = 0
  let lastLight = -1

  type Star = { x: number; y: number; r: number; a: number; phase: number; speed: number }
  type Rocket = {
    x: number; y: number; vx: number; vy: number; g: number
    targetY: number; life: number; maxLife: number
    startY: number
    pal: Palette; shellType: ShellType
  }
  type Particle = {
    x: number; y: number; vx: number; vy: number
    drag: number; gravity: number; alpha: number; decay: number
    size: number; pal: Palette
    tailX: number; tailY: number; maxTrail: number
    glitter: boolean; glitterPhase: number
  }
  type Flash = { x: number; y: number; r: number; alpha: number; gradient: CanvasGradient }
  type Flake = { x: number; y: number; r: number; vx: number; vy: number; a: number; phase: number; kind: 'snow' | 'ember' }

  const stars: Star[] = []
  const rockets: Rocket[] = []
  const particles: Particle[] = []
  const flashes: Flash[] = []
  const flakes: Flake[] = []

  const initAtmosphere = () => {
    stars.length = 0
    const starCount = Math.min(86, Math.floor((W * H) / 4200))
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.56,
        r: 0.45 + Math.random() * 1.25,
        a: 0.22 + Math.random() * 0.58,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 1.4
      })
    }

    flakes.length = 0
    const snowCount = W < 520 ? 28 : 42
    for (let i = 0; i < snowCount; i++) {
      flakes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.0 + Math.random() * 2.1,
        vx: -0.25 + Math.random() * 0.5,
        vy: 0.35 + Math.random() * 0.65,
        a: 0.22 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
        kind: 'snow'
      })
    }
    const emberCount = W < 520 ? 14 : 22
    for (let i = 0; i < emberCount; i++) {
      flakes.push({
        x: Math.random() * W,
        y: H * (0.45 + Math.random() * 0.55),
        r: 0.9 + Math.random() * 1.6,
        vx: -0.2 + Math.random() * 0.4,
        vy: -(0.35 + Math.random() * 0.55),
        a: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        kind: 'ember'
      })
    }
  }

  const fitCanvases = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2)
    for (const canvas of [skyCanvas, fgCanvas]) {
      canvas.width = Math.floor(W * dpr)
      canvas.height = Math.floor(H * dpr)
    }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const budget = lowPower ? 320 : W < 640 ? 510 : MAX_PARTICLES
    sparkLimit = budget - stars.length - flakes.length - MAX_ROCKETS - MAX_FLASHES
    if (particles.length > sparkLimit) particles.splice(0, particles.length - sparkLimit)
  }

  const resize = () => {
    W = Math.max(1, window.innerWidth)
    H = Math.max(1, window.innerHeight)
    rockets.length = particles.length = flashes.length = 0
    initAtmosphere()
    fitCanvases()
  }
  resize()

  const pickShell = (): ShellType => {
    const r = Math.random()
    if (r < 0.34) return 'willow'
    if (r < 0.62) return 'pistil'
    if (r < 0.78) return 'heart'
    if (r < 0.90) return 'star'
    return 'chrysanthemum'
  }

  const burst = (x: number, y: number, shellType: ShellType, pal: Palette) => {
    // 每朵烟花只构造一次光晕，后面逐帧调整透明度。
    const r = Math.min(W, H) * (shellType === 'willow' ? 0.54 : 0.42)
    const gradient = sctx.createRadialGradient(x, y, 0, x, y, r)
    const rgb = pal.glow.join(',')
    gradient.addColorStop(0, `rgba(${rgb},0.95)`)
    gradient.addColorStop(0.45, `rgba(${rgb},0.34)`)
    gradient.addColorStop(1, `rgba(${rgb},0)`)
    if (flashes.length >= MAX_FLASHES) flashes.shift()
    flashes.push({ x, y, r, gradient, alpha: 0.34 })

    const density = lowPower ? 0.46 : W < 640 ? 0.68 : 1
    const scale = Math.min(1.52, Math.max(0.75, Math.min(W, H * 0.78) / 420))
    const outer = Math.round(({ heart: 68, star: 70, willow: 94, pistil: 76, chrysanthemum: 82 }[shellType]) * density)
    const inner = shellType === 'pistil' ? Math.round(outer / 2) : 0
    const overflow = particles.length + outer + inner - sparkLimit
    if (overflow > 0) particles.splice(0, overflow)

    for (let i = 0; i < outer + inner; i++) {
      const isCore = i >= outer
      const fraction = isCore ? (i - outer) / inner : i / outer
      let angle = fraction * Math.PI * 2
      let speed = 0
      let gravity = 0.044
      let drag = 0.966
      let decay = 0.009 + Math.random() * 0.0045
      let maxTrail = 14
      let color = pal
      let vx = 0
      let vy = 0
      if (shellType === 'heart') {
        vx = 16 * Math.sin(angle) ** 3 * 0.23
        vy = -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) * 0.23
        color = PALETTES[3]
        drag = 0.962
        gravity = 0.03
        maxTrail = 10
      } else if (shellType === 'star') {
        angle -= Math.PI / 2
        speed = 1.8 + 2.7 * Math.abs((fraction * 10) % 2 - 1)
        color = PALETTES[0]
        gravity = 0.028
        maxTrail = 11
      } else if (shellType === 'willow') {
        angle += (Math.random() - 0.5) * 0.14
        speed = 2.1 + Math.random() * 4.4
        vy = -0.85
        drag = 0.971
        gravity = 0.068
        decay = 0.0068 + Math.random() * 0.0035
        maxTrail = 18
        color = PALETTES[0]
      } else if (shellType === 'pistil') {
        angle += (Math.random() - 0.5) * 0.08
        speed = isCore ? 1.45 + Math.random() * 1.2 : 3.6 + Math.random() * 1.9
        if (isCore) color = PALETTES[0]
        drag = isCore ? 0.958 : 0.964
        gravity = isCore ? 0.030 : 0.038
      } else {
        angle = Math.random() * 2 * Math.PI
        speed = 1.9 + Math.random() * 3.9
      }
      particles.push({
        x, y, tailX: x, tailY: y, maxTrail,
        vx: (vx + Math.cos(angle) * speed) * scale,
        vy: (vy + Math.sin(angle) * speed) * scale,
        drag, gravity, decay, alpha: 1, pal: color,
        size: isCore ? 1.35 : 1.45 + Math.random() * 0.8,
        glitter: Math.random() < 0.72, glitterPhase: Math.random() * 6.28
      })
    }
  }

  const launchRocket = (targetX: number, targetY: number, shellType?: ShellType, palIdx?: number) => {
    if (rockets.length >= MAX_ROCKETS) return
    // 从洛阳应天门城楼背后升空，穿过飞檐在深蓝夜空绽放
    const startX = targetX + (Math.random() - 0.5) * 64
    const startY = H * 0.68
    const distY = Math.max(110, startY - targetY)
    const flight = 24 + Math.random() * 12
    const g = 0.11
    const vy = -(distY / flight + 0.5 * g * flight)
    const vx = (targetX - startX) / flight
    const pal = PALETTES[palIdx ?? Math.floor(Math.random() * PALETTES.length)]
    rockets.push({
      x: startX, y: startY, vx, vy, g,
      targetY, life: 0, maxLife: flight,
      startY, pal,
      shellType: shellType || pickShell()
    })
  }
  // 以 60 Hz 为单位推进运动。持续掉帧时降低填充量，避免偶发卡顿触发反复重建画布。
  const draw = (elapsedMs: number) => {
    if (!lowPower) {
      slowFrames = elapsedMs > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1)
      if (slowFrames >= 10) {
        lowPower = true
        fitCanvases()
      }
    }
    const dt = Math.min(3, elapsedMs * 0.06)
    tick += dt * 0.04
    // 深蓝底色由静态样式绘制。
    sctx.clearRect(0, 0, W, H)
    sctx.globalCompositeOperation = 'lighter'
    sctx.fillStyle = '#ebf2ff'
    for (const s of stars) {
      sctx.globalAlpha = s.a * (0.58 + 0.42 * Math.sin(tick * s.speed + s.phase))
      sctx.beginPath()
      sctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      sctx.fill()
    }

    let totalFlash = 0
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]
      totalFlash += f.alpha
      sctx.fillStyle = f.gradient
      sctx.globalAlpha = f.alpha
      sctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2)
      f.alpha -= 0.012 * dt
      if (f.alpha <= 0.004) flashes.splice(i, 1)
    }

    // 量化亮度，只有跨过亮度档位时才触发样式更新。
    const light = Math.round(Math.min(0.6, totalFlash) * 16) / 16
    if (light !== lastLight) {
      lastLight = light
      palace.style.setProperty('--palace-bright', String(1 + light * 0.25))
      palace.style.setProperty('--palace-glow', String(0.22 + light * 0.72))
      squad.style.setProperty('--fw-glow', String(0.18 + light * 0.80))
      squad.style.setProperty('--fw-bright', String(1 + light * 0.24))
    }

    sctx.strokeStyle = '#ffe098'
    sctx.lineWidth = 1.7
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rk = rockets[i]
      rk.x += (rk.vx + Math.sin(rk.life * 0.6) * 0.18) * dt
      rk.y += rk.vy * dt
      rk.vy += rk.g * dt
      rk.life += dt
      sctx.globalAlpha = 0.6
      sctx.beginPath()
      sctx.moveTo(rk.x - rk.vx * Math.min(7, rk.life), Math.min(rk.startY, rk.y - rk.vy * 7))
      sctx.lineTo(rk.x, rk.y)
      sctx.stroke()
      sctx.fillStyle = '#fffdf4'
      sctx.globalAlpha = 1
      sctx.fillRect(rk.x - 1.8, rk.y - 1.8, 3.6, 3.6)
      if (rk.life >= rk.maxLife || rk.vy >= -0.4 || rk.y <= rk.targetY) {
        rockets.splice(i, 1)
        burst(rk.x, rk.y, rk.shellType, rk.pal)
      }
    }

    // 原地压实存活粒子。每颗火星只维护一个滞后点，用当前速度画弯曲拖尾。
    let alive = 0
    for (const p of particles) {
      p.alpha -= p.decay * dt
      if (p.alpha <= 0.015) continue
      particles[alive++] = p
      const catchUp = Math.min(1, dt * 1.5 / p.maxTrail)
      p.tailX += (p.x - p.tailX) * catchUp
      p.tailY += (p.y - p.tailY) * catchUp
      const drag = 1 - (1 - p.drag) * dt
      p.vx *= drag
      p.vy = p.vy * drag + p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H) continue

      sctx.globalAlpha = p.alpha * 0.65
      sctx.strokeStyle = p.pal.mid
      sctx.lineWidth = p.size * p.alpha
      sctx.beginPath()
      sctx.moveTo(p.tailX, p.tailY)
      sctx.quadraticCurveTo(p.x - p.vx * 3, p.y - p.vy * 3, p.x, p.y)
      sctx.stroke()
      const pulse = p.glitter && p.alpha < 0.65 ? 0.75 + 0.38 * Math.sin(tick * 16 + p.glitterPhase) : 1
      sctx.fillStyle = p.alpha > 0.7 ? p.pal.core : p.pal.mid
      sctx.globalAlpha = Math.min(1, p.alpha * pulse)
      sctx.beginPath()
      sctx.arc(p.x, p.y, p.size * pulse, 0, Math.PI * 2)
      sctx.fill()
    }
    particles.length = alive

    fctx.clearRect(0, 0, W, H)
    for (const fl of flakes) {
      fl.x += (fl.vx + Math.sin(tick * 0.85 + fl.phase) * 0.35) * dt
      fl.y += fl.vy * dt
      if (fl.x < -8) fl.x = W + 8
      if (fl.x > W + 8) fl.x = -8
      if (fl.kind === 'snow') {
        if (fl.y > H + 8) { fl.y = -8; fl.x = Math.random() * W }
        fctx.fillStyle = '#f0f7ff'
        fctx.globalAlpha = fl.a
      } else {
        if (fl.y < H * 0.25) { fl.y = H + 6; fl.x = Math.random() * W }
        fctx.fillStyle = '#ffd67e'
        fctx.globalAlpha = fl.a * (0.55 + 0.45 * Math.sin(tick * 5.2 + fl.phase))
      }
      fctx.beginPath()
      fctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2)
      fctx.fill()
    }
  }

  return {
    resize, draw, launchRocket,
    burst: (x: number, y: number, shell: ShellType, color: number) => burst(x, y, shell, PALETTES[color])
  }
}
