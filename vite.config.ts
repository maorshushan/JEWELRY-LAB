import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/*.png', 'brand/*.svg'],
      manifest: {
        id: './',
        name: 'JEWELRY LAB',
        short_name: 'JEWELRY LAB',
        description: 'Design rings in 3D: creative filters, stones, metals, sizes and 3D-print-ready export. By Maor Shushan.',
        start_url: './',
        scope: './',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        background_color: '#f4f1ea',
        theme_color: '#f4f1ea',
        categories: ['design', 'productivity', 'graphics'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // the installed app opens .jlab files from the desktop (Chrome / Edge)
        file_handlers: [{ action: './', accept: { 'application/vnd.jewelrylab+json': ['.jlab'] } }],
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
      },
      workbox: {
        // the app shell, fonts, icons and starter thumbnails work offline from the first visit
        globPatterns: ['**/*.{js,css,html,woff2,png,webp,svg}'],
        globIgnores: ['hdr/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // studio lighting maps are large: cache each one the first time it is used
            urlPattern: ({ url }) => url.pathname.includes('/hdr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'jl-hdr', expiration: { maxEntries: 12 } },
          },
          {
            // AR try-on: hand and face tracking models and their runtime, fetched only when used
            urlPattern: ({ url }) => url.pathname.includes('/models/') || url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'jl-ar', expiration: { maxEntries: 8 } },
          },
        ],
      },
    }),
  ],
  // Manifold ships its own WebAssembly loader: serve it as is rather than pre-bundling it
  optimizeDeps: { exclude: ['manifold-3d'] },
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
})
