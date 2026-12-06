import { defineConfig } from 'vite';

// Relative base so the build works from any sub-path (CrazyGames serves games from a CDN folder).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: { host: true },
});
