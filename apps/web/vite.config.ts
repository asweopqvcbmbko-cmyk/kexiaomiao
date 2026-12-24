import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
