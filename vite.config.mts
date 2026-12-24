import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { buildRelease } from './web/vendor/ooops/upload-maps.mjs';

export default defineConfig({
  root: 'web',
  base: '/dashboard/',
  plugins: [vue(), tailwindcss()],
  define: { __RELEASE__: JSON.stringify(buildRelease()) },
  build: {
    // scripts/embed-dashboard-assets.mjs uploads and deletes the maps.
    sourcemap: 'hidden',
    outDir: '../dist',
    emptyOutDir: true,
  },
});
