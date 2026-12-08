import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

const proxy = {
  '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true, timeout: 0, proxyTimeout: 0 },
  '/health': { target: 'http://127.0.0.1:8000', changeOrigin: true }
}
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    injectRegister: 'auto',
    includeAssets: ['icon.svg', 'apple-touch-icon.png'],
    manifest: {
      name: 'Clearboard — Whiteboard Restoration',
      short_name: 'Clearboard',
      description: 'Compare three AI whiteboard glare restoration models.',
      start_url: '/', scope: '/', display: 'standalone',
      background_color: '#f5f6f2', theme_color: '#206b57',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/health(?:\/|$)/],
      cleanupOutdatedCaches: true }
  })],
  server: { host: '0.0.0.0', port: 5173, strictPort: true, proxy },
  preview: { port: 4173, proxy }
})
