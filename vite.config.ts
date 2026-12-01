import { defineConfig } from 'vite';

// GitHub Pages serves the site at https://wearily.github.io/world/, so production
// builds (and `vite preview`) use /world/ as the base. Dev stays at /.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/world/' : '/',
  worker: { format: 'es' },
}));
