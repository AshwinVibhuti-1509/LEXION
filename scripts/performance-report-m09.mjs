import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Consolidates the real M09 extraction timing measurements into one
 * performance record. It never invents numbers: jsdom timings come from
 * tests/benchmarks/page-intelligence.benchmark.test.ts and Chromium timings
 * come from scripts/benchmark-chromium-extraction.mjs.
 */
const root = resolve(import.meta.dirname, '..');
const benchmarkDir = resolve(root, 'evidence', 'm09', 'benchmarks');
const outDir = resolve(root, 'evidence', 'm09', 'performance');
mkdirSync(outDir, { recursive: true });

function readJson(name) {
  const path = join(benchmarkDir, name);
  if (!existsSync(path)) throw new Error(`missing benchmark record ${path}`);
  return { path, data: JSON.parse(readFileSync(path, 'utf8')) };
}

const jsdom = readJson('page-intelligence-large-dom.json');
const chromium = readJson('chromium-extraction-latency.json');

const jsdomScenarios = jsdom.data.scenarios.map((scenario) => ({
  id: scenario.id,
  sourceParagraphs: scenario.sourceParagraphs,
  blocks: scenario.blocks,
  characters: scenario.characters,
  truncated: scenario.truncated,
  runs: scenario.timing.runs,
  minMs: scenario.timing.minMs,
  medianMs: scenario.timing.medianMs,
  p95Ms: scenario.timing.p95Ms,
  maxMs: scenario.timing.maxMs,
}));

const chromiumScenarios = chromium.data.scenarios.map((scenario) => ({
  id: scenario.id,
  sourceHtmlCharacters: scenario.sourceHtmlCharacters,
  blockCount: scenario.summary?.blockCount ?? null,
  truncated: scenario.summary?.stats?.truncated ?? null,
  runs: scenario.timing.runs,
  firstRunMs: scenario.timing.firstRunMs,
  warmRuns: scenario.timing.warmRuns,
  warmMedianMs: scenario.timing.warmMedianMs,
  warmMaxMs: scenario.timing.warmMaxMs,
  medianMs: scenario.timing.medianMs,
  p95Ms: scenario.timing.p95Ms,
  maxMs: scenario.timing.maxMs,
  allMs: scenario.timing.allMs,
}));

const report = {
  generatedAt: new Date().toISOString(),
  milestone: 'M09',
  productVersion: '1.0.0-rc.3',
  method:
    'Consolidated from the two real benchmark artifacts written under evidence/m09/benchmarks. No timing is synthesised or merged across engines.',
  interpretation: {
    jsdom:
      'Synchronous extraction of generated DOM in jsdom under Node. Includes jsdom CSS computation overhead and is NOT browser latency.',
    chromium:
      'Built MV3 content.js injected into a regular Chromium http page via a minimal chrome.runtime.onMessage shim, cooperative async extraction yielding every 200 nodes / 8 ms, loopback benchmark server only. firstRunMs is the first extraction after page load (cold caches/JIT); warmMedianMs/warmMaxMs describe runs 2..N. Not comparable to jsdom numbers.',
    caveats: [
      'Synthetic pages only; arbitrary real sites, Microsoft Edge, native toolbar gestures, activeTab grants and service-worker hops were not benchmarked.',
      'Screenshots, extension UI rendering and speech synthesis latency are outside this measurement.',
      'Chromium version is the Playwright bundled build recorded in the benchmark file; timings vary by machine and load.',
    ],
  },
  jsdom: {
    source: 'evidence/m09/benchmarks/page-intelligence-large-dom.json',
    generatedAt: jsdom.data.generatedAt,
    environment: jsdom.data.environment,
    scenarios: jsdomScenarios,
  },
  chromium: {
    source: 'evidence/m09/benchmarks/chromium-extraction-latency.json',
    generatedAt: chromium.data.generatedAt,
    environment: chromium.data.environment,
    scenarios: chromiumScenarios,
  },
};
writeFileSync(
  join(outDir, 'performance-report.json'),
  `${JSON.stringify(report, null, 2)}\n`,
  'utf8',
);

const lines = [
  '# LEXION M09 performance measurements',
  '',
  `Consolidated: ${report.generatedAt}`,
  '',
  '## Chromium extraction (built content.js, synthetic pages)',
  '',
  '| Scenario | Source HTML chars | Blocks | Truncated | Runs | First run ms | Warm median ms | Warm max ms | Median ms | p95 ms | Max ms |',
  '| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...chromiumScenarios.map(
    (item) =>
      `| ${item.id} | ${item.sourceHtmlCharacters} | ${item.blockCount ?? '—'} | ${item.truncated ?? '—'} | ${item.runs} | ${item.firstRunMs} | ${item.warmMedianMs ?? '—'} | ${item.warmMaxMs ?? '—'} | ${item.medianMs} | ${item.p95Ms} | ${item.maxMs} |`,
  ),
  '',
  '## jsdom extraction (Node, NOT browser latency)',
  '',
  '| Scenario | Source paragraphs | Blocks | Truncated | Runs | Median ms | p95 ms | Max ms |',
  '| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |',
  ...jsdomScenarios.map(
    (item) =>
      `| ${item.id} | ${item.sourceParagraphs} | ${item.blocks} | ${item.truncated} | ${item.runs} | ${item.medianMs} | ${item.p95Ms} | ${item.maxMs} |`,
  ),
  '',
  '## Caveats',
  '',
  ...report.interpretation.caveats.map((item) => `- ${item}`),
  '',
  `Chromium environment: ${JSON.stringify(chromium.data.environment)}`,
  '',
  `jsdom environment: ${JSON.stringify(jsdom.data.environment)}`,
  '',
];
writeFileSync(join(outDir, 'performance-report.md'), lines.join('\n'), 'utf8');
console.log(
  `Performance report written: ${chromiumScenarios.length} Chromium and ${jsdomScenarios.length} jsdom scenarios.`,
);
