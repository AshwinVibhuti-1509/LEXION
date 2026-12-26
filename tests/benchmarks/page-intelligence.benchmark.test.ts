// @vitest-environment jsdom
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PageDocumentSchema } from '@lexion/contracts';
import { createDefaultExtractionOptions, extractPageDocument } from '@lexion/page-intelligence';
import { SYNTHETIC_DOCUMENTS, wrapSyntheticDocument } from '@lexion/test-fixtures';

function loadHtml(html: string): void {
  document.open();
  document.write(html);
  document.close();
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor(fraction * sorted.length));
  return sorted[index]!;
}

function measureExtraction(runs: number): {
  runs: number;
  minMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
} {
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    extractPageDocument(document, createDefaultExtractionOptions());
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    runs,
    minMs: Number(sorted[0]!.toFixed(3)),
    medianMs: Number(percentile(sorted, 0.5).toFixed(3)),
    p95Ms: Number(percentile(sorted, 0.95).toFixed(3)),
    maxMs: Number(sorted.at(-1)!.toFixed(3)),
  };
}

function buildLargePage(paragraphCount: number): string {
  const paragraphs = Array.from({ length: paragraphCount }, (_, index) => {
    const n = index + 1;
    return `<p>Paragraph ${n}: coastal towns are testing tidal wetlands because they can absorb wave energy and grow with rising water levels over time.</p>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><title>Large synthetic benchmark page</title></head><body><header><nav><a href="/">Home</a></nav></header><main><h1>Large synthetic benchmark page</h1>${paragraphs}</main><footer>Footer text</footer></body></html>`;
}

describe('page intelligence benchmark (synthetic documents, measured)', () => {
  it('measures extraction on every synthetic fixture and writes evidence', () => {
    const fixtures = SYNTHETIC_DOCUMENTS.map((fixture) => {
      loadHtml(wrapSyntheticDocument(fixture));
      const first = extractPageDocument(document, createDefaultExtractionOptions());
      expect(PageDocumentSchema.safeParse(first).success).toBe(true);
      const timing = measureExtraction(10);
      return {
        id: fixture.id,
        htmlCharacters: wrapSyntheticDocument(fixture).length,
        blockCount: first.stats.blockCount,
        characterCount: first.stats.characterCount,
        headingCount: first.stats.headingCount,
        duplicateBlocksRemoved: first.stats.duplicateBlocksRemoved,
        truncated: first.stats.truncated,
        timing,
      };
    });

    const result = {
      generatedAt: new Date().toISOString(),
      fixtureCount: fixtures.length,
      fixtures,
      environment: { node: process.version, platform: process.platform, arch: process.arch },
    };
    const outputDir = resolve(process.cwd(), 'evidence', 'm09', 'benchmarks');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      resolve(outputDir, 'page-intelligence-fixtures.json'),
      `${JSON.stringify(result, null, 2)}\n`,
      'utf8',
    );

    expect(fixtures.length).toBeGreaterThanOrEqual(4);
    expect(fixtures.every((fixture) => fixture.timing.medianMs > 0)).toBe(true);
  });

  it('measures bounded extraction on large synthetic DOMs and records limits', () => {
    const scenarios = [
      { id: 'large-500-paragraphs', paragraphs: 500 },
      { id: 'large-2000-paragraphs', paragraphs: 2_000 },
    ].map((scenario) => {
      loadHtml(buildLargePage(scenario.paragraphs));
      const result = extractPageDocument(document, createDefaultExtractionOptions());
      expect(PageDocumentSchema.safeParse(result).success).toBe(true);
      const timing = measureExtraction(3);
      return {
        id: scenario.id,
        sourceParagraphs: scenario.paragraphs,
        blocks: result.blocks.length,
        characters: result.stats.characterCount,
        truncated: result.stats.truncated,
        warnings: result.warnings,
        timing,
      };
    });

    const output = {
      generatedAt: new Date().toISOString(),
      scenarios,
      environment: { node: process.version, platform: process.platform, arch: process.arch },
    };
    const outputDir = resolve(process.cwd(), 'evidence', 'm09', 'benchmarks');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      resolve(outputDir, 'page-intelligence-large-dom.json'),
      `${JSON.stringify(output, null, 2)}\n`,
      'utf8',
    );

    for (const scenario of scenarios) {
      expect(scenario.blocks).toBeLessThanOrEqual(600);
      expect(scenario.characters).toBeLessThanOrEqual(50_000);
      expect(scenario.timing.maxMs).toBeLessThan(30_000);
    }
  });
});
