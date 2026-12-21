import './onboarding-oobe.css'
import { useCallback, useEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react'
import appIconUrl from '../assets/app-icon.png'
import {
  getNativePushStatus,
  isAndroidNativePushSupported,
  openNativeDndSettings,
  openNativeExactAlarmSettings,
  readNativePushPrefs,
  requestNativePushPermission,
  writeNativePushPrefs,
  type NativePushPrefs,
  type NativePushStatus
} from '../android/lib/native-push'
import {
  COLLEGES,
  MAX_SUBSCRIBED_COLLEGES,
  readSubscribedColleges,
  sanitizeCollegeIds,
  writeSubscribedColleges
} from '../college-notices'
import { useGlassMode } from '../glass-mode'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import { applyTheme, prefersReducedMotion, readTheme, type Theme } from '../theme'
import { FEATURE_SLIDE_COUNT, OnboardingFeaturePager } from './OnboardingFeaturePager'
import { OnboardingReadyFireworks } from './OnboardingReadyFireworks'
import { Modal } from './ui'

export type OnboardingRevealAction = 'bind' | 'demo' | 'skip'

export type OnboardingProps = {
  step: number
  replayMode?: boolean
  onStepChange: (step: number) => void
  onBindAccount: () => void
  onStartDemo: () => void
  onSkip: () => void
  onRevealComplete?: (sourceRect: DOMRect | null, action: OnboardingRevealAction) => void
  revealingUnder?: boolean
  theme?: Theme
  onChangeTheme?: (t: Theme) => void
  subscribedColleges?: string[]
  onChangeSubscribedColleges?: (ids: string[]) => void
  pushPrefs?: NativePushPrefs
  onChangePushPrefs?: (next: NativePushPrefs) => void
}

const MAP_CAMPUS_KEY = 'haust-map-campus'
const LEAD_OPTIONS = [5, 10, 15, 20, 30] as const

/**
 * 9 幕完整引导（仿 ColorOS 17 / SleepDown 架构）：
 * 0: Opening | 1: Agreement | 2: Features | 3: VisualStyle | 4: Appearance & Campus
 * 5: Notifications & Live | 6: Permissions | 7: Edu Login Choice | 8: Ready (Fireworks + Capsule Reveal)
 */
const TOTAL_STEPS = 9
const STEP_READY = 8

const STEP_HEADERS: Record<number, { icon: string; tone: string; title: string }> = {
  1: { icon: 'shield', tone: 'blue', title: '协议与声明' },
  2: { icon: 'sparkles', tone: 'sky', title: '认识科小喵' },
  3: { icon: 'grid', tone: 'indigo', title: '选择视觉风格' },
  4: { icon: 'monitor', tone: 'blue', title: '外观与校区' },
  5: { icon: 'bell', tone: 'sky', title: '通知与实时活动' },
  6: { icon: 'storage', tone: 'blue', title: '权限授权' },
  7: { icon: 'cap', tone: 'indigo', title: '教务账号登录' }
}

const THEMES = [
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
  { value: 'system', label: '跟随系统', icon: 'monitor' }
] as const

const CAMPUSES = [
  { id: 'kaiyuan' as const, name: '开元校区', sub: '公教 / 图书馆 / 乾嘉菁德' },
  { id: 'xiyuan' as const, name: '西苑校区', sub: '1–11 号楼 / 天桥操场 / 南北苑' }
] as const

type TapRipple = { id: number; x: number; y: number }

function readInitialCampus(): 'kaiyuan' | 'xiyuan' {
  try {
    return localStorage.getItem(MAP_CAMPUS_KEY) === 'xiyuan' ? 'xiyuan' : 'kaiyuan'
  } catch {
    return 'kaiyuan'
  }
}

export function Onboarding({
  step,
  replayMode = false,
  onStepChange,
  onBindAccount,
  onStartDemo,
  onSkip,
  onRevealComplete,
  revealingUnder = false,
  theme,
  onChangeTheme,
  subscribedColleges,
  onChangeSubscribedColleges,
  pushPrefs: externalPushPrefs,
  onChangePushPrefs
}: OnboardingProps) {
  const [localTheme, setLocalTheme] = useState<Theme>(readTheme)
  const [glassMode, setGlassMode] = useGlassMode()
  const [campus, setCampus] = useState<'kaiyuan' | 'xiyuan'>(readInitialCampus)
  const [localColleges, setLocalColleges] = useState<string[]>(readSubscribedColleges)
  const [collegeQuery, setCollegeQuery] = useState('')
  const [featurePage, setFeaturePage] = useState(0)
  const [localPushPrefs, setLocalPushPrefs] = useState<NativePushPrefs>(readNativePushPrefs)
  const [permStatus, setPermStatus] = useState<NativePushStatus | null>(null)
  const [geoGranted, setGeoGranted] = useState<'unknown' | 'granted' | 'denied'>('unknown')
  const [wantLogin, setWantLogin] = useState(true)
  const [readyChars, setReadyChars] = useState(0)
  const [privacyOpen, setPrivacyOpen] = useState(false)

  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [dragOffsetX, setDragOffsetX] = useState(0)
  const [tapRipples, setTapRipples] = useState<TapRipple[]>([])
  const [bloomDone, setBloomDone] = useState(false)

  const swipeRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null)
  const prevStepRef = useRef(0)
  const rippleIdRef = useRef(1)

  const currentStep = Math.max(0, Math.min(TOTAL_STEPS - 1, Math.floor(step) || 0))
  const isOpening = currentStep === 0
  const isReady = currentStep === STEP_READY
  const shell: 'opening' | 'steps' | 'ready' = isOpening ? 'opening' : isReady ? 'ready' : 'steps'
  const activeTheme = theme ?? localTheme
  const activeColleges = sanitizeCollegeIds(subscribedColleges ?? localColleges)
  const activePushPrefs = externalPushPrefs ?? localPushPrefs
  const reduced = prefersReducedMotion()
  const readyLabel = '一切准备就绪'

  useEffect(() => {
    if (currentStep !== prevStepRef.current) {
      setDirection(currentStep > prevStepRef.current ? 'forward' : 'back')
      prevStepRef.current = currentStep
    }
  }, [currentStep])

  useEffect(() => {
    if (!isOpening) {
      setBloomDone(true)
      return
    }
    const timer = window.setTimeout(() => setBloomDone(true), 1250)
    return () => window.clearTimeout(timer)
  }, [isOpening])

  // Ready stage typewriter reveal for "一切准备就绪"
  useEffect(() => {
    if (!isReady) {
      setReadyChars(0)
      return
    }
    if (reduced) {
      setReadyChars(readyLabel.length)
      return
    }
    setReadyChars(0)
    const timers: number[] = []
    for (let i = 1; i <= readyLabel.length; i++) {
      timers.push(window.setTimeout(() => setReadyChars(i), 160 + i * 95))
    }
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [isReady, reduced])

  const refreshPermissions = useCallback(async () => {
    if (isAndroidNativePushSupported()) {
      const st = await getNativePushStatus().catch(() => null)
      if (st) setPermStatus(st)
    }
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({ name: 'geolocation' as PermissionName })
        if (res.state === 'granted') setGeoGranted('granted')
        else if (res.state === 'denied') setGeoGranted('denied')
      }
    } catch {
      // ignore unsupported permissions API
    }
  }, [])

  useEffect(() => {
    if (currentStep !== 5 && currentStep !== 6) return
    void refreshPermissions()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshPermissions()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [currentStep, refreshPermissions])

  const updatePushPrefs = (patch: Partial<NativePushPrefs>) => {
    haptic('light')
    const next = writeNativePushPrefs({ ...activePushPrefs, ...patch })
    setLocalPushPrefs(next)
    onChangePushPrefs?.(next)
  }

  const chooseTheme = (next: Theme) => {
    if (next === activeTheme) return
    haptic('light')
    setLocalTheme(next)
    applyTheme(next)
    onChangeTheme?.(next)
  }

  const chooseCampus = (next: 'kaiyuan' | 'xiyuan') => {
    if (next === campus) return
    haptic('light')
    setCampus(next)
    try {
      localStorage.setItem(MAP_CAMPUS_KEY, next)
    } catch {
      // ignore
    }
  }

  const toggleCollege = (id: string) => {
    haptic('light')
    let next: string[]
    if (activeColleges.includes(id)) {
      next = activeColleges.filter((c) => c !== id)
    } else {
      if (activeColleges.length >= MAX_SUBSCRIBED_COLLEGES) return
      next = [...activeColleges, id]
    }
    const clean = writeSubscribedColleges(next)
    setLocalColleges(clean)
    onChangeSubscribedColleges?.(clean)
  }

  const goStep = (next: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_STEPS - 1, next))
    if (clamped === currentStep) return
    setDirection(clamped > currentStep ? 'forward' : 'back')
    prevStepRef.current = clamped
    haptic('light')
    onStepChange(clamped)
  }

  const triggerExit = (action: OnboardingRevealAction, el?: HTMLElement | null) => {
    haptic('light')
    if (onRevealComplete) {
      const rect = el ? el.getBoundingClientRect() : null
      onRevealComplete(rect, action)
      return
    }
    if (action === 'bind') onBindAccount()
    else if (action === 'demo') onStartDemo()
    else onSkip()
  }

  const handleOpeningSurfaceTap = (e: MouseEvent<HTMLDivElement>) => {
    if (!isOpening || !bloomDone || glassMode === 'lite') return
    if ((e.target as HTMLElement)?.closest('button')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const id = rippleIdRef.current++
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setTapRipples((prev) => [...prev.slice(-2), { id, x, y }])
    window.setTimeout(() => {
      setTapRipples((prev) => prev.filter((r) => r.id !== id))
    }, 1150)
  }

  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (isOpening || isReady || currentStep === 2 || e.touches.length !== 1) return
    const t = e.touches[0]
    swipeRef.current = { x: t.clientX, y: t.clientY, locked: null }
  }

  const onTouchMove = (e: TouchEvent<HTMLElement>) => {
    const s = swipeRef.current
    if (!s || e.touches.length !== 1) return
    const t = e.touches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    if (!s.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) s.locked = 'h'
      else if (Math.abs(dy) > 10) s.locked = 'v'
    }
    if (s.locked === 'h') {
      const atEdge = (dx > 0 && currentStep <= 1) || (dx < 0 && currentStep >= STEP_READY - 1)
      const damped = atEdge ? dx * 0.2 : Math.max(-88, Math.min(88, dx * 0.42))
      setDragOffsetX(damped)
    }
  }

  const onTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const s = swipeRef.current
    swipeRef.current = null
    setDragOffsetX(0)
    if (!s || s.locked !== 'h') return
    const dx = e.changedTouches[0].clientX - s.x
    if (Math.abs(dx) < 52) return
    if (dx < 0 && currentStep < STEP_READY) goStep(currentStep + 1)
    else if (dx > 0 && currentStep > 1) goStep(currentStep - 1)
  }

  const requestGeoPermission = () => {
    haptic('light')
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      () => setGeoGranted('granted'),
      () => setGeoGranted('denied'),
      { enableHighAccuracy: false, timeout: 8000 }
    )
  }

  const filteredColleges = collegeQuery.trim()
    ? COLLEGES.filter(
        (c) =>
          c.shortName.includes(collegeQuery.trim()) ||
          c.id.toLowerCase().includes(collegeQuery.trim().toLowerCase())
      )
    : COLLEGES

  // Compute global hairline progress (steps 1..7 + featurePage sub-progress)
  const progressPct = (() => {
    if (currentStep <= 0) return 0
    if (currentStep === 1) return 14
    if (currentStep === 2) return 22 + Math.round(((featurePage + 1) / FEATURE_SLIDE_COUNT) * 18)
    if (currentStep === 3) return 50
    if (currentStep === 4) return 64
    if (currentStep === 5) return 76
    if (currentStep === 6) return 88
    if (currentStep === 7) return 96
    return 100
  })()

  const headerInfo = STEP_HEADERS[currentStep]

  const primaryLabel =
    currentStep === 1
      ? '同意并继续'
      : currentStep === 2
        ? featurePage < FEATURE_SLIDE_COUNT - 1
          ? '下一个'
          : '继续'
        : currentStep === 6 && replayMode
          ? '完成设置'
          : currentStep === 7
            ? wantLogin && !replayMode
              ? '完成并准备登录'
              : '完成设置'
            : '继续'

  const handlePrimaryClick = () => {
    if (currentStep === 2 && featurePage < FEATURE_SLIDE_COUNT - 1) {
      haptic('light')
      setFeaturePage((p) => p + 1)
      return
    }
    if (currentStep === 6 && replayMode) {
      goStep(STEP_READY)
      return
    }
    goStep(currentStep + 1)
  }

  const handleSecondaryClick = (el: HTMLElement) => {
    if (currentStep === 1) {
      triggerExit('skip', el)
      return
    }
    if (currentStep === 7) {
      setWantLogin(false)
      goStep(STEP_READY)
      return
    }
    goStep(STEP_READY)
  }

  const cycleLeadMinutes = () => {
    const idx = LEAD_OPTIONS.indexOf(activePushPrefs.courseLeadMinutes as (typeof LEAD_OPTIONS)[number])
    const nextMin = LEAD_OPTIONS[(idx + 1) % LEAD_OPTIONS.length]
    updatePushPrefs({ courseLeadMinutes: nextMin })
  }

  return (
    <div
      className={`oobe oobe-liquid oobe-cos${isOpening && !bloomDone && glassMode !== 'lite' ? ' is-blooming' : ''}${revealingUnder ? ' is-revealing-under' : ''}`}
      data-shell={shell}
      role="region"
      aria-label="欢迎使用科小喵"
      onClick={handleOpeningSurfaceTap}
    >
      {/* 共享呼吸极光背景（纯软边 radial-gradient，零 filter:blur GPU 瓶颈） */}
      <div className="oobe-aurora-layer" aria-hidden="true">
        <span className="oobe-aurora-orb is-top-sky" />
        <span className="oobe-aurora-orb is-top-peach" />
        <span className="oobe-aurora-orb is-top-orchid" />
        <span className="oobe-aurora-orb is-bot-violet" />
        <span className="oobe-aurora-orb is-bot-peach" />
        <span className="oobe-aurora-orb is-bot-blue" />
      </div>

      {/* 开场中心光核与水波纹（配合 .oobe-opening 的同心圆 clip-path 破开） */}
      {isOpening && !bloomDone && glassMode !== 'lite' ? (
        <div className="oobe-bloom-stage" aria-hidden="true">
          <span className="oobe-bloom-core" />
          <span className="oobe-ripple-ring is-primary" />
          <span className="oobe-ripple-ring is-wake" />
        </div>
      ) : null}

      {/* 点击空白处触发的交互水波纹 */}
      {tapRipples.map((r) => (
        <span
          key={r.id}
          className="oobe-tap-ripple"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
          aria-hidden="true"
        />
      ))}

      {/* ===== Step 0: 开屏欢迎幕 ===== */}
      {isOpening ? (
        <div className="oobe-opening">
          <div className="oobe-opening-top">
            <button
              type="button"
              className="oobe-skip oobe-opening-skip"
              onClick={(e) => triggerExit('skip', e.currentTarget)}
            >
              {replayMode ? '关闭' : '跳过'}
            </button>
          </div>

          <div className="oobe-opening-hero">
            <span className="oobe-opening-eyebrow">欢迎使用</span>
            <div className="oobe-opening-icon-wrap">
              <span className="oobe-opening-icon-aura" aria-hidden="true" />
              <img src={appIconUrl} alt="科小喵图标" className="oobe-opening-icon" />
            </div>
            <h1 className="oobe-opening-title">科小喵</h1>
            <p className="oobe-opening-sub">河南科技大学校园助手</p>
          </div>

          <div className="oobe-opening-bottom">
            <p className="oobe-opening-hello">你好</p>
            <button
              type="button"
              className="oobe-glass-capsule"
              aria-label="开始设置科小喵"
              onClick={() => goStep(1)}
            >
              <Icon name="arrowRight" />
            </button>
          </div>
        </div>
      ) : null}

      {/* ===== Step 1..7: ColorOS 统一引导步骤壳体 ===== */}
      {!isOpening && !isReady ? (
        <>
          <header className="oobe-cos-top">
            <button
              type="button"
              className="oobe-cos-back"
              aria-label="返回上一步"
              onClick={() => {
                if (currentStep === 2 && featurePage > 0) {
                  haptic('light')
                  setFeaturePage((p) => p - 1)
                } else {
                  goStep(currentStep - 1)
                }
              }}
            >
              <Icon name="left" />
            </button>
            <div className="oobe-cos-top-spacer" />
          </header>

          <main
            className="oobe-stage oobe-cos-stage"
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={onTouchEnd}
          >
            <div
              className={`oobe-slide oobe-v2-slide oobe-cos-slide${dragOffsetX !== 0 ? ' is-dragging' : ''}`}
              key={currentStep}
              data-direction={direction}
              style={
                dragOffsetX !== 0
                  ? {
                      transform: `translate3d(${dragOffsetX}px, 0, 0)`,
                      opacity: Math.max(0.75, 1 - Math.abs(dragOffsetX) / 360)
                    }
                  : undefined
              }
            >
              {headerInfo ? (
                <div className="oobe-cos-hero-head">
                  <span className={`oobe-cos-badge is-${headerInfo.tone}`} aria-hidden="true">
                    <Icon name={headerInfo.icon} />
                  </span>
                  <h1>{headerInfo.title}</h1>
                </div>
              ) : null}

              {/* Step 1: 协议与声明 */}
              {currentStep === 1 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-card oobe-stagger">
                    <button
                      type="button"
                      className="oobe-cos-action-row"
                      onClick={() => {
                        haptic('light')
                        setPrivacyOpen(true)
                      }}
                    >
                      <div className="oobe-cos-row" style={{ flex: 1 }}>
                        <span className="oobe-cos-row-icon is-blue"><Icon name="shield" /></span>
                        <div className="oobe-cos-row-copy">
                          <strong>科小喵隐私政策与数据安全说明</strong>
                          <p>课表、成绩与凭据仅留本机，零云端存储，点击查看完整条款</p>
                        </div>
                      </div>
                      <span className="oobe-cos-row-val">›</span>
                    </button>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-row">
                      <span className="oobe-cos-row-icon is-sky"><Icon name="storage" /></span>
                      <div className="oobe-cos-row-copy">
                        <strong>本地优先存储与硬件加密</strong>
                        <p>课表、笔记与偏好默认仅存本机；记住密码使用 Android Keystore AES-GCM 硬件加密且禁用云备份。</p>
                      </div>
                    </div>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-row">
                      <span className="oobe-cos-row-icon is-indigo"><Icon name="sync" /></span>
                      <div className="oobe-cos-row-copy">
                        <strong>按需联网与匿名统计</strong>
                        <p>仅在查课、充电桩、河科汇资料或检查更新时按需联网；匿名统计不含学号与硬件标识，可一键关闭。</p>
                      </div>
                    </div>
                  </div>
                  <p className="oobe-cos-footnote">继续使用即表示你已阅读并了解上述数据流向与隐私安全说明</p>
                </div>
              ) : null}

              {/* Step 2: 认识科小喵（小窗口左右滑动 + 微动效） */}
              {currentStep === 2 ? (
                <div className="oobe-stagger">
                  <OnboardingFeaturePager index={featurePage} onChange={setFeaturePage} />
                </div>
              ) : null}

              {/* Step 3: 选择视觉风格（低耗能 vs 液态玻璃） */}
              {currentStep === 3 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-group-label">视觉风格</div>
                  <div className="oobe-cos-card oobe-stagger">
                    <div className="oobe-style-grid">
                      <button
                        type="button"
                        className={`oobe-style-option${glassMode === 'lite' ? ' is-active' : ''}`}
                        aria-pressed={glassMode === 'lite'}
                        onClick={() => {
                          haptic('light')
                          setGlassMode('lite')
                        }}
                      >
                        <div className="oobe-mini-phone is-lite" aria-hidden="true">
                          <span className="omp-bar" />
                          <span className="omp-card is-a" />
                          <span className="omp-card is-b" />
                          <span className="omp-dock" />
                        </div>
                        <strong>省电低耗能</strong>
                        <small>轻量实底 · 流畅省电</small>
                        <span className="oobe-radio-dot" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        className={`oobe-style-option${glassMode === 'refraction' ? ' is-active' : ''}`}
                        aria-pressed={glassMode === 'refraction'}
                        onClick={() => {
                          haptic('light')
                          setGlassMode('refraction')
                        }}
                      >
                        <div className="oobe-mini-phone is-liquid" aria-hidden="true">
                          <span className="omp-glow" />
                          <span className="omp-bar" />
                          <span className="omp-card is-a" />
                          <span className="omp-card is-b" />
                          <span className="omp-dock" />
                        </div>
                        <strong>液态玻璃</strong>
                        <small>晶莹折光 · 镜面高光</small>
                        <span className="oobe-radio-dot" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className="oobe-cos-footnote">老旧或低电量机型推荐「省电低耗能」；随时可在「我的 → 外观与主题」切换</p>
                </div>
              ) : null}

              {/* Step 4: 外观与校区 + 学院订阅 */}
              {currentStep === 4 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-group-label">外观主题</div>
                  <div className="oobe-cos-card oobe-stagger">
                    <div className="oobe-v2-theme-grid">
                      {THEMES.map((item) => {
                        const active = activeTheme === item.value
                        return (
                          <button
                            key={item.value}
                            type="button"
                            className={`oobe-v2-choice${active ? ' is-active' : ''}`}
                            aria-pressed={active}
                            onClick={() => chooseTheme(item.value)}
                          >
                            <Icon name={item.icon} />
                            <span>{item.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="oobe-cos-group-label">常驻校区（首页 3D 地图默认定位）</div>
                  <div className="oobe-cos-card oobe-stagger" style={{ animationDelay: '60ms' }}>
                    <div className="oobe-v2-campus-grid">
                      {CAMPUSES.map((item) => {
                        const active = campus === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`oobe-v2-campus${active ? ' is-active' : ''}`}
                            aria-pressed={active}
                            onClick={() => chooseCampus(item.id)}
                          >
                            <div className="oobe-v2-campus-top">
                              <Icon name="map" />
                              <strong>{item.name}</strong>
                            </div>
                            <small>{item.sub}</small>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="oobe-cos-group-label">订阅学院通知（可选，最多 {MAX_SUBSCRIBED_COLLEGES} 个）</div>
                  <div className="oobe-cos-card oobe-stagger" style={{ animationDelay: '110ms' }}>
                    <div className="oobe-v2-college-head">
                      <span className="oobe-v2-label">已选 {activeColleges.length} / {MAX_SUBSCRIBED_COLLEGES} 个</span>
                      {activeColleges.length > 0 ? (
                        <button
                          type="button"
                          className="oobe-v2-clear"
                          onClick={() => {
                            const clean = writeSubscribedColleges([])
                            setLocalColleges(clean)
                            onChangeSubscribedColleges?.(clean)
                          }}
                        >
                          清空
                        </button>
                      ) : null}
                    </div>
                    <div className="oobe-v2-search">
                      <Icon name="search" />
                      <input
                        type="search"
                        value={collegeQuery}
                        onChange={(e) => setCollegeQuery(e.target.value)}
                        placeholder="搜索学院名称…"
                        aria-label="搜索学院"
                      />
                    </div>
                    <div className="oobe-v2-college-grid is-compact">
                      {filteredColleges.map((c) => {
                        const selected = activeColleges.includes(c.id)
                        const disabled = !selected && activeColleges.length >= MAX_SUBSCRIBED_COLLEGES
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className={`oobe-v2-college-chip${selected ? ' is-active' : ''}`}
                            disabled={disabled}
                            aria-pressed={selected}
                            onClick={() => toggleCollege(c.id)}
                          >
                            {c.shortName}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Step 5: 通知与实时活动 */}
              {currentStep === 5 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-group-label">课程与校园提醒</div>
                  <div className="oobe-cos-card oobe-stagger">
                    <div className="oobe-cos-switch-row">
                      <div className="oobe-cos-row-copy">
                        <strong>开启上课提醒通知</strong>
                        <p>课前按时弹窗提醒，支持考试与作业截止预警</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePushPrefs.enabled && activePushPrefs.course}
                        className={`oobe-switch${activePushPrefs.enabled && activePushPrefs.course ? ' is-on' : ''}`}
                        onClick={() => {
                          const nextOn = !(activePushPrefs.enabled && activePushPrefs.course)
                          updatePushPrefs({ enabled: nextOn ? true : activePushPrefs.enabled, course: nextOn })
                        }}
                      >
                        <i />
                      </button>
                    </div>
                    <div className="oobe-cos-divider" />
                    <button type="button" className="oobe-cos-action-row" onClick={cycleLeadMinutes}>
                      <div className="oobe-cos-row-copy">
                        <strong>提前提醒时间</strong>
                        <p>课前多久发出通知（点击切换）</p>
                      </div>
                      <span className="oobe-cos-row-val">{activePushPrefs.courseLeadMinutes} 分钟 ›</span>
                    </button>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-switch-row">
                      <div className="oobe-cos-row-copy">
                        <strong>考试与低电预警</strong>
                        <p>考前 7/3 天复习资料提醒与宿舍低电量预警</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePushPrefs.exam && activePushPrefs.power}
                        className={`oobe-switch${activePushPrefs.exam && activePushPrefs.power ? ' is-on' : ''}`}
                        onClick={() => {
                          const nextOn = !(activePushPrefs.exam && activePushPrefs.power)
                          updatePushPrefs({ enabled: true, exam: nextOn, power: nextOn })
                        }}
                      >
                        <i />
                      </button>
                    </div>
                  </div>

                  <div className="oobe-cos-group-label">实时活动与课堂免打扰</div>
                  <div className="oobe-cos-card oobe-stagger" style={{ animationDelay: '70ms' }}>
                    <div className="oobe-cos-switch-row">
                      <div className="oobe-cos-row-copy">
                        <strong>上课中实况活动</strong>
                        <p>在状态栏 / 实况胶囊显示当前课程与距下课倒计时</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePushPrefs.liveCourse && activePushPrefs.duringClassLive}
                        className={`oobe-switch${activePushPrefs.liveCourse && activePushPrefs.duringClassLive ? ' is-on' : ''}`}
                        onClick={() => {
                          const nextOn = !(activePushPrefs.liveCourse && activePushPrefs.duringClassLive)
                          updatePushPrefs({ enabled: true, liveCourse: nextOn, duringClassLive: nextOn })
                        }}
                      >
                        <i />
                      </button>
                    </div>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-switch-row">
                      <div className="oobe-cos-row-copy">
                        <strong>课间倒计时提醒</strong>
                        <p>课间显示距下节课开始的倒计时</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePushPrefs.breakLive}
                        className={`oobe-switch${activePushPrefs.breakLive ? ' is-on' : ''}`}
                        onClick={() => updatePushPrefs({ breakLive: !activePushPrefs.breakLive })}
                      >
                        <i />
                      </button>
                    </div>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-switch-row">
                      <div className="oobe-cos-row-copy">
                        <strong>上课自动勿扰</strong>
                        <p>上课时自动开启勿扰，下课自动恢复</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activePushPrefs.autoDnd}
                        className={`oobe-switch${activePushPrefs.autoDnd ? ' is-on' : ''}`}
                        onClick={() => updatePushPrefs({ autoDnd: !activePushPrefs.autoDnd })}
                      >
                        <i />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Step 6: 权限授权 */}
              {currentStep === 6 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-group-label">核心功能权限</div>
                  <div className="oobe-cos-card oobe-stagger">
                    <button
                      type="button"
                      className="oobe-cos-action-row"
                      onClick={async () => {
                        haptic('light')
                        const st = await requestNativePushPermission().catch(() => null)
                        if (st) setPermStatus(st)
                      }}
                    >
                      <div className="oobe-cos-row-copy">
                        <strong>通知权限</strong>
                        <p>用于按时推送上课提醒、考试倒计时与实时活动</p>
                      </div>
                      <span className={`oobe-cos-perm-tag${permStatus?.notificationsEnabled && permStatus?.permissionGranted ? ' is-ok' : ''}`}>
                        {permStatus?.notificationsEnabled && permStatus?.permissionGranted ? '已授权' : '去授权 ›'}
                      </span>
                    </button>
                    <div className="oobe-cos-divider" />
                    <button type="button" className="oobe-cos-action-row" onClick={requestGeoPermission}>
                      <div className="oobe-cos-row-copy">
                        <strong>位置权限（校园地图与测距）</strong>
                        <p>仅在点击定位时纯本机计算地图位置与充电桩距离，绝不上传</p>
                      </div>
                      <span className={`oobe-cos-perm-tag${geoGranted === 'granted' ? ' is-ok' : ''}`}>
                        {geoGranted === 'granted' ? '已授权' : '去授权 ›'}
                      </span>
                    </button>
                  </div>
                  <p className="oobe-cos-footnote">所有权限均按需本地使用；可在此集中授权，也可稍后使用对应功能时再授权</p>

                  <div className="oobe-cos-group-label">增强体验（可选）</div>
                  <div className="oobe-cos-card oobe-stagger" style={{ animationDelay: '70ms' }}>
                    <button
                      type="button"
                      className="oobe-cos-action-row"
                      onClick={() => {
                        haptic('light')
                        void openNativeExactAlarmSettings()
                      }}
                    >
                      <div className="oobe-cos-row-copy">
                        <strong>精确闹钟与提醒</strong>
                        <p>确保课前倒计时与实时活动在后台准时触发</p>
                      </div>
                      <span className={`oobe-cos-perm-tag${permStatus?.exactAlarmAllowed ? ' is-ok' : ''}`}>
                        {permStatus?.exactAlarmAllowed ? '已开启' : '去设置 ›'}
                      </span>
                    </button>
                    <div className="oobe-cos-divider" />
                    <button
                      type="button"
                      className="oobe-cos-action-row"
                      onClick={() => {
                        haptic('light')
                        void openNativeDndSettings()
                      }}
                    >
                      <div className="oobe-cos-row-copy">
                        <strong>勿扰权限（上课自动勿扰）</strong>
                        <p>仅在你开启自动勿扰后通过系统规则自动切换与恢复</p>
                      </div>
                      <span className={`oobe-cos-perm-tag${permStatus?.dndAccessGranted ? ' is-ok' : ''}`}>
                        {permStatus?.dndAccessGranted ? '已授权' : '去设置 ›'}
                      </span>
                    </button>
                  </div>
                  <p className="oobe-cos-footnote">若暂不需要精确整点唤醒或自动勿扰，可直接点击「继续」进入下一步</p>
                </div>
              ) : null}

              {/* Step 7: 教务账号登录 */}
              {currentStep === 7 ? (
                <div className="oobe-cos-section">
                  <div className="oobe-cos-group-label">是否现在登录教务账号</div>
                  <div className="oobe-cos-card oobe-stagger">
                    <button
                      type="button"
                      className={`oobe-cos-radio-row${wantLogin ? ' is-active' : ''}`}
                      aria-pressed={wantLogin}
                      onClick={() => {
                        haptic('light')
                        setWantLogin(true)
                      }}
                    >
                      <div className="oobe-cos-row-copy">
                        <strong>
                          立即登录教务账号 <em className="oobe-rec-badge">推荐</em>
                        </strong>
                        <p>进入首页后自动弹出统一身份认证登录，同步你的真实课表、考表与校园卡</p>
                      </div>
                      <span className="oobe-radio-dot" aria-hidden="true" />
                    </button>
                    <div className="oobe-cos-divider" />
                    <button
                      type="button"
                      className={`oobe-cos-radio-row${!wantLogin ? ' is-active' : ''}`}
                      aria-pressed={!wantLogin}
                      onClick={() => {
                        haptic('light')
                        setWantLogin(false)
                      }}
                    >
                      <div className="oobe-cos-row-copy">
                        <strong>暂不登录，先体验示例数据</strong>
                        <p>用示例课表逛逛全部功能，稍后随时在「我的」点击登录</p>
                      </div>
                      <span className="oobe-radio-dot" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="oobe-cos-group-label">登录后将自动为你同步</div>
                  <div className="oobe-cos-card oobe-stagger" style={{ animationDelay: '70ms' }}>
                    <div className="oobe-cos-row">
                      <span className="oobe-cos-row-icon is-blue"><Icon name="calendar" /></span>
                      <div className="oobe-cos-row-copy">
                        <strong>教务课表与期末考表</strong>
                        <p>自动解析单双周、实验课与考场座位，支持桌面小组件</p>
                      </div>
                    </div>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-row">
                      <span className="oobe-cos-row-icon is-teal"><Icon name="card" /></span>
                      <div className="oobe-cos-row-copy">
                        <strong>校园卡余额与双电费查询</strong>
                        <p>我i科大余额、宿舍照明电费与完美校园空调电量一屏掌握</p>
                      </div>
                    </div>
                    <div className="oobe-cos-divider" />
                    <div className="oobe-cos-row">
                      <span className="oobe-cos-row-icon is-indigo"><Icon name="book" /></span>
                      <div className="oobe-cos-row-copy">
                        <strong>考前资料纯本地匹配</strong>
                        <p>依据本机考表自动在河科汇资料库置顶对应复习资料</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </main>

          {/* 底部全宽细进度条 + 双胶囊按钮 */}
          <footer className="oobe-cos-footer">
            <div className="oobe-cos-progress-line" aria-hidden="true">
              <i style={{ width: `${progressPct}%` }} />
            </div>
            <div className="oobe-cos-footer-btns">
              <button
                type="button"
                className="oobe-cos-btn-sec oobe-glass-btn"
                onClick={(e) => handleSecondaryClick(e.currentTarget)}
              >
                {currentStep === 1 ? '不同意' : '跳过'}
              </button>
              <button
                type="button"
                className="oobe-cos-btn-pri oobe-glass-primary"
                onClick={handlePrimaryClick}
              >
                {primaryLabel}
              </button>
            </div>
          </footer>
        </>
      ) : null}

      {/* ===== Step 8: 一切准备就绪（星芒烟花粒子 + 真·胶囊展开进首页） ===== */}
      {isReady ? (
        <div className="oobe-ready">
          <OnboardingReadyFireworks disabled={reduced || glassMode === 'lite'} />

          <div className="oobe-ready-hero">
            <img src={appIconUrl} alt="科小喵图标" className="oobe-opening-icon oobe-ready-icon" />
            <h1 className="oobe-ready-title">科小喵</h1>
          </div>

          <div className="oobe-ready-bottom">
            <p className="oobe-ready-label" aria-live="polite">
              {readyLabel.slice(0, readyChars)}
            </p>
            <button
              type="button"
              className="oobe-glass-capsule oobe-ready-capsule"
              aria-label="进入科小喵"
              onClick={(e) =>
                triggerExit(replayMode ? 'skip' : wantLogin ? 'bind' : 'demo', e.currentTarget)
              }
            >
              <Icon name="arrowRight" />
            </button>
          </div>
        </div>
      ) : null}

      {/* 完整隐私政策与数据安全说明弹窗 */}
      {privacyOpen ? (
        <Modal title="科小喵隐私政策与数据安全说明" onClose={() => setPrivacyOpen(false)}>
          <div className="oobe-privacy-doc">
            <section>
              <h4>一、核心安全承诺</h4>
              <p>
                科小喵为纯端侧开源校园助手，<strong>不设任何自建账号或教务代理服务器</strong>，绝不在云端收集、中转或存储你的学号、密码、Cookie、课表、考试安排、成绩或校园卡余额。
              </p>
            </section>
            <section>
              <h4>二、本机加密与缓存管理</h4>
              <p>
                1. 勾选「记住密码」时，凭据仅通过 Android 原生 <strong>AndroidKeyStore + AES/GCM/NoPadding</strong> 硬件级加密保存于应用私有目录，且已禁用系统云备份（<code>allowBackup=false</code>）。
              </p>
              <p>
                2. 考前资料推荐完全在设备本地完成课程匹配，个人考表与课表绝不离开手机。
              </p>
              <p>
                3. 你可随时在「我的 → 存储与账号安全」一键清空全部本地缓存与已保存凭据。
              </p>
            </section>
            <section>
              <h4>三、外部通信范围（与学校账号物理隔离）</h4>
              <p>
                • <strong>校方及官方平台（端侧直连）</strong>：<code>*.haust.edu.cn</code>（统一身份认证、教务、门户、电费、空教室、学院官网）、<code>*.chaoxing.com</code>（学习通）、<code>h5cloud.17wanxiao.com</code>（空调电费）。
              </p>
              <p>
                • <strong>公开服务（零学号、零 Cookie）</strong>：充电桩服务（<code>charge.qianze.top</code>，仅匿名随机设备 ID）、河科汇公开资料与主动投稿（<code>files/ugc.luoyangcampus.cn</code>）、GitHub 版本更新清单、匿名页面访问计数（<code>cloud.umami.is</code>，可在「我的 → 关于应用 → 隐私许可」一键关闭）。
              </p>
            </section>
            <section>
              <h4>四、系统权限最小化原则</h4>
              <p>
                仅按需申请通知、校内定位（纯本机测距不上传坐标）、精确闹钟、勿扰以及系统日历权限（仅在你主动点击「同步到手机系统日历」时读写本机独立「科小喵」本地日历分组，不读取个人日历）；<strong>绝不申请</strong>通讯录、短信、通话记录、相机、麦克风或设备 IMEI/OAID 等敏感权限。
              </p>
            </section>
          </div>
          <div className="oobe-privacy-actions">
            <button type="button" className="primary" onClick={() => setPrivacyOpen(false)}>
              我已知晓
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
