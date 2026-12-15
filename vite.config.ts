import { defineConfig } from 'vite';

// base './' keeps all asset paths relative, needed for static hosting and Capacitor builds.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    // shown on the start screen and in settings, so testers can say which build they play
    __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
});
