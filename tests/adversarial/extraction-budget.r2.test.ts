// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PageDocumentSchema } from '@lexion/contracts';
import {
  ExtractionCancelledError,
  createDefaultExtractionOptions,
  extractPageDocumentAsync,
  extractPageDocumentAsyncDetailed,
  extractPageDocumentDetailed,
} from '@lexion/page-intelligence';

function loadHtml(html: string): void {
  document.open();
  document.write(html);
  document.close();
}

function paragraphsHtml(count: number): string {
  return Array.from(
    { length: count },
    (_, i) =>
      `<p>Paragraph ${i + 1}: careful readers compare evidence before drawing a conclusion about the proposal.</p>`,
  ).join('');
}

describe('page extraction resource budget, cancellation and async parity (M04-R2 / LEX-D006)', () => {
  it('stops at the visited-node budget and reports the explicit limit hit', () => {
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Budget</title></head><body><main>${paragraphsHtml(400)}</main></body></html>`,
    );
    const { document: result, report } = extractPageDocumentDetailed(
      document,
      createDefaultExtractionOptions(),
      null,
      { budget: { maxVisitedNodes: 100, maxDurationMs: 60_000 } },
    );
    expect(PageDocumentSchema.safeParse(result).success).toBe(true);
    expect(report.limitsHit).toContain('visitedNodes');
    expect(report.stoppedBy).toBe('visitedNodes');
    expect(report.visitedNodes).toBeLessThanOrEqual(140);
    expect(result.stats.truncated).toBe(true);
    expect(result.blocks.length).toBeLessThan(400);
  });

  it('stops at the depth budget and omits content below it', () => {
    const nested = Array.from({ length: 9 }, (_, i) => `<div class="n${i}">`).join('');
    const closing = Array.from({ length: 9 }, () => '</div>').join('');
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Depth</title></head><body><main><p>Visible shallow paragraph with useful content.</p>${nested}<p>SECRET_DEEP_PARAGRAPH</p>${closing}</main></body></html>`,
    );
    const result = extractPageDocumentDetailed(document, createDefaultExtractionOptions(), null, {
      budget: { maxDepth: 4, maxVisitedNodes: 5_000 },
    });
    expect(PageDocumentSchema.safeParse(result.document).success).toBe(true);
    expect(result.report.limitsHit).toContain('depth');
    const text = result.document.blocks.map((block) => block.text).join('\n');
    expect(text).not.toContain('SECRET_DEEP_PARAGRAPH');
    expect(text).toContain('Visible shallow paragraph');
  });

  it('caps intermediate text and inline nodes for very large inline subtrees', () => {
    const long = 'word '.repeat(2_000);
    const spans = Array.from({ length: 160 }, (_, i) => `<span>item-${i}</span>`).join(' ');
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Inline</title></head><body><main><p>${long}</p><p>${spans}</p></main></body></html>`,
    );
    const { document: result, report } = extractPageDocumentDetailed(
      document,
      createDefaultExtractionOptions({ maxCharacters: 50_000 }),
      null,
      { budget: { maxIntermediateChars: 1_000, maxInlineNodes: 50, maxVisitedNodes: 5_000 } },
    );
    expect(PageDocumentSchema.safeParse(result).success).toBe(true);
    expect(report.limitsHit).toContain('intermediateChars');
    expect(report.intermediateChars).toBeLessThanOrEqual(1_000);
    expect(report.inlineNodesVisited).toBeLessThanOrEqual(120);
    expect(result.stats.characterCount).toBeLessThanOrEqual(2_000);
  });

  it('enforces the wall-clock duration budget deterministically via the report', async () => {
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Time</title></head><body><main>${paragraphsHtml(2_500)}</main></body></html>`,
    );
    const detailed = extractPageDocumentDetailed(document, createDefaultExtractionOptions(), null, {
      budget: { maxDurationMs: 1, maxVisitedNodes: 200_000 },
    });
    expect(PageDocumentSchema.safeParse(detailed.document).success).toBe(true);
    expect(detailed.report.limitsHit).toContain('duration');
    expect(detailed.report.stoppedBy).toBe('duration');

    const asyncDetailed = await extractPageDocumentAsyncDetailed(
      document,
      createDefaultExtractionOptions(),
      null,
      {
        budget: { maxDurationMs: 1, maxVisitedNodes: 200_000 },
        yieldEveryNodes: 5,
        timeSliceMs: 1,
      },
    );
    expect(asyncDetailed.report.limitsHit).toContain('duration');
    expect(asyncDetailed.report.yields).toBeGreaterThan(0);
  });

  it('observes cancellation before and during async extraction and records the partial report', async () => {
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Cancel</title></head><body><main>${paragraphsHtml(1_500)}</main></body></html>`,
    );
    const preAborted = new AbortController();
    preAborted.abort();
    try {
      extractPageDocumentDetailed(document, createDefaultExtractionOptions(), null, {
        signal: preAborted.signal,
      });
      throw new Error('expected cancellation');
    } catch (error) {
      expect(error).toBeInstanceOf(ExtractionCancelledError);
      const cancelled = error as ExtractionCancelledError;
      expect(cancelled.code).toBe('EXTRACTION_CANCELLED');
      expect(cancelled.report?.cancelled).toBe(true);
      expect(cancelled.report?.stoppedBy).toBe('cancelled');
    }

    const midRun = new AbortController();
    const timer = setTimeout(() => midRun.abort(), 0);
    try {
      await extractPageDocumentAsync(document, createDefaultExtractionOptions(), null, {
        signal: midRun.signal,
        yieldEveryNodes: 1,
        timeSliceMs: 1,
        budget: { maxVisitedNodes: 200_000, maxDurationMs: 60_000 },
      });
      throw new Error('expected cancellation');
    } catch (error) {
      expect(error).toBeInstanceOf(ExtractionCancelledError);
      const cancelled = error as ExtractionCancelledError;
      expect(cancelled.report?.cancelled).toBe(true);
      expect(cancelled.report?.yields).toBeGreaterThan(0);
      expect(cancelled.report?.visitedNodes).toBeLessThan(12_000);
    } finally {
      clearTimeout(timer);
    }
  });

  it('produces byte-identical documents between sync and chunked async paths while yielding', async () => {
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Parity</title></head><body><main><h1>Heading</h1>${paragraphsHtml(120)}<table><tr><th>Term</th><th>Meaning</th></tr><tr><td>Calm</td><td>Quiet</td></tr></table></main></body></html>`,
    );
    const options = createDefaultExtractionOptions();
    const sync = extractPageDocumentDetailed(document, options);
    const asyncResult = await extractPageDocumentAsyncDetailed(document, options, null, {
      yieldEveryNodes: 5,
      timeSliceMs: 1,
    });
    expect(asyncResult.document).toEqual(sync.document);
    expect(asyncResult.report.yields).toBeGreaterThan(0);
    expect(asyncResult.report.blocks).toBe(sync.report.blocks);
    expect(PageDocumentSchema.safeParse(asyncResult.document).success).toBe(true);
  });

  it('keeps nested table rows out of the outer table and bounds huge stress pages', () => {
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Tables</title></head><body><main><table id="outer"><tr><td>Outer one</td><td><table><tr><td>Nested secret row</td></tr></table></td></tr><tr><td>Outer two</td><td>Plain</td></tr></table>${paragraphsHtml(1_200)}</main></body></html>`,
    );
    const { document: result, report } = extractPageDocumentDetailed(
      document,
      createDefaultExtractionOptions(),
      null,
      { budget: { maxDurationMs: 60_000 } },
    );
    expect(PageDocumentSchema.safeParse(result).success).toBe(true);
    expect(PageDocumentSchema.parse(result).stats.blockCount).toBeLessThanOrEqual(600);
    expect(result.stats.characterCount).toBeLessThanOrEqual(50_000);
    expect(report.elapsedMs).toBeLessThan(20_000);
    const table = result.blocks.find((block) => block.kind === 'table');
    expect(table?.tableRows?.flat().join(' ')).not.toContain('Nested secret row');
    expect(table?.tableRows?.length).toBe(2);
    expect(report.limitsHit).toContain('outputChars');
  });
});
