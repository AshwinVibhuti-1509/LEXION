// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { LIMITS, PageDocumentSchema } from '@lexion/contracts';
import {
  captureSelectionFromWindow,
  createDefaultExtractionOptions,
  emptySelection,
  extractPageDocument,
} from '@lexion/page-intelligence';

const FIXTURE = `<!doctype html><html lang="en"><head><title>Selection D011</title></head><body><main>
  <h2 id="ctx-heading">Section heading <span data-lexion-private>PRIVATE_HEADING</span></h2>
  <p id="single">Alpha beta gamma delta.</p>
  <p id="nested">Start <strong>bold <em>italic</em></strong> middle <a href="#">link</a> end.</p>
  <p id="mixed">Keep before <span data-lexion-private>PRIVATE_MIX</span> keep after <span hidden>HIDDEN_MIX</span> tail.</p>
  <p id="para-one">First paragraph sentence.</p>
  <p id="para-two">Second paragraph sentence.</p>
  <div id="private-root" data-lexion-private><p id="private-child">PRIVATE_SELECTION</p></div>
  <p id="unicode">A😀😀B😀C</p>
  <p id="norm">  Hello\u0007\u202E   world  </p>
</main></body></html>`;

function loadHtml(html: string): void {
  document.open();
  document.write(html);
  document.close();
}

function hasLoneSurrogate(value: string): boolean {
  return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value);
}

function selectRange(range: Range): void {
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function selectContents(element: Element): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  selectRange(range);
}

function selectSegment(node: Node, start: number, end: number): void {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  selectRange(range);
}

describe('selection extraction — LEX-D011 and privacy hardening', () => {
  it('captures a selection inside a single text node, with heading and block context', () => {
    loadHtml(FIXTURE);
    const text = document.getElementById('single')!.firstChild!;
    selectSegment(text, 6, 16);
    const captured = captureSelectionFromWindow(document, window);
    expect(captured).toEqual({
      text: 'beta gamma',
      truncated: false,
      nearestHeading: 'Section heading',
      surroundingBlock: 'Alpha beta gamma delta.',
    });
    expect(JSON.stringify(captured)).not.toContain('PRIVATE_HEADING');

    const selectionDoc = extractPageDocument(
      document,
      createDefaultExtractionOptions({ scope: 'selection' }),
      captured,
    );
    expect(PageDocumentSchema.safeParse(selectionDoc).success).toBe(true);
    expect(selectionDoc.selection).toBe('beta gamma');
    expect(selectionDoc.selectionContext).toEqual({
      nearestHeading: 'Section heading',
      surroundingBlock: 'Alpha beta gamma delta.',
    });
  });

  it('captures multi-sentence paragraphs, nested inline markup and cross-paragraph selections', () => {
    loadHtml(FIXTURE);
    selectContents(document.getElementById('single')!);
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha beta gamma delta.');

    selectContents(document.getElementById('nested')!);
    expect(captureSelectionFromWindow(document, window).text).toBe(
      'Start bold italic middle link end.',
    );

    const first = document.getElementById('para-one')!.firstChild!;
    const second = document.getElementById('para-two')!.firstChild!;
    const range = document.createRange();
    range.setStart(first, 0);
    range.setEnd(second, (second.textContent ?? '').length);
    selectRange(range);
    const across = captureSelectionFromWindow(document, window);
    expect(across.text).toBe('First paragraph sentence.\nSecond paragraph sentence.');
    expect(across.surroundingBlock).toBe('First paragraph sentence.');
  });

  it('filters private, hidden and excluded mixed content while keeping visible inline text', () => {
    loadHtml(FIXTURE);
    selectContents(document.getElementById('mixed')!);
    const captured = captureSelectionFromWindow(document, window);
    expect(captured.text).toBe('Keep before keep after tail.');
    expect(captured.text).not.toContain('PRIVATE_MIX');
    expect(captured.text).not.toContain('HIDDEN_MIX');
    expect(captured.surroundingBlock).toBe('Keep before keep after tail.');
  });

  it('treats excluded, collapsed, empty and reversed-out-of-exclusion selections safely', () => {
    loadHtml(FIXTURE);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());

    selectContents(document.getElementById('private-child')!);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    selectContents(document.getElementById('private-root')!);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());

    const hiddenSpan = document.createElement('span');
    hiddenSpan.hidden = true;
    hiddenSpan.textContent = 'HIDDEN_SPAN';
    document.getElementById('single')!.appendChild(hiddenSpan);
    selectContents(hiddenSpan);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());

    const singleText = document.getElementById('single')!.firstChild!;
    const collapsed = document.createRange();
    collapsed.setStart(singleText, 3);
    collapsed.collapse(true);
    selectRange(collapsed);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());

    // A range whose end lands inside an excluded subtree is refused as a whole.
    const priv = document.getElementById('private-child')!.firstChild!;
    const mixedRange = document.createRange();
    mixedRange.setStart(singleText, 0);
    mixedRange.setEnd(priv, 4);
    selectRange(mixedRange);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
  });

  it('captures a reversed selection in document order without crashing', () => {
    loadHtml(FIXTURE);
    const first = document.getElementById('para-one')!.firstChild!;
    const second = document.getElementById('para-two')!.firstChild!;
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    if (typeof selection.setBaseAndExtent === 'function') {
      selection.setBaseAndExtent(second, (second.textContent ?? '').length, first, 0);
    } else {
      // jsdom fallback: a reversed range is still normalised by the Range API.
      const range = document.createRange();
      range.setStart(first, 0);
      range.setEnd(second, (second.textContent ?? '').length);
      selection.addRange(range);
    }
    const captured = captureSelectionFromWindow(document, window);
    expect(captured.text).toBe('First paragraph sentence.\nSecond paragraph sentence.');
    expect(captured.nearestHeading).toBe('Section heading');
  });

  it('handles Unicode truncation and surrogate-pair boundaries without lone surrogates', () => {
    loadHtml(FIXTURE);
    const unicode = document.getElementById('unicode')!;
    selectContents(unicode);
    expect(captureSelectionFromWindow(document, window).text).toBe('A😀😀B😀C');

    const truncated = captureSelectionFromWindow(document, window, 4);
    expect(truncated.text).toBe('A😀');
    expect(truncated.truncated).toBe(true);

    const text = unicode.firstChild!;
    // Offsets 2..7 begin on a low surrogate and end on a high surrogate.
    selectSegment(text, 2, 7);
    const split = captureSelectionFromWindow(document, window);
    expect(split.text).toBe('😀B');
    expect(hasLoneSurrogate(split.text)).toBe(false);
  });

  it('rejects detached nodes and malformed selections without throwing', () => {
    loadHtml(FIXTURE);
    const detached = document.createElement('p');
    detached.textContent = 'Detached secret text.';
    const range = document.createRange();
    range.selectNodeContents(detached);
    const textNode = detached.firstChild!;
    const fakeSelection = {
      rangeCount: 1,
      isCollapsed: false,
      anchorNode: textNode,
      focusNode: textNode,
      getRangeAt: () => range,
    };
    const fakeWindow = { getSelection: () => fakeSelection } as unknown as Window;
    expect(captureSelectionFromWindow(document, fakeWindow)).toEqual(emptySelection());

    const detachedElement = document.createElement('div');
    detachedElement.innerHTML = '<p>Detached element text.</p>';
    const elementRange = document.createRange();
    elementRange.selectNodeContents(detachedElement);
    const fakeWindow2 = {
      getSelection: () => ({
        ...fakeSelection,
        anchorNode: detachedElement,
        focusNode: detachedElement,
        getRangeAt: () => elementRange,
      }),
    } as unknown as Window;
    expect(captureSelectionFromWindow(document, fakeWindow2)).toEqual(emptySelection());

    const throwingSelection = {
      rangeCount: 1,
      isCollapsed: false,
      anchorNode: document.getElementById('single')!.firstChild,
      focusNode: document.getElementById('single')!.firstChild,
      getRangeAt: () => {
        throw new Error('detached range');
      },
    };
    expect(
      captureSelectionFromWindow(document, {
        getSelection: () => throwingSelection,
      } as unknown as Window),
    ).toEqual(emptySelection());
    expect(
      captureSelectionFromWindow(document, {
        getSelection: () => {
          throw new Error('selection unavailable');
        },
      } as unknown as Window),
    ).toEqual(emptySelection());

    // A live selection becomes unavailable once its node is removed from the DOM.
    const live = document.getElementById('single')!.firstChild!;
    selectSegment(live, 0, 5);
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha');
    document.getElementById('single')!.remove();
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
  });

  it('observes dynamic DOM privacy and visibility mutations between captures', () => {
    loadHtml(FIXTURE);
    const p = document.getElementById('single')!;
    const text = p.firstChild!;
    selectSegment(text, 0, 5);
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha');

    p.setAttribute('data-lexion-private', 'true');
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    p.removeAttribute('data-lexion-private');
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha');

    p.setAttribute('hidden', '');
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    p.removeAttribute('hidden');

    p.setAttribute('aria-hidden', 'true');
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    p.removeAttribute('aria-hidden');

    p.style.display = 'none';
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
    p.style.display = '';
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha');

    // Replacing the selected text node detaches the old range root.
    const replacement = document.createTextNode('Replacement visible text.');
    p.replaceChild(replacement, text);
    expect(captureSelectionFromWindow(document, window)).toEqual(emptySelection());
  });

  it('bounds large single-node and many-node selections and normalises control characters', () => {
    loadHtml(FIXTURE);
    selectContents(document.getElementById('norm')!);
    expect(captureSelectionFromWindow(document, window).text).toBe('Hello world');

    loadHtml(
      `<!doctype html><html lang="en"><head><title>Large</title></head><body><main>
        <p id="long">${'word '.repeat(6_000)}</p>
      </main></body></html>`,
    );
    selectContents(document.getElementById('long')!);
    const longCaptured = captureSelectionFromWindow(document, window);
    expect(longCaptured.truncated).toBe(true);
    expect(longCaptured.text.length).toBeLessThanOrEqual(LIMITS.maxSelectionChars);
    expect(longCaptured.text.startsWith('word word')).toBe(true);

    const spans = Array.from({ length: 4_200 }, () => '<span>abcd </span>').join('');
    loadHtml(
      `<!doctype html><html lang="en"><head><title>Many nodes</title></head><body><main>
        <p id="many">${spans}</p>
      </main></body></html>`,
    );
    selectContents(document.getElementById('many')!);
    const manyCaptured = captureSelectionFromWindow(document, window);
    expect(manyCaptured.truncated).toBe(true);
    expect(manyCaptured.text.length).toBeGreaterThan(1_000);
    expect(manyCaptured.text.length).toBeLessThanOrEqual(LIMITS.maxSelectionChars);
    expect(hasLoneSurrogate(manyCaptured.text)).toBe(false);
  });
});
