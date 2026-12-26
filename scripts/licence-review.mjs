import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as prettier from 'prettier';

/**
 * Licence and notice review for shipped third-party packages (M04-R2, LEX-D005/D009).
 * Reads the classified M09 inventory, records installed licence texts and hashes,
 * and writes THIRD_PARTY_NOTICES.md. It does not claim legal advice or provenance
 * attestations beyond npm integrity hashes.
 */
const root = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(root, 'evidence', 'm09', 'dependency');
const inventoryPath = resolve(evidenceDir, 'dependency-inventory.json');
if (!existsSync(inventoryPath)) {
  console.error(
    'Missing evidence/m09/dependency/dependency-inventory.json. Run "npm run inventory" first.',
  );
  process.exit(1);
}
const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
const rootPackage = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const LICENSE_PATTERN = /^(LICENSE|LICENCE|NOTICE|COPYING|OFL)(\..*)?$/i;

function licenseOf(manifest) {
  if (typeof manifest.license === 'string') return manifest.license;
  if (manifest.license?.type) return manifest.license.type;
  if (Array.isArray(manifest.licenses))
    return manifest.licenses.map((item) => item.type).join(' OR ');
  return 'UNKNOWN';
}

const shipped = [...(inventory.shippedInBrowserBundle ?? [])].sort((a, b) =>
  a.name.localeCompare(b.name),
);
if (shipped.length === 0) {
  console.error('Inventory contains no shipped third-party packages; refusing to write notices.');
  process.exit(1);
}

const entries = [];
const problems = [];
for (const pkg of shipped) {
  const packageDir = resolve(root, 'node_modules', ...pkg.name.split('/'));
  if (!existsSync(packageDir)) {
    problems.push(`missing installed package ${pkg.name}`);
    continue;
  }
  const manifest = JSON.parse(readFileSync(resolve(packageDir, 'package.json'), 'utf8'));
  const licenseFiles = readdirSync(packageDir)
    .filter((name) => LICENSE_PATTERN.test(name))
    .sort();
  if (licenseFiles.length === 0) {
    problems.push(`no licence file found for ${pkg.name}`);
    continue;
  }
  if (!licenseFiles.some((name) => /^LICEN[CS]E/i.test(name))) {
    problems.push(`no LICENSE file found for ${pkg.name}`);
    continue;
  }
  const files = licenseFiles.map((name) => {
    const full = resolve(packageDir, name);
    const data = readFileSync(full);
    return {
      name,
      bytes: data.length,
      sha256: sha256(data),
      text: data.toString('utf8').replace(/\r\n/g, '\n').trimEnd(),
    };
  });
  entries.push({
    name: pkg.name,
    version: pkg.version,
    license: licenseOf(manifest),
    category: pkg.category,
    relation: pkg.relation,
    licenseFiles: files.map(({ name, bytes, sha256 }) => ({
      path: `node_modules/${pkg.name}/${name}`,
      bytes,
      sha256,
    })),
    files,
  });
}

if (problems.length > 0) {
  console.error(`Licence review failed:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

const allowedShipped = new Set(['MIT', 'ISC', 'OFL-1.1']);
const unexpectedShipped = entries
  .filter((entry) => !allowedShipped.has(entry.license))
  .map((entry) => `${entry.name}@${entry.version} (${entry.license})`);

const review = {
  generatedAt: new Date().toISOString(),
  project: { name: rootPackage.name, version: rootPackage.version },
  sourceInventory: 'evidence/m09/dependency/dependency-inventory.json',
  scope: 'Third-party packages classified as shipped/reachable in browser bundles',
  shippedPackageCount: entries.length,
  packages: entries.map((entry) => ({
    name: entry.name,
    version: entry.version,
    license: entry.license,
    category: entry.category,
    relation: entry.relation,
    licenseFiles: entry.licenseFiles,
    noticeIncluded: true,
  })),
  inventoryContext: {
    installedThirdParty: inventory.counts.installedThirdParty,
    devOnlyNotShipped: inventory.counts.devOnlyNotShipped,
    categories: inventory.counts.byCategory,
    allInstalledLicenseCounts: inventory.licenseCounts,
    note: 'Dev/test/build-only packages are not included in shipped extension or Laboratory distributions.',
  },
  assessment: {
    shippedLicenses: entries.map((entry) => ({
      name: entry.name,
      version: entry.version,
      license: entry.license,
    })),
    permissiveShippedSet: unexpectedShipped.length === 0,
    unexpectedShippedLicenses: unexpectedShipped,
    noticeFile: 'THIRD_PARTY_NOTICES.md',
    bundledInExtensionBuild: 'apps/extension/dist/THIRD_PARTY_NOTICES.txt',
    bundledInLaboratoryBuild: 'apps/laboratory/dist/THIRD_PARTY_NOTICES.txt',
    metadataReviewOnly: true,
    limitations: [
      'This is a metadata and notice-text review, not legal advice or a legal compatibility opinion.',
      'No package provenance attestations, registry signature verification beyond npm lockfile integrity, or code signing exist.',
      'Only licence/notice files present in the installed packages are reproduced; upstream copyright notices are reproduced verbatim from those files.',
    ],
  },
};

const noticeLines = [
  '# Third-party notices',
  '',
  `LEXION ${rootPackage.version} bundles the third-party packages listed below in its shipped browser builds.`,
  'Their licence texts are reproduced verbatim from the installed packages. The machine-readable record is',
  '`evidence/m09/dependency/licence-review.json`.',
  '',
  'Other installed packages are development, build, type or test tooling only and are not distributed in the',
  'extension or Laboratory build outputs. See `docs/DEPENDENCY_INVENTORY.md` and',
  '`evidence/m09/dependency/sbom.cdx.json` for the full inventory and CycloneDX SBOM.',
  '',
  '## Bundled packages',
  '',
  '| Package | Version | License | Notice file |',
  '| --- | --- | --- | --- |',
  ...entries.map(
    (entry) =>
      `| \`${entry.name}\` | ${entry.version} | ${entry.license} | \`THIRD_PARTY_NOTICES.txt\` |`,
  ),
  '',
];
for (const entry of entries) {
  noticeLines.push(`## ${entry.name} ${entry.version} — ${entry.license}`, '');
  noticeLines.push(
    `Source: \`node_modules/${entry.name}/${entry.files[0].name}\` (${entry.files[0].bytes} bytes, SHA-256 \`${entry.files[0].sha256}\`).`,
    '',
  );
  for (const file of entry.files) {
    noticeLines.push(`### ${file.name}`, '', '```text', file.text, '```', '');
  }
}
noticeLines.push(
  '---',
  '',
  'Generated by `scripts/licence-review.mjs`. Licence texts are reproduced from installed package files;',
  'this notice is not legal advice.',
  '',
);
const noticeText = noticeLines.join('\n');
const prettierConfig = JSON.parse(readFileSync(resolve(root, '.prettierrc.json'), 'utf8'));
const formattedNotice = await prettier.format(noticeText, {
  ...prettierConfig,
  parser: 'markdown',
});
writeFileSync(resolve(root, 'THIRD_PARTY_NOTICES.md'), formattedNotice, 'utf8');
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(
  resolve(evidenceDir, 'licence-review.json'),
  `${JSON.stringify(review, null, 2)}\n`,
  'utf8',
);
console.log(
  `licence review written: ${entries.length} shipped packages, unexpected shipped licences=${unexpectedShipped.length}; THIRD_PARTY_NOTICES.md generated.`,
);
if (unexpectedShipped.length > 0) process.exit(1);
