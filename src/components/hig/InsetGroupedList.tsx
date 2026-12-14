import type { FC, ReactNode } from 'react';

interface InsetGroupedListProps {
  header?: string;
  footer?: string;
  children: ReactNode;
  className?: string;
}

export const InsetGroupedList: FC<InsetGroupedListProps> = ({
  header,
  footer,
  children,
  className = '',
}) => {
  return (
    <section className={`px-4 ${className}`}>
      {header && (
        <h3
          className="mb-1.5 px-3 text-[12px] font-medium tracking-wide uppercase"
          style={{ color: 'var(--hig-text-secondary)' }}
        >
          {header}
        </h3>
      )}
      <div
        className="overflow-hidden rounded-[22px] border-[0.5px]"
        style={{
          backgroundColor: 'var(--hig-bg-card)',
          borderColor: 'var(--hig-separator)',
          boxShadow: 'var(--hig-shadow-card)',
        }}
      >
        {children}
      </div>
      {footer && (
        <p
          className="mt-1.5 px-3 text-[12px] leading-relaxed"
          style={{ color: 'var(--hig-text-tertiary)' }}
        >
          {footer}
        </p>
      )}
    </section>
  );
};

interface InsetGroupedRowProps {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  showDivider?: boolean;
  danger?: boolean;
}

export const InsetGroupedRow: FC<InsetGroupedRowProps> = ({
  icon,
  title,
  subtitle,
  trailing,
  onClick,
  showDivider = true,
  danger = false,
}) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <div className="relative">
      <Tag
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
          onClick ? 'cursor-pointer active:bg-[var(--hig-fill-press)]' : ''
        }`}
      >
        {icon && <div className="shrink-0">{icon}</div>}
        <div className="min-w-0 flex-1">
          <div
            className="text-[15px] font-medium leading-snug"
            style={{ color: danger ? '#FF3B30' : 'var(--hig-text-primary)' }}
          >
            {title}
          </div>
          {subtitle && (
            <div
              className="mt-0.5 text-[12.5px] leading-snug"
              style={{ color: 'var(--hig-text-secondary)' }}
            >
              {subtitle}
            </div>
          )}
        </div>
        {trailing && <div className="shrink-0">{trailing}</div>}
      </Tag>
      {showDivider && (
        <div
          className="ml-4 h-[0.5px]"
          style={{ backgroundColor: 'var(--hig-separator)' }}
        />
      )}
    </div>
  );
};
