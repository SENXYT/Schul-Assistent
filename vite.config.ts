import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Die App liegt bei GitHub Pages unter /Schul-Assistent/.
// "npm run build:android" baut mit mode "android": Dann liegen die Dateien in der App selbst
// (Pfad "./") und der Service Worker wird nicht gebraucht (die App ist ja schon offline).
export default defineConfig(({ mode }) => ({
  base: mode === 'android' ? './' : '/Schul-Assistent/',
  plugins: [
    react(),
    // Macht aus der Seite eine installierbare App, die auch offline startet
    VitePWA({
      disable: mode === 'android',
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Schul-Assistent',
        short_name: 'Schul-Assistent',
        description: 'Dein KI-Lernassistent für die Schule',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f3ecdf',
        theme_color: '#8e3b1f',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Langes Drücken auf das App-Symbol (Android): direkt zu diesen Seiten
        shortcuts: [
          { name: 'Frage stellen', short_name: 'Fragen', url: './#/fragen', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Notizen', short_name: 'Notizen', url: './#/notizen', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Alles, was die App zum Starten braucht, wird für offline gespeichert
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
      },
    }),
  ],
}))
