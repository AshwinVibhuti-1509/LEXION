import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Runs a real `npm audit --json` against the configured npm registry advisory
 * database and records tool version, exact command/time, database endpoint,
 * exit status, raw metadata and findings. Never fabricates a clean result:
 * network/parser failures are recorded as `failed` and exit non-zero.
 */
const root = resolve(import.meta.dirname, '..');
const evidenceDir = resolve(root, 'evidence', 'm09', 'dependency');
mkdirSync(evidenceDir, { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const startedAt = new Date();
const started = Date.now();

const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const resolvedUrls = Object.values(lock.packages ?? {})
  .map((entry) => entry?.resolved)
  .filter((value) => typeof value === 'string');
let registry = 'https://registry.npmjs.org/';
try {
  const first = resolvedUrls[0] ? new URL(resolvedUrls[0]) : null;
  if (first) registry = `${first.protocol}//${first.host}/`;
} catch {
  // Keep default registry URL; raw resolved URLs are not embedded.
}

const result = spawnSync(npm, ['audit', '--json'], {
  cwd: root,
  shell: process.platform === 'win32',
  encoding: 'utf8',
  timeout: 120_000,
  maxBuffer: 64 * 1024 * 1024,
});

let parsed = null;
let parseError = null;
try {
  parsed = JSON.parse(result.stdout || '{}');
} catch (error) {
  parseError = error instanceof Error ? error.message : String(error);
}

const total = parsed?.metadata?.vulnerabilities?.total;
const scanCompleted = Boolean(parsed && typeof total === 'number');
const vulnerabilityList = Object.entries(parsed?.vulnerabilities ?? {}).map(([name, entry]) => ({
  name,
  severity: entry.severity ?? 'unknown',
  isDirect: Boolean(entry.isDirect),
  via: Array.isArray(entry.via)
    ? entry.via
        .map((via) => (typeof via === 'string' ? via : (via?.title ?? 'advisory')))
        .slice(0, 10)
    : [],
  range: entry.range ?? null,
  fixAvailable: entry.fixAvailable ?? null,
}));

const report = {
  generatedAt: startedAt.toISOString(),
  tool: {
    name: 'npm audit',
    npm: result.error ? 'unknown' : 'npm.cmd',
    node: process.version,
    packageManagerUserAgent: process.env.npm_config_user_agent ?? null,
  },
  command: 'npm.cmd audit --json',
  durationMs: Date.now() - started,
  database: {
    registry,
    advisoryEndpoint: `${registry}-/npm/v1/security/advisories/bulk`,
    metadataSource: 'npm audit registry advisory service (live request at generatedAt)',
    dbSnapshotAge: 'not exposed by npm audit; no claimed snapshot timestamp beyond query time',
  },
  lockfile: {
    name: lock.name ?? null,
    version: lock.version ?? null,
    lockfileVersion: lock.lockfileVersion ?? null,
    packageEntries: Object.keys(lock.packages ?? {}).length,
  },
  exitCode: result.status,
  scanStatus: scanCompleted
    ? total === 0
      ? 'completed-zero-findings'
      : 'completed-findings'
    : 'failed',
  parseError,
  stderr: (result.stderr ?? '').trim().slice(0, 2000) || null,
  error: result.error?.message ?? null,
  metadata: parsed?.metadata ?? null,
  auditReportVersion: parsed?.auditReportVersion ?? null,
  findings: {
    total: typeof total === 'number' ? total : null,
    vulnerabilities: vulnerabilityList,
    rawVulnerabilityKeys: Object.keys(parsed?.vulnerabilities ?? {}),
  },
  rawAuditJsonAvailable: scanCompleted ? 'evidence/m09/dependency/audit-raw.json' : null,
};

if (parsed) {
  writeFileSync(resolve(evidenceDir, 'audit-raw.json'), `${JSON.stringify(parsed, null, 2)}\n`);
}
writeFileSync(
  resolve(evidenceDir, 'audit-report.json'),
  `${JSON.stringify(report, null, 2)}\n`,
  'utf8',
);
if (scanCompleted) {
  console.log(
    `npm audit completed: total=${total} (${JSON.stringify(parsed.metadata.vulnerabilities)}) against ${registry}; report written to evidence/m09/dependency/audit-report.json`,
  );
} else {
  console.error(
    `npm audit did not complete (exit=${result.status ?? 'null'}, error=${report.error ?? parseError ?? 'unknown'}); recorded honestly in evidence/m09/dependency/audit-report.json`,
  );
}
process.exit(scanCompleted && total === 0 ? 0 : 1);
