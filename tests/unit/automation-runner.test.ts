import { describe, expect, it } from 'vitest';
import type { AutomationAction, ExerciseType } from '@lexion/contracts';
import {
  AutomationEngineError,
  DEFAULT_ALLOWED_ORIGINS,
  createOriginAllowlist,
  laboratoryOriginFromUrl,
  normalizeOrigin,
  runAutomationPlan,
  validateAutomationPlan,
  type AdapterSnapshot,
  type AutomationAdapter,
  type QuestionTargets,
  type RunAutomationOptions,
} from '@lexion/automation-engine';

/* ------------------------------ Fake adapter ------------------------------ */

interface FakeField {
  fieldId: string;
  kind: 'text' | 'select' | 'textarea';
  value: string;
  options: string[];
  disabled?: boolean;
}

interface FakeQuestion {
  questionId: string;
  selectionMode: 'single' | 'multiple' | 'none';
  choiceIds: string[];
  selected: Set<string>;
  fields: FakeField[];
  order: { itemIds: string[]; selected: string[] } | null;
  matches: { leftId: string; options: string[]; selected: string }[];
  canSubmit: boolean;
}

interface FakeExercise {
  id: string;
  type: ExerciseType;
  question: FakeQuestion;
  submitted: boolean;
  supported: boolean;
  reason: string | null;
}

function baseQuestion(exerciseId: string): FakeQuestion {
  return {
    questionId: `${exerciseId}-q1`,
    selectionMode: 'single',
    choiceIds: ['a', 'b', 'c'],
    selected: new Set<string>(),
    fields: [],
    order: null,
    matches: [],
    canSubmit: true,
  };
}

function choiceExercise(id: string, type: ExerciseType = 'multiple-choice-grammar'): FakeExercise {
  return { id, type, question: baseQuestion(id), submitted: false, supported: true, reason: null };
}

class FakeLab implements AutomationAdapter {
  exercises: FakeExercise[];
  activeIndex = 0;
  complete = false;
  snapshotCalls = 0;
  performCalls: AutomationAction[] = [];
  beforePerform: ((action: AutomationAction, lab: FakeLab) => void | Promise<void>) | null = null;
  beforeSnapshot: ((lab: FakeLab) => void) | null = null;

  constructor(exercises: FakeExercise[]) {
    this.exercises = exercises;
  }

  active(): FakeExercise {
    const exercise = this.exercises[this.activeIndex];
    if (!exercise) throw new Error('No active exercise');
    return exercise;
  }

  snapshot(): AdapterSnapshot {
    this.snapshotCalls += 1;
    this.beforeSnapshot?.(this);
    if (this.complete) {
      return {
        detected: false,
        exerciseId: null,
        exerciseType: null,
        submitted: false,
        supported: true,
        reason: null,
        completePage: true,
        questions: [],
        advance: { next: false, previous: false },
      };
    }
    const exercise = this.active();
    return {
      detected: true,
      exerciseId: exercise.id,
      exerciseType: exercise.type,
      submitted: exercise.submitted,
      supported: exercise.supported,
      reason: exercise.reason,
      completePage: false,
      questions: [this.questionTargets(exercise.question)],
      advance: { next: true, previous: this.activeIndex > 0 },
    };
  }

  private questionTargets(question: FakeQuestion): QuestionTargets {
    return {
      questionId: question.questionId,
      selectionMode: question.selectionMode,
      choices: question.choiceIds.map((choiceId) => ({
        choiceId,
        selected: question.selected.has(choiceId),
        disabled: false,
      })),
      fields: question.fields.map((field) => ({
        fieldId: field.fieldId,
        kind: field.kind,
        value: field.value,
        options: [...field.options],
        disabled: field.disabled ?? false,
      })),
      order: question.order
        ? {
            availableItemIds: [...question.order.itemIds],
            selectedItemIds: [...question.order.selected],
          }
        : null,
      matches: question.matches.map((match) => ({
        leftId: match.leftId,
        selectedRightId: match.selected,
        options: [...match.options],
      })),
      canSubmit: question.canSubmit,
    };
  }

  async perform(action: AutomationAction): Promise<void> {
    this.performCalls.push(action);
    if (this.beforePerform) await this.beforePerform(action, this);
    if (action.kind === 'advance') {
      if (action.direction === 'next') {
        if (this.activeIndex >= this.exercises.length - 1) this.complete = true;
        else this.activeIndex += 1;
      } else {
        this.activeIndex = Math.max(0, this.activeIndex - 1);
      }
      return;
    }
    const exercise = this.active();
    const question = exercise.question;
    switch (action.kind) {
      case 'choose':
        question.selected = new Set(action.choiceIds);
        break;
      case 'fill-field': {
        const field = question.fields.find((item) => item.fieldId === action.fieldId);
        if (field) field.value = action.value;
        break;
      }
      case 'order':
        if (question.order) question.order.selected = [...action.itemIds];
        break;
      case 'match':
        for (const pair of action.pairs) {
          const match = question.matches.find((item) => item.leftId === pair.leftId);
          if (match) match.selected = pair.rightId;
        }
        break;
      case 'submit':
        exercise.submitted = true;
        break;
    }
  }
}

/* --------------------------------- Helpers -------------------------------- */

const ORIGIN = 'http://localhost:4173';
const allowlist = createOriginAllowlist();

function plan(exerciseId: string, actions: AutomationAction[]) {
  return { exerciseId, actions };
}

async function run(
  rawPlan: unknown,
  adapter: AutomationAdapter,
  extra: Partial<RunAutomationOptions> = {},
) {
  return runAutomationPlan({
    plan: rawPlan,
    origin: ORIGIN,
    allowlist,
    adapter,
    sleep: async () => undefined,
    now: () => 1_000,
    ...extra,
  });
}

/* ---------------------------------- Tests --------------------------------- */

describe('origin allowlist', () => {
  it('accepts the default Laboratory origins and normalises URLs to origins', () => {
    expect(allowlist.describe()).toEqual([...DEFAULT_ALLOWED_ORIGINS].sort());
    expect(allowlist.isAllowed('http://localhost:4173')).toBe(true);
    expect(allowlist.isAllowed('http://localhost:4173/lab/exercise?x=1#top')).toBe(true);
    expect(allowlist.isAllowed('HTTP://127.0.0.1:5173')).toBe(true);
    expect(laboratoryOriginFromUrl('http://localhost:4173/laboratory')).toBe(
      'http://localhost:4173',
    );
  });

  it('fails closed for lookalike, wildcard, credentialed and non-http origins', () => {
    expect(allowlist.isAllowed('http://localhost:4173.evil.example')).toBe(false);
    expect(allowlist.isAllowed('https://localhost:4173')).toBe(false);
    expect(allowlist.isAllowed('http://localhost:4174')).toBe(false);
    expect(allowlist.isAllowed('http://user:pass@localhost:4173')).toBe(false);
    expect(allowlist.isAllowed('file:///C:/lab/index.html')).toBe(false);
    expect(allowlist.isAllowed('javascript:alert(1)')).toBe(false);
    expect(allowlist.isAllowed('*')).toBe(false);
    expect(allowlist.isAllowed('')).toBe(false);
    expect(normalizeOrigin('not a url')).toBeNull();
    expect(normalizeOrigin('data:text/html,hi')).toBeNull();
    expect(() => createOriginAllowlist({ additionalOrigins: ['*'] })).toThrow(/invalid origin/i);
    expect(() => createOriginAllowlist({ baseOrigins: [] })).toThrow(/at least one/i);
    expect(() => laboratoryOriginFromUrl('chrome://extensions')).toThrow(/invalid laboratory url/i);
  });

  it('refuses to start for an origin outside the allowlist without touching the adapter', async () => {
    const adapter = new FakeLab([choiceExercise('mcg-01')]);
    const result = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }]),
      adapter,
      { origin: 'https://not-the-laboratory.example' },
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'ORIGIN_NOT_ALLOWED',
      step: null,
      recoverable: false,
    });
    expect(result.completedActions).toBe(0);
    expect(adapter.snapshotCalls).toBe(0);
    expect(adapter.performCalls).toHaveLength(0);
    expect(result.history.map((event) => event.type)).toEqual(['run-failed']);
  });
});

describe('plan validation and initial recognition', () => {
  it('rejects malformed plans before calling the adapter', async () => {
    const adapter = new FakeLab([choiceExercise('mcg-01')]);
    const result = await run({ exerciseId: 'mcg-01', actions: [] }, adapter);
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('INVALID_PLAN');
    expect(adapter.snapshotCalls).toBe(0);
    expect(validateAutomationPlan({ exerciseId: 'mcg-01', actions: [] }).ok).toBe(false);
    expect(
      validateAutomationPlan({
        exerciseId: 'mcg-01',
        actions: [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }],
      }).ok,
    ).toBe(true);
  });

  it('reports an exercise mismatch, a completion view and unsupported exercises explicitly', async () => {
    const mismatch = await run(
      plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]),
      new FakeLab([choiceExercise('mcg-02')]),
    );
    expect(mismatch.error).toMatchObject({
      code: 'EXERCISE_NOT_FOUND',
      step: null,
      recoverable: false,
    });

    const completeLab = new FakeLab([choiceExercise('mcg-01')]);
    completeLab.complete = true;
    const complete = await run(
      plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]),
      completeLab,
    );
    expect(complete.error).toMatchObject({
      code: 'EXERCISE_NOT_FOUND',
      step: null,
      recoverable: false,
    });

    const unsupported = choiceExercise('mcg-01');
    unsupported.supported = false;
    unsupported.reason = 'This adapter does not support the exercise type.';
    const result = await run(
      plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]),
      new FakeLab([unsupported]),
    );
    expect(result.error).toMatchObject({
      code: 'UNSUPPORTED_EXERCISE',
      step: null,
      recoverable: false,
    });
    expect(result.error?.message).toMatch(/does not support/i);
  });

  it('times out with EXERCISE_NOT_FOUND when no exercise ever appears', async () => {
    const adapter = new FakeLab([]);
    adapter.complete = false;
    const empty: AutomationAdapter = {
      snapshot: () => ({
        detected: false,
        exerciseId: null,
        exerciseType: null,
        submitted: false,
        supported: true,
        reason: null,
        completePage: false,
        questions: [],
        advance: { next: false, previous: false },
      }),
      perform: () => undefined,
    };
    const result = await run(plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]), empty, {
      timeoutMs: 50,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 5))),
    });
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'EXERCISE_NOT_FOUND',
      step: null,
      recoverable: true,
    });
    expect(adapter.performCalls).toHaveLength(0);
  });
});

describe('action kinds and completion', () => {
  it('runs choose + submit and records an ordered, bounded history', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    const events: string[] = [];
    const result = await run(
      plan('mcg-01', [
        { kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['b'] },
        { kind: 'submit', questionId: 'mcg-01-q1' },
      ]),
      lab,
      { onEvent: (event) => events.push(`${event.sequence}:${event.type}`) },
    );
    expect(result.status).toBe('completed');
    expect(result.error).toBeNull();
    expect(result.completedActions).toBe(2);
    expect(result.totalActions).toBe(2);
    expect(result.exerciseId).toBe('mcg-01');
    expect(result.exerciseType).toBe('multiple-choice-grammar');
    expect(result.origin).toBe(ORIGIN);
    expect(lab.active().question.selected).toEqual(new Set(['b']));
    expect(lab.active().submitted).toBe(true);
    const types = result.history.map((event) => event.type);
    expect(types[0]).toBe('run-started');
    expect(types[1]).toBe('recognized');
    expect(types.at(-1)).toBe('run-completed');
    expect(types.filter((type) => type === 'action-completed')).toHaveLength(2);
    expect(result.history.map((event) => event.sequence)).toEqual(
      result.history.map((_, index) => index),
    );
    expect(events).toHaveLength(result.history.length);
  });

  it('supports multi-select, fill-field, order and match actions', async () => {
    const multi = choiceExercise('ms-01', 'multi-select');
    multi.question.selectionMode = 'multiple';
    const multiResult = await run(
      plan('ms-01', [
        { kind: 'choose', questionId: 'ms-01-q1', choiceIds: ['a', 'c'] },
        { kind: 'submit', questionId: 'ms-01-q1' },
      ]),
      new FakeLab([multi]),
    );
    expect(multiResult.status).toBe('completed');
    expect(multi.question.selected).toEqual(new Set(['a', 'c']));

    const fields = choiceExercise('fib-01', 'fill-in-the-blank');
    fields.question.selectionMode = 'none';
    fields.question.fields = [
      { fieldId: 'b1', kind: 'text', value: '', options: [] },
      { fieldId: 'b2', kind: 'select', value: '', options: ['go', 'goes'] },
    ];
    const fieldsResult = await run(
      plan('fib-01', [
        { kind: 'fill-field', questionId: 'fib-01-q1', fieldId: 'b1', value: 'goes' },
        { kind: 'fill-field', questionId: 'fib-01-q1', fieldId: 'b2', value: 'goes' },
        { kind: 'submit', questionId: 'fib-01-q1' },
      ]),
      new FakeLab([fields]),
    );
    expect(fieldsResult.status).toBe('completed');
    expect(fields.question.fields.map((field) => field.value)).toEqual(['goes', 'goes']);

    const order = choiceExercise('wa-01', 'word-arrangement');
    order.question.selectionMode = 'none';
    order.question.order = { itemIds: ['t1', 't2', 't3'], selected: [] };
    const orderResult = await run(
      plan('wa-01', [
        { kind: 'order', questionId: 'wa-01-q1', itemIds: ['t3', 't1', 't2'] },
        { kind: 'submit', questionId: 'wa-01-q1' },
      ]),
      new FakeLab([order]),
    );
    expect(orderResult.status).toBe('completed');
    expect(order.question.order?.selected).toEqual(['t3', 't1', 't2']);

    const match = choiceExercise('ma-01', 'matching');
    match.question.selectionMode = 'none';
    match.question.matches = [
      { leftId: 'l1', options: ['r1', 'r2', 'r3'], selected: '' },
      { leftId: 'l2', options: ['r1', 'r2', 'r3'], selected: '' },
    ];
    const matchResult = await run(
      plan('ma-01', [
        {
          kind: 'match',
          questionId: 'ma-01-q1',
          pairs: [
            { leftId: 'l1', rightId: 'r2' },
            { leftId: 'l2', rightId: 'r3' },
          ],
        },
        { kind: 'submit', questionId: 'ma-01-q1' },
      ]),
      new FakeLab([match]),
    );
    expect(matchResult.status).toBe('completed');
    expect(match.question.matches.map((item) => item.selected)).toEqual(['r2', 'r3']);
  });

  it('rejects invalid actions before performing them', async () => {
    const single = new FakeLab([choiceExercise('mcg-01')]);
    const twoChoices = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a', 'b'] }]),
      single,
    );
    expect(twoChoices.error).toMatchObject({ code: 'INVALID_ACTION', step: 0 });
    expect(single.performCalls).toHaveLength(0);

    const unknownChoice = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['z'] }]),
      single,
    );
    expect(unknownChoice.error?.code).toBe('INVALID_ACTION');

    const select = choiceExercise('dd-01', 'dropdown-selection');
    select.question.selectionMode = 'none';
    select.question.fields = [{ fieldId: 'd1', kind: 'select', value: '', options: ['is', 'are'] }];
    const badSelect = await run(
      plan('dd-01', [{ kind: 'fill-field', questionId: 'dd-01-q1', fieldId: 'd1', value: 'were' }]),
      new FakeLab([select]),
    );
    expect(badSelect.error?.code).toBe('INVALID_ACTION');

    const disabledSubmit = choiceExercise('mcg-01');
    disabledSubmit.question.canSubmit = false;
    const cannotSubmit = await run(
      plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]),
      new FakeLab([disabledSubmit]),
    );
    expect(cannotSubmit.error?.code).toBe('INVALID_ACTION');

    const missingQuestion = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q9', choiceIds: ['a'] }]),
      new FakeLab([choiceExercise('mcg-01')]),
      { maxRetries: 0 },
    );
    expect(missingQuestion.error).toMatchObject({ code: 'TARGET_NOT_FOUND', step: 0 });
  });

  it('enforces the runner action ceiling even when the plan is schema-valid', async () => {
    const lab = choiceExercise('mcg-01');
    lab.question.selectionMode = 'none';
    lab.question.fields = [
      { fieldId: 'b1', kind: 'text', value: '', options: [] },
      { fieldId: 'b2', kind: 'text', value: '', options: [] },
      { fieldId: 'b3', kind: 'text', value: '', options: [] },
    ];
    const adapter = new FakeLab([lab]);
    const result = await run(
      plan('mcg-01', [
        { kind: 'fill-field', questionId: 'mcg-01-q1', fieldId: 'b1', value: 'x' },
        { kind: 'fill-field', questionId: 'mcg-01-q1', fieldId: 'b2', value: 'y' },
        { kind: 'fill-field', questionId: 'mcg-01-q1', fieldId: 'b3', value: 'z' },
      ]),
      adapter,
      { maxActions: 2 },
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'ACTION_LIMIT_EXCEEDED',
      step: 2,
      recoverable: false,
    });
    expect(result.completedActions).toBe(2);
    expect(adapter.performCalls).toHaveLength(2);
  });
});

describe('duplicate-submit prevention', () => {
  it('refuses to act on an exercise that is already submitted', async () => {
    const lab = choiceExercise('mcg-01');
    lab.submitted = true;
    const adapter = new FakeLab([lab]);
    const result = await run(
      plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]),
      adapter,
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({ code: 'ALREADY_SUBMITTED', step: 0, recoverable: false });
    expect(adapter.performCalls).toHaveLength(0);
  });

  it('blocks a second submit in the same plan', async () => {
    const adapter = new FakeLab([choiceExercise('mcg-01')]);
    const result = await run(
      plan('mcg-01', [
        { kind: 'submit', questionId: 'mcg-01-q1' },
        { kind: 'submit', questionId: 'mcg-01-q1' },
      ]),
      adapter,
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({ code: 'ALREADY_SUBMITTED', step: 1 });
    expect(result.completedActions).toBe(1);
    expect(adapter.performCalls.filter((action) => action.kind === 'submit')).toHaveLength(1);
  });

  it('does not blindly re-click submit when the result state is already confirmed', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    lab.beforePerform = (action, current) => {
      if (action.kind !== 'submit') return;
      // The click took effect, but the adapter reported a transient error afterwards.
      current.active().submitted = true;
      throw new AutomationEngineError('TARGET_NOT_FOUND', 'Result view not reflected yet.', true);
    };
    const result = await run(plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]), lab, {
      maxRetries: 2,
    });
    expect(result.status).toBe('completed');
    expect(result.completedActions).toBe(1);
    expect(lab.performCalls).toHaveLength(1);
    expect(result.history.some((event) => event.type === 'action-retried')).toBe(false);
  });

  it('retries submit only after confirming the exercise is still unsubmitted', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    let submitAttempts = 0;
    lab.beforePerform = (action, current) => {
      if (action.kind !== 'submit') return;
      submitAttempts += 1;
      if (submitAttempts === 1) {
        throw new AutomationEngineError('TARGET_NOT_FOUND', 'Submit button was re-rendered.', true);
      }
      current.active().submitted = true;
    };
    const result = await run(plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]), lab, {
      maxRetries: 1,
    });
    expect(result.status).toBe('completed');
    expect(submitAttempts).toBe(2);
    expect(lab.performCalls).toHaveLength(2);
    expect(result.history.filter((event) => event.type === 'action-retried')).toHaveLength(1);
  });
});

describe('recovery, timeouts, cancellation and navigation', () => {
  it('re-reads the snapshot and recovers when a target is temporarily missing', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    let attempts = 0;
    lab.beforePerform = (action) => {
      if (action.kind !== 'choose') return;
      attempts += 1;
      if (attempts === 1)
        throw new AutomationEngineError(
          'TARGET_NOT_FOUND',
          'Node was replaced by a re-render.',
          true,
        );
    };
    const result = await run(
      plan('mcg-01', [
        { kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] },
        { kind: 'submit', questionId: 'mcg-01-q1' },
      ]),
      lab,
      { maxRetries: 2 },
    );
    expect(result.status).toBe('completed');
    expect(result.completedActions).toBe(2);
    expect(attempts).toBe(2);
    expect(lab.snapshotCalls).toBeGreaterThanOrEqual(1 + 2 + 3);
    const retried = result.history.find((event) => event.type === 'action-retried');
    expect(retried?.message).toMatch(/TARGET_NOT_FOUND/);
    expect(
      result.history.some((event) => event.type === 'action-completed' && event.actionIndex === 0),
    ).toBe(true);
  });

  it('stops with RETRY_LIMIT_EXCEEDED after bounded retries', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    lab.beforePerform = (action) => {
      if (action.kind === 'choose')
        throw new AutomationEngineError('TARGET_NOT_FOUND', 'Still missing.', true);
    };
    const result = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }]),
      lab,
      { maxRetries: 2 },
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'RETRY_LIMIT_EXCEEDED',
      step: 0,
      recoverable: true,
    });
    expect(result.error?.message).toMatch(/exhausted 2 retries/i);
    expect(lab.performCalls).toHaveLength(3);
    expect(result.history.filter((event) => event.type === 'action-retried')).toHaveLength(2);
  });

  it('stops with TIMEOUT when an action never resolves', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    lab.beforePerform = (action) => {
      if (action.kind === 'choose') return new Promise<void>(() => undefined);
    };
    const result = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }]),
      lab,
      { maxRetries: 0, timeoutMs: 50 },
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({ code: 'TIMEOUT', step: 0, recoverable: true });
    expect(lab.performCalls).toHaveLength(1);
  });

  it('cancels promptly through the abort signal', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01')]);
    const controller = new AbortController();
    lab.beforePerform = (action) => {
      if (action.kind === 'choose') controller.abort();
    };
    const result = await run(
      plan('mcg-01', [
        { kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] },
        { kind: 'submit', questionId: 'mcg-01-q1' },
      ]),
      lab,
      { signal: controller.signal },
    );
    expect(result.status).toBe('cancelled');
    expect(result.error).toMatchObject({ code: 'CANCELLED', step: 0, recoverable: true });
    expect(result.completedActions).toBe(0);
    expect(result.history.at(-1)?.type).toBe('run-cancelled');
    expect(lab.performCalls).toHaveLength(1);

    const preAborted = new AbortController();
    preAborted.abort();
    const second = new FakeLab([choiceExercise('mcg-01')]);
    const early = await run(plan('mcg-01', [{ kind: 'submit', questionId: 'mcg-01-q1' }]), second, {
      signal: preAborted.signal,
    });
    expect(early.status).toBe('cancelled');
    expect(early.error?.step).toBeNull();
    expect(second.performCalls).toHaveLength(0);
  });

  it('stops with NAVIGATION_INTERRUPTED when the page moves to another exercise mid-action', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01'), choiceExercise('mcg-02')]);
    lab.beforePerform = (action, current) => {
      if (action.kind === 'choose') current.activeIndex = 1;
    };
    const result = await run(
      plan('mcg-01', [{ kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] }]),
      lab,
      { maxRetries: 2 },
    );
    expect(result.status).toBe('failed');
    expect(result.error).toMatchObject({
      code: 'NAVIGATION_INTERRUPTED',
      step: 0,
      recoverable: true,
    });
    expect(result.error?.message).toMatch(/navigated to exercise/i);
    // Non-retryable: the runner must not keep clicking on the wrong page.
    expect(lab.performCalls).toHaveLength(1);
  });

  it('advances to the next exercise, recognises it, and reaches the completion view', async () => {
    const lab = new FakeLab([choiceExercise('mcg-01'), choiceExercise('mcg-02')]);
    const first = await run(
      plan('mcg-01', [
        { kind: 'choose', questionId: 'mcg-01-q1', choiceIds: ['a'] },
        { kind: 'submit', questionId: 'mcg-01-q1' },
        { kind: 'advance', direction: 'next' },
      ]),
      lab,
    );
    expect(first.status).toBe('completed');
    expect(first.completedActions).toBe(3);
    expect(lab.activeIndex).toBe(1);
    expect(lab.complete).toBe(false);
    const recognised = first.history.filter((event) => event.type === 'recognized');
    expect(recognised).toHaveLength(2);
    expect(recognised[1]?.message).toMatch(/mcg-02/);

    const lastLab = new FakeLab([choiceExercise('mcg-02')]);
    const last = await run(plan('mcg-02', [{ kind: 'advance', direction: 'next' }]), lastLab);
    expect(last.status).toBe('completed');
    expect(lastLab.complete).toBe(true);
    expect(last.history.some((event) => event.message.includes('completion view'))).toBe(true);

    const blockedLab = new FakeLab([choiceExercise('mcg-01')]);
    const blocked = await run(
      plan('mcg-01', [{ kind: 'advance', direction: 'previous' }]),
      blockedLab,
    );
    expect(blocked.error).toMatchObject({ code: 'INVALID_ACTION', step: 0 });
    expect(blockedLab.performCalls).toHaveLength(0);
  });
});
