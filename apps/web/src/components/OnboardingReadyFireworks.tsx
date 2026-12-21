import { useEffect, useRef } from 'react'

type ParticleKind = 'bokeh' | 'bead' | 'star'

interface BurstParticle {
  angle: number
  speedScale: number
  lifeEnd: number
  size: number
  colorIndex: number
  kind: ParticleKind
  shimmerPhase: number
  shimmerFreq: number
  driftBiasX: number
  gravityScale: number
}

interface LightBurstCluster {
  centerX: number
  centerY: number
  startMs: number
  durationMs: number
  radiusScale: number
  particles: BurstParticle[]
}

interface AmbientMote {
  baseX: number
  baseY: number
  size: number
  colorIndex: number
  kind: ParticleKind
  phaseOffset: number
  swayX: number
  riseY: number
  peakAlpha: number
}

const PALETTE = [
  '#38BDF8', // Crystal Sky
  '#818CF8', // Iris Periwinkle
  '#A855F7', // Soft Orchid
  '#F472B6', // Rose Quartz
  '#FB923C', // Warm Apricot
  '#FBBF24', // Champagne Gold
  '#34D399', // Mint Pearl
  '#FFFFFF'  // Pure Pearl Core
] as const

function seededUnit(seed: number, index: number, salt: number): number {
  const raw = Math.sin(seed * 12.9898 + index * 78.233 + salt * 37.719) * 43758.5453
  return raw - Math.floor(raw)
}

function buildCluster(
  centerX: number,
  centerY: number,
  startMs: number,
  durationMs: number,
  radiusScale: number,
  paletteIndices: number[],
  count: number,
  seed: number
): LightBurstCluster {
  const particles: BurstParticle[] = []
  for (let i = 0; i < count; i++) {
    const roll = seededUnit(seed, i, 6)
    const kind: ParticleKind = roll < 0.22 ? 'bokeh' : roll < 0.72 ? 'bead' : 'star'
    const angleJitter = (seededUnit(seed, i, 1) - 0.5) * 0.42
    const angle = (2 * Math.PI * i) / count + angleJitter
    const speedScale =
      kind === 'bokeh'
        ? 0.35 + 0.55 * seededUnit(seed, i, 2)
        : kind === 'bead'
          ? 0.55 + 0.65 * seededUnit(seed, i, 2)
          : 0.48 + 0.72 * seededUnit(seed, i, 2)
    const size =
      kind === 'bokeh'
        ? 8.5 + 10.5 * seededUnit(seed, i, 5)
        : kind === 'bead'
          ? 3.0 + 3.4 * seededUnit(seed, i, 5)
          : 4.4 + 4.6 * seededUnit(seed, i, 5)
    const colorIndex = paletteIndices[(i + Math.floor(seededUnit(seed, i, 7) * paletteIndices.length)) % paletteIndices.length]
    particles.push({
      angle,
      speedScale,
      lifeEnd: 0.66 + 0.34 * seededUnit(seed, i, 3),
      size,
      colorIndex,
      kind,
      shimmerPhase: seededUnit(seed, i, 4) * Math.PI * 2,
      shimmerFreq: 10 + 12 * seededUnit(seed, i, 8),
      driftBiasX: (seededUnit(seed, i, 9) - 0.5) * 18,
      gravityScale: kind === 'bokeh' ? -0.18 : kind === 'bead' ? 0.48 : 0.26
    })
  }
  return { centerX, centerY, startMs, durationMs, radiusScale, particles }
}

const CLUSTERS: LightBurstCluster[] = [
  buildCluster(0.5, 0.34, 90, 2500, 0.38, [0, 1, 2, 5, 7], 48, 19),
  buildCluster(0.78, 0.24, 380, 2300, 0.27, [3, 4, 5, 7], 32, 47),
  buildCluster(0.22, 0.28, 700, 2350, 0.27, [0, 1, 6, 7], 32, 83),
  buildCluster(0.72, 0.48, 1080, 2200, 0.24, [0, 2, 6, 7], 28, 117),
  buildCluster(0.24, 0.49, 1420, 2200, 0.22, [2, 3, 4, 7], 26, 151)
]

const AMBIENT_MOTES: AmbientMote[] = Array.from({ length: 24 }, (_, i) => {
  const roll = seededUnit(211, i, 1)
  const kind: ParticleKind = roll < 0.38 ? 'bokeh' : roll < 0.72 ? 'bead' : 'star'
  return {
    baseX: 0.08 + 0.84 * seededUnit(211, i, 2),
    baseY: 0.14 + 0.64 * seededUnit(211, i, 3),
    size: kind === 'bokeh' ? 6 + 9 * seededUnit(211, i, 4) : 2.6 + 3.2 * seededUnit(211, i, 4),
    colorIndex: i % PALETTE.length,
    kind,
    phaseOffset: seededUnit(211, i, 5) * Math.PI * 2,
    swayX: 8 + 14 * seededUnit(211, i, 6),
    riseY: 12 + 18 * seededUnit(211, i, 7),
    peakAlpha: kind === 'bokeh' ? 0.28 : 0.62
  }
})

function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  if (r <= 0.4 || alpha <= 0.01) return
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha))

  // Soft outer halo
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.9)
  halo.addColorStop(0, color)
  halo.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = halo
  ctx.globalAlpha = Math.min(1, alpha * 0.46)
  ctx.beginPath()
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2)
  ctx.fill()

  // Crisp 4-point diamond star
  const inner = r * 0.26
  const traceStar = (scale: number) => {
    const o = r * scale
    const inn = inner * scale
    ctx.beginPath()
    ctx.moveTo(0, -o)
    ctx.quadraticCurveTo(inn * 0.45, -inn * 0.45, o, 0)
    ctx.quadraticCurveTo(inn * 0.45, inn * 0.45, 0, o)
    ctx.quadraticCurveTo(-inn * 0.45, inn * 0.45, -o, 0)
    ctx.quadraticCurveTo(-inn * 0.45, -inn * 0.45, 0, -o)
    ctx.closePath()
  }

  ctx.globalAlpha = Math.min(1, alpha * 0.88)
  ctx.fillStyle = color
  traceStar(1)
  ctx.fill()

  ctx.globalAlpha = Math.min(1, alpha * 0.96)
  ctx.fillStyle = '#FFFFFF'
  traceStar(0.55)
  ctx.fill()

  ctx.restore()
}

function drawGlowCircle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, soft: boolean) {
  if (r <= 0.4 || alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha))
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  if (soft) {
    g.addColorStop(0, color)
    g.addColorStop(0.52, color)
    g.addColorStop(1, 'rgba(255,255,255,0)')
  } else {
    g.addColorStop(0, '#FFFFFF')
    g.addColorStop(0.38, color)
    g.addColorStop(1, 'rgba(255,255,255,0)')
  }
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function OnboardingReadyFireworks({ disabled }: { disabled?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (disabled) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const startTs = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
    }

    resize()
    window.addEventListener('resize', resize)

    const render = (now: number) => {
      const elapsed = now - startTs
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      const minDim = Math.min(w, h)
      ctx.clearRect(0, 0, w, h)

      // 1. Expanding pastel rings + optical particle bursts
      for (const cluster of CLUSTERS) {
        const local = elapsed - cluster.startMs
        if (local <= 0 || local > cluster.durationMs) continue
        const pNorm = local / cluster.durationMs
        const cx = cluster.centerX * w
        const cy = cluster.centerY * h
        const maxR = minDim * cluster.radiusScale

        // Soft shockwave ring on burst ignition
        if (pNorm < 0.55) {
          const ringT = pNorm / 0.55
          const ringEase = 1 - Math.pow(1 - ringT, 3)
          const ringAlpha = (1 - ringT) * 0.24
          ctx.save()
          ctx.strokeStyle = PALETTE[cluster.particles[0].colorIndex]
          ctx.globalAlpha = ringAlpha
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.arc(cx, cy, maxR * 0.72 * ringEase, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }

        for (const pt of cluster.particles) {
          if (pNorm > pt.lifeEnd) continue
          const life = pNorm / pt.lifeEnd
          const drag = 1 - Math.exp(-3.4 * life)
          const dist = maxR * pt.speedScale * drag
          const x = cx + Math.cos(pt.angle) * dist + pt.driftBiasX * life
          const y = cy + Math.sin(pt.angle) * dist + pt.gravityScale * 34 * life * life
          const fadeIn = Math.min(1, life / 0.14)
          const fadeOut = Math.max(0, 1 - Math.max(0, (life - 0.42) / 0.58))
          const shimmer = 0.72 + 0.28 * Math.sin(pt.shimmerPhase + life * pt.shimmerFreq)
          const alpha = fadeIn * fadeOut * shimmer
          const color = PALETTE[pt.colorIndex]
          const r = pt.size * (0.72 + 0.38 * (1 - life * 0.55))

          if (pt.kind === 'bokeh') {
            drawGlowCircle(ctx, x, y, r, color, alpha * 0.42, true)
          } else if (pt.kind === 'bead') {
            drawGlowCircle(ctx, x, y, r, color, alpha * 0.92, false)
          } else {
            drawFourPointStar(ctx, x, y, r, color, alpha * 0.92)
          }
        }
      }

      // 2. Gentle ambient floating motes so the stage stays alive after bursts settle
      const ambientFade = Math.min(1, Math.max(0, (elapsed - 400) / 1000))
      const phase = (elapsed / 7200) * Math.PI * 2
      if (ambientFade > 0.01) {
        for (const m of AMBIENT_MOTES) {
          const x = m.baseX * w + Math.sin(phase + m.phaseOffset) * m.swayX
          const y = m.baseY * h + Math.cos(phase * 0.8 + m.phaseOffset) * m.riseY
          const pulse = 0.55 + 0.45 * Math.sin(phase * 1.6 + m.phaseOffset)
          const alpha = m.peakAlpha * pulse * ambientFade
          const color = PALETTE[m.colorIndex]
          if (m.kind === 'bokeh') drawGlowCircle(ctx, x, y, m.size, color, alpha, true)
          else if (m.kind === 'bead') drawGlowCircle(ctx, x, y, m.size, color, alpha, false)
          else drawFourPointStar(ctx, x, y, m.size * 1.25, color, alpha)
        }
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [disabled])

  if (disabled) return null
  return <canvas ref={canvasRef} className="oobe-ready-canvas" aria-hidden="true" />
}
