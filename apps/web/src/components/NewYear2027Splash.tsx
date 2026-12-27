import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../haptics'
import type { ShellType } from './newyear-2027-fireworks'
import { createShow, SQUAD, type CharacterSpec, type Phase } from './newyear-2027-show'
import './newyear-2027-splash.css'

const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function assetUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/')
  return `${base}newyear2027/${file}`
}

export type NewYear2027SplashProps = {
  /** 手动预览模式时停留更久，方便互动点击 */
  previewMode?: boolean
  onFinish: () => void
}

export default function NewYear2027Splash({ previewMode = false, onFinish }: NewYear2027SplashProps) {
  const durationSec = previewMode ? 10 : 6
  const [fading, setFading] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(durationSec)
  const [phase, setPhase] = useState<Phase>('arrival')
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.(MOTION_QUERY).matches)
  )

  const assembled = reducedMotion || phase !== 'arrival'
  const skyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const palaceRef = useRef<HTMLDivElement | null>(null)
  const squadRef = useRef<HTMLDivElement | null>(null)
  const closingRef = useRef(false)
  const startedAt = useRef<number | null>(null)
  const launchRef = useRef<((x: number, y: number, shell?: ShellType, palIdx?: number) => void) | null>(null)
  const onFinishRef = useRef(onFinish)
  onFinishRef.current = onFinish

  const dismiss = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    setFading(true)
  }, [])

  useEffect(() => {
    const media = window.matchMedia?.(MOTION_QUERY)
    if (!media) return
    const update = () => setReducedMotion(media.matches)
    update()
    if (media.addEventListener) {
      media.addEventListener('change', update)
      return () => media.removeEventListener('change', update)
    }
    media.addListener(update)
    return () => media.removeListener(update)
  }, [])

  // 关闭与动效分开计时，切换系统设置不会重置倒数或延长开屏。
  useEffect(() => {
    if (fading) {
      const finish = window.setTimeout(() => onFinishRef.current(), reducedMotion ? 0 : 620)
      return () => window.clearTimeout(finish)
    }
  }, [fading, reducedMotion])

  useEffect(() => {
    if (fading) return
    startedAt.current ??= performance.now()
    let left = durationSec
    const countdown = window.setInterval(() => {
      left -= 1
      if (left > 0) setSecondsLeft(left)
      else dismiss()
    }, 1000)
    return () => window.clearInterval(countdown)
  }, [dismiss, durationSec, fading])

  useEffect(() => {
    const palace = palaceRef.current
    const squad = squadRef.current
    const sky = skyCanvasRef.current
    const foreground = fgCanvasRef.current
    if (reducedMotion || fading || !sky || !foreground || !palace || !squad) return

    const scene = createShow(sky, foreground, palace, squad, previewMode)
    if (!scene) {
      setPhase('title')
      return
    }

    const { draw, resize, launchRocket } = scene
    launchRef.current = launchRocket
    window.addEventListener('resize', resize)
    let previous: Phase | null = null
    const start = startedAt.current ?? performance.now()
    let rafId = 0
    const render = (now: number) => {
      const next = draw(Math.max(0, now - start))
      if (previous !== next) {
        previous = next
        setPhase(next)
      }
      rafId = window.requestAnimationFrame(render)
    }
    rafId = window.requestAnimationFrame(render)

    return () => {
      launchRef.current = null
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      palace.style.removeProperty('--palace-bright')
      palace.style.removeProperty('--palace-glow')
      squad.style.removeProperty('--fw-bright')
      squad.style.removeProperty('--fw-glow')
    }
  }, [reducedMotion, previewMode, fading])

  const handleSkyTap = (e: PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('button')) return
    const h = window.innerHeight
    const y = Math.min(h * 0.46, Math.max(h * 0.10, e.clientY))
    launchRef.current?.(e.clientX, y)
    haptic('light')
  }

  const handleCharTap = (char: CharacterSpec, e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    haptic('medium')
    e.currentTarget.classList.add('is-leaping')
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const h = window.innerHeight
    launchRef.current?.(cx, h * (0.14 + Math.random() * 0.16), char.shell, char.palIdx)
  }

  const content = (
    <div
      className={`ny27-splash${fading ? ' is-fading' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="洛阳应天门 · 2027 新年快乐开屏"
      onPointerDown={assembled && !reducedMotion ? handleSkyTap : undefined}
    >
      {/* L0 + L1：星夜与盛世烟花（位于应天门城楼背后！） */}
      {!reducedMotion ? <canvas ref={skyCanvasRef} className="ny27-sky-canvas" aria-hidden="true" /> : null}

      {/* L2：洛阳应天门雪夜实景层（顶部天空透明，烟花从飞檐背后升起炸开） */}
      <div className="ny27-palace-stage" ref={palaceRef} aria-hidden="true">
        <img
          className="ny27-palace-img"
          src={assetUrl('yingtianmen-palace.webp')}
          width={1440}
          height={556}
          alt=""
          draggable={false}
        />
        <div className="ny27-plaza-vignette" />
      </div>

      {/* L3：鎏金立体书法标题 + 洛阳应天门副标 */}
      <div className={`ny27-title-stage${phase === 'title' || reducedMotion ? ' is-show' : ''}`}>
        <div className="ny27-title-aura" aria-hidden="true" />
        <div className="ny27-title-frame">
          <img
            className="ny27-title-img"
            src={assetUrl('title-2027.webp')}
            alt="2027 新年快乐"
            draggable={false}
          />
        </div>
        <div className="ny27-pill">
          <i aria-hidden="true" />
          <span>洛阳 · 应天门 · 科小喵 2027 跨年献礼</span>
          <i aria-hidden="true" />
        </div>
        {!reducedMotion && <div className="ny27-desc">新岁启封 · 喜气“羊羊” · 轻触夜空放烟花</div>}
      </div>

      {/* L4：6 位贺岁伙伴（立足应天门微雪御道，支持点触互动） */}
      <div className="ny27-squad-stage">
        <div className="ny27-squad" ref={squadRef}>
          {SQUAD.map((char, index) => (
            <button
              key={reducedMotion ? `still-${char.id}` : char.id}
              type="button"
              className={`ny27-char ${char.tier}${assembled ? ' is-entered' : ''}`}
              style={{
                '--ny-delay': `${Math.abs(index - 2.5) * 60}ms`,
                '--ny-bdur': `${char.bounceSec}s`,
                '--ny-tilt': `${char.tiltDeg}deg`
              } as CSSProperties}
              disabled={!assembled || reducedMotion}
              onClick={(e) => handleCharTap(char, e)}
              onAnimationEnd={(e) => {
                if (e.animationName === 'ny27Leap') e.currentTarget.classList.remove('is-leaping')
              }}
              aria-label={reducedMotion ? char.name : `${char.name}，点击互动放烟花`}
            >
              <span className="ny27-figure">
                <span className="ny27-shout">{char.shout}</span>
                <img className="ny27-char-img" src={assetUrl(`${char.id}.webp`)} alt={char.name} draggable={false} />
              </span>
              <span className="ny27-shadow" aria-hidden="true" />
              <span className="ny27-name">{char.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* L5：前景轻雪与暖金流火 */}
      {!reducedMotion ? <canvas ref={fgCanvasRef} className="ny27-fg-canvas" aria-hidden="true" /> : null}

      {/* 右上角跳过按钮 */}
      <button
        type="button"
        className="ny27-skip"
        onClick={(e) => {
          e.stopPropagation()
          if (!reducedMotion) haptic('light')
          dismiss()
        }}
      >
        <span>{previewMode ? '关闭预览' : '跳过'}</span>
        <em>{secondsLeft}s</em>
      </button>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}
