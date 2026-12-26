import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function bundledNotices() {
  return {
    name: 'lexion-bundled-notices',
    closeBundle() {
      const source = resolve(import.meta.dirname, '..', '..', 'THIRD_PARTY_NOTICES.md');
      const target = resolve(import.meta.dirname, 'dist', 'THIRD_PARTY_NOTICES.txt');
      if (!existsSync(source)) {
        throw new Error(
          'THIRD_PARTY_NOTICES.md is missing. Run `npm run licence:review` before building.',
        );
      }
      copyFileSync(source, target);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bundledNotices()],
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
});
