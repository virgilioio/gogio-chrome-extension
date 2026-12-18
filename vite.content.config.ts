import { defineConfig } from 'vite'
import path from 'node:path'

// The page content script (LinkedIn and Gio ATS) is built on its own as one plain script: Chrome
// runs content scripts as classic scripts, so it can't share ES module chunks
// with the panel and the worker. `npm run build` runs this after the main build.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'chrome114',
    lib: {
      entry: path.resolve(__dirname, 'src/content/page.ts'),
      formats: ['iife'],
      name: 'GioHelperPage',
      fileName: () => 'content/page.js',
    },
    rollupOptions: { output: { extend: true } },
  },
})
