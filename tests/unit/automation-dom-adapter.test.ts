// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AutomationEngineError,
  createDomAutomationAdapter,
  createOriginAllowlist,
  readDomSnapshot,
  recognizeExercise,
  runAutomationPlan,
} from '@lexion/automation-engine';

const ORIGIN = 'http://localhost:4173';
const allowlist = createOriginAllowlist();

function mount(html: string): void {
  document.body.innerHTML = html;
}

function choiceMarkup(
  exerciseId: string,
  type: string,
  inputType: 'radio' | 'checkbox',
  submitted = false,
): string {
  return `
  <div data-lexion-exercise="${exerciseId}" data-lexion-exercise-type="${type}" data-lexion-submitted="${submitted}">
    <div data-lexion-question="${exerciseId}-q1">
      <label data-lexion-choice-id="a"><input type="${inputType}" name="${exerciseId}-choice" value="a" />A</label>
      <label data-lexion-choice-id="b"><input type="${inputType}" name="${exerciseId}-choice" value="b" />B</label>
      <label data-lexion-choice-id="c"><input type="${inputType}" name="${exerciseId}-choice" value="c" />C</label>
      <button type="button" data-lexion-submit ${submitted ? 'disabled' : ''}>Submit answer</button>
    </div>
  </div>
  <nav>
    <button type="button" data-lexion-advance="previous" disabled>Previous</button>
    <button type="button" data-lexion-advance="next">Next</button>
  </nav>`;
}

function wireChoiceExercise(options: { rerenderSubmitOnChoose?: boolean } = {}): {
  submitClicks: () => number;
} {
  const root = document.querySelector('[data-lexion-exercise]')!;
  let submitClicks = 0;

  const attachSubmit = (button: Element | null): void => {
    button?.addEventListener('click', () => {
      submitClicks += 1;
      root.setAttribute('data-lexion-submitted', 'true');
      for (const input of Array.from(root.querySelectorAll('input, button'))) {
        (input as HTMLInputElement | HTMLButtonElement).disabled = true;
      }
      const result = document.createElement('div');
      result.dataset.testid = 'result';
      result.textContent = 'Answer check';
      root.querySelector('[data-lexion-question]')?.appendChild(result);
    });
  };
  attachSubmit(root.querySelector('[data-lexion-submit]'));

  if (options.rerenderSubmitOnChoose) {
    // Simulates a framework re-render that replaces the submit button node
    // after the first interaction, leaving any cached reference stale.
    root.addEventListener('change', () => {
      const old = root.querySelector('[data-lexion-submit]');
      if (!old) return;
      const fresh = document.createElement('button');
      fresh.type = 'button';
      fresh.setAttribute('data-lexion-submit', 'true');
      fresh.textContent = 'Submit answer';
      attachSubmit(fresh);
      old.replaceWith(fresh);
    });
  }

  document.querySelector('[data-lexion-advance="next"]')?.addEventListener('click', () => {
    mount('<div data-lexion-complete="true">Session review</div>');
  });

  return { submitClicks: () => submitClicks };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('DOM recognition and snapshots', () => {
  it('fails closed when the origin guard rejects the page', () => {
    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio'));
    const recognition = recognizeExercise(document, { isOriginAllowed: () => false });
    expect(recognition).toMatchObject({ detected: false, supported: false, exerciseId: null });
    expect(recognition.reason).toMatch(/allowlist/i);

    const adapter = createDomAutomationAdapter({ document, isOriginAllowed: () => false });
    expect(() => adapter.snapshot()).toThrowError(AutomationEngineError);
    try {
      adapter.snapshot();
    } catch (error) {
      expect((error as AutomationEngineError).code).toBe('ORIGIN_NOT_ALLOWED');
    }
  });

  it('reports missing roots, missing types and the completion view with explicit reasons', () => {
    mount('<main><h1>Nothing here</h1></main>');
    expect(recognizeExercise(document)).toMatchObject({ detected: false, supported: false });
    expect(recognizeExercise(document).reason).toMatch(/no laboratory exercise root/i);
    expect(readDomSnapshot(document)).toMatchObject({
      detected: false,
      completePage: false,
      advance: { next: false, previous: false },
    });

    mount('<div data-lexion-complete="true">Session review</div>');
    expect(recognizeExercise(document).reason).toMatch(/completion view/i);
    const completeSnapshot = readDomSnapshot(document);
    expect(completeSnapshot).toMatchObject({
      detected: false,
      completePage: true,
      advance: { next: false, previous: false },
    });

    mount(choiceMarkup('mcg-01', 'made-up-type', 'radio'));
    expect(recognizeExercise(document)).toMatchObject({
      detected: true,
      supported: false,
      exerciseId: 'mcg-01',
    });
    expect(recognizeExercise(document).reason).toMatch(/ten supported/i);

    mount(`
      <div data-lexion-exercise="mcg-01" data-lexion-exercise-type="multiple-choice-grammar" data-lexion-submitted="false">
        <p>No question scope</p>
      </div>`);
    expect(recognizeExercise(document)).toMatchObject({ detected: true, supported: false });
    expect(recognizeExercise(document).reason).toMatch(/question scope/i);
  });

  it('reads single-choice, multi-select and submitted states', () => {
    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio'));
    const radioB = document.querySelector<HTMLInputElement>('input[value="b"]')!;
    radioB.checked = true;
    const single = readDomSnapshot(document);
    expect(single).toMatchObject({
      detected: true,
      exerciseId: 'mcg-01',
      exerciseType: 'multiple-choice-grammar',
      submitted: false,
      supported: true,
      completePage: false,
      advance: { next: true, previous: false },
    });
    const singleQuestion = single.questions[0]!;
    expect(singleQuestion.questionId).toBe('mcg-01-q1');
    expect(singleQuestion.selectionMode).toBe('single');
    expect(singleQuestion.choices).toEqual([
      { choiceId: 'a', selected: false, disabled: false },
      { choiceId: 'b', selected: true, disabled: false },
      { choiceId: 'c', selected: false, disabled: false },
    ]);
    expect(singleQuestion.canSubmit).toBe(true);

    mount(choiceMarkup('ms-01', 'multi-select', 'checkbox'));
    const boxes = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes[0]!.checked = true;
    boxes[2]!.checked = true;
    const multi = readDomSnapshot(document).questions[0]!;
    expect(multi.selectionMode).toBe('multiple');
    expect(
      multi.choices.filter((choice) => choice.selected).map((choice) => choice.choiceId),
    ).toEqual(['a', 'c']);

    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio', true));
    const submitted = readDomSnapshot(document);
    expect(submitted.submitted).toBe(true);
    expect(submitted.questions[0]?.canSubmit).toBe(false);
  });

  it('reads fields, selects, order items and matching selects', () => {
    mount(`
      <div data-lexion-exercise="fib-01" data-lexion-exercise-type="fill-in-the-blank" data-lexion-submitted="false">
        <div data-lexion-question="fib-01-q1">
          <input data-lexion-field-id="b1" value="goes" />
          <textarea data-lexion-field-id="b2">hello</textarea>
          <select data-lexion-field-id="b3"><option value="">Choose…</option><option value="is">is</option><option value="are" selected>are</option></select>
        </div>
      </div>`);
    const fields = readDomSnapshot(document).questions[0]!;
    expect(fields.selectionMode).toBe('none');
    expect(fields.fields).toEqual([
      { fieldId: 'b1', kind: 'text', value: 'goes', options: [], disabled: false },
      { fieldId: 'b2', kind: 'textarea', value: 'hello', options: [], disabled: false },
      { fieldId: 'b3', kind: 'select', value: 'are', options: ['is', 'are'], disabled: false },
    ]);

    mount(`
      <div data-lexion-exercise="wa-01" data-lexion-exercise-type="word-arrangement" data-lexion-submitted="false">
        <div data-lexion-question="wa-01-q1">
          <ol><li data-lexion-answer-item="t2">reads</li></ol>
          <button type="button" data-lexion-order-item="t1" aria-pressed="false">Maya</button>
          <button type="button" data-lexion-order-item="t2" aria-pressed="true">reads</button>
          <button type="button" data-lexion-order-item="t3" aria-pressed="false">a book</button>
        </div>
      </div>`);
    const order = readDomSnapshot(document).questions[0]!.order!;
    expect(order.availableItemIds).toEqual(['t1', 't3']);
    expect(order.selectedItemIds).toEqual(['t2']);

    mount(`
      <div data-lexion-exercise="ma-01" data-lexion-exercise-type="matching" data-lexion-submitted="false">
        <div data-lexion-question="ma-01-q1">
          <select data-lexion-match-select="l1"><option value="">Choose…</option><option value="r1">One</option><option value="r2" selected>Two</option></select>
          <select data-lexion-match-select="l2"><option value="">Choose…</option><option value="r1">One</option><option value="r2">Two</option></select>
        </div>
      </div>`);
    expect(readDomSnapshot(document).questions[0]!.matches).toEqual([
      { leftId: 'l1', selectedRightId: 'r2', options: ['r1', 'r2'] },
      { leftId: 'l2', selectedRightId: '', options: ['r1', 'r2'] },
    ]);
  });
});

describe('DOM adapter driven by the automation runner', () => {
  it('chooses, survives a re-rendered submit button, submits and advances to the completion view', async () => {
    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio'));
    const wiring = wireChoiceExercise({ rerenderSubmitOnChoose: true });
    const adapter = createDomAutomationAdapter({
      document,
      isOriginAllowed: () => allowlist.isAllowed(ORIGIN),
    });

    const result = await runAutomationPlan({
      plan: {
        exerciseId: 'mcg-01',
        actions: [
          { kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['b'] },
          { kind: 'submit', questionId: 'mcg-01-q1' },
          { kind: 'advance', direction: 'next' },
        ],
      },
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
      maxRetries: 1,
    });

    expect(result.status).toBe('completed');
    expect(result.completedActions).toBe(3);
    expect(result.exerciseType).toBe('multiple-choice-grammar');
    expect(wiring.submitClicks()).toBe(1);
    expect(document.querySelector('[data-lexion-complete]')).not.toBeNull();
    expect(result.history.at(-1)?.message).toMatch(/3 of 3 action\(s\) succeeded/);
  });

  it('refuses a duplicate submission on an already-submitted exercise', async () => {
    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio'));
    const wiring = wireChoiceExercise();
    const adapter = createDomAutomationAdapter({ document, isOriginAllowed: () => true });
    const plan = {
      exerciseId: 'mcg-01',
      actions: [
        { kind: 'choose' as const, questionId: 'mcg-01-q1', choiceIds: ['a'] },
        { kind: 'submit' as const, questionId: 'mcg-01-q1' },
      ],
    };
    const first = await runAutomationPlan({
      plan,
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(first.status).toBe('completed');
    expect(wiring.submitClicks()).toBe(1);

    const second = await runAutomationPlan({
      plan,
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(second.status).toBe('failed');
    expect(second.error?.code).toBe('ALREADY_SUBMITTED');
    expect(wiring.submitClicks()).toBe(1);
  });

  it('fills fields and dispatches input/change events, sets selects and picks up React-style state', async () => {
    mount(`
      <div data-lexion-exercise="fib-01" data-lexion-exercise-type="fill-in-the-blank" data-lexion-submitted="false">
        <div data-lexion-question="fib-01-q1">
          <input data-lexion-field-id="b1" />
          <select data-lexion-field-id="b2"><option value="">Choose…</option><option value="go">go</option><option value="goes">goes</option></select>
          <button type="button" data-lexion-submit>Submit</button>
        </div>
      </div>`);
    const events: string[] = [];
    const input = document.querySelector<HTMLInputElement>('[data-lexion-field-id="b1"]')!;
    const select = document.querySelector<HTMLSelectElement>('[data-lexion-field-id="b2"]')!;
    input.addEventListener('input', () => events.push(`input:${input.value}`));
    input.addEventListener('change', () => events.push(`change:${input.value}`));
    select.addEventListener('change', () => events.push(`select:${select.value}`));
    document.querySelector('[data-lexion-submit]')?.addEventListener('click', () => {
      document
        .querySelector('[data-lexion-exercise]')
        ?.setAttribute('data-lexion-submitted', 'true');
      (document.querySelector('[data-lexion-submit]') as HTMLButtonElement).disabled = true;
    });

    const adapter = createDomAutomationAdapter({ document });
    const result = await runAutomationPlan({
      plan: {
        exerciseId: 'fib-01',
        actions: [
          { kind: 'fill-field', questionId: 'fib-01-q1', fieldId: 'b1', value: 'goes' },
          { kind: 'fill-field', questionId: 'fib-01-q1', fieldId: 'b2', value: 'goes' },
          { kind: 'submit', questionId: 'fib-01-q1' },
        ],
      },
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(result.status).toBe('completed');
    expect(events).toContain('input:goes');
    expect(events).toContain('change:goes');
    expect(events).toContain('select:goes');
    expect(events.indexOf('input:goes')).toBeLessThan(events.indexOf('change:goes'));
    expect(events.filter((event) => event === 'select:goes').length).toBeGreaterThanOrEqual(1);
  });

  it('drives the word-arrangement bank and matching selects through the DOM contract', async () => {
    mount(`
      <div data-lexion-exercise="wa-01" data-lexion-exercise-type="word-arrangement" data-lexion-submitted="false">
        <div data-lexion-question="wa-01-q1">
          <ol data-testid="answer"></ol>
          <div id="bank">
            <button type="button" data-lexion-order-item="t1" aria-pressed="false">Maya</button>
            <button type="button" data-lexion-order-item="t2" aria-pressed="false">reads</button>
            <button type="button" data-lexion-order-item="t3" aria-pressed="false">a book</button>
          </div>
        </div>
      </div>`);
    const answer = document.querySelector<HTMLOListElement>('[data-testid="answer"]')!;
    for (const button of Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-lexion-order-item]'),
    )) {
      button.addEventListener('click', () => {
        const id = button.getAttribute('data-lexion-order-item')!;
        const existing = answer.querySelector(`[data-lexion-answer-item="${id}"]`);
        if (existing) {
          existing.remove();
          button.setAttribute('aria-pressed', 'false');
        } else {
          const item = document.createElement('li');
          item.setAttribute('data-lexion-answer-item', id);
          item.textContent = button.textContent;
          answer.appendChild(item);
          button.setAttribute('aria-pressed', 'true');
        }
      });
    }

    const adapter = createDomAutomationAdapter({ document });
    const result = await runAutomationPlan({
      plan: {
        exerciseId: 'wa-01',
        actions: [{ kind: 'order', questionId: 'wa-01-q1', itemIds: ['t1', 't2', 't3'] }],
      },
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(result.status).toBe('completed');
    expect(
      Array.from(answer.querySelectorAll('[data-lexion-answer-item]')).map((item) =>
        item.getAttribute('data-lexion-answer-item'),
      ),
    ).toEqual(['t1', 't2', 't3']);
    // A second run first clears the existing selection, then rebuilds the requested order.
    const second = await runAutomationPlan({
      plan: {
        exerciseId: 'wa-01',
        actions: [{ kind: 'order', questionId: 'wa-01-q1', itemIds: ['t3', 't1'] }],
      },
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(second.status).toBe('completed');
    expect(
      Array.from(answer.querySelectorAll('[data-lexion-answer-item]')).map((item) =>
        item.getAttribute('data-lexion-answer-item'),
      ),
    ).toEqual(['t3', 't1']);

    mount(`
      <div data-lexion-exercise="ma-01" data-lexion-exercise-type="matching" data-lexion-submitted="false">
        <div data-lexion-question="ma-01-q1">
          <select data-lexion-match-select="l1"><option value="">Choose…</option><option value="r1">One</option><option value="r2">Two</option></select>
          <select data-lexion-match-select="l2"><option value="">Choose…</option><option value="r1">One</option><option value="r2">Two</option></select>
        </div>
      </div>`);
    const domAdapter = createDomAutomationAdapter({ document });
    const matched = await runAutomationPlan({
      plan: {
        exerciseId: 'ma-01',
        actions: [
          {
            kind: 'match',
            questionId: 'ma-01-q1',
            pairs: [
              { leftId: 'l1', rightId: 'r1' },
              { leftId: 'l2', rightId: 'r2' },
            ],
          },
        ],
      },
      origin: ORIGIN,
      allowlist,
      adapter: domAdapter,
      pollIntervalMs: 5,
      timeoutMs: 1_000,
    });
    expect(matched.status).toBe('completed');
    expect(
      document.querySelector<HTMLSelectElement>('[data-lexion-match-select="l1"]')?.value,
    ).toBe('r1');
    expect(
      document.querySelector<HTMLSelectElement>('[data-lexion-match-select="l2"]')?.value,
    ).toBe('r2');
  });

  it('fails with ORIGIN_NOT_ALLOWED when the adapter origin guard rejects the page', async () => {
    mount(choiceMarkup('mcg-01', 'multiple-choice-grammar', 'radio'));
    const adapter = createDomAutomationAdapter({ document, isOriginAllowed: () => false });
    const result = await runAutomationPlan({
      plan: {
        exerciseId: 'mcg-01',
        actions: [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }],
      },
      origin: ORIGIN,
      allowlist,
      adapter,
      pollIntervalMs: 5,
      timeoutMs: 100,
    });
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'ORIGIN_NOT_ALLOWED',
      step: null,
      recoverable: false,
    });
  });
});
