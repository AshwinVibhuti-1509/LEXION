import {
  AutomationPlanSchema,
  AutomationResultSchema,
  LIMITS,
  type AutomationAction,
  type AutomationError,
  type AutomationErrorCode,
  type AutomationEvent,
  type AutomationPlan,
  type AutomationResult,
  type ExerciseType,
} from '@lexion/contracts';
import { normalizeOrigin } from './allowlist';
import {
  AutomationEngineError,
  type AdapterSnapshot,
  type QuestionTargets,
  type RunAutomationOptions,
} from './types';

class CancelledSignalError extends Error {}
class TimeoutSignalError extends Error {}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelledSignalError());
      return;
    }
    const timer = setTimeout(
      () => {
        cleanup();
        resolve();
      },
      Math.max(0, ms),
    );
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new CancelledSignalError());
    };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(new CancelledSignalError());
      return;
    }
    const onAbort = () => {
      cleanup();
      reject(new CancelledSignalError());
    };
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(new CancelledSignalError());
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(
      () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new TimeoutSignalError());
      },
      Math.max(1, ms),
    );
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new CancelledSignalError());
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export type PlanValidationResult =
  { ok: true; plan: AutomationPlan } | { ok: false; message: string };

/** Validates untrusted plan input against the strict contract schema. */
export function validateAutomationPlan(input: unknown): PlanValidationResult {
  const parsed = AutomationPlanSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue && issue.path.length > 0 ? issue.path.join('.') : 'plan';
    return {
      ok: false,
      message: `Invalid automation plan at ${path}: ${issue?.message ?? 'schema validation failed'}.`,
    };
  }
  return { ok: true, plan: parsed.data };
}

function findQuestion(snapshot: AdapterSnapshot, questionId: string): QuestionTargets | undefined {
  return snapshot.questions.find((question) => question.questionId === questionId);
}

function validateAction(
  action: AutomationAction,
  snapshot: AdapterSnapshot,
  currentExerciseId: string,
  submitIssued: ReadonlySet<string>,
): AutomationEngineError | null {
  const invalid = (message: string): AutomationEngineError =>
    new AutomationEngineError('INVALID_ACTION', message, false);

  if (action.kind === 'advance') {
    if (snapshot.completePage)
      return invalid('Navigation is not available on the completion view.');
    if (snapshot.detected && snapshot.exerciseId !== currentExerciseId) {
      return new AutomationEngineError(
        'NAVIGATION_INTERRUPTED',
        `The page moved to exercise “${snapshot.exerciseId ?? 'unknown'}” while the plan expected “${currentExerciseId}”.`,
        true,
      );
    }
    if (action.direction === 'next' && !snapshot.advance.next)
      return invalid('“Next” navigation is not available.');
    if (action.direction === 'previous' && !snapshot.advance.previous) {
      return invalid('“Previous” navigation is not available.');
    }
    return null;
  }

  if (snapshot.completePage) {
    return new AutomationEngineError(
      'NAVIGATION_INTERRUPTED',
      'The Laboratory completion view is showing, so the planned exercise is no longer on screen.',
      true,
    );
  }
  if (!snapshot.detected || !snapshot.exerciseId) {
    return new AutomationEngineError(
      'TARGET_NOT_FOUND',
      'The active exercise is not present in the page.',
      true,
    );
  }
  if (!snapshot.supported) {
    return new AutomationEngineError(
      'UNSUPPORTED_EXERCISE',
      snapshot.reason ??
        `Exercise type “${snapshot.exerciseType ?? 'unknown'}” is not supported by this adapter.`,
      false,
    );
  }
  if (snapshot.exerciseId !== currentExerciseId) {
    return new AutomationEngineError(
      'NAVIGATION_INTERRUPTED',
      `The page moved to exercise “${snapshot.exerciseId}” while the plan expected “${currentExerciseId}”.`,
      true,
    );
  }
  if (snapshot.submitted) {
    const definition =
      action.kind === 'submit'
        ? 'Exercise has already been submitted; refusing a duplicate submission.'
        : `Exercise has already been submitted; “${action.kind}” cannot be applied.`;
    return new AutomationEngineError('ALREADY_SUBMITTED', definition, false);
  }
  if (action.kind === 'submit' && submitIssued.has(currentExerciseId)) {
    return new AutomationEngineError(
      'ALREADY_SUBMITTED',
      'A submit action was already issued for this exercise in this run; refusing a duplicate submission.',
      false,
    );
  }

  const question = findQuestion(snapshot, action.questionId);
  if (!question) {
    return new AutomationEngineError(
      'TARGET_NOT_FOUND',
      `Question “${action.questionId}” is not present in the active exercise.`,
      true,
    );
  }

  switch (action.kind) {
    case 'choose': {
      if (question.selectionMode === 'none' || question.choices.length === 0) {
        return invalid(`Choice selection is not supported for question “${action.questionId}”.`);
      }
      if (question.selectionMode === 'single' && action.choiceIds.length !== 1) {
        return invalid(
          `Question “${action.questionId}” is single-choice and accepts exactly one option.`,
        );
      }
      if (new Set(action.choiceIds).size !== action.choiceIds.length) {
        return invalid('Choice ids must be unique within a “choose” action.');
      }
      for (const choiceId of action.choiceIds) {
        const choice = question.choices.find((item) => item.choiceId === choiceId);
        if (!choice)
          return invalid(`Unknown choice “${choiceId}” for question “${action.questionId}”.`);
        if (choice.disabled)
          return invalid(`Choice “${choiceId}” is disabled and cannot be selected.`);
      }
      return null;
    }
    case 'fill-field': {
      const field = question.fields.find((item) => item.fieldId === action.fieldId);
      if (!field)
        return invalid(`Unknown field “${action.fieldId}” for question “${action.questionId}”.`);
      if (field.disabled) return invalid(`Field “${action.fieldId}” is disabled.`);
      if (field.kind === 'select' && !field.options.includes(action.value)) {
        return invalid(`Value “${action.value}” is not an option for field “${action.fieldId}”.`);
      }
      return null;
    }
    case 'order': {
      if (!question.order)
        return invalid(`Ordering is not supported for question “${action.questionId}”.`);
      if (new Set(action.itemIds).size !== action.itemIds.length) {
        return invalid('Item ids must be unique within an “order” action.');
      }
      const known = new Set([
        ...question.order.availableItemIds,
        ...question.order.selectedItemIds,
      ]);
      for (const itemId of action.itemIds) {
        if (!known.has(itemId))
          return invalid(`Unknown order item “${itemId}” for question “${action.questionId}”.`);
      }
      return null;
    }
    case 'match': {
      if (question.matches.length === 0) {
        return invalid(`Matching is not supported for question “${action.questionId}”.`);
      }
      const seenLeft = new Set<string>();
      for (const pair of action.pairs) {
        if (seenLeft.has(pair.leftId))
          return invalid(`Left item “${pair.leftId}” appears twice in one “match” action.`);
        seenLeft.add(pair.leftId);
        const target = question.matches.find((item) => item.leftId === pair.leftId);
        if (!target)
          return invalid(
            `Unknown match item “${pair.leftId}” for question “${action.questionId}”.`,
          );
        if (!target.options.includes(pair.rightId)) {
          return invalid(`Right item “${pair.rightId}” is not an option for “${pair.leftId}”.`);
        }
      }
      return null;
    }
    case 'submit': {
      if (!question.canSubmit) {
        return invalid(
          `Submit is not available for question “${action.questionId}” (it may be disabled).`,
        );
      }
      return null;
    }
  }
}

function postconditionHolds(
  action: AutomationAction,
  after: AdapterSnapshot,
  currentExerciseId: string,
): boolean {
  switch (action.kind) {
    case 'choose': {
      const question = findQuestion(after, action.questionId);
      if (!question) return false;
      const selected = question.choices
        .filter((choice) => choice.selected)
        .map((choice) => choice.choiceId);
      const wanted = action.choiceIds;
      if (selected.length !== wanted.length) return false;
      const wantedSet = new Set(wanted);
      return selected.every((id) => wantedSet.has(id));
    }
    case 'fill-field': {
      const question = findQuestion(after, action.questionId);
      const field = question?.fields.find((item) => item.fieldId === action.fieldId);
      return field?.value === action.value;
    }
    case 'order': {
      const order = findQuestion(after, action.questionId)?.order;
      if (!order || order.selectedItemIds.length !== action.itemIds.length) return false;
      return order.selectedItemIds.every((id, index) => id === action.itemIds[index]);
    }
    case 'match': {
      const question = findQuestion(after, action.questionId);
      if (!question) return false;
      return action.pairs.every((pair) => {
        const target = question.matches.find((item) => item.leftId === pair.leftId);
        return target?.selectedRightId === pair.rightId;
      });
    }
    case 'submit':
      return after.submitted;
    case 'advance':
      if (after.completePage) return true;
      return after.detected && after.exerciseId !== null && after.exerciseId !== currentExerciseId;
  }
}

function postconditionDescription(action: AutomationAction): string {
  switch (action.kind) {
    case 'choose':
      return `Selected ${action.choiceIds.length} option(s) for question “${action.questionId}”.`;
    case 'fill-field':
      return `Set field “${action.fieldId}” in question “${action.questionId}”.`;
    case 'order':
      return `Ordered ${action.itemIds.length} item(s) for question “${action.questionId}”.`;
    case 'match':
      return `Matched ${action.pairs.length} pair(s) for question “${action.questionId}”.`;
    case 'submit':
      return `Submitted question “${action.questionId}”; the result view is now visible.`;
    case 'advance':
      return `Advanced ${action.direction}.`;
  }
}

function actionLabel(action: AutomationAction): string {
  switch (action.kind) {
    case 'choose':
      return 'choose';
    case 'fill-field':
      return `fill-field “${action.fieldId}”`;
    case 'order':
      return 'order';
    case 'match':
      return 'match';
    case 'submit':
      return 'submit';
    case 'advance':
      return `advance (${action.direction})`;
  }
}

interface StepFailure {
  code: AutomationErrorCode;
  message: string;
  retryable: boolean;
  recoverable: boolean;
}

function classifyFailure(error: unknown): StepFailure {
  if (error instanceof AutomationEngineError) {
    const retryable = error.code === 'TARGET_NOT_FOUND' || error.code === 'STALE_EXERCISE';
    return {
      code: error.code,
      message: error.message,
      retryable,
      recoverable: error.recoverable || retryable,
    };
  }
  if (error instanceof TimeoutSignalError) {
    return {
      code: 'TIMEOUT',
      message: 'The action did not complete within the per-action timeout.',
      retryable: true,
      recoverable: true,
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    code: 'UNKNOWN',
    message: `Unexpected adapter failure: ${message}`,
    retryable: false,
    recoverable: false,
  };
}

/**
 * Executes a validated automation plan against a structured adapter.
 *
 * Guarantees:
 * - fails closed when the page origin is not in the allowlist;
 * - validates the plan and every action before performing it;
 * - bounds actions, retries and per-action time after which it stops;
 * - refuses duplicate submissions (adapter state and in-run guard);
 * - re-reads the DOM snapshot for every attempt (recovers from re-rendered nodes);
 * - stops with a structured error if navigation changes the active exercise;
 * - records a bounded, ordered action history with timings.
 */
export async function runAutomationPlan(options: RunAutomationOptions): Promise<AutomationResult> {
  const now = options.now ?? (() => Date.now());
  const sleepFn = options.sleep ?? defaultSleep;
  const timeoutMs = clamp(options.timeoutMs ?? LIMITS.defaultAutomationTimeoutMs, 50, 30_000);
  const maxRetries = clamp(
    options.maxRetries ?? LIMITS.defaultAutomationRetries,
    0,
    LIMITS.maxAutomationRetries,
  );
  const maxActions = clamp(
    options.maxActions ?? LIMITS.maxAutomationActions,
    1,
    LIMITS.maxAutomationActions,
  );
  const pollIntervalMs = clamp(options.pollIntervalMs ?? 20, 5, 1_000);
  const signal = options.signal;
  const startTime = now();
  const normalizedOrigin = normalizeOrigin(options.origin);
  const resultOrigin =
    (normalizedOrigin ?? String(options.origin ?? '')).slice(0, 300) || 'invalid-origin';
  const events: AutomationEvent[] = [];

  const emit = (
    level: AutomationEvent['level'],
    type: AutomationEvent['type'],
    message: string,
    actionIndex: number | null = null,
  ): void => {
    if (events.length >= 200) return;
    const event: AutomationEvent = {
      sequence: events.length,
      elapsedMs: Math.max(0, Math.round((now() - startTime) * 1000) / 1000),
      level,
      type,
      message: message.slice(0, 400) || type,
      actionIndex,
    };
    events.push(event);
    options.onEvent?.(event);
  };

  const finish = (
    status: AutomationResult['status'],
    error: AutomationError | null,
    completedActions: number,
    totalActions: number,
    exerciseId: string,
    exerciseType: ExerciseType | null,
  ): AutomationResult => {
    const raw = {
      status,
      origin: resultOrigin,
      exerciseId: exerciseId.slice(0, 64) || 'unknown',
      exerciseType,
      completedActions,
      totalActions,
      error,
      history: events.slice(-200),
      durationMs: Math.max(0, Math.round((now() - startTime) * 1000) / 1000),
    };
    return AutomationResultSchema.parse(raw);
  };

  /* ------------------------------ Fail-closed gates ----------------------- */
  if (!options.allowlist.isAllowed(options.origin)) {
    const error: AutomationError = {
      code: 'ORIGIN_NOT_ALLOWED',
      message: `Origin “${resultOrigin}” is not in the Laboratory automation allowlist. Automation was not started.`,
      step: null,
      recoverable: false,
    };
    emit('error', 'run-failed', error.message);
    return finish('failed', error, 0, 0, 'unknown', null);
  }

  const planCheck = validateAutomationPlan(options.plan);
  if (!planCheck.ok) {
    const error: AutomationError = {
      code: 'INVALID_PLAN',
      message: planCheck.message.slice(0, 500),
      step: null,
      recoverable: false,
    };
    emit('error', 'run-failed', error.message);
    return finish('failed', error, 0, 0, 'unknown', null);
  }
  const plan = planCheck.plan;
  const totalActions = plan.actions.length;
  let completedActions = 0;
  let exerciseType: ExerciseType | null = null;
  let currentExerciseId: string;
  const submitIssued = new Set<string>();

  const getSnapshot = async (deadline: number): Promise<AdapterSnapshot> => {
    const remaining = Math.max(1, deadline - Date.now());
    return withTimeout(
      Promise.resolve().then(() => options.adapter.snapshot()),
      remaining,
      signal,
    );
  };

  const cancelled = (step: number | null): AutomationResult => {
    const error: AutomationError = {
      code: 'CANCELLED',
      message: 'Automation run was cancelled before it finished.',
      step,
      recoverable: true,
    };
    emit('warning', 'run-cancelled', error.message, step);
    return finish(
      'cancelled',
      error,
      completedActions,
      totalActions,
      plan.exerciseId,
      exerciseType,
    );
  };

  const failed = (error: AutomationError): AutomationResult => {
    emit(
      'error',
      'run-failed',
      `Step ${error.step === null ? '—' : error.step + 1} failed: ${error.message}`,
      error.step,
    );
    return finish('failed', error, completedActions, totalActions, plan.exerciseId, exerciseType);
  };

  emit(
    'info',
    'run-started',
    `Automation run started for exercise “${plan.exerciseId}” with ${totalActions} planned action(s).`,
  );

  /* ----------------------- Step 1: recognise the exercise ------------------ */
  let initial: AdapterSnapshot | null = null;
  try {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (signal?.aborted) return cancelled(null);
      try {
        initial = await getSnapshot(deadline);
      } catch (error) {
        if (error instanceof CancelledSignalError) return cancelled(null);
        if (error instanceof TimeoutSignalError) break;
        throw error;
      }
      if (initial.detected || initial.completePage) break;
      if (Date.now() >= deadline) break;
      await raceWithAbort(sleepFn(pollIntervalMs, signal), signal);
    }
  } catch (error) {
    if (error instanceof CancelledSignalError) return cancelled(null);
    const failure = classifyFailure(error);
    return failed({
      code: failure.code,
      message: failure.message.slice(0, 500),
      step: null,
      recoverable: failure.recoverable,
    });
  }

  if (!initial || (!initial.detected && !initial.completePage)) {
    return failed({
      code: 'EXERCISE_NOT_FOUND',
      message: `No Laboratory exercise was recognised within ${timeoutMs} ms; the plan was not started.`,
      step: null,
      recoverable: true,
    });
  }
  if (initial.completePage) {
    return failed({
      code: 'EXERCISE_NOT_FOUND',
      message:
        'The Laboratory completion view is showing; there is no active exercise to automate.',
      step: null,
      recoverable: false,
    });
  }
  if (!initial.supported) {
    return failed({
      code: 'UNSUPPORTED_EXERCISE',
      message: (
        initial.reason ?? 'The recognised exercise is not supported by this adapter.'
      ).slice(0, 500),
      step: null,
      recoverable: false,
    });
  }
  if (initial.exerciseId !== plan.exerciseId) {
    return failed({
      code: 'EXERCISE_NOT_FOUND',
      message: `Plan targets exercise “${plan.exerciseId}”, but the active exercise is “${initial.exerciseId ?? 'unknown'}”.`,
      step: null,
      recoverable: false,
    });
  }
  exerciseType = initial.exerciseType;
  currentExerciseId = initial.exerciseId;
  emit(
    'success',
    'recognized',
    `Recognised exercise “${currentExerciseId}” (${exerciseType ?? 'unknown type'}) with ${initial.questions.length} question(s).`,
  );

  /* ----------------------------- Step 2: run actions ----------------------- */
  for (let index = 0; index < plan.actions.length; index += 1) {
    const action = plan.actions[index]!;
    if (signal?.aborted) return cancelled(index);
    if (completedActions >= maxActions) {
      return failed({
        code: 'ACTION_LIMIT_EXCEEDED',
        message: `The run reached the action ceiling of ${maxActions}; remaining actions were not performed.`,
        step: index,
        recoverable: false,
      });
    }

    const label = actionLabel(action);
    emit('info', 'action-started', `Step ${index + 1}: ${label}.`, index);
    let lastFailure: StepFailure | null = null;
    let stepSucceeded = false;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (signal?.aborted) return cancelled(index);
      try {
        const deadline = Date.now() + timeoutMs;
        const before = await getSnapshot(deadline);
        const validationError = validateAction(action, before, currentExerciseId, submitIssued);
        if (validationError) throw validationError;
        if (action.kind === 'submit') submitIssued.add(currentExerciseId);

        await withTimeout(
          Promise.resolve().then(() => options.adapter.perform(action, before)),
          timeoutMs,
          signal,
        );

        // Wait (bounded) until the adapter state reflects the action.
        let after: AdapterSnapshot | null = null;
        const settleDeadline = Date.now() + timeoutMs;
        for (;;) {
          if (signal?.aborted) return cancelled(index);
          let observe: AdapterSnapshot | null = null;
          try {
            observe = await getSnapshot(settleDeadline);
          } catch (error) {
            if (error instanceof CancelledSignalError) return cancelled(index);
            if (error instanceof TimeoutSignalError) throw error;
            observe = null;
          }
          if (observe) {
            if (action.kind !== 'advance') {
              if (observe.completePage) {
                throw new AutomationEngineError(
                  'NAVIGATION_INTERRUPTED',
                  `The page navigated to the completion view while applying “${label}” to exercise “${currentExerciseId}”.`,
                  true,
                );
              }
              if (
                observe.detected &&
                observe.exerciseId !== null &&
                observe.exerciseId !== currentExerciseId
              ) {
                throw new AutomationEngineError(
                  'NAVIGATION_INTERRUPTED',
                  `The page navigated to exercise “${observe.exerciseId}” while applying “${label}” to “${currentExerciseId}”.`,
                  true,
                );
              }
            }
            if (postconditionHolds(action, observe, currentExerciseId)) {
              after = observe;
              break;
            }
          }
          if (Date.now() >= settleDeadline) throw new TimeoutSignalError();
          await raceWithAbort(sleepFn(pollIntervalMs, signal), signal);
        }

        if (action.kind === 'advance') {
          if (after.completePage) {
            emit('info', 'recognized', 'Reached the Laboratory completion view.');
          } else if (after.exerciseId) {
            currentExerciseId = after.exerciseId;
            if (after.supported) exerciseType = after.exerciseType ?? exerciseType;
            emit(
              after.supported ? 'success' : 'warning',
              'recognized',
              `Recognised exercise “${after.exerciseId}” (${after.exerciseType ?? 'unknown type'}) after navigation.`,
            );
          }
        }

        const description = postconditionDescription(action);
        emit('info', 'validation', `Post-action state verified: ${description}`, index);
        emit('success', 'action-completed', `Step ${index + 1} completed: ${description}`, index);
        completedActions += 1;
        stepSucceeded = true;
        break;
      } catch (error) {
        if (error instanceof CancelledSignalError) return cancelled(index);
        const failure = classifyFailure(error);
        lastFailure = failure;
        if (!failure.retryable) {
          return failed({
            code: failure.code,
            message: failure.message.slice(0, 500),
            step: index,
            recoverable: failure.recoverable,
          });
        }
        if (action.kind === 'submit') {
          // A submit click is never repeated blindly. Confirm the result state first.
          let peek: AdapterSnapshot | null;
          try {
            peek = await getSnapshot(Date.now() + timeoutMs);
          } catch (peekError) {
            if (peekError instanceof CancelledSignalError) return cancelled(index);
            peek = null;
          }
          if (peek?.submitted) {
            const description = postconditionDescription(action);
            emit('info', 'validation', `Post-action state verified: ${description}`, index);
            emit(
              'success',
              'action-completed',
              `Step ${index + 1} completed: ${description}`,
              index,
            );
            completedActions += 1;
            stepSucceeded = true;
            break;
          }
          if (!peek) {
            return failed({
              code: failure.code === 'TIMEOUT' ? 'TIMEOUT' : failure.code,
              message:
                `Submit state could not be confirmed after ${failure.code}; stopped to avoid a duplicate submission. ${failure.message}`.slice(
                  0,
                  500,
                ),
              step: index,
              recoverable: false,
            });
          }
          // The adapter confirms the exercise is still unsubmitted, so a bounded retry is safe.
          submitIssued.delete(currentExerciseId);
        }
        if (attempt < maxRetries) {
          emit(
            'warning',
            'action-retried',
            `Step ${index + 1} (${label}) failed with ${failure.code}; retrying (${attempt + 1}/${maxRetries}). ${failure.message}`.slice(
              0,
              400,
            ),
            index,
          );
          try {
            const backoff = Math.min(150, 20 * 2 ** attempt);
            await raceWithAbort(sleepFn(backoff, signal), signal);
          } catch (sleepError) {
            if (sleepError instanceof CancelledSignalError) return cancelled(index);
            throw sleepError;
          }
        }
      }
    }

    if (!stepSucceeded) {
      const failure = lastFailure ?? {
        code: 'UNKNOWN' as const,
        message: 'Unknown failure.',
        retryable: false,
        recoverable: false,
      };
      let code: AutomationErrorCode;
      if (failure.code === 'TIMEOUT') code = 'TIMEOUT';
      else if (maxRetries === 0 && failure.code === 'TARGET_NOT_FOUND') code = 'TARGET_NOT_FOUND';
      else code = 'RETRY_LIMIT_EXCEEDED';
      const prefix =
        code === 'TIMEOUT'
          ? `Step ${index + 1} (${label}) timed out after ${maxRetries + 1} attempt(s) of ${timeoutMs} ms: `
          : code === 'RETRY_LIMIT_EXCEEDED'
            ? `Step ${index + 1} (${label}) exhausted ${maxRetries} retr${maxRetries === 1 ? 'y' : 'ies'} (${failure.code}): `
            : '';
      return failed({
        code,
        message: `${prefix}${failure.message}`.slice(0, 500),
        step: index,
        recoverable: true,
      });
    }
  }

  emit(
    'success',
    'run-completed',
    `Automation run completed: ${completedActions} of ${totalActions} action(s) succeeded.`,
  );
  return finish('completed', null, completedActions, totalActions, plan.exerciseId, exerciseType);
}

export { AutomationEngineError } from './types';
export type { AdapterSnapshot, AutomationAdapter, QuestionTargets } from './types';
