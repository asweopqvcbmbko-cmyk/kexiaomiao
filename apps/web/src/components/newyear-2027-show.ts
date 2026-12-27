import { createFireworks, type ShellType } from './newyear-2027-fireworks'

type Entrance =
  | { kind: 'run'; door: -1 | 0 | 1; steps: number; start: number; end: number }
  | { kind: 'fly'; side: -1 | 1; start: number; end: number }

export type CharacterSpec = {
  id: 'man' | 'lan' | 'xi' | 'wolf' | 'mei' | 'fei'
  name: string
  shout: string
  tier: 'is-back' | 'is-mid' | 'is-center'
  bounceSec: number
  tiltDeg: number
  shell: ShellType
  palIdx: number
  entrance: Entrance
}

// 数组顺序就是合影站位。中门两人错开出发，给飞来的两位留出中间的位置。
export const SQUAD: CharacterSpec[] = [
  { id: 'man', name: '慢羊羊', shout: '稳过!', tier: 'is-back', bounceSec: 1.62, tiltDeg: -2.4, shell: 'willow', palIdx: 0,
    entrance: { kind: 'run', door: -1, steps: 8, start: 420, end: 2210 } },
  { id: 'lan', name: '懒羊羊', shout: '开饭啦!', tier: 'is-mid', bounceSec: 1.24, tiltDeg: 3.2, shell: 'star', palIdx: 0,
    entrance: { kind: 'run', door: 0, steps: 7, start: 590, end: 2150 } },
  { id: 'xi', name: '喜羊羊', shout: '新年好!', tier: 'is-center', bounceSec: 1.08, tiltDeg: -3.8, shell: 'pistil', palIdx: 1,
    entrance: { kind: 'fly', side: -1, start: 40, end: 2320 } },
  { id: 'wolf', name: '灰太狼', shout: '新年别跑!', tier: 'is-center', bounceSec: 1.44, tiltDeg: 3.6, shell: 'pistil', palIdx: 4,
    entrance: { kind: 'fly', side: 1, start: 180, end: 2440 } },
  { id: 'mei', name: '美羊羊', shout: '新年美美!', tier: 'is-mid', bounceSec: 1.26, tiltDeg: 2.8, shell: 'heart', palIdx: 3,
    entrance: { kind: 'run', door: 0, steps: 7, start: 970, end: 2280 } },
  { id: 'fei', name: '沸羊羊', shout: '加油干!', tier: 'is-back', bounceSec: 1.18, tiltDeg: -3.0, shell: 'willow', palIdx: 1,
    entrance: { kind: 'run', door: 1, steps: 9, start: 350, end: 2040 } }
]

export const GATHERED = Math.max(...SQUAD.map(c => c.entrance.end)) + 80
export const REVEAL = GATHERED + 1430
export type Phase = 'arrival' | 'salute' | 'title'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const mix = (from: number, to: number, p: number) => from + (to - from) * p
const smooth = (p: number) => p * p * (3 - 2 * p)
const pi = Math.PI

// 入场和点击共用同一份本地角色图，落地时切到同位置的可点击按钮。
function prepareEntrance(ctx: CanvasRenderingContext2D, palace: HTMLElement, squad: HTMLElement) {
  const gate = palace.querySelector('img')!
  const sprites = Array.from(squad.querySelectorAll<HTMLImageElement>('.ny27-char-img'))
  const actors = sprites.map((image, index) => ({
    image, spec: SQUAD[index], x: 0, y: 0, w: 0, h: 0
  }))
  let building: DOMRect
  let width = 0
  let height = 0

  const measure = () => {
    width = window.innerWidth
    height = window.innerHeight
    building = gate.getBoundingClientRect()
    for (const a of actors) {
      const box = a.image.getBoundingClientRect()
      a.x = box.left + box.width / 2
      a.y = box.bottom
      a.w = box.width
      a.h = box.height
    }
  }

  // 以 1440 × 556 的城楼原图标定三道门，按 object-fit: cover + center top 精确反算实际渲染盒，横竖屏均严丝合缝。
  const renderedBox = () => {
    const rw = Math.max(building.width, (building.height * 1440) / 556)
    const rh = (rw * 556) / 1440
    return {
      left: building.left + (building.width - rw) / 2,
      top: building.top,
      width: rw,
      height: rh
    }
  }
  const doorX = (door: number) => {
    const box = renderedBox()
    return box.left + box.width * (721 + door * 74) / 1440
  }
  const sill = () => {
    const box = renderedBox()
    return box.top + box.height * 308 / 556
  }

  const shadow = (x: number, y: number, w: number, alpha: number) => {
    ctx.fillStyle = 'rgba(40, 13, 38, ' + alpha + ')'
    ctx.beginPath()
    ctx.ellipse(x, y, w * 0.33, Math.max(1, w * 0.047), 0, 0, 2 * pi)
    ctx.fill()
  }

  const glow = (x: number, y: number, r: number, color: string) => {
    const light = ctx.createRadialGradient(x, y, 0, x, y, r)
    light.addColorStop(0, color)
    light.addColorStop(1, 'transparent')
    ctx.fillStyle = light
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  }

  // 落脚时踢起的薄雪随步伐向两侧散开。
  const snowKick = (x: number, y: number, width: number, t: number) => {
    ctx.save()
    ctx.fillStyle = '#fff4d4'
    ctx.globalAlpha *= 0.82 * (1 - t)
    for (let i = 0; i < 8; i++) {
      const dx = (i % 2 ? 1 : -1) * (0.17 + (0.25 + 0.043 * i) * t)
      const dy = (0.08 + 0.035 * (i % 4)) * 4 * t * (1 - t)
      ctx.beginPath()
      ctx.arc(x + dx * width, y - dy * width, 0.7 + 0.35 * (i % 3), 0, 2 * pi)
      ctx.fill()
    }
    ctx.restore()
  }

  const run = (a: typeof actors[number], entry: Extract<Entrance, { kind: 'run' }>, p: number) => {
    const { image, w, h } = a
    // 越过门槛向镜头跑近。横向先分流，纵向与身高随透视逐步增加。
    const depth = p * (0.48 + 0.52 * p)
    const x = mix(doorX(entry.door), a.x, 1 - (1 - p) ** 1.35)
    const y = mix(sill(), a.y, depth)
    const scale = mix(Math.min(0.52, building.height * 0.054 / h), 1, depth)
    const stride = p * entry.steps * pi
    const power = clamp((1 - p) * 6)
    const lift = Math.abs(Math.sin(stride)) * power
    const bounce = lift * h * scale * (a.spec.id === 'lan' ? 0.14 : 0.09)
    ctx.save()
    ctx.globalAlpha = clamp(p * 12)
    shadow(x, y, w * scale, 0.32 - 0.12 * lift)
    if (p > 0.3) snowKick(x, y, w * scale, (p * entry.steps) % 1)
    ctx.translate(x, y - bounce)
    ctx.scale(scale, scale)
    ctx.rotate((0.072 * Math.cos(stride) + 0.04 * Math.sign(a.x - width / 2)) * power)
    // 同一张图按髋部和双脚分区绘制。着地脚支撑，另一脚提起并前摆。
    const hip = h * (a.spec.id === 'lan' ? 0.2 : 0.165)
    const split = a.spec.id === 'lan' ? w * 0.08 : 0
    for (const side of [-1, 1]) {
      const swing = side * Math.sin(stride) * power
      const foot = w * side * 0.15
      ctx.save()
      ctx.translate(foot, -hip)
      ctx.rotate(-swing * 0.43)
      ctx.scale(1 + 0.08 * swing, 1 + Math.min(0, swing) * 0.52)
      ctx.translate(-foot, hip)
      ctx.beginPath()
      ctx.rect(side < 0 ? -w / 2 : split, -hip - 1, w / 2 - side * split, hip + 1)
      ctx.clip()
      ctx.drawImage(image, -w / 2, -h, w, h)
      ctx.restore()
    }
    ctx.beginPath()
    ctx.rect(-w / 2, -h, w, h - hip + 1)
    ctx.clip()
    ctx.drawImage(image, -w / 2, -h, w, h)
    ctx.restore()
  }

  const fly = (a: typeof actors[number], side: number, p: number) => {
    // 先掠过夜空，再向中间俯冲，在双脚触地前收住速度。
    const path = (t: number) => {
      const bank = smooth(clamp(t / 0.48))
      const dive = smooth(clamp((t - 0.38) / 0.55))
      const startX = width * (0.5 + side * 0.49)
      const cruiseX = width * (0.5 + side * 0.19)
      const turn = smooth(clamp((t - 0.38) / 0.39))
      const x = mix(mix(startX, cruiseX, bank), a.x, turn)
        + side * Math.sin(turn * pi) * Math.min(width * 0.045, 45)
      const y = mix(mix(-a.h * 0.45, height * 0.26, 1 - (1 - clamp(t / 0.46)) ** 2), a.y - a.h / 2, dive)
      return { x, y }
    }
    const { x, y } = path(p)
    const scale = 0.52 + 0.48 * smooth(clamp(p * 2.8)) + Math.sin(pi * p) * 0.42 * (1 - smooth(clamp((p - 0.54) / 0.25)))
    const land = clamp((p - 0.92) / 0.08)
    const squash = Math.sin(land * pi) * 0.15
    const tint = side < 0 ? '#90e9ff' : '#ffd27c'
    ctx.save()
    const trail = clamp((0.9 - p) * 6)
    if (trail > 0) {
      ctx.lineCap = 'round'
      for (let i = 18; i > 0; i--) {
        const start = path(Math.max(0, p - i * 0.012))
        const end = path(Math.max(0, p - (i - 1) * 0.012))
        const weight = (19 - i) / 18
        ctx.globalAlpha = trail * weight * 0.8
        ctx.strokeStyle = tint
        ctx.lineWidth = 1 + weight * a.w * 0.085
        ctx.beginPath()
        ctx.moveTo(start.x, start.y)
        ctx.lineTo(end.x, end.y)
        ctx.stroke()
        ctx.fillStyle = i % 2 ? tint : '#fff9d4'
        const dx = Math.sin(i * 12.45 + p * 13) * a.w * 0.29
        const dy = Math.cos(i * 1.72) * a.h * 0.18
        ctx.beginPath()
        ctx.arc(start.x + dx, start.y + dy, 0.6 + weight * 1.6, 0, 2 * pi)
        ctx.fill()
      }
      ctx.globalAlpha = trail * 0.58
      glow(x, y, a.h, tint)
    }
    ctx.globalAlpha = 1
    if (p > 0.72) shadow(a.x, a.y, a.w, 0.32 * clamp((p - 0.72) * 5))
    if (land > 0) snowKick(a.x, a.y, a.w, land)
    ctx.translate(x, y + squash * a.h / 2)
    ctx.rotate(side * (0.28 * Math.cos(p * pi * 2.8) - 0.08) * trail)
    ctx.scale(scale + squash, scale - squash)
    ctx.drawImage(a.image, -a.w / 2, -a.h / 2, a.w, a.h)
    ctx.restore()
  }

  const draw = (ms: number) => {
    ctx.save()
    ctx.globalAlpha = 1
    const pulse = clamp((ms - 180) / 300) * clamp((1460 - ms) / 500)
    if (pulse > 0) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = pulse
      for (const door of [-1, 0, 1]) {
        glow(doorX(door), sill() - building.height * 0.025, building.height * 0.075, '#ff9f32')
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    for (const a of actors) {
      const entry = a.spec.entrance
      if (!a.image.naturalWidth || !a.h || ms < entry.start) continue
      const p = clamp((ms - entry.start) / (entry.end - entry.start))
      if (p === 1) {
        shadow(a.x, a.y, a.w, 0.32)
        ctx.drawImage(a.image, a.x - a.w / 2, a.y - a.h, a.w, a.h)
      } else if (entry.kind === 'fly') fly(a, entry.side, p)
      else run(a, entry, p)
    }
    ctx.restore()
  }

  return {
    measure,
    draw,
    loaded: () =>
      gate.complete &&
      gate.naturalWidth > 0 &&
      sprites.every(img => img.complete && img.naturalWidth > 0)
  }
}

// 共用一条时间轴。角色站定以后才允许放烟花，金字在第一轮齐射后揭幕。
export function createShow(
  sky: HTMLCanvasElement, foreground: HTMLCanvasElement, palace: HTMLElement,
  squad: HTMLElement, preview: boolean
) {
  const fireworks = createFireworks(sky, foreground, palace, squad)
  const ctx = foreground.getContext('2d')
  if (!fireworks || !ctx) return null
  const entrance = prepareEntrance(ctx, palace, squad)
  let measured = false
  let previous = -1

  type Cue = [number, number, number, ShellType, number]
  // 时间相对会合时刻，位置用屏幕比例表示。
  const cues: Cue[] = [
    [50, 0.5, 0.14, 'willow', 0],
    [120, 0.18, 0.24, 'pistil', 1], [145, 0.82, 0.24, 'pistil', 2],
    [360, 0.34, 0.15, 'star', 0], [420, 0.66, 0.15, 'heart', 3],
    [680, 0.08, 0.32, 'willow', 0], [750, 0.92, 0.31, 'willow', 0],
    [910, 0.46, 0.25, 'chrysanthemum', 4],
    [1380, 0.18, 0.18, 'willow', 0], [1430, 0.82, 0.2, 'pistil', 1],
    [1690, 0.30, 0.36, 'heart', 3], [1740, 0.7, 0.36, 'pistil', 2],
    [2340, 0.14, 0.25, 'pistil', 1], [2390, 0.86, 0.24, 'willow', 0]
  ]
  if (preview) cues.push(
    [3320, 0.25, 0.2, 'star', 0], [3490, 0.75, 0.18, 'heart', 3],
    [4210, 0.46, 0.14, 'willow', 0], [4500, 0.15, 0.26, 'pistil', 2],
    [4740, 0.85, 0.24, 'pistil', 1], [5470, 0.32, 0.29, 'heart', 3],
    [5570, 0.68, 0.28, 'pistil', 4], [5940, 0.18, 0.17, 'willow', 0],
    [6000, 0.82, 0.18, 'willow', 0], [6480, 0.5, 0.15, 'pistil', 1]
  )
  let next = 0
  const draw = (ms: number): Phase => {
    const elapsed = ms - GATHERED
    while (next < cues.length && cues[next][0] <= elapsed) {
      const [time, x, y, type, color] = cues[next++]
      if (elapsed - time < 300) fireworks.launchRocket(window.innerWidth * x, window.innerHeight * y, type, color)
    }
    fireworks.draw(ms - Math.max(0, previous))
    previous = ms
    if (ms < GATHERED) {
      if (!measured && entrance.loaded()) {
        entrance.measure()
        measured = true
      }
      if (measured) entrance.draw(ms)
      return 'arrival'
    }
    // 留住交接的这一帧，避免按钮挂载前合影突然闪空。
    if (measured) {
      entrance.draw(GATHERED)
      measured = false
    }
    return ms < REVEAL ? 'salute' : 'title'
  }
  const resize = () => {
    measured = false
    fireworks.resize()
  }
  return { draw, resize, launchRocket: fireworks.launchRocket }
}
