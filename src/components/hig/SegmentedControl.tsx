import type { ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  );
  const count = Math.max(1, options.length);

  return (
    <div
      className={`relative grid rounded-[11px] p-[3px] ${className}`}
      style={{
        backgroundColor: 'var(--hig-fill-pill)',
        gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
      }}
      role="tablist"
    >
      {/* 滑动胶囊滑块 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[3px] bottom-[3px] rounded-[8.5px] transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]"
        style={{
          width: `calc((100% - 6px) / ${count})`,
          left: '3px',
          transform: `translateX(${activeIndex * 100}%)`,
          backgroundColor: 'var(--hig-segment-thumb)',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.12), 0 1px 1px rgba(0, 0, 0, 0.04)',
        }}
      />
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(option.value)}
            className="relative z-10 flex items-center justify-center rounded-[8.5px] px-2 py-1.5 text-[13.5px] font-semibold transition-colors"
            style={{
              color: isActive ? 'var(--hig-text-primary)' : 'var(--hig-text-secondary)',
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
