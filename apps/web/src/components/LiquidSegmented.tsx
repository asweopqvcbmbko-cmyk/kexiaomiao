import type { ReactNode } from 'react'
import { GlassTabs } from './liquid-glass/glass-tabs'
import { useGlassMode } from '../glass-mode'
import { haptic } from '../haptics'

export type LiquidSegmentedOption<T extends string> = {
  value: T
  label: ReactNode
}

export function LiquidSegmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = ''
}: {
  options: readonly LiquidSegmentedOption<T>[]
  value: T
  onChange: (next: T) => void
  ariaLabel: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const [glassMode] = useGlassMode()

  if (glassMode === 'refraction') {
    return (
      <GlassTabs
        aria-label={ariaLabel}
        size={size}
        value={value}
        onValueChange={(next) => {
          haptic('light')
          onChange(next)
        }}
        options={options}
        className={`w-full justify-between [&_[role=radio]]:flex-1 ${className}`}
      />
    )
  }

  return (
    <div
      className={`lg-lite-seg lg-lite-seg-${size} ${className}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? 'is-active' : undefined}
            onClick={() => {
              if (opt.value === value) return
              haptic('light')
              onChange(opt.value)
            }}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
