/**
 * Vite config for the demo. The site lives under /audio-queue-demo/ on GitHub Pages (and on the
 * local test servers), and builds into build/. Device-testing builds set VITE_DEVICE_QA=true.
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/audio-queue-demo/',
  build: {
    // Keep every sound a separate file: audioq shows file names, and a data URL has none.
    assetsInlineLimit: 0,
    outDir: 'build',
    rollupOptions: {
      // name.hash.ext: src/audio/displayName.ts strips the hash for display.
      output: { assetFileNames: 'assets/[name].[hash][extname]' }
    }
  },
  plugins: [react()],
  server: { port: 3000 },
  test: { include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'] }
});
