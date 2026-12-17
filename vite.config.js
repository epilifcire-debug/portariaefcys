import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));
const preview = process.env.PREVIEW === '1'; // build de um arquivo só, com dados demonstrativos, para revisar o layout

const versionFile = () => ({
  name: 'version-json',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }); },
});

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version), __PREVIEW__: JSON.stringify(preview) },
  plugins: [
    react(),
    versionFile(),
    ...(preview ? [viteSingleFile()] : [VitePWA({
      registerType: 'prompt', // a página de atualização avisa; nada recarrega escondido
      includeAssets: ['apple-touch-icon.png', 'icon-64.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      manifest: {
        name: 'Portaria EFCSYS', short_name: 'Portaria', description: 'Encomendas e itens da portaria',
        lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone',
        theme_color: '#9A7866', background_color: '#FAF8F6',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/health/], cleanupOutdatedCaches: true },
    })]),
  ],
  resolve: preview ? { alias: { 'virtual:pwa-register': new URL('./src/lib/pwa-stub.js', import.meta.url).pathname } } : {},
  build: { assetsInlineLimit: preview ? 10_000_000 : 4096, chunkSizeWarningLimit: 700 },
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
