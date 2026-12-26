import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dist = resolve(root, 'dist');

function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = resolve(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(full).isDirectory()) out.push(...listFiles(full, rel));
    else out.push(rel);
  }
  return out;
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const shared = {
  configFile: false,
  root,
  base: './',
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
};

// 1. React pages (popup, side panel, settings).
await build({
  ...shared,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: dist,
    emptyOutDir: false,
    target: 'chrome116',
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        popup: resolve(root, 'popup.html'),
        sidepanel: resolve(root, 'sidepanel.html'),
        options: resolve(root, 'options.html'),
      },
    },
  },
});

// 2. Background service worker (single ES module, no hashed chunks).
await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    target: 'chrome116',
    lib: {
      entry: resolve(root, 'src/background/index.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
  },
});

// 3. Content interaction layer (classic IIFE for chrome.scripting.executeScript).
await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    target: 'chrome116',
    lib: {
      entry: resolve(root, 'src/content/index.ts'),
      name: 'LexionContentLayer',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
});

// 4. Static extension assets.
cpSync(resolve(root, 'manifest.json'), resolve(dist, 'manifest.json'));
if (!existsSync(resolve(root, 'icons'))) {
  throw new Error('icons/ is missing. Run `node scripts/generate-icons.mjs` before building.');
}
cpSync(resolve(root, 'icons'), resolve(dist, 'icons'), { recursive: true });
const noticesPath = resolve(root, '..', '..', 'THIRD_PARTY_NOTICES.md');
if (!existsSync(noticesPath)) {
  throw new Error(
    'THIRD_PARTY_NOTICES.md is missing. Run `npm run licence:review` before building.',
  );
}
cpSync(noticesPath, resolve(dist, 'THIRD_PARTY_NOTICES.txt'));

const files = listFiles(dist);
const required = [
  'manifest.json',
  'background.js',
  'content.js',
  'popup.html',
  'sidepanel.html',
  'options.html',
];
const missing = required.filter((file) => !files.includes(file));
if (missing.length > 0)
  throw new Error(`Extension build is missing required files: ${missing.join(', ')}`);
console.log(`Extension built: ${files.length} files in apps/extension/dist`);
for (const file of files) console.log(`  ${file}`);
