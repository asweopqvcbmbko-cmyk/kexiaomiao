import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const CMAP_FILE_RE = /^(?:Adobe-GB1|GB|UniGB|Adobe-CNS1|UniCNS|Adobe-Identity|Identity).*\.bcmap$/i

function copyPdfjsCmaps(): Plugin {
  const srcDir = path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps')
  let outDir = path.resolve(__dirname, 'dist')
  return {
    name: 'kxm-pdfjs-cmaps',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs/cmaps', (req, res, next) => {
        const clean = (req.url || '').split('?')[0].replace(/^\/+/, '')
        if (!clean || clean.includes('..') || clean.includes('/') || !CMAP_FILE_RE.test(clean)) return next()
        const filePath = path.join(srcDir, clean)
        if (!fs.existsSync(filePath)) return next()
        res.setHeader('Content-Type', 'application/octet-stream')
        fs.createReadStream(filePath).pipe(res)
      })
    },
    writeBundle() {
      if (!fs.existsSync(srcDir)) return
      const destDir = path.join(outDir, 'pdfjs', 'cmaps')
      fs.mkdirSync(destDir, { recursive: true })
      for (const name of fs.readdirSync(srcDir)) {
        if (CMAP_FILE_RE.test(name)) {
          fs.copyFileSync(path.join(srcDir, name), path.join(destDir, name))
        }
      }
    }
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), copyPdfjsCmaps()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  base: './',
  optimizeDeps: { exclude: ['maplibre-gl'] },
  server: { port: 5183, strictPort: true },
  build: { target: 'chrome80', outDir: 'dist', emptyOutDir: true,
    rollupOptions: { output: { manualChunks(id) {
      const path = id.replaceAll('\\', '/')
      if (path.includes('?')) return
      if (/node_modules\/(react|react-dom|scheduler)\//.test(path)) return 'react-vendor'
      if (path.includes('/node_modules/maplibre-gl/')) return 'map-vendor'
      if (path.includes('/node_modules/pdfjs-dist/')) return 'pdf-vendor'
    } } }
  }
})
