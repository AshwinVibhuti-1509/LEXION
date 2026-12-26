import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

/**
 * Real-Chromium extraction latency benchmark (M09 / LEX-D006 measurement refresh).
 *
 * Serves generated synthetic pages from a loopback-only HTTP server and executes
 * the exact built extension content layer (`apps/extension/dist/content.js`) in
 * Chromium with a minimal `chrome.runtime.onMessage` shim. This is intentionally
 * separate from the jsdom/Node benchmark in tests/benchmarks: jsdom timings are
 * NOT comparable to browser timings and must never be quoted as browser latency.
 *
 * The shim is needed because a native toolbar gesture / activeTab grant cannot be
 * automated (documented limitation). No extension network request is made; only
 * the local benchmark server is contacted.
 */

const root = resolve(import.meta.dirname, '..');
const extensionDist = resolve(root, 'apps', 'extension', 'dist');
const contentPath = resolve(extensionDist, 'content.js');
const outDir = resolve(root, 'evidence', 'm09', 'benchmarks');
const outputPath = resolve(outDir, 'chromium-extraction-latency.json');

if (!existsSync(contentPath)) {
  console.error(
    `Missing ${contentPath}. Run "npm run build" (or "npm run build:extension") before benchmarking.`,
  );
  process.exit(1);
}

const EXTRACTION_OPTIONS = {
  scope: 'page',
  maxCharacters: 50_000,
  maxBlocks: 600,
  maxListItems: 100,
  maxTableRows: 80,
  maxTableColumns: 12,
};

function paragraphsPage(title, paragraphCount) {
  const paragraphs = Array.from({ length: paragraphCount }, (_, index) => {
    const n = index + 1;
    return `<p>Paragraph ${n}: coastal towns are testing tidal wetlands because they can absorb wave energy and grow with rising water levels over time.</p>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><header><nav><a href="/">Home</a></nav></header><main><h1>${title}</h1>${paragraphs}</main><footer>Benchmark footer text</footer></body></html>`;
}

function nodeBudgetPage() {
  const wrappers = Array.from(
    { length: 16_000 },
    (_, index) => `<div><span>Budget row ${index + 1}: small synthetic item</span></div>`,
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Node budget stress page</title></head><body><main><h1>Node budget stress page</h1>${wrappers}</main></body></html>`;
}

const scenarios = [
  {
    id: 'small-25-paragraphs',
    description: '25 short synthetic paragraphs',
    runs: 7,
    html: paragraphsPage('Small synthetic benchmark page', 25),
  },
  {
    id: 'medium-400-paragraphs',
    description: '400 short synthetic paragraphs',
    runs: 5,
    html: paragraphsPage('Medium synthetic benchmark page', 400),
  },
  {
    id: 'large-2000-paragraphs',
    description: '2000 short synthetic paragraphs; extraction output is character-capped',
    runs: 3,
    html: paragraphsPage('Large synthetic benchmark page', 2_000),
  },
  {
    id: 'node-budget-16000-wrappers',
    description: '16000 wrapper elements exceeding the 12000 visited-node extraction budget',
    runs: 3,
    html: nodeBudgetPage(),
  },
];

function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor(fraction * sorted.length));
  return sorted[index];
}

function summarizeTimings(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const warm = [...samples.slice(1)].sort((a, b) => a - b);
  return {
    runs: samples.length,
    firstRunMs: Number((samples[0] ?? 0).toFixed(3)),
    minMs: Number(sorted[0].toFixed(3)),
    medianMs: Number(percentile(sorted, 0.5).toFixed(3)),
    p95Ms: Number(percentile(sorted, 0.95).toFixed(3)),
    maxMs: Number(sorted.at(-1).toFixed(3)),
    warmRuns: warm.length,
    warmMedianMs: warm.length > 0 ? Number(percentile(warm, 0.5).toFixed(3)) : null,
    warmMaxMs: warm.length > 0 ? Number(warm.at(-1).toFixed(3)) : null,
    allMs: samples.map((value) => Number(value.toFixed(3))),
  };
}

let jsdomReference = null;
const jsdomPath = resolve(
  root,
  'evidence',
  'm09',
  'benchmarks',
  'page-intelligence-large-dom.json',
);
const r1JsdomPath = resolve(root, 'evidence', 'benchmarks', 'page-intelligence-large-dom.json');
for (const candidate of [jsdomPath, r1JsdomPath]) {
  if (!existsSync(candidate)) continue;
  try {
    const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
    jsdomReference = {
      source: candidate
        .slice(root.length + 1)
        .split('\\')
        .join('/'),
      generatedAt: parsed.generatedAt ?? null,
      note: 'jsdom/Node timings measured separately; not directly comparable to Chromium timings. Chromium numbers below are the browser measurements.',
      environment: parsed.environment ?? null,
      scenarios: parsed.scenarios ?? null,
    };
  } catch {
    // Ignore unreadable reference; Chromium measurements remain authoritative for this file.
  }
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const scenario = scenarios.find((item) => url.pathname === `/scenario/${item.id}`);
  if (!scenario) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(scenario.html);
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;

let browser = null;
const results = [];
let environment;

try {
  browser = await chromium.launch({ channel: 'chromium', headless: true });
  environment = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    chromium: browser.version(),
    headless: true,
    viewport: { width: 1280, height: 900 },
    contentScript: 'apps/extension/dist/content.js',
    executionModel:
      'Built MV3 content script injected into a regular Chromium http page with a minimal chrome.runtime.onMessage shim; async extraction path with built-in cooperative budgets and yields every 200 nodes / 8 ms.',
    shimCaveat:
      'No native toolbar gesture, activeTab grant or service worker hop was exercised; only the built content layer and the loopback benchmark server were used.',
    network: 'loopback only (127.0.0.1 benchmark server)',
  };

  for (const scenario of scenarios) {
    const page = await browser.newPage({ viewport: environment.viewport });
    try {
      await page.goto(`${baseUrl}/scenario/${scenario.id}`, { waitUntil: 'load' });
      await page.evaluate(() => {
        const scope = globalThis;
        scope.chrome = scope.chrome ?? {};
        scope.chrome.runtime = {
          onMessage: {
            addListener(listener) {
              scope.__lexionListener = listener;
            },
          },
        };
      });
      await page.addScriptTag({ path: contentPath });
      const listenerReady = await page.evaluate(
        () => typeof globalThis.__lexionListener === 'function',
      );
      if (!listenerReady) throw new Error('content.js did not register a message listener');

      const baseRequest = {
        protocolVersion: 1,
        id: `bench-${scenario.id}`,
        type: 'lexion.content.extract',
        payload: { options: EXTRACTION_OPTIONS },
      };
      const measurement = await page.evaluate(
        async ({ baseRequest: requestTemplate, runs }) => {
          const scope = globalThis;
          const listener = scope.__lexionListener;
          if (typeof listener !== 'function') throw new Error('listener missing');
          const timings = [];
          let lastResponse = null;
          for (let index = 0; index < runs; index += 1) {
            const request = {
              ...requestTemplate,
              id: `${requestTemplate.id}-${index + 1}`,
              payload: {
                ...requestTemplate.payload,
                options: { ...requestTemplate.payload.options },
              },
            };
            const started = performance.now();
            lastResponse = await new Promise((resolveResponse) => {
              listener(request, {}, (response) => resolveResponse(response));
            });
            timings.push(performance.now() - started);
          }
          const ok = lastResponse?.ok === true;
          return {
            timings,
            summary: {
              ok,
              error: ok ? null : (lastResponse?.error ?? 'unknown error'),
              stats: ok ? lastResponse.data.stats : null,
              warnings: ok ? lastResponse.data.warnings : null,
              blockCount: ok ? lastResponse.data.blocks.length : 0,
              responseCharacters: lastResponse ? JSON.stringify(lastResponse).length : 0,
              selectionIncluded: ok ? lastResponse.data.selection !== null : false,
            },
          };
        },
        { baseRequest, runs: scenario.runs },
      );

      if (!measurement.summary.ok) {
        throw new Error(
          `Extraction failed for ${scenario.id}: ${JSON.stringify(measurement.summary.error)}`,
        );
      }

      if (scenario.id === 'large-2000-paragraphs') {
        if (measurement.summary.stats?.truncated !== true) {
          throw new Error('large-2000-paragraphs should be truncated by the extraction budget');
        }
      }
      if (scenario.id === 'node-budget-16000-wrappers') {
        const warnings = measurement.summary.warnings ?? [];
        const truncated = measurement.summary.stats?.truncated === true;
        if (!truncated && !warnings.some((warning) => /budget|limit/i.test(warning))) {
          throw new Error('node-budget scenario did not hit a bounded extraction limit');
        }
      }

      results.push({
        id: scenario.id,
        description: scenario.description,
        sourceHtmlCharacters: scenario.html.length,
        timing: summarizeTimings(measurement.timings),
        summary: measurement.summary,
      });
    } finally {
      await page.close();
    }
  }
} finally {
  if (browser) await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
}

const output = {
  generatedAt: new Date().toISOString(),
  benchmark: 'chromium-extraction-latency',
  status: 'measured',
  environment,
  scenarios: results,
  jsdomReference,
  interpretation: {
    note: 'Chromium timings include cooperative async yields and message-protocol serialization inside the built content layer. firstRunMs is the first extraction in a freshly loaded page (cold caches/JIT); warmMedianMs/maxMs cover runs 2..N. They are not comparable to jsdom synchronous timings and are not a guarantee for arbitrary pages, Microsoft Edge or native gesture injection.',
    boundedBehaviour:
      'Large documents are expected to truncate at configured limits without hanging; node-budget stress expects a bounded warning or truncation.',
  },
};

mkdirSync(outDir, { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

console.log(`Chromium extraction benchmark written: ${outputPath}`);
for (const scenario of results) {
  console.log(
    `${scenario.id}: runs=${scenario.timing.runs} median=${scenario.timing.medianMs}ms p95=${scenario.timing.p95Ms}ms max=${scenario.timing.maxMs}ms blocks=${scenario.summary.blockCount} truncated=${scenario.summary.stats?.truncated}`,
  );
}
