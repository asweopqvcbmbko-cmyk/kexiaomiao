import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/src/api/')) {
            return 'api';
          }
          if (normalized.includes('/src/native/') || normalized.includes('/@capacitor/')) {
            return 'native';
          }
          if (normalized.includes('/node_modules/pdfjs-dist/')) {
            return 'preview-pdf';
          }
          if (normalized.includes('/node_modules/mammoth/')) {
            return 'preview-docx';
          }
          if (normalized.includes('/node_modules/')) {
            return 'vendor';
          }
        },
      },
    },
  },
});
