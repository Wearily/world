import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Served from the root of its own domain (https://world.akayvan.com/).
// Two pages: the single-player game (/) and the global island everyone watches (/global/).
export default defineConfig({
  base: '/',
  worker: { format: 'es' },
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA ?? process.env.RAILWAY_GIT_COMMIT_SHA ?? 'dev') },
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), global: resolve(import.meta.dirname, 'global/index.html') } } },
});
