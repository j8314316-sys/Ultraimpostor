import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Entrevelo — configuración de build y PWA.
// `base: './'` permite desplegar en subruta (p. ej. GitHub Pages
// /Ultraimpostor/) sin que manifest, iconos ni assets den 404.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      // `prompt`: la actualización nunca recarga a mitad de partida.
      // pwa.ts la aplica solo al volver a la pantalla de configuración.
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Entrevelo',
        short_name: 'Entrevelo',
        description: 'Todos saben la palabra. Menos uno. El juego del impostor para jugar en la vida real: la app solo reparte y revela los roles.',
        id: './',
        start_url: './',
        scope: './',
        lang: 'es',
        dir: 'ltr',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#000000',
        background_color: '#000000',
        categories: ['games', 'entertainment'],
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        // El chunk de categorías supera el límite por defecto de Workbox
        // (2 MB) en cuanto crece el banco de palabras; sin esto quedaría
        // fuera del precache en silencio y la app fallaría sin conexión.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Hojas de estilo de Google Fonts: revalidar en segundo plano.
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
            },
          },
          {
            // Archivos de fuente: inmutables, cache-first durante un año.
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Ojo: lucide-react contiene "react"; hay que comprobarlo antes.
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/scheduler/')
            ) {
              return 'vendor-react';
            }
            return 'vendor';
          }
          if (
            id.includes('categories.ts') ||
            id.includes('customCategories')
          ) {
            return 'data-categories';
          }
          if (
            id.includes('utils/progression/')
          ) {
            return 'feature-progression';
          }
        },
      },
    },
  },
});
