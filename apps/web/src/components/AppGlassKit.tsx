import { useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useGlassMode } from '../glass-mode'
import { haptic } from '../haptics'
import { Icon } from '../icons'

export type AppGlassVariant = 'primary' | 'secondary' | 'clear' | 'danger' | 'icon' | 'floatingCta'
export type AppGlassSize = 'sm' | 'md' | 'lg'

export type AppGlassButtonProps = {
  children?: ReactNode
  variant?: AppGlassVariant
  size?: AppGlassSize
  icon?: ReactNode
  iconPosition?: 'start' | 'end'
  pull?: boolean
  block?: boolean
  className?: string
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children' | 'className'>

/**
 * 全站统一液态玻璃按钮：
 * - 吃透 liquidglass.onemorethink.dev 材质分层：
 *   - `clear` / `icon` / `floatingCta` 在标准折射模式下使用 `material="clear"` 真实折射背后页面；
 *   - `primary` / `secondary` / `danger` 使用 `material="tinted"`（零 DOM 截屏开销 + WebGL2 玻璃高光 + 凝胶 pull + GlassSwap）；
 * - 在 `lite` 省电模式下自动平滑降级为高帧率纯 CSS 液态玻璃；
 * - 内置触觉反馈与 Promise 防连点 pending 状态。
 */
export function AppGlassButton({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  iconPosition = 'start',
  pull,
  block = false,
  className = '',
  disabled,
  onClick,
  type = 'button',
  ...rest
}: AppGlassButtonProps) {
  const [glassMode] = useGlassMode()
  const [pending, setPending] = useState(false)

  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (disabled || pending) return
    haptic('light')
    const result = onClick?.(e as React.MouseEvent<HTMLButtonElement>)
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      setPending(true)
      void Promise.resolve(result).finally(() => setPending(false))
    }
  }

  const variantClass = `ag-btn ag-btn-${variant} ag-btn-${size}${block ? ' ag-btn-block' : ''}${pending ? ' is-pending' : ''}${glassMode === 'refraction' ? ' ag-btn-liquid' : ' ag-btn-lite'}`
  const mergedClass = `${variantClass}${className ? ` ${className}` : ''}`

  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={`${mergedClass} ag-btn-css`}
      onClick={handleClick}
      {...rest}
    >
      {icon && iconPosition === 'start' ? <span className="ag-btn-ico">{icon}</span> : null}
      {children != null ? <span className="ag-btn-label">{children}</span> : null}
      {icon && iconPosition === 'end' ? <span className="ag-btn-ico">{icon}</span> : null}
    </button>
  )
}

/**
 * 复刻 SleepDown-Schedule 悬浮渐隐顶栏：
 * - 顶部固定悬浮 + 底部平滑渐隐蒙版，列表内容滚入顶栏下方柔和隐入；
 * - 左侧固定 40×40 液态玻璃圆形返回按钮；右侧可挂载刷新/操作圆钮。
 */
export function AppHeader({
  title,
  sub,
  subAbove,
  onBack,
  backLabel = '返回',
  right,
  className = ''
}: {
  title: ReactNode
  sub?: ReactNode
  subAbove?: boolean
  onBack?: () => void
  backLabel?: string
  right?: ReactNode
  className?: string
}) {
  return (
    <header className={`ag-header${subAbove ? ' is-root' : ''}${onBack ? ' has-back' : ''}${className ? ` ${className}` : ''}`}>
      <div className="ag-header-inner">
        <div className="ag-header-left">
          {onBack ? (
            <AppGlassButton
              variant="icon"
              aria-label={backLabel}
              onClick={onBack}
              className="ag-back-btn"
            >
              <Icon name="left" />
            </AppGlassButton>
          ) : null}
          <div className="ag-header-titles">
            {subAbove && sub ? <div className="ag-header-sub ag-header-eyebrow">{sub}</div> : null}
            <h1 className="ag-header-title">{title}</h1>
            {!subAbove && sub ? <div className="ag-header-sub">{sub}</div> : null}
          </div>
        </div>
        {right ? <div className="ag-header-right">{right}</div> : null}
      </div>
    </header>
  )
}

/**
 * 复刻 SleepDown-Schedule 底部悬浮液态玻璃主 CTA 栏（如底部悬浮「测试实时活动」大胶囊）。
 */
export function FloatingGlassCta({
  label,
  icon,
  disabled,
  onClick,
  className = ''
}: {
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
  onClick: () => void | Promise<unknown>
  className?: string
}) {
  return (
    <div className={`ag-floating-cta-wrap${className ? ` ${className}` : ''}`}>
      <AppGlassButton
        variant="floatingCta"
        block
        disabled={disabled}
        icon={icon}
        onClick={onClick}
      >
        {label}
      </AppGlassButton>
    </div>
  )
}

/**
 * 复刻 SleepDown-Schedule 精致圆角开关（蓝灰微光选中态 + 触觉反馈）。
 */
export function AppSwitch({
  checked,
  disabled,
  onChange,
  label
}: {
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void | Promise<unknown>
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`ag-switch${checked ? ' is-on' : ''}`}
      onClick={() => {
        if (disabled) return
        haptic('light')
        void onChange(!checked)
      }}
    >
      <span className="ag-switch-thumb" />
    </button>
  )
}

export type AppActionOption<T extends string | number = string> = {
  value: T
  label: string
  description?: string
}

/**
 * 全站统一液态玻璃底部选择抽屉（用于替代 SleepDown 行内 `↕` / `>` 选择器）。
 */
export function AppActionSheet<T extends string | number>({
  open,
  title,
  subtitle,
  options,
  value,
  onSelect,
  onClose
}: {
  open: boolean
  title: string
  subtitle?: string
  options: AppActionOption<T>[]
  value: T
  onSelect: (next: T) => void | Promise<unknown>
  onClose: () => void
}) {
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="ag-sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          haptic('light')
          onClose()
        }
      }}
    >
      <section className="ag-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="ag-sheet-grabber" aria-hidden="true" />
        <header className="ag-sheet-head">
          <div className="ag-sheet-titles">
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <AppGlassButton variant="icon" aria-label="关闭" onClick={onClose} className="ag-sheet-close">
            <Icon name="close" />
          </AppGlassButton>
        </header>
        <div className="ag-sheet-list" role="listbox" aria-label={title}>
          {options.map((opt) => {
            const active = opt.value === value
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={active}
                className={`ag-sheet-item${active ? ' is-active' : ''}`}
                onClick={() => {
                  haptic('light')
                  void onSelect(opt.value)
                  onClose()
                }}
              >
                <span className="ag-sheet-item-copy">
                  <span className="ag-sheet-item-label">{opt.label}</span>
                  {opt.description ? <span className="ag-sheet-item-desc">{opt.description}</span> : null}
                </span>
                {active ? (
                  <span className="ag-sheet-check" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </section>
    </div>,
    document.body
  )
}
