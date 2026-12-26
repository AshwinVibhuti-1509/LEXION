// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PageDocumentSchema } from '@lexion/contracts';
import {
  assessPageAccessibility,
  captureSelectionFromWindow,
  createDefaultExtractionOptions,
  documentToAnalysisText,
  emptySelection,
  extractPageDocument,
  sanitizeUrlForRecord,
} from '@lexion/page-intelligence';
import {
  SYNTHETIC_DOCUMENTS,
  getSyntheticDocument,
  wrapSyntheticDocument,
} from '@lexion/test-fixtures';

function loadHtml(html: string): Document {
  document.open();
  document.write(html);
  document.close();
  return document;
}

function documentText(doc: ReturnType<typeof extractPageDocument>): string {
  return doc.blocks
    .map((block) =>
      [block.text, ...(block.listItems ?? []), ...(block.tableRows ?? []).flat()].join('\n'),
    )
    .join('\n');
}

describe('synthetic document extraction', () => {
  for (const fixture of SYNTHETIC_DOCUMENTS) {
    it(`extracts “${fixture.id}” into a schema-valid, sanitised document`, () => {
      const doc = loadHtml(wrapSyntheticDocument(fixture));
      const result = extractPageDocument(doc, createDefaultExtractionOptions(), null);
      // The live document URL in jsdom is about:blank; extractor must still produce a bounded URL string.
      expect(PageDocumentSchema.safeParse(result).success).toBe(true);
      expect(result.stats.headingCount).toBe(fixture.expected.headingCount);
      expect(result.stats.blockCount).toBe(result.blocks.length);
      expect(result.blocks.some((block) => block.kind === 'paragraph')).toBe(true);
      const text = documentText(result);
      expect(text).toContain(fixture.expected.mustContainParagraph);
      for (const excluded of fixture.expected.mustExclude) {
        expect(text).not.toContain(excluded);
      }
      expect(result.blocks.every((block) => block.text.trim().length > 0)).toBe(true);

      const again = extractPageDocument(doc, createDefaultExtractionOptions(), null);
      expect(again).toEqual(result);
    });
  }

  it('records block kinds for headings, paragraphs, lists, tables, form labels and quotes', () => {
    const doc = loadHtml(`
      <!doctype html><html lang="en"><head><title>Kinds</title></head><body>
        <main>
          <h1>Main title</h1>
          <h2>Section heading</h2>
          <p>An ordinary paragraph with enough words to be extracted.</p>
          <ul><li>First list item</li><li>Second list item</li></ul>
          <table><caption>Term dates</caption><thead><tr><th>Term</th><th>Starts</th></tr></thead>
            <tbody><tr><td>Autumn</td><td>September</td></tr></tbody></table>
          <blockquote>Reading widely builds vocabulary over time.</blockquote>
          <form>
            <label for="name">Full name</label><input id="name" type="text" />
            <label for="colour">Favourite colour</label><select id="colour"><option>Rose</option></select>
            <label for="comments">Comments</label><textarea id="comments"></textarea>
          </form>
        </main>
      </body></html>`);
    const result = extractPageDocument(doc, createDefaultExtractionOptions());
    const kinds = new Set(result.blocks.map((block) => block.kind));
    expect(kinds.has('heading')).toBe(true);
    expect(kinds.has('paragraph')).toBe(true);
    expect(kinds.has('list')).toBe(true);
    expect(kinds.has('table')).toBe(true);
    expect(kinds.has('form_label')).toBe(true);
    expect(result.stats.formLabelCount).toBeGreaterThanOrEqual(2);
    const list = result.blocks.find((block) => block.kind === 'list');
    expect(list?.listItems).toEqual(['First list item', 'Second list item']);
    const table = result.blocks.find((block) => block.kind === 'table');
    expect(table?.tableRows?.[0]).toEqual(['Term', 'Starts']);
    expect(result.blocks.every((block) => typeof block.inMainContent === 'boolean')).toBe(true);
    expect(result.blocks.some((block) => block.inMainContent)).toBe(true);
    expect(result.lang).toBe('en');
    expect(result.title).toBe('Kinds');
  });

  it('uses the main content for analysis text when available and falls back to all content otherwise', () => {
    const doc = loadHtml(`
      <!doctype html><html><head><title>Main text</title></head><body>
        <nav><a href="/">Home</a><a href="/about">About this site</a></nav>
        <main><h1>Article heading</h1><p>The article paragraph explains the main idea clearly.</p></main>
        <footer>Copyright notice for the site.</footer>
      </body></html>`);
    const result = extractPageDocument(doc, createDefaultExtractionOptions());
    const main = documentToAnalysisText(result, 'main');
    expect(main.usedMainContent).toBe(true);
    expect(main.text).toContain('The article paragraph explains the main idea clearly.');
    expect(main.text).not.toContain('Copyright notice');
    const all = documentToAnalysisText(result, 'all');
    expect(all.text.length).toBeGreaterThanOrEqual(main.text.length);

    // With no main-content candidates, every block is marked as non-main and
    // the analysis helper must fall back to all content instead of returning nothing.
    const noMain = loadHtml(
      '<!doctype html><html><head><title>No main</title></head><body><footer><p>Plain text paragraph without a main element.</p></footer></body></html>',
    );
    const fallbackDoc = extractPageDocument(noMain, createDefaultExtractionOptions());
    const fallback = documentToAnalysisText(fallbackDoc, 'main');
    expect(fallback.usedMainContent).toBe(false);
    expect(fallback.text).toContain('Plain text paragraph without a main element.');
  });

  it('reduces duplicate blocks while keeping the first occurrence', () => {
    const doc = loadHtml(`
      <!doctype html><html><head><title>Duplicates</title></head><body><main>
        <h1>Repeated notice</h1>
        <p>Same notice text for all visitors.</p>
        <div><p>Same notice text for all visitors.</p></div>
        <section><p>Same   notice text for all visitors.</p></section>
        <p>A distinct closing paragraph that should remain.</p>
      </main></body></html>`);
    const result = extractPageDocument(doc, createDefaultExtractionOptions());
    const duplicates = result.blocks.filter(
      (block) => block.text === 'Same notice text for all visitors.',
    );
    expect(duplicates).toHaveLength(1);
    expect(result.stats.duplicateBlocksRemoved).toBeGreaterThanOrEqual(2);
    expect(
      result.blocks.some(
        (block) => block.text === 'A distinct closing paragraph that should remain.',
      ),
    ).toBe(true);
  });

  it('bounds oversized pages by block and character limits and reports truncation', () => {
    const paragraphs = Array.from({ length: 80 }, (_, index) => {
      return `<p>Paragraph ${index + 1}: this synthetic sentence exists to fill the document beyond the configured extraction limits.</p>`;
    }).join('\n');
    const doc = loadHtml(
      `<!doctype html><html><head><title>Large</title></head><body><main>${paragraphs}</main></body></html>`,
    );
    const options = createDefaultExtractionOptions({ maxCharacters: 1_000, maxBlocks: 10 });
    const result = extractPageDocument(doc, options);
    expect(PageDocumentSchema.safeParse(result).success).toBe(true);
    expect(result.blocks.length).toBeLessThanOrEqual(10);
    expect(result.stats.characterCount).toBeLessThanOrEqual(1_000);
    expect(result.stats.truncated).toBe(true);
    expect(result.limits.maxCharacters).toBe(1_000);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.join(' ')).toMatch(/limit|truncat/i);

    const analysis = documentToAnalysisText(result, 'all');
    expect(analysis.text.length).toBeLessThanOrEqual(1_000);
  });

  it('extracts selection scope from a captured selection without reading the rest of the page', () => {
    loadHtml(`
      <!doctype html><html><head><title>Selection fixture</title></head><body>
        <main>
          <h2>Reading habits</h2>
          <p id="target">First sentence here. Second sentence follows quietly.</p>
          <p>Unrelated paragraph that should not be included in the selection scope.</p>
        </main>
      </body></html>`);
    const paragraph = document.getElementById('target')!;
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    const captured = captureSelectionFromWindow(document, window);
    expect(captured.text).toBe('First sentence here. Second sentence follows quietly.');
    expect(captured.truncated).toBe(false);
    expect(captured.surroundingBlock).toContain('First sentence here.');
    expect(captured.nearestHeading).toBe('Reading habits');

    const scoped = extractPageDocument(
      document,
      createDefaultExtractionOptions({ scope: 'selection' }),
      captured,
    );
    expect(scoped.selection).toBe('First sentence here. Second sentence follows quietly.');
    expect(scoped.selectionContext).toEqual({
      nearestHeading: 'Reading habits',
      surroundingBlock: 'First sentence here. Second sentence follows quietly.',
    });
    expect(scoped.blocks).toHaveLength(1);
    expect(scoped.blocks[0]).toMatchObject({ kind: 'selection', inMainContent: true });
    expect(scoped.stats.characterCount).toBe(captured.text.length);

    const truncated = captureSelectionFromWindow(document, window, 12);
    expect(truncated.truncated).toBe(true);
    expect(truncated.text.length).toBeLessThanOrEqual(12);

    selection.removeAllRanges();
    const empty = captureSelectionFromWindow(document, window);
    expect(empty).toEqual({ ...emptySelection() });
    const emptyScoped = extractPageDocument(
      document,
      createDefaultExtractionOptions({ scope: 'selection' }),
      empty,
    );
    expect(emptyScoped.selection).toBeNull();
    expect(emptyScoped.blocks).toHaveLength(0);
  });
});

describe('URL sanitisation and page accessibility', () => {
  it('records only origin and path for history, dropping query, fragment and credentials', () => {
    expect(sanitizeUrlForRecord('https://example.test/article/one?token=secret#section')).toBe(
      'https://example.test/article/one',
    );
    expect(sanitizeUrlForRecord('https://user:pass@example.test/private?x=1')).toBe(
      'https://example.test/private',
    );
    expect(sanitizeUrlForRecord('file:///C:/Users/name/secret.pdf')).toBe('file://');
    expect(sanitizeUrlForRecord('javascript:alert(1)')).not.toContain('alert');
    expect(sanitizeUrlForRecord('   ')).toBe('');
    expect(
      sanitizeUrlForRecord(`https://example.test/${'a'.repeat(100)}`, 40).length,
    ).toBeLessThanOrEqual(40);
  });

  it('classifies restricted and supported pages conservatively', () => {
    expect(assessPageAccessibility('https://example.test/guide')).toEqual({
      supported: true,
      reasonCode: 'OK',
      restriction: null,
    });
    expect(assessPageAccessibility('chrome://extensions')).toMatchObject({
      supported: false,
      reasonCode: 'UNSUPPORTED_SCHEME',
    });
    expect(assessPageAccessibility('edge://settings')).toMatchObject({
      supported: false,
      reasonCode: 'UNSUPPORTED_SCHEME',
    });
    expect(assessPageAccessibility('file:///C:/notes.html')).toMatchObject({
      supported: false,
      reasonCode: 'UNSUPPORTED_SCHEME',
    });
    expect(assessPageAccessibility('https://chromewebstore.google.com/detail/abc')).toMatchObject({
      supported: false,
      reasonCode: 'BROWSER_STORE',
    });
    expect(
      assessPageAccessibility('https://chrome.google.com/webstore/category/extensions'),
    ).toMatchObject({
      supported: false,
      reasonCode: 'BROWSER_STORE',
    });
    expect(assessPageAccessibility('https://example.test/paper.pdf')).toMatchObject({
      supported: false,
      reasonCode: 'PDF_DOCUMENT',
    });
    expect(assessPageAccessibility('not a url')).toMatchObject({
      supported: false,
      reasonCode: 'INVALID_URL',
    });
  });

  it('keeps the synthetic fixture expectations aligned with the fixture registry', () => {
    expect(SYNTHETIC_DOCUMENTS.length).toBeGreaterThanOrEqual(4);
    expect(getSyntheticDocument('tidal-wetlands').expected.mustExclude).toContain(
      'super-secret-value',
    );
    expect(() => getSyntheticDocument('missing')).toThrow(/Unknown synthetic document/);
  });
});
