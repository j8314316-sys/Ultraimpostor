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
      // Sin includeAssets: globPatterns ya cubre ico/png y listar
      // los iconos en ambos sitios los duplicaba en el precache.
      manifest: {
        name: 'Entrevelo',
        short_name: 'Entrevelo',
        description: 'Todos saben la palabra. Menos uno. El juego del impostor para jugar en la vida real: la app solo reparte y revela los roles.',
        id: './',
        start_url: './',
        scope: './',
        lang: 'es-ES',
        dir: 'ltr',
        prefer_related_applications: false,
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
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Los iconos del manifest ya los añade el plugin al
        // precache; sin ignorarlos en el glob entraban dos veces.
        // Los splash de iOS (apple-touch-startup-image) y el
        // apple-touch-icon los cachea iOS al instalar desde el enlace
        // de index.html: precachearlos inflaría la descarga de todos
        // por unos PNG que solo usa iOS (26.989 B el icono).
        // Fuentes generales no predeterminadas (Manrope, Plus Jakarta
        // Sans, Figtree e Inter clásica): fuera del precache para no
        // inflar la primera instalación; se descargan al elegirlas o
        // al ver el selector y quedan en caché runtime (abajo). Sora,
        // la predeterminada, sí va en el precache.
        globIgnores: ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'splash-*.png', 'apple-touch-icon.png',
          '**/manrope-*.woff2', '**/plus-jakarta-sans-*.woff2', '**/figtree-*.woff2', '**/inter-*.woff2'],
        runtimeCaching: [
          {
            urlPattern: /\.woff2$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'entrevelo-fuentes',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        // El chunk de categorías supera el límite por defecto de Workbox
        // (2 MB) en cuanto crece el banco de palabras; sin esto quedaría
        // fuera del precache en silencio y la app fallaría sin conexión.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Sin manualChunk para lucide-react: forzarlo metía los
            // iconos de todas las pantallas diferidas en un chunk
            // modulepreloaded al arrancar (48 KiB para ~6 iconos).
            // Devolver undefined deja que Rollup reparta cada icono
            // en el chunk que lo usa (caer en 'vendor' haría lo mismo).
            if (id.includes('lucide-react')) {
              return undefined;
            }
            // Confetti solo se importa dinámicamente al disparar un
            // efecto: chunk propio fuera del arranque.
            if (id.includes('canvas-confetti')) {
              return 'fx-confetti';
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
          // Sin manualChunk para el catálogo de categorías a propósito
          // (misma trampa que progresión en el bloque 3): forzarlo
          // hacía que Rollup metiera en ese chunk módulos compartidos
          // con el arranque (utils/categoryId) y el index acababa
          // importándolo estáticamente, de vuelta al modulepreload
          // (comprobado: 590 KiB de arranque con manualChunk). El
          // import dinámico de categoryCatalog.ts crea su chunk
          // natural diferido, dentro del precache pero fuera del
          // modulepreload.
          // Sin manualChunk para progresión a propósito: forzar el
          // chunk hacía que Rollup metiera en él módulos compartidos
          // con el arranque (identity, vault…) y el index acababa
          // importándolo estáticamente, de vuelta al modulepreload.
          // El import dinámico del motor crea su chunk natural.
        },
      },
    },
  },
});
