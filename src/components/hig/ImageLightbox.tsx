import { useState } from 'react';
import type { FC } from 'react';
import { ExternalLink, ShieldCheck, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageLightboxProps {
  open: boolean;
  imageUrl: string;
  title: string;
  note?: string;
  onClose: () => void;
  onOpenExternal?: (url: string) => void;
}

export const ImageLightbox: FC<ImageLightboxProps> = ({
  open,
  imageUrl,
  title,
  note,
  onClose,
  onOpenExternal,
}) => {
  const [zoomed, setZoomed] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/92 text-white">
      <div className="safe-top-pad flex items-center justify-between px-4 pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="truncate text-[14px] font-medium">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 active:bg-white/25"
            aria-label={zoomed ? '缩小' : '放大'}
          >
            {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 active:bg-white/25"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-auto flex items-center justify-center p-4"
        onClick={() => setZoomed((prev) => !prev)}
      >
        <img
          src={imageUrl}
          alt={title}
          className={`rounded-xl bg-white object-contain transition-transform duration-200 ${
            zoomed ? 'scale-150' : 'max-h-[72vh] max-w-full'
          }`}
        />
      </div>

      <div className="safe-bottom-pad px-5 pt-2 pb-4 text-center">
        {note && <p className="mb-3 text-[12.5px] text-white/80 leading-relaxed">{note}</p>}
        {onOpenExternal && (
          <button
            type="button"
            onClick={() => onOpenExternal(imageUrl)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-[13px] font-medium text-white active:bg-white/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            在系统浏览器查看原图
          </button>
        )}
      </div>
    </div>
  );
};
