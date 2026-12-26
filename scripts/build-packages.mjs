import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

/**
 * Workspace packages are consumed as TypeScript source (see each package.json
 * "exports"). "Building" them therefore means proving that the whole workspace
 * type-checks under the strict root configuration. The browser bundles that
 * actually ship are produced by build:extension and build:laboratory.
 */
const tsc = resolve(root, 'node_modules', 'typescript', 'bin', 'tsc');
const result = spawnSync(
  process.execPath,
  [tsc, '-p', resolve(root, 'tsconfig.json'), '--noEmit'],
  {
    cwd: root,
    stdio: 'inherit',
  },
);
if (result.status !== 0) {
  console.error('build:packages failed: TypeScript reported errors.');
  process.exit(result.status ?? 1);
}

const packagesDir = resolve(root, 'packages');
const packages = readdirSync(packagesDir)
  .filter((name) => existsSync(resolve(packagesDir, name, 'package.json')))
  .sort();
for (const name of packages) {
  const dir = resolve(packagesDir, name, 'src');
  const files = existsSync(dir) ? statSync(dir).isDirectory() : false;
  const manifest = JSON.parse(readFileSync(resolve(packagesDir, name, 'package.json'), 'utf8'));
  console.log(
    `ok  ${manifest.name}@${manifest.version} (source-exported${files ? '' : ', no src directory'})`,
  );
}
console.log(`build:packages verified ${packages.length} workspace packages with tsc --noEmit.`);
