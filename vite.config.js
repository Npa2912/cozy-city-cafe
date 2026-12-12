import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { city: 'index.html', street: 'street-preview.html' },
      output: { manualChunks: { three: ['three'] } }
    }
  }
});
