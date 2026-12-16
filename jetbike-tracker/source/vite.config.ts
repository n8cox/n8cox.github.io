import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Builds into the folder above, which is what the site serves at /jetbike-tracker/.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: '..',
    emptyOutDir: false,
    rollupOptions: {
      output: { entryFileNames: 'tracker-[hash].js', assetFileNames: 'tracker-[hash][extname]' },
    },
  },
});
