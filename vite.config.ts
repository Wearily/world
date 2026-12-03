import { defineConfig } from 'vite';

// Served from the root of its own domain (https://world.akayvan.com/).
export default defineConfig({
  base: '/',
  worker: { format: 'es' },
});
