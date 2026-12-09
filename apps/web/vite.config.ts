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
  build: { outDir: 'dist', emptyOutDir: true }
})
