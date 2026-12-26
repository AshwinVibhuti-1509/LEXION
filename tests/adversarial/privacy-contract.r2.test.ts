// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PageDocumentSchema } from '@lexion/contracts';
import {
  DomVisibility,
  captureSelectionFromWindow,
  createDefaultExtractionOptions,
  documentToAnalysisText,
  emptySelection,
  extractPageDocument,
  extractPageDocumentAsync,
} from '@lexion/page-intelligence';

const PRIVATE_MARKERS = [
  'SKIP_TEXT',
  'SECRET_H1',
  'HIDDEN_H2',
  'SECRET_INLINE_PRIVATE',
  'SECRET_INLINE_HIDDEN',
  'ARIA_SECRET',
  'INERT_QUOTE_SECRET',
  'PRE_PRIVATE_SECRET',
  'PRE_HIDDEN_SECRET',
  'LIST_PRIVATE_SECRET',
  'PRIVATE_LIST_ITEM',
  'HIDDEN_LIST_ITEM',
  'DT_PRIVATE_SECRET',
  'DD_ARIA_SECRET',
  'CAPTION_HIDDEN',
  'HEADER_ARIA_SECRET',
  'CELL_PRIVATE_SECRET',
  'PRIVATE_ROW_CELL',
  'HIDDEN_CELL_ROW',
  'VALUE_SECRET_NAME',
  'VALUE_SECRET_PW',
  'Password label',
  'CONTROL_LABEL_PRIVATE',
  'HIDDEN_LABELLEDBY_SECRET',
  'PRIVATE_LABEL_SECRET',
  'CARD_ARIA_SECRET',
  'COOKIE_BANNER_SECRET',
  'TEMPLATE_SECRET',
  'SUMMARY_SECRET',
  'MIXED_PRIVATE_SECRET',
  'PRIVATE_SELECTION_BLOCK',
  'HIDDEN_SELECTION_TEXT',
];

const FIXTURE_HTML = `<!doctype html><html lang="en"><head><title>Privacy contract R2</title></head><body>
  <nav><a class="skip-link" href="#main">SKIP_TEXT</a></nav>
  <main id="main">
    <h1>Visible top heading <span data-lexion-private>SECRET_H1</span></h1>
    <h2>Visible section heading <span hidden>HIDDEN_H2</span></h2>
    <p id="para-1">Visible paragraph before <span data-lexion-private>SECRET_INLINE_PRIVATE</span> normal words after <span hidden>SECRET_INLINE_HIDDEN</span> and end.</p>
    <p id="para-2">Second ordinary paragraph <span aria-hidden="true">ARIA_SECRET</span> remains visible.</p>
    <p id="hidden-p" hidden>HIDDEN_SELECTION_TEXT</p>
    <blockquote>Visible quote text <span inert>INERT_QUOTE_SECRET</span> with normal ending.</blockquote>
    <pre id="pre-1">pre line one
<span data-lexion-private>PRE_PRIVATE_SECRET</span>pre line two
<span hidden>PRE_HIDDEN_SECRET</span>pre line three</pre>
    <ul>
      <li>Visible list item <span data-lexion-private>LIST_PRIVATE_SECRET</span>end.</li>
      <li data-lexion-private>PRIVATE_LIST_ITEM</li>
      <li hidden>HIDDEN_LIST_ITEM</li>
      <li>Second visible item</li>
    </ul>
    <dl>
      <dt>Visible term <span data-lexion-private>DT_PRIVATE_SECRET</span></dt>
      <dd>Visible definition <span aria-hidden="true">DD_ARIA_SECRET</span>done.</dd>
    </dl>
    <table>
      <caption>Visible caption <span hidden>CAPTION_HIDDEN</span></caption>
      <thead><tr><th>Visible header</th><th aria-hidden="true">HEADER_ARIA_SECRET</th></tr></thead>
      <tbody>
        <tr><td>Visible cell <span data-lexion-private>CELL_PRIVATE_SECRET</span></td><td>Second cell</td></tr>
        <tr data-lexion-private><td>PRIVATE_ROW_CELL</td><td>PRIVATE_ROW_CELL</td></tr>
        <tr><td hidden>HIDDEN_CELL_ROW</td><td>KEEP_ROW_CELL</td></tr>
      </tbody>
    </table>
    <form>
      <label for="f1">Visible full name</label><input id="f1" type="text" value="VALUE_SECRET_NAME" />
      <label for="pw">Password label</label><input id="pw" type="password" value="VALUE_SECRET_PW" />
      <span id="lbl-visible">Visible control label <span data-lexion-private>CONTROL_LABEL_PRIVATE</span></span>
      <span id="lbl-hidden" hidden>HIDDEN_LABELLEDBY_SECRET</span>
      <input id="f2" aria-labelledby="lbl-visible lbl-hidden" />
      <input id="f3" aria-label="Direct aria label" />
      <div data-lexion-private><label for="f4">PRIVATE_LABEL_SECRET</label><input id="f4" /></div>
      <input id="f5" autocomplete="cc-number" aria-label="CARD_ARIA_SECRET" />
    </form>
    <details open><summary>Visible summary <span data-lexion-private>SUMMARY_SECRET</span></summary><p>Details body visible paragraph.</p></details>
    <div class="cookie-banner">COOKIE_BANNER_SECRET</div>
    <template><p>TEMPLATE_SECRET</p></template>
    <p id="mixed-range">Mixed start <span data-lexion-private>MIXED_PRIVATE_SECRET</span> mixed end</p>
    <div id="private-block" data-lexion-private><p id="private-p">PRIVATE_SELECTION_BLOCK</p></div>
  </main>
</body></html>`;

function loadFixture(): void {
  document.open();
  document.write(FIXTURE_HTML);
  document.close();
}

function allDerivedText(doc: ReturnType<typeof extractPageDocument>): string {
  return [
    ...doc.blocks.flatMap((block) => [
      block.text,
      ...(block.listItems ?? []),
      ...(block.tableRows ?? []).flat(),
    ]),
    doc.selection ?? '',
    doc.selectionContext?.nearestHeading ?? '',
    doc.selectionContext?.surroundingBlock ?? '',
    documentToAnalysisText(doc, 'all').text,
    documentToAnalysisText(doc, 'main').text,
  ].join('\n');
}

function selectContents(element: Element): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('LEX-D008 privacy contract across extraction paths (M04-R2)', () => {
  it('excludes private, hidden, inert and boilerplate content while preserving visible text in every block kind', () => {
    loadFixture();
    const doc = extractPageDocument(document, createDefaultExtractionOptions());
    expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
    const text = allDerivedText(doc);
    for (const marker of PRIVATE_MARKERS) {
      expect(text, `leaked ${marker}`).not.toContain(marker);
    }
    const serialized = JSON.stringify(doc);
    for (const marker of ['VALUE_SECRET_NAME', 'VALUE_SECRET_PW', 'PRIVATE_ROW_CELL']) {
      expect(serialized).not.toContain(marker);
    }

    // Positive cases: every legitimate visible path remains available.
    for (const expected of [
      'Visible top heading',
      'Visible section heading',
      'Visible paragraph before',
      'normal words after',
      'Second ordinary paragraph',
      'Visible quote text',
      'pre line one',
      'pre line two',
      'pre line three',
      'Visible list item',
      'Second visible item',
      'Visible term',
      'Visible definition',
      'Visible caption',
      'Visible header',
      'Visible cell',
      'Second cell',
      'KEEP_ROW_CELL',
      'Visible full name',
      'Visible control label',
      'Direct aria label',
      'Visible summary',
      'Details body visible paragraph.',
    ]) {
      expect(text, `missing visible text: ${expected}`).toContain(expected);
    }
    const pre = doc.blocks.find((block) => block.text.includes('pre line one'));
    expect(pre?.text).toContain('pre line one');
    expect(pre?.text).toContain('pre line three');
    expect(
      doc.blocks.some((block) => block.kind === 'form_label' && block.text === 'Visible full name'),
    ).toBe(true);
    expect(doc.blocks.some((block) => block.text === 'Visible control label')).toBe(true);
    const table = doc.blocks.find((block) => block.kind === 'table');
    expect(table?.tableRows?.[0]).toEqual(['Visible header', '']);
    expect(table?.tableRows?.some((row) => row.includes('KEEP_ROW_CELL'))).toBe(true);
    const list = doc.blocks.find((block) => block.kind === 'list');
    expect(list?.listItems).toEqual(['Visible list item end.', 'Second visible item']);
  });

  it('applies the same exclusion policy to selection text, heading context and surrounding block', () => {
    loadFixture();
    const para = document.getElementById('para-1')!;
    selectContents(para);
    const captured = captureSelectionFromWindow(document, window);
    expect(captured.text).toBe('Visible paragraph before normal words after and end.');
    for (const marker of PRIVATE_MARKERS) {
      expect(JSON.stringify(captured)).not.toContain(marker);
    }
    expect(captured.nearestHeading).toBe('Visible section heading');
    expect(captured.surroundingBlock).toBe('Visible paragraph before normal words after and end.');

    // A range that spans visible and private siblings filters the private subtree.
    selectContents(document.getElementById('mixed-range')!);
    const mixed = captureSelectionFromWindow(document, window);
    expect(mixed.text).toBe('Mixed start mixed end');
    expect(mixed.text).not.toContain('MIXED_PRIVATE_SECRET');
    expect(mixed.surroundingBlock).toBe('Mixed start mixed end');

    // A selection that starts inside an excluded subtree is never captured.
    selectContents(document.getElementById('private-p')!);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    const privateSpan = document.querySelector('#mixed-range span')!;
    selectContents(privateSpan);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    selectContents(document.getElementById('hidden-p')!);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
  });

  it('keeps selection-scope documents and analysis text free of private markers', () => {
    loadFixture();
    selectContents(document.getElementById('para-2')!);
    const captured = captureSelectionFromWindow(document, window);
    const doc = extractPageDocument(
      document,
      createDefaultExtractionOptions({ scope: 'selection' }),
      captured,
    );
    expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
    expect(doc.selection).toBe('Second ordinary paragraph remains visible.');
    expect(doc.selectionContext).toEqual({
      nearestHeading: 'Visible section heading',
      surroundingBlock: 'Second ordinary paragraph remains visible.',
    });
    const text = allDerivedText(doc);
    for (const marker of PRIVATE_MARKERS) {
      expect(text, `selection leaked ${marker}`).not.toContain(marker);
    }
  });

  it('LEX-D008: invalidates cached visibility for dynamic attributes and explicit cache clears', () => {
    document.open();
    document.write(
      '<!doctype html><html lang="en"><head><style id="dyn-style">.reveal { display: none; }</style></head><body><main><p id="dyn">Visible dynamic paragraph.</p></main></body></html>',
    );
    document.close();
    const target = document.getElementById('dyn')!;
    const visibility = new DomVisibility(document);
    expect(visibility.isExcluded(target)).toBe(false);

    target.setAttribute('style', 'display: none');
    expect(visibility.isExcluded(target)).toBe(true);
    target.removeAttribute('style');
    expect(visibility.isExcluded(target)).toBe(false);

    target.setAttribute('hidden', '');
    expect(visibility.isExcluded(target)).toBe(true);
    target.removeAttribute('hidden');

    target.setAttribute('data-lexion-private', 'true');
    expect(visibility.isExcluded(target)).toBe(true);
    target.removeAttribute('data-lexion-private');

    target.className = 'reveal';
    expect(visibility.isExcluded(target)).toBe(true);
    const styleNode = document.getElementById('dyn-style')!;
    styleNode.textContent = '.reveal { display: block; }';
    visibility.clearStyleCache();
    expect(visibility.isExcluded(target)).toBe(false);
  });

  it('LEX-D008: async extraction observes privacy mutations made while yielding', async () => {
    const paragraphs = Array.from(
      { length: 30 },
      (_, index) =>
        `<p>Visible paragraph ${index + 1} with enough words for extraction parity.</p>`,
    ).join('');
    document.open();
    document.write(
      `<!doctype html><html lang="en"><head><title>Dynamic yield</title></head><body><main>${paragraphs}<p id="late-target">LATE_MUTATED_SECRET</p></main></body></html>`,
    );
    document.close();
    const timer = setTimeout(() => {
      document.getElementById('late-target')?.setAttribute('style', 'display: none');
    }, 0);
    try {
      const doc = await extractPageDocumentAsync(document, createDefaultExtractionOptions(), null, {
        yieldEveryNodes: 1,
        timeSliceMs: 1,
        budget: { maxDurationMs: 60_000 },
      });
      expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
      const text = allDerivedText(doc);
      expect(text).toContain('Visible paragraph 1');
      expect(text).not.toContain('LATE_MUTATED_SECRET');
    } finally {
      clearTimeout(timer);
    }
  });
});
