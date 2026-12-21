import { useEffect, useState } from 'react';
import type { FC } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, Loader2, Star } from 'lucide-react';
import { BottomSheet } from '../hig/BottomSheet';
import { openExternalUrl } from '../../native/browser';
import type { ResourceItem } from '../../types/catalog';

interface DocumentPreviewSheetProps {
  resource: ResourceItem | null;
  isFavorited: boolean;
  onToggleFavorite: (id: string) => void;
  onClose: () => void;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentPreviewSheet: FC<DocumentPreviewSheetProps> = ({
  resource,
  isFavorited,
  onToggleFavorite,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [docxHtml, setDocxHtml] = useState<string>('');
  const [pdfPageDataUrl, setPdfPageDataUrl] = useState<string>('');
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);

  useEffect(() => {
    if (!resource) {
      setDocxHtml('');
      setPdfPageDataUrl('');
      setPdfPage(1);
      setPdfTotalPages(0);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadPreview(item: ResourceItem) {
      setLoading(true);
      setErrorMsg(null);
      setDocxHtml('');
      setPdfPageDataUrl('');

      try {
        if (item.fileType !== 'pdf' && item.fileType !== 'docx') {
          if (!cancelled) {
            setErrorMsg(`${item.fileType.toUpperCase()} 格式暂不支持在线渲染，请点击下方按钮下载查看`);
          }
          return;
        }
        const res = await fetch(item.r2Url, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`文件拉取失败（HTTP ${res.status}）`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        if (item.fileType === 'docx') {
          const mammoth = await import('mammoth');
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (!cancelled) {
            setDocxHtml(result.value || '<p>文档内容为空</p>');
          }
        } else {
          const pdfjs = await import('pdfjs-dist');
          const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
          pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;

          const doc = await pdfjs.getDocument({ data: buffer }).promise;
          if (cancelled) return;
          setPdfTotalPages(doc.numPages);
          const targetPage = Math.min(Math.max(1, pdfPage), doc.numPages);
          const page = await doc.getPage(targetPage);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('无法初始化预览画布');
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          if (!cancelled) {
            setPdfPageDataUrl(canvas.toDataURL('image/png'));
          }
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.name === 'AbortError'
              ? ''
              : err.message
            : '在线预览加载失败，请使用系统浏览器下载查看';
        if (msg) setErrorMsg(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadPreview(resource);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [resource, pdfPage]);

  if (!resource) return null;

  return (
    <BottomSheet
      open={Boolean(resource)}
      onClose={onClose}
      title={resource.title}
      subtitle={`${resource.discipline} · ${resource.course} · ${resource.fileType.toUpperCase()} · ${formatBytes(resource.fileSizeBytes)}`}
      headerRight={
        <button
          type="button"
          onClick={() => onToggleFavorite(resource.id)}
          className="flex h-8 w-8 items-center justify-center rounded-full transition-transform active:scale-90"
          style={{
            backgroundColor: isFavorited ? 'var(--hig-accent-soft)' : 'var(--hig-fill-pill)',
            color: isFavorited ? 'var(--hig-accent)' : 'var(--hig-text-secondary)',
          }}
          aria-label={isFavorited ? '取消收藏' : '收藏资料'}
        >
          <Star className="h-4 w-4" fill={isFavorited ? 'currentColor' : 'none'} />
        </button>
      }
      maxHeightClass="max-h-[90vh]"
    >
      <div className="space-y-4">
        <div
          className="rounded-xl p-3 text-[13px] leading-relaxed"
          style={{
            backgroundColor: 'var(--hig-fill-pill)',
            color: 'var(--hig-text-secondary)',
          }}
        >
          {resource.summary}
        </div>

        {/* 预览主区域 */}
        <div
          className="min-h-[260px] overflow-hidden rounded-2xl border-[0.5px]"
          style={{
            borderColor: 'var(--hig-separator)',
            backgroundColor: 'var(--hig-bg-card)',
          }}
        >
          {loading ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2.5">
              <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--hig-accent)' }} />
              <span className="text-[13px]" style={{ color: 'var(--hig-text-secondary)' }}>
                正在从 Cloudflare R2 加载在线预览...
              </span>
            </div>
          ) : errorMsg ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 px-6 text-center">
              <FileText className="h-8 w-8" style={{ color: 'var(--hig-text-tertiary)' }} />
              <p className="text-[13.5px] font-medium" style={{ color: 'var(--hig-text-primary)' }}>
                离线或网络受限时暂无法加载在线预览
              </p>
              <p className="text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
                {errorMsg}
              </p>
            </div>
          ) : resource.fileType === 'docx' && docxHtml ? (
            <article
              className="prose prose-sm max-w-none p-4 text-[14px] leading-relaxed"
              style={{ color: 'var(--hig-text-primary)' }}
              dangerouslySetInnerHTML={{ __html: docxHtml }}
            />
          ) : pdfPageDataUrl ? (
            <div className="flex flex-col items-center bg-neutral-100 dark:bg-neutral-900">
              <img
                src={pdfPageDataUrl}
                alt={`${resource.title} 第 ${pdfPage} 页`}
                className="w-full object-contain"
              />
              {pdfTotalPages > 1 && (
                <div
                  className="flex w-full items-center justify-between border-t-[0.5px] px-4 py-2.5"
                  style={{
                    borderColor: 'var(--hig-separator)',
                    backgroundColor: 'var(--hig-bg-card)',
                  }}
                >
                  <button
                    type="button"
                    disabled={pdfPage <= 1}
                    onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-medium disabled:opacity-35"
                    style={{ backgroundColor: 'var(--hig-fill-pill)' }}
                  >
                    <ChevronLeft className="h-4 w-4" /> 上一页
                  </button>
                  <span className="tabular-nums text-[12.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    第 {pdfPage} / {pdfTotalPages} 页
                  </span>
                  <button
                    type="button"
                    disabled={pdfPage >= pdfTotalPages}
                    onClick={() => setPdfPage((p) => Math.min(pdfTotalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-medium disabled:opacity-35"
                    style={{ backgroundColor: 'var(--hig-fill-pill)' }}
                  >
                    下一页 <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* 底部 R2 直链下载按钮 */}
        <button
          type="button"
          onClick={() => void openExternalUrl(resource.r2Url)}
          className="flex w-full items-center justify-center gap-2 rounded-[14px] py-3.5 text-[15px] font-semibold transition-opacity active:opacity-80"
          style={{
            backgroundColor: 'var(--hig-accent)',
            color: 'var(--hig-accent-contrast)',
          }}
        >
          <Download className="h-4 w-4" />
          在系统浏览器下载原文件（<span className="tabular-nums">{formatBytes(resource.fileSizeBytes)}</span>）
        </button>
      </div>
    </BottomSheet>
  );
};
