import { useEffect, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  maxHeightClass?: string;
}

export const BottomSheet: FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  children,
  maxHeightClass = 'max-h-[88vh]',
}) => {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      {/* 遮罩背景 */}
      <div
        className="absolute inset-0 bg-black/45 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Sheet 主体 */}
      <div
        className={`relative z-10 flex w-full max-w-2xl flex-col overflow-hidden rounded-t-[24px] transition-transform duration-200 ${maxHeightClass}`}
        style={{
          backgroundColor: 'var(--hig-bg-elevated)',
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          boxShadow: '0 -12px 40px rgba(0, 0, 0, 0.22)',
        }}
        role="dialog"
        aria-modal="true"
      >
        {/* 顶部抓手条区域（支持下滑关闭） */}
        <div
          className="flex shrink-0 flex-col items-center pt-2.5 pb-2 touch-none"
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            if (touchStartYRef.current === null) return;
            const delta = (e.touches[0]?.clientY ?? 0) - touchStartYRef.current;
            if (delta > 0) setDragOffsetY(delta);
          }}
          onTouchEnd={() => {
            if (dragOffsetY > 95) {
              onClose();
            }
            setDragOffsetY(0);
            touchStartYRef.current = null;
          }}
        >
          <div
            className="h-[5px] w-9 rounded-full"
            style={{ backgroundColor: 'var(--hig-separator)' }}
          />
        </div>

        {/* 标题栏 */}
        {(title || headerRight) && (
          <div
            className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 border-b-[0.5px]"
            style={{ borderColor: 'var(--hig-separator)' }}
          >
            <div className="min-w-0 flex-1">
              {title && (
                <h2
                  className="text-[17px] font-semibold leading-snug"
                  style={{ color: 'var(--hig-text-primary)' }}
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p
                  className="mt-0.5 text-[12.5px]"
                  style={{ color: 'var(--hig-text-secondary)' }}
                >
                  {subtitle}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {headerRight}
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors active:opacity-70"
                style={{
                  backgroundColor: 'var(--hig-fill-pill)',
                  color: 'var(--hig-text-secondary)',
                }}
                aria-label="关闭"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* 滚动内容区 */}
        <div className="flex-1 overflow-y-auto px-5 py-4 safe-bottom-pad">
          {children}
        </div>
      </div>
    </div>
  );
};
