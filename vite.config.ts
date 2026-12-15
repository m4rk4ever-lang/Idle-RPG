import { defineConfig } from 'vite';

// base './' keeps all asset paths relative, needed for static hosting and Capacitor builds.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
