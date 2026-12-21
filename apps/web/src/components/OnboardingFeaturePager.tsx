import { useRef, useState, type TouchEvent } from 'react'
import { haptic } from '../haptics'
import { Icon } from '../icons'

export const FEATURE_SLIDE_COUNT = 4

export function OnboardingFeaturePager({
  index,
  onChange
}: {
  index: number
  onChange: (next: number) => void
}) {
  const [dragX, setDragX] = useState(0)
  const swipeRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null)
  const clamped = Math.max(0, Math.min(FEATURE_SLIDE_COUNT - 1, index))

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    swipeRef.current = { x: t.clientX, y: t.clientY, locked: null }
  }

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const s = swipeRef.current
    if (!s || e.touches.length !== 1) return
    const t = e.touches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    if (!s.locked) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) s.locked = 'h'
      else if (Math.abs(dy) > 8) s.locked = 'v'
    }
    if (s.locked === 'h') {
      e.stopPropagation()
      const atEdge = (dx > 0 && clamped === 0) || (dx < 0 && clamped === FEATURE_SLIDE_COUNT - 1)
      setDragX(atEdge ? dx * 0.22 : dx * 0.85)
    }
  }

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const s = swipeRef.current
    swipeRef.current = null
    setDragX(0)
    if (!s || s.locked !== 'h') return
    e.stopPropagation()
    const dx = e.changedTouches[0].clientX - s.x
    if (Math.abs(dx) < 42) return
    if (dx < 0 && clamped < FEATURE_SLIDE_COUNT - 1) {
      haptic('light')
      onChange(clamped + 1)
    } else if (dx > 0 && clamped > 0) {
      haptic('light')
      onChange(clamped - 1)
    }
  }

  return (
    <div
      className="oobe-feat-viewport"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div
        className={`oobe-feat-track${dragX !== 0 ? ' is-dragging' : ''}`}
        style={{
          transform: `translate3d(calc(${-clamped * 100}% + ${dragX}px), 0, 0)`
        }}
      >
        {/* Slide 1: 双校区 3D 地图 + 取件快码 */}
        <div className="oobe-feat-slide">
          <div className="oobe-feat-stage is-map">
            <div className="oobe-mini-map">
              <span className="oobe-mini-map-grid" aria-hidden="true" />
              <span className="oobe-mini-pin is-pulse">
                <Icon name="pin" />
              </span>
              <span className="oobe-mini-tag is-a">开元图书馆 · 3D</span>
              <span className="oobe-mini-tag is-b">公教 1 号楼 · 空教室</span>
              <span className="oobe-mini-tag is-c">
                <Icon name="qr" /> 驿站取件快码
              </span>
            </div>
          </div>
          <h3>双校区 3D 地图，一屏掌控</h3>
          <p>开元与西苑离线 3D 校园地图，查建筑、空教室、澡堂与快递驿站一键亮取件码。</p>
        </div>

        {/* Slide 2: 课前实况与自动勿扰 */}
        <div className="oobe-feat-slide">
          <div className="oobe-feat-stage is-live">
            <div className="oobe-mini-island">
              <span className="oobe-mini-island-dot" />
              <span>10 分钟后 · 高等数学</span>
              <em>公教1-205</em>
            </div>
            <div className="oobe-mini-schedule-card">
              <div className="oobe-mini-sch-head">
                <b>今日课表</b>
                <span>第 16 周</span>
              </div>
              <div className="oobe-mini-sch-row is-blue">
                <div>
                  <strong>高等数学 A</strong>
                  <small>公教1-205 · 第 1–2 节</small>
                </div>
                <em>08:00</em>
              </div>
              <div className="oobe-mini-sch-row is-violet">
                <div>
                  <strong>工程制图</strong>
                  <small>公教3-302 · 第 5–6 节</small>
                </div>
                <em>14:30</em>
              </div>
            </div>
            <div className="oobe-mini-dnd-pill">
              <Icon name="moon" /> 上课自动勿扰已就绪
            </div>
          </div>
          <h3>课前实况，抬眼即见</h3>
          <p>支持原生实况胶囊、上课倒计时与桌面小组件，上课自动开启勿扰不打断课堂。</p>
        </div>

        {/* Slide 3: 四平台充电桩 + 河科汇资料 */}
        <div className="oobe-feat-slide">
          <div className="oobe-feat-stage is-charge">
            <div className="oobe-mini-charge-card">
              <div className="oobe-mini-charge-top">
                <span className="oobe-mini-charge-badge">
                  <Icon name="bolt" /> 嘉园北侧充电区
                </span>
                <strong>12 空位</strong>
              </div>
              <div className="oobe-mini-charge-bar">
                <i />
              </div>
              <div className="oobe-mini-charge-pills">
                <span>PDF 真题预览</span>
                <span>考前本地匹配</span>
                <span>GPA 试算</span>
              </div>
            </div>
          </div>
          <h3>充电桩空口与河科汇资料</h3>
          <p>实时聚合四平台充电插口、步行测距与空口提醒；内置 9 大学科期末资料在线预览。</p>
        </div>

        {/* Slide 4: 液态玻璃质感，自由定制 */}
        <div className="oobe-feat-slide">
          <div className="oobe-feat-stage is-glass">
            <div className="oobe-mini-glass-canvas">
              <div className="oobe-mini-glass-card">
                <strong>液态玻璃 · 轻盈通透</strong>
                <small>支持浅色 / 深色与省电低耗能模式随时切换</small>
              </div>
              <div className="oobe-mini-glass-dock">
                <span className="is-active">首页</span>
                <span>学习通</span>
                <span>资料</span>
                <span>充电桩</span>
              </div>
            </div>
            <div className="oobe-mini-palette-bar">
              <span style={{ background: '#4f46e5' }} />
              <span style={{ background: '#818cf8' }} />
              <span style={{ background: '#ec4899' }} />
              <span style={{ background: '#14b8a6' }} />
              <span style={{ background: '#f59e0b' }} />
              <div className="oobe-mini-slider">
                <i />
              </div>
            </div>
          </div>
          <h3>液态玻璃质感，自由定制</h3>
          <p>悬浮胶囊折光高光与轻量省电双引擎，兼顾视觉通透度与中低端机型 60fps 流畅体验。</p>
        </div>
      </div>

      {/* ColorOS 动态伸缩圆点指示器 */}
      <div className="oobe-feat-dots" role="tablist" aria-label="功能介绍分页">
        {Array.from({ length: FEATURE_SLIDE_COUNT }, (_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === clamped}
            aria-label={`第 ${i + 1} 页`}
            className={`oobe-feat-dot${i === clamped ? ' is-active' : ''}`}
            onClick={() => {
              haptic('light')
              onChange(i)
            }}
          />
        ))}
      </div>
    </div>
  )
}
