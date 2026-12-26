import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format as formatWithPrettier, resolveConfig } from 'prettier';

const root = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(root, 'evidence', 'm09', 'dependency');
const docsDir = resolve(root, 'docs');
mkdirSync(evidenceDir, { recursive: true });
mkdirSync(docsDir, { recursive: true });

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function licenseOf(manifest) {
  if (typeof manifest.license === 'string') return manifest.license;
  if (manifest.license?.type) return manifest.license.type;
  if (Array.isArray(manifest.licenses))
    return manifest.licenses.map((item) => item.type).join(' OR ');
  return 'UNKNOWN';
}

const rootManifest = readJson(resolve(root, 'package.json'));
const lockPath = resolve(root, 'package-lock.json');
const lock = existsSync(lockPath) ? readJson(lockPath) : null;
const workspaceDirs = [...(rootManifest.workspaces ?? [])].map((pattern) =>
  pattern.replace(/\/\*$/, ''),
);
const workspaces = [];
const workspaceManifests = new Map();
for (const base of workspaceDirs) {
  const baseDir = resolve(root, base);
  if (!existsSync(baseDir)) continue;
  for (const entry of readdirSync(baseDir).sort()) {
    const manifestPath = resolve(baseDir, entry, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    const mapped = {
      name: manifest.name,
      version: manifest.version,
      path: `${base}/${entry}`,
      license: licenseOf(manifest),
      dependencies: manifest.dependencies ?? {},
      devDependencies: manifest.devDependencies ?? {},
      peerDependencies: manifest.peerDependencies ?? {},
    };
    workspaces.push(mapped);
    workspaceManifests.set(mapped.name, mapped);
  }
}

function classifyThirdParty(name, kind) {
  if (name.startsWith('@fontsource-variable/')) return 'font-asset';
  if (kind === 'dependency') return 'runtime-bundled';
  if (
    /^(vitest|@vitest|jsdom|@testing-library|@playwright|playwright)/.test(name) ||
    name === '@testing-library/jest-dom' ||
    name === '@testing-library/user-event'
  ) {
    return 'test-tooling';
  }
  return 'build-or-type-tooling';
}

const directDependencies = {};
function registerDirect(name, range, kind, workspaceName) {
  const entry = directDependencies[name] ?? {
    name,
    ranges: {},
    kinds: [],
    uses: [],
    workspaceOnly: name.startsWith('@lexion/'),
    category: name.startsWith('@lexion/')
      ? 'workspace-package'
      : classifyThirdParty(name, 'devDependency'),
  };
  entry.ranges[workspaceName] = range;
  if (!entry.kinds.includes(kind)) entry.kinds.push(kind);
  entry.uses.push({ workspace: workspaceName, kind, range });
  if (kind === 'dependency' && !name.startsWith('@lexion/')) {
    entry.category = classifyThirdParty(name, kind);
  } else if (entry.category === 'build-or-type-tooling' || entry.category === 'test-tooling') {
    const candidate = classifyThirdParty(name, kind);
    if (candidate === 'test-tooling') entry.category = candidate;
  }
  directDependencies[name] = entry;
}
for (const [name, range] of Object.entries(rootManifest.devDependencies ?? {})) {
  registerDirect(name, range, 'devDependency', 'lexion');
}
for (const [name, range] of Object.entries(rootManifest.dependencies ?? {})) {
  registerDirect(name, range, 'dependency', 'lexion');
}
for (const workspace of workspaces) {
  for (const [name, range] of Object.entries(workspace.dependencies)) {
    registerDirect(name, range, 'dependency', workspace.name);
  }
  for (const [name, range] of Object.entries(workspace.devDependencies)) {
    registerDirect(name, range, 'devDependency', workspace.name);
  }
}

function readInstalledManifest(name) {
  if (workspaceManifests.has(name)) return workspaceManifests.get(name);
  const file = resolve(root, 'node_modules', ...name.split('/'), 'package.json');
  if (!existsSync(file)) return null;
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

/** Reachability from real runtime/bundled dependency roots (browser app dependencies etc.). */
const shippedReachable = new Set();
const pending = [];
for (const workspace of workspaces) {
  for (const name of Object.keys(workspace.dependencies)) pending.push(name);
}
for (const name of Object.keys(rootManifest.dependencies ?? {})) pending.push(name);
while (pending.length > 0) {
  const name = pending.pop();
  if (shippedReachable.has(name)) continue;
  shippedReachable.add(name);
  const manifest = readInstalledManifest(name);
  if (!manifest) continue;
  for (const field of ['dependencies', 'optionalDependencies']) {
    for (const dep of Object.keys(manifest[field] ?? {})) {
      if (!shippedReachable.has(dep)) pending.push(dep);
    }
  }
}

const nodeModules = resolve(root, 'node_modules');
const installed = [];
function inspectDirectory(directory, prefix = '') {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory).sort()) {
    if (entry === '.bin' || entry === '.cache' || entry === '.package-lock.json') continue;
    const fullPath = resolve(directory, entry);
    if (entry.startsWith('@')) {
      if (entry === '@lexion') continue;
      inspectDirectory(fullPath, `${entry}/`);
      continue;
    }
    const name = prefix + entry;
    if (name.startsWith('@lexion/')) continue;
    const manifestPath = resolve(fullPath, 'package.json');
    if (!existsSync(manifestPath)) continue;
    try {
      const manifest = readJson(manifestPath);
      const direct = directDependencies[name];
      const shipped = shippedReachable.has(name);
      installed.push({
        name,
        version: manifest.version ?? 'unknown',
        license: licenseOf(manifest),
        direct: Boolean(direct),
        relation: direct ? 'direct' : 'transitive',
        category: shipped
          ? manifest.name?.startsWith('@fontsource-variable/') ||
            name.startsWith('@fontsource-variable/')
            ? 'font-asset'
            : 'runtime-bundled'
          : direct?.category === 'test-tooling'
            ? 'test-tooling'
            : direct
              ? 'build-or-type-tooling'
              : 'dev-or-build-transitive',
        shippedInBrowserBundle: shipped,
        devOnly: !shipped,
        deprecated: Boolean(manifest.deprecated),
        homepage: typeof manifest.homepage === 'string' ? manifest.homepage : null,
      });
    } catch {
      // Ignore unreadable or partially installed packages; npm install must have succeeded for this script to run.
    }
  }
}
inspectDirectory(nodeModules);
installed.sort((a, b) => a.name.localeCompare(b.name));

const licenseCounts = {};
const shippedLicenses = {};
for (const pkg of installed) {
  licenseCounts[pkg.license] = (licenseCounts[pkg.license] ?? 0) + 1;
  if (pkg.shippedInBrowserBundle) {
    shippedLicenses[pkg.license] = (shippedLicenses[pkg.license] ?? 0) + 1;
  }
}
const lockPackages = lock?.packages
  ? Object.keys(lock.packages).filter((key) => key.startsWith('node_modules/'))
  : [];
const categories = {};
for (const pkg of installed) categories[pkg.category] = (categories[pkg.category] ?? 0) + 1;
const directThirdParty = Object.values(directDependencies).filter((item) => !item.workspaceOnly);
const directWorkspace = Object.values(directDependencies).filter((item) => item.workspaceOnly);

const inventory = {
  generatedAt: new Date().toISOString(),
  tool: { node: process.version, npmUserAgent: process.env.npm_config_user_agent ?? null },
  root: {
    name: rootManifest.name,
    version: rootManifest.version,
    license: rootManifest.license,
  },
  workspaces,
  directDependencies,
  counts: {
    workspaces: workspaces.length,
    directThirdParty: directThirdParty.length,
    directWorkspaceReferences: directWorkspace.length,
    installedThirdParty: installed.length,
    lockfileNodeModulesEntries: lockPackages.length,
    shippedInBrowserBundle: installed.filter((pkg) => pkg.shippedInBrowserBundle).length,
    devOnlyNotShipped: installed.filter((pkg) => pkg.devOnly).length,
    byCategory: categories,
  },
  licenseCounts,
  shippedLicenses,
  shippedInBrowserBundle: installed.filter((pkg) => pkg.shippedInBrowserBundle),
  installed,
  notes: [
    'Workspace packages (@lexion/*) are private, source-exported and are not third-party packages.',
    'Third-party packages serve distinct roles: runtime-bundled code/fonts are included in built browser bundles; test/build/type tooling is used only in development and is not copied into shipped extension or Laboratory bundles.',
    'Shipped browser bundles include React, React DOM, scheduler, lucide-react, zod and @fontsource-variable font assets plus project code. They contain no server runtime, analytics, remote API or cloud AI package.',
    'All versions are pinned exactly in package.json and locked in package-lock.json; no package is added by the inventory or SBOM scripts.',
    'Classification is derived mechanically from workspace package.json dependencies and lock/metadata fields.',
  ],
};
writeFileSync(
  resolve(evidenceDir, 'dependency-inventory.json'),
  `${JSON.stringify(inventory, null, 2)}\n`,
  'utf8',
);

/* CycloneDX 1.5 JSON SBOM */
const bomSerial = createHash('sha256')
  .update(JSON.stringify(installed.map((pkg) => `${pkg.name}@${pkg.version}:${pkg.license}`)))
  .digest('hex');
const components = installed.map((pkg) => ({
  type: 'library',
  'bom-ref': `pkg:npm/${encodeURIComponent(pkg.name)}@${pkg.version}`,
  name: pkg.name,
  version: pkg.version,
  licenses: [
    { license: { id: pkg.license === 'UNKNOWN' ? undefined : pkg.license, name: pkg.license } },
  ],
  properties: [
    { name: 'lexion:relation', value: pkg.relation },
    { name: 'lexion:category', value: pkg.category },
    { name: 'lexion:shippedInBrowserBundle', value: String(pkg.shippedInBrowserBundle) },
    { name: 'lexion:devOnly', value: String(pkg.devOnly) },
  ],
}));
const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${bomSerial.slice(0, 8)}-${bomSerial.slice(8, 12)}-${bomSerial.slice(12, 16)}-${bomSerial.slice(16, 20)}-${bomSerial.slice(20, 32)}`,
  version: 1,
  metadata: {
    timestamp: inventory.generatedAt,
    tools: [{ name: 'lexion-dependency-inventory', version: rootManifest.version }],
    component: {
      type: 'application',
      name: rootManifest.name,
      version: rootManifest.version,
    },
    properties: [
      { name: 'lexion:scope', value: 'installed third-party node_modules packages' },
      { name: 'lexion:generator', value: 'scripts/dependency-inventory.mjs' },
    ],
  },
  components,
};
writeFileSync(resolve(evidenceDir, 'sbom.cdx.json'), `${JSON.stringify(sbom, null, 2)}\n`, 'utf8');

/* Human-readable inventory document */
const lines = [];
lines.push('# DEPENDENCY_INVENTORY');
lines.push('');
lines.push(
  '> Generated by `npm run inventory` (`scripts/dependency-inventory.mjs`) from the real `package.json` files, lockfile and `node_modules` tree. Machine-readable SBOM: `evidence/m09/dependency/sbom.cdx.json` (CycloneDX 1.5). The original Mandate I evidence files remain preserved at `evidence/dependency-inventory.json` and inside the R1 handoff archive; the M07 record remains preserved at `evidence/m07/dependency/`; this M09 record supersedes them for version 1.0.0-rc.3.',
);
lines.push('');
lines.push(`- Generated: ${inventory.generatedAt}`);
lines.push(`- Project version: ${rootManifest.version}`);
lines.push(`- Node: ${inventory.tool.node}`);
lines.push(`- Workspace packages: ${workspaces.length}`);
lines.push(`- Direct third-party dependencies (root + workspaces): ${directThirdParty.length}`);
lines.push(`- Direct workspace references: ${directWorkspace.length}`);
lines.push(`- Installed third-party packages inspected: ${installed.length}`);
lines.push(`- Lockfile entries under \`node_modules/\`: ${lockPackages.length}`);
lines.push(`- Shipped/reachable in browser bundles: ${inventory.counts.shippedInBrowserBundle}`);
lines.push(
  `- Dev/build-only packages (not shipped): ${installed.length - inventory.counts.shippedInBrowserBundle}`,
);
lines.push('');
lines.push('## Classification policy');
lines.push('');
lines.push(
  '- `runtime-bundled`: third-party code reachable from workspace `dependencies` and bundled by Vite into browser output.',
);
lines.push(
  '- `font-asset`: `@fontsource-variable/*` font files bundled from workspace dependencies.',
);
lines.push(
  '- `test-tooling`: Vitest, Playwright, jsdom and Testing Library packages used only in development/tests.',
);
lines.push(
  '- `build-or-type-tooling`: Vite, TypeScript, ESLint, Prettier, Tailwind, React types and similar build-time tooling; not shipped.',
);
lines.push(
  '- `dev-or-build-transitive`: transitive dependency reached only from dev/build/test tooling; not shipped.',
);
lines.push(
  '- `@lexion/*` packages are private workspace packages, listed separately above and excluded from third-party counts.',
);
lines.push('');
lines.push('## Category counts');
lines.push('');
lines.push('| Category | Packages |');
lines.push('| --- | --- |');
for (const [category, count] of Object.entries(categories).sort()) {
  lines.push(`| ${category} | ${count} |`);
}
lines.push('');
lines.push('## Direct third-party dependencies');
lines.push('');
lines.push('| Package | Pinned range(s) | Usage | Category | Installed | License | Shipped |');
lines.push('| --- | --- | --- | --- | --- | --- | --- |');
for (const entry of directThirdParty.sort((a, b) => a.name.localeCompare(b.name))) {
  const pkg = installed.find((item) => item.name === entry.name);
  const usage = entry.uses
    .map((use) => `${use.workspace}:${use.kind === 'dependency' ? 'dep' : 'dev'}`)
    .join(', ');
  lines.push(
    `| \`${entry.name}\` | ${[...new Set(Object.values(entry.ranges))].map((value) => `\`${value}\``).join(', ')} | ${usage} | ${entry.category} | ${pkg?.version ?? 'not found'} | ${pkg?.license ?? 'n/a'} | ${pkg?.shippedInBrowserBundle ? 'yes' : 'no'} |`,
  );
}
lines.push('');
lines.push('## Shipped/reachable third-party packages');
lines.push('');
lines.push('| Package | Version | License | Relation | Category |');
lines.push('| --- | --- | --- | --- | --- |');
for (const pkg of installed.filter((item) => item.shippedInBrowserBundle)) {
  lines.push(
    `| \`${pkg.name}\` | ${pkg.version} | ${pkg.license} | ${pkg.relation} | ${pkg.category} |`,
  );
}
lines.push('');
lines.push('## License summary (installed third-party packages)');
lines.push('');
lines.push('| License | All packages | Shipped packages |');
lines.push('| --- | --- | --- |');
for (const [license, count] of Object.entries(licenseCounts).sort((a, b) => b[1] - a[1])) {
  lines.push(`| ${license} | ${count} | ${shippedLicenses[license] ?? 0} |`);
}
lines.push('');
lines.push('## Installed package list');
lines.push('');
lines.push('| Package | Version | License | Relation | Category | Direct | Shipped |');
lines.push('| --- | --- | --- | --- | --- | --- | --- |');
for (const pkg of installed) {
  lines.push(
    `| \`${pkg.name}\` | ${pkg.version} | ${pkg.license} | ${pkg.relation} | ${pkg.category} | ${pkg.direct ? 'yes' : 'no'} | ${pkg.shippedInBrowserBundle ? 'yes' : 'no'} |`,
  );
}
lines.push('');
lines.push(
  'Full machine-readable data: `evidence/m09/dependency/dependency-inventory.json`; SBOM: `evidence/m09/dependency/sbom.cdx.json`; vulnerability scan: `evidence/m09/dependency/audit-report.json`; licence/notice review: `evidence/m09/dependency/licence-review.json` and root `THIRD_PARTY_NOTICES.md`.',
);
lines.push('');
const inventoryDocPath = resolve(docsDir, 'DEPENDENCY_INVENTORY.md');
const prettierConfig = (await resolveConfig(inventoryDocPath)) ?? {};
const formattedInventory = await formatWithPrettier(`${lines.join('\n')}\n`, {
  ...prettierConfig,
  filepath: inventoryDocPath,
});
writeFileSync(inventoryDocPath, formattedInventory, 'utf8');

console.log(
  `dependency inventory + SBOM written: ${installed.length} third-party packages (${inventory.counts.shippedInBrowserBundle} shipped/reachable, ${inventory.counts.devOnlyNotShipped} dev-only), ${directThirdParty.length} direct third-party, ${workspaces.length} workspaces.`,
);
