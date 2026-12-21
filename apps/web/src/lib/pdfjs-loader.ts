/**
 * pdf.js 统一加载器（Android WebView 兼容版）
 *
 * 1. 主线程与 Worker 统一使用 `pdfjs-dist/legacy` 构建：legacy 包内置 core-js 运行时补丁
 *    （`Promise.withResolvers`、`Map.prototype.getOrInsertComputed` 等），modern 构建在
 *    Chrome 145 以下的 WebView 中会直接抛 `TypeError`。
 * 2. Worker 通过 Vite `?worker` 打包：会经过 `build.target` 语法降级，而 `?url` 只是原样拷贝。
 * 3. 共享单个 workerPort，避免每次预览都新建 1MB+ 的 Worker。
 * 4. 配置离线 cMap（由 vite.config.ts 的 kxm-pdfjs-cmaps 插件输出到 `pdfjs/cmaps/`），
 *    修复未嵌入字体的中文试卷 PDF 缺字/空白。
 */

type PdfjsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

let loader: Promise<PdfjsModule> | null = null

export function loadPdfjs(): Promise<PdfjsModule> {
  if (!loader) {
    loader = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      if (!pdfjs.GlobalWorkerOptions.workerPort) {
        const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker')
        pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()
      }
      return pdfjs
    })().catch((err) => {
      loader = null
      throw err
    })
  }
  return loader
}

function resolveCMapUrl(): string {
  try {
    return new URL('pdfjs/cmaps/', document.baseURI).href
  } catch {
    return './pdfjs/cmaps/'
  }
}

export function pdfDocumentParams(data: ArrayBuffer | Uint8Array) {
  return {
    data: data instanceof Uint8Array ? data : new Uint8Array(data),
    cMapUrl: resolveCMapUrl(),
    cMapPacked: true,
    useSystemFonts: true,
    isEvalSupported: false
  }
}
