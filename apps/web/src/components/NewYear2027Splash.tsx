import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../haptics'
import { createFireworks, type ShellType } from './newyear-2027-fireworks'
import './newyear-2027-splash.css'

const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

type CharacterSpec = {
  id: 'man' | 'lan' | 'xi' | 'mei' | 'fei' | 'wolf'
  name: string
  shout: string
  tier: 'is-back' | 'is-mid' | 'is-center'
  delayMs: number
  bounceSec: number
  tiltDeg: number
  shell: ShellType
  palIdx: number
}

const SQUAD: CharacterSpec[] = [
  { id: 'man',  name: '慢羊羊', shout: '稳过!',     tier: 'is-back',   delayMs: 320, bounceSec: 1.62, tiltDeg: -2.4, shell: 'willow', palIdx: 0 },
  { id: 'lan',  name: '懒羊羊', shout: '开饭啦!',   tier: 'is-mid',    delayMs: 160, bounceSec: 1.24, tiltDeg:  3.2, shell: 'star',   palIdx: 0 },
  { id: 'xi',   name: '喜羊羊', shout: '2027冲呀!', tier: 'is-center', delayMs:  20, bounceSec: 1.08, tiltDeg: -3.8, shell: 'pistil', palIdx: 1 },
  { id: 'mei',  name: '美羊羊', shout: '新年美美!', tier: 'is-mid',    delayMs: 110, bounceSec: 1.26, tiltDeg:  2.8, shell: 'heart',  palIdx: 3 },
  { id: 'fei',  name: '沸羊羊', shout: '加油干!',   tier: 'is-back',   delayMs: 240, bounceSec: 1.18, tiltDeg: -3.0, shell: 'willow', palIdx: 1 },
  { id: 'wolf', name: '灰太狼', shout: '新年别跑!', tier: 'is-back',   delayMs: 390, bounceSec: 1.44, tiltDeg:  3.6, shell: 'pistil', palIdx: 4 }
]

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
  const [titleEntered, setTitleEntered] = useState(false)
  const [squadEntered, setSquadEntered] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.(MOTION_QUERY).matches)
  )

  const skyCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const palaceRef = useRef<HTMLDivElement | null>(null)
  const squadRef = useRef<HTMLDivElement | null>(null)
  const closingRef = useRef(false)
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

    const scene = createFireworks(sky, foreground, palace, squad)
    if (!scene) {
      setTitleEntered(true)
      setSquadEntered(true)
      return
    }
    const { draw, resize, burst, launchRocket } = scene
    launchRef.current = launchRocket
    window.addEventListener('resize', resize)

    // 定时烟花用视口比例定位，旋转屏幕后按新尺寸发射。
    const timers: number[] = []
    const schedule = (fn: (width: number, height: number) => void, ms: number) => {
      timers.push(window.setTimeout(() => fn(window.innerWidth, window.innerHeight), ms))
    }

    // 先亮起两侧烟花，再揭幕标题和角色。
    schedule((W, H) => {
      burst(W * 0.16, H * 0.22, 'pistil', 1)
      burst(W * 0.84, H * 0.22, 'willow', 0)
      launchRocket(W * 0.50, H * 0.14, 'willow', 0)
    }, 50)

    schedule((W, H) => {
      setTitleEntered(true)
      burst(W * 0.28, H * 0.30, 'willow', 0)
      burst(W * 0.72, H * 0.30, 'pistil', 2)
    }, 320)

    schedule((W, H) => {
      setSquadEntered(true)
      launchRocket(W * 0.14, H * 0.18, 'willow', 0)
      launchRocket(W * 0.86, H * 0.18, 'heart', 3)
    }, 720)

    // 应天门城楼后方五连发盛世大齐射
    const salvo: Array<[number, number, ShellType, number]> = [
      [0.14, 0.26, 'pistil', 1],
      [0.30, 0.16, 'willow', 0],
      [0.50, 0.18, 'star', 0],
      [0.70, 0.16, 'heart', 3],
      [0.86, 0.26, 'pistil', 2]
    ]
    salvo.forEach(([xr, yr, sh, pi], idx) => {
      schedule((W, H) => launchRocket(W * xr, H * yr, sh, pi), 1520 + idx * 95)
    })

    schedule((W, H) => {
      launchRocket(W * 0.22, H * 0.20, 'willow', 0)
      launchRocket(W * 0.50, H * 0.14, 'pistil', 4)
      launchRocket(W * 0.78, H * 0.20, 'willow', 0)
    }, 2950)

    if (previewMode) {
      schedule((W, H) => {
        launchRocket(W * 0.20, H * 0.17, 'heart', 3)
        launchRocket(W * 0.80, H * 0.17, 'star', 0)
      }, 4900)
      schedule((W, H) => {
        launchRocket(W * 0.34, H * 0.16, 'willow', 0)
        launchRocket(W * 0.66, H * 0.16, 'pistil', 1)
      }, 6800)
      schedule((W, H) => {
        launchRocket(W * 0.50, H * 0.15, 'willow', 0)
      }, 8300)
    }

    let lastTime = performance.now()
    let rafId = 0
    const render = (now: number) => {
      draw(Math.max(0, now - lastTime))
      lastTime = now
      rafId = window.requestAnimationFrame(render)
    }
    rafId = window.requestAnimationFrame(render)

    return () => {
      launchRef.current = null
      window.cancelAnimationFrame(rafId)
      timers.forEach((id) => window.clearTimeout(id))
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
      onPointerDown={reducedMotion ? undefined : handleSkyTap}
    >
      {/* L0 + L1：星夜与盛世烟花（位于应天门城楼背后！） */}
      {!reducedMotion ? <canvas ref={skyCanvasRef} className="ny27-sky-canvas" aria-hidden="true" /> : null}

      {/* L2：洛阳应天门雪夜实景层（顶部天空透明，烟花从飞檐背后升起炸开） */}
      <div className="ny27-palace-stage" ref={palaceRef} aria-hidden="true">
        <img
          className="ny27-palace-img"
          src={assetUrl('yingtianmen-palace.webp')}
          alt=""
          draggable={false}
        />
        <div className="ny27-plaza-vignette" />
      </div>

      {/* L3：鎏金立体书法标题 + 洛阳应天门副标 */}
      <div className={`ny27-title-stage${titleEntered || reducedMotion ? ' is-show' : ''}`}>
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
          {SQUAD.map((char) => (
            <button
              key={reducedMotion ? `still-${char.id}` : char.id}
              type="button"
              className={`ny27-char ${char.tier}${squadEntered || reducedMotion ? ' is-entered' : ''}`}
              style={{
                '--ny-delay': `${char.delayMs}ms`,
                '--ny-bdur': `${char.bounceSec}s`,
                '--ny-tilt': `${char.tiltDeg}deg`
              } as CSSProperties}
              disabled={reducedMotion}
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
