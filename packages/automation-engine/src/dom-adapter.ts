import {
  ExerciseTypeSchema,
  type AutomationAction,
  type ExerciseType,
  type RecognitionResult,
} from '@lexion/contracts';
import {
  AutomationEngineError,
  type AdapterSnapshot,
  type AutomationAdapter,
  type ChoiceTargetState,
  type FieldTargetState,
  type MatchTargetState,
  type QuestionTargets,
} from './types';

/**
 * Structured Laboratory DOM contract (version 1).
 *
 * Exercise root:   [data-lexion-exercise="<id>"][data-lexion-exercise-type="<type>"][data-lexion-submitted="true|false"]
 * Question scope:  [data-lexion-question="<questionId>"]
 * Choices:         [data-lexion-choice-id="<choiceId>"] containing input[type=radio|checkbox]
 * Fields:          input|textarea|select[data-lexion-field-id="<fieldId>"]
 * Word order:      button[data-lexion-order-item="<itemId>"][aria-pressed] + [data-lexion-answer-item="<itemId>"] in answer order
 * Matching:        select[data-lexion-match-select="<leftId>"]
 * Submit:          button[data-lexion-submit] (disabled after submission)
 * Advance:         button[data-lexion-advance="next"|"previous"]
 * Completion view: [data-lexion-complete]
 */
export const LAB_DOM_CONTRACT_VERSION = 1 as const;

const SELECTORS = {
  exercise: '[data-lexion-exercise]',
  complete: '[data-lexion-complete]',
  question: '[data-lexion-question]',
  choice: '[data-lexion-choice-id]',
  field:
    'input[data-lexion-field-id], textarea[data-lexion-field-id], select[data-lexion-field-id]',
  orderItem: '[data-lexion-order-item]',
  answerItem: '[data-lexion-answer-item]',
  matchSelect: 'select[data-lexion-match-select]',
  submit: '[data-lexion-submit]',
  next: '[data-lexion-advance="next"]',
  previous: '[data-lexion-advance="previous"]',
} as const;

function attr(el: Element, name: string): string {
  return el.getAttribute(name) ?? '';
}

function isButtonEnabled(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLButtonElement) return !el.disabled;
  return el.getAttribute('aria-disabled') !== 'true';
}

function findQuestionElement(root: ParentNode, questionId: string): Element | null {
  return root.querySelector(`[data-lexion-question="${questionId}"]`);
}

function readChoice(label: Element): { state: ChoiceTargetState; inputType: string } {
  const input = label.querySelector('input[type="radio"], input[type="checkbox"]');
  const isInput = input instanceof HTMLInputElement;
  return {
    state: {
      choiceId: attr(label, 'data-lexion-choice-id'),
      selected: isInput ? input.checked : false,
      disabled: isInput ? input.disabled : true,
    },
    inputType: isInput ? input.type : 'none',
  };
}

function readQuestion(questionEl: Element, submitted: boolean): QuestionTargets {
  const questionId = attr(questionEl, 'data-lexion-question');
  const choiceNodes = Array.from(questionEl.querySelectorAll(SELECTORS.choice));
  const readChoices = choiceNodes.map(readChoice);
  const choices = readChoices.map((item) => item.state);
  const selectionMode: QuestionTargets['selectionMode'] =
    choices.length === 0
      ? 'none'
      : readChoices.some((item) => item.inputType === 'checkbox')
        ? 'multiple'
        : readChoices.some((item) => item.inputType === 'radio')
          ? 'single'
          : 'none';

  const fields: FieldTargetState[] = Array.from(questionEl.querySelectorAll(SELECTORS.field)).map(
    (el) => {
      if (el instanceof HTMLSelectElement) {
        return {
          fieldId: attr(el, 'data-lexion-field-id'),
          kind: 'select',
          value: el.value,
          options: Array.from(el.options)
            .map((option) => option.value)
            .filter((value) => value !== ''),
          disabled: el.disabled,
        };
      }
      if (el instanceof HTMLTextAreaElement) {
        return {
          fieldId: attr(el, 'data-lexion-field-id'),
          kind: 'textarea',
          value: el.value,
          options: [],
          disabled: el.disabled,
        };
      }
      const input = el as HTMLInputElement;
      return {
        fieldId: attr(input, 'data-lexion-field-id'),
        kind: 'text',
        value: input.value,
        options: [],
        disabled: input.disabled,
      };
    },
  );

  const orderItems = Array.from(questionEl.querySelectorAll(SELECTORS.orderItem));
  const order =
    orderItems.length > 0
      ? {
          availableItemIds: orderItems
            .filter((item) => item.getAttribute('aria-pressed') !== 'true')
            .map((item) => attr(item, 'data-lexion-order-item')),
          selectedItemIds: Array.from(questionEl.querySelectorAll(SELECTORS.answerItem)).map(
            (item) => attr(item, 'data-lexion-answer-item'),
          ),
        }
      : null;

  const matches: MatchTargetState[] = Array.from(
    questionEl.querySelectorAll(SELECTORS.matchSelect),
  ).map((el) => {
    const select = el as HTMLSelectElement;
    return {
      leftId: attr(select, 'data-lexion-match-select'),
      selectedRightId: select.value,
      options: Array.from(select.options)
        .map((option) => option.value)
        .filter((value) => value !== ''),
    };
  });

  const submitEl =
    questionEl.querySelector(SELECTORS.submit) ??
    questionEl.closest(SELECTORS.exercise)?.querySelector(SELECTORS.submit) ??
    null;
  const canSubmit = isButtonEnabled(submitEl) && !submitted;

  return { questionId, selectionMode, choices, fields, order, matches, canSubmit };
}

export interface ReadDomSnapshotOptions {
  /** Optional extra allowlist check before any DOM read. Returns false to fail closed. */
  isOriginAllowed?: () => boolean;
}

/** Reusable recognition over the Laboratory DOM contract. */
export function recognizeExercise(
  doc: Document = document,
  options: ReadDomSnapshotOptions = {},
): RecognitionResult {
  if (options.isOriginAllowed && !options.isOriginAllowed()) {
    return {
      detected: false,
      exerciseId: null,
      exerciseType: null,
      questionIds: [],
      submitted: false,
      supported: false,
      reason: 'The current origin is not in the Laboratory automation allowlist.',
    };
  }
  const exerciseEl = doc.querySelector(SELECTORS.exercise);
  if (!exerciseEl) {
    const complete = doc.querySelector(SELECTORS.complete) !== null;
    return {
      detected: false,
      exerciseId: null,
      exerciseType: null,
      questionIds: [],
      submitted: false,
      supported: false,
      reason: complete
        ? 'The completion view is showing; no exercise is active.'
        : 'No Laboratory exercise root was found.',
    };
  }
  const exerciseId = attr(exerciseEl, 'data-lexion-exercise') || null;
  const parsedType = ExerciseTypeSchema.safeParse(attr(exerciseEl, 'data-lexion-exercise-type'));
  const questionIds = Array.from(exerciseEl.querySelectorAll(SELECTORS.question)).map((el) =>
    attr(el, 'data-lexion-question'),
  );
  const submitted = exerciseEl.getAttribute('data-lexion-submitted') === 'true';
  if (!exerciseId) {
    return {
      detected: true,
      exerciseId: null,
      exerciseType: null,
      questionIds,
      submitted,
      supported: false,
      reason: 'The exercise root is missing its identifier attribute.',
    };
  }
  if (!parsedType.success) {
    return {
      detected: true,
      exerciseId,
      exerciseType: null,
      questionIds,
      submitted,
      supported: false,
      reason: 'The exercise type is not one of the ten supported Laboratory types.',
    };
  }
  if (questionIds.length === 0) {
    return {
      detected: true,
      exerciseId,
      exerciseType: parsedType.data,
      questionIds,
      submitted,
      supported: false,
      reason: 'The exercise has no question scope marked with data-lexion-question.',
    };
  }
  return {
    detected: true,
    exerciseId,
    exerciseType: parsedType.data,
    questionIds,
    submitted,
    supported: true,
    reason: null,
  };
}

/** Reads a complete, serialisable snapshot of the active Laboratory exercise. */
export function readDomSnapshot(doc: Document = document): AdapterSnapshot {
  const completePage = doc.querySelector(SELECTORS.complete) !== null;
  const advance = completePage
    ? { next: false, previous: false }
    : {
        next: isButtonEnabled(doc.querySelector(SELECTORS.next)),
        previous: isButtonEnabled(doc.querySelector(SELECTORS.previous)),
      };
  const exerciseEl = doc.querySelector(SELECTORS.exercise);
  if (!exerciseEl) {
    return {
      detected: false,
      exerciseId: null,
      exerciseType: null,
      submitted: false,
      supported: false,
      reason: completePage
        ? 'The completion view is showing.'
        : 'No Laboratory exercise root was found.',
      completePage,
      questions: [],
      advance,
    };
  }
  const recognition = recognizeExercise(doc);
  const exerciseId = recognition.exerciseId;
  const exerciseType: ExerciseType | null = recognition.exerciseType;
  const submitted = recognition.submitted;
  const questions = Array.from(exerciseEl.querySelectorAll(SELECTORS.question)).map((el) =>
    readQuestion(el, submitted),
  );
  return {
    detected: exerciseId !== null,
    exerciseId,
    exerciseType,
    submitted,
    supported: recognition.supported,
    reason: recognition.reason,
    completePage,
    questions,
    advance,
  };
}

const nextTick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): void {
  const prototype =
    el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
  );
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function requireExerciseRoot(doc: Document): Element {
  const root = doc.querySelector(SELECTORS.exercise);
  if (!root)
    throw new AutomationEngineError(
      'TARGET_NOT_FOUND',
      'The active exercise root is not in the DOM.',
      true,
    );
  return root;
}

function requireQuestion(doc: Document, questionId: string): Element {
  const root = requireExerciseRoot(doc);
  const question = findQuestionElement(root, questionId);
  if (!question) {
    throw new AutomationEngineError(
      'TARGET_NOT_FOUND',
      `Question “${questionId}” is no longer in the DOM.`,
      true,
    );
  }
  return question;
}

async function performDomAction(doc: Document, action: AutomationAction): Promise<void> {
  switch (action.kind) {
    case 'choose': {
      const question = requireQuestion(doc, action.questionId);
      const wanted = new Set(action.choiceIds);
      const labels = Array.from(question.querySelectorAll(SELECTORS.choice));
      let matchedAny = false;
      for (const label of labels) {
        const choiceId = attr(label, 'data-lexion-choice-id');
        if (!wanted.has(choiceId)) continue;
        const input = label.querySelector('input[type="radio"], input[type="checkbox"]');
        if (!(input instanceof HTMLInputElement)) {
          throw new AutomationEngineError(
            'TARGET_NOT_FOUND',
            `Choice “${choiceId}” has no input control.`,
            true,
          );
        }
        if (input.disabled) {
          throw new AutomationEngineError(
            'INVALID_ACTION',
            `Choice “${choiceId}” is disabled.`,
            false,
          );
        }
        if (!input.checked) {
          input.click();
          await nextTick();
        }
        matchedAny = true;
      }
      if (!matchedAny) {
        throw new AutomationEngineError(
          'TARGET_NOT_FOUND',
          'None of the requested choices are in the DOM.',
          true,
        );
      }
      for (const label of Array.from(question.querySelectorAll(SELECTORS.choice))) {
        const choiceId = attr(label, 'data-lexion-choice-id');
        if (wanted.has(choiceId)) continue;
        const input = label.querySelector('input[type="checkbox"]');
        if (input instanceof HTMLInputElement && input.checked) {
          input.click();
          await nextTick();
        }
      }
      return;
    }
    case 'fill-field': {
      const question = requireQuestion(doc, action.questionId);
      const field = question.querySelector(`[data-lexion-field-id="${action.fieldId}"]`) as
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (!field) {
        throw new AutomationEngineError(
          'TARGET_NOT_FOUND',
          `Field “${action.fieldId}” is no longer in the DOM.`,
          true,
        );
      }
      if (field.disabled) {
        throw new AutomationEngineError(
          'INVALID_ACTION',
          `Field “${action.fieldId}” is disabled.`,
          false,
        );
      }
      setNativeValue(field, action.value);
      await nextTick();
      return;
    }
    case 'order': {
      const question = requireQuestion(doc, action.questionId);
      const selected = Array.from(question.querySelectorAll(SELECTORS.answerItem)).map((item) =>
        attr(item, 'data-lexion-answer-item'),
      );
      for (const itemId of selected) {
        const button = question.querySelector(
          `[data-lexion-order-item="${itemId}"]`,
        ) as HTMLButtonElement | null;
        if (button && button.getAttribute('aria-pressed') === 'true') {
          button.click();
          await nextTick();
        }
      }
      for (const itemId of action.itemIds) {
        const button = question.querySelector(
          `[data-lexion-order-item="${itemId}"]`,
        ) as HTMLButtonElement | null;
        if (!button) {
          throw new AutomationEngineError(
            'TARGET_NOT_FOUND',
            `Order item “${itemId}” is no longer in the DOM.`,
            true,
          );
        }
        if (button.getAttribute('aria-pressed') !== 'true') {
          button.click();
          await nextTick();
        }
      }
      return;
    }
    case 'match': {
      const question = requireQuestion(doc, action.questionId);
      for (const pair of action.pairs) {
        const select = question.querySelector(
          `select[data-lexion-match-select="${pair.leftId}"]`,
        ) as HTMLSelectElement | null;
        if (!select) {
          throw new AutomationEngineError(
            'TARGET_NOT_FOUND',
            `Match control for “${pair.leftId}” is no longer in the DOM.`,
            true,
          );
        }
        setNativeValue(select, pair.rightId);
        await nextTick();
      }
      return;
    }
    case 'submit': {
      const question = requireQuestion(doc, action.questionId);
      const submitEl =
        question.querySelector(SELECTORS.submit) ??
        requireExerciseRoot(doc).querySelector(SELECTORS.submit);
      if (!(submitEl instanceof HTMLButtonElement)) {
        throw new AutomationEngineError(
          'TARGET_NOT_FOUND',
          'The submit button is not in the DOM.',
          true,
        );
      }
      if (submitEl.disabled) {
        throw new AutomationEngineError('INVALID_ACTION', 'The submit button is disabled.', false);
      }
      submitEl.click();
      await nextTick();
      return;
    }
    case 'advance': {
      const button = doc.querySelector(
        action.direction === 'next' ? SELECTORS.next : SELECTORS.previous,
      ) as HTMLButtonElement | null;
      if (!button) {
        throw new AutomationEngineError(
          'TARGET_NOT_FOUND',
          `The “${action.direction}” navigation button is missing.`,
          true,
        );
      }
      if (button.disabled) {
        throw new AutomationEngineError(
          'INVALID_ACTION',
          `The “${action.direction}” navigation button is disabled.`,
          false,
        );
      }
      button.click();
      await nextTick();
      return;
    }
  }
}

export interface DomAdapterOptions {
  document?: Document;
  /** Optional origin guard evaluated on every snapshot and action. */
  isOriginAllowed?: () => boolean;
}

/**
 * Creates an adapter that reads and drives the Laboratory via its structured
 * data-lexion-* DOM contract. Nodes are re-queried for every action, so
 * re-rendered elements never leave the adapter holding stale references.
 */
export function createDomAutomationAdapter(options: DomAdapterOptions = {}): AutomationAdapter {
  const doc = options.document ?? document;
  const guard = (): void => {
    if (options.isOriginAllowed && !options.isOriginAllowed()) {
      throw new AutomationEngineError(
        'ORIGIN_NOT_ALLOWED',
        'The current origin is not in the Laboratory automation allowlist.',
        false,
      );
    }
  };
  return {
    snapshot: () => {
      guard();
      return readDomSnapshot(doc);
    },
    perform: (action) => {
      guard();
      return performDomAction(doc, action);
    },
  };
}
