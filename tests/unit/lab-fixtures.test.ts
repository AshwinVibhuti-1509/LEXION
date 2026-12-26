import { describe, expect, it } from 'vitest';
import type { AutomationPlan } from '@lexion/contracts';
import { validateAutomationPlan } from '@lexion/automation-engine';
import {
  EXERCISE_TYPES,
  EXERCISE_TYPE_LABELS,
  LAB_EXERCISES,
  countExercisesByType,
  createEmptyResponse,
  describeExerciseTargets,
  exercisesByType,
  getExerciseById,
  gradeExercise,
  validateLaboratoryFixtures,
  type ExerciseResponse,
  type LabExercise,
} from '@lexion/test-fixtures';
import { buildDemoPlan } from '../../apps/laboratory/src/lib/demo-plan';
import {
  PROGRESS_STORAGE_KEY,
  createEmptyRecord,
  createInitialProgress,
  getRecord,
  loadProgress,
  saveProgress,
  summarizeProgress,
  type LabProgress,
} from '../../apps/laboratory/src/lib/progress';

function correctResponse(exercise: LabExercise): ExerciseResponse {
  switch (exercise.type) {
    case 'multiple-choice-grammar':
    case 'vocabulary-selection':
    case 'reading-comprehension':
      return { choices: [exercise.correctChoiceId] };
    case 'multi-select':
      return { choices: [...exercise.correctChoiceIds] };
    case 'dropdown-selection': {
      const fields: Record<string, string> = {};
      for (const segment of exercise.segments) {
        if (segment.kind === 'dropdown') fields[segment.fieldId] = segment.correctOptionId;
      }
      return { fields };
    }
    case 'fill-in-the-blank': {
      const fields: Record<string, string> = {};
      for (const field of exercise.fields) fields[field.fieldId] = field.modelAnswer;
      return { fields };
    }
    case 'sentence-correction':
    case 'text-entry':
      return { fields: { [exercise.fieldId]: exercise.modelAnswer } };
    case 'word-arrangement':
      return { order: [...exercise.correctOrder] };
    case 'matching': {
      const matches: Record<string, string> = {};
      for (const pair of exercise.correctPairs) matches[pair.leftId] = pair.rightId;
      return { matches };
    }
  }
}

function applyPlan(plan: AutomationPlan): ExerciseResponse {
  const response: ExerciseResponse = { choices: [], fields: {}, order: [], matches: {} };
  for (const action of plan.actions) {
    switch (action.kind) {
      case 'choose':
        response.choices = [...action.choiceIds];
        break;
      case 'fill-field':
        response.fields = { ...response.fields, [action.fieldId]: action.value };
        break;
      case 'order':
        response.order = [...action.itemIds];
        break;
      case 'match':
        response.matches = {
          ...response.matches,
          ...Object.fromEntries(action.pairs.map((pair) => [pair.leftId, pair.rightId])),
        };
        break;
      case 'submit':
      case 'advance':
        break;
    }
  }
  return response;
}

describe('Laboratory fixture registry', () => {
  it('passes all structural invariants', () => {
    expect(validateLaboratoryFixtures()).toEqual([]);
    expect(LAB_EXERCISES.length).toBe(24);
    expect(EXERCISE_TYPES).toHaveLength(10);
    const counts = countExercisesByType();
    for (const type of EXERCISE_TYPES) {
      expect(counts[type]).toBeGreaterThanOrEqual(2);
      expect(exercisesByType(type)).toHaveLength(counts[type]);
      expect(EXERCISE_TYPE_LABELS[type].length).toBeGreaterThan(3);
    }
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBe(LAB_EXERCISES.length);
    expect(new Set(LAB_EXERCISES.map((exercise) => exercise.id)).size).toBe(LAB_EXERCISES.length);
    expect(new Set(LAB_EXERCISES.map((exercise) => exercise.questionId)).size).toBe(
      LAB_EXERCISES.length,
    );
    expect(getExerciseById('mcg-01')?.type).toBe('multiple-choice-grammar');
    expect(getExerciseById('does-not-exist')).toBeUndefined();
  });

  it('gives every exercise original teaching content and at least one hint', () => {
    for (const exercise of LAB_EXERCISES) {
      expect(exercise.title.length).toBeGreaterThan(3);
      expect(exercise.instructions.length).toBeGreaterThan(10);
      expect(exercise.skill.length).toBeGreaterThan(3);
      expect(exercise.groundTruth.length).toBeGreaterThan(0);
      expect(exercise.reasoning.length).toBeGreaterThan(30);
      expect(exercise.hints.length).toBeGreaterThanOrEqual(1);
      expect(exercise.questionId.startsWith(exercise.id)).toBe(true);
      expect(['foundation', 'intermediate', 'advanced']).toContain(exercise.difficulty);
      expect(describeExerciseTargets(exercise)).toMatch(/\d|Edit|Fill/);
    }
  });
});

describe('deterministic grading', () => {
  it('grades the model answer as fully correct for every exercise type', () => {
    for (const exercise of LAB_EXERCISES) {
      const result = gradeExercise(exercise, correctResponse(exercise));
      expect(result.correct, `${exercise.id} should be graded correct`).toBe(true);
      expect(result.score).toBe(result.maxScore);
      expect(result.details.length).toBeGreaterThanOrEqual(1);
      expect(result.details.every((detail) => detail.correct)).toBe(true);
      for (const detail of result.details) {
        expect(detail.expected.length).toBeGreaterThan(0);
        expect(detail.received.length).toBeGreaterThan(0);
      }
    }
  });

  it('never grades an empty response as correct', () => {
    for (const exercise of LAB_EXERCISES) {
      const result = gradeExercise(exercise, createEmptyResponse());
      expect(result.correct, `${exercise.id} empty response`).toBe(false);
      expect(result.score).toBe(0);
      expect(result.details.some((detail) => detail.correct)).toBe(false);
    }
  });

  it('is deterministic and does not consult ground truth or reasoning while grading', () => {
    for (const exercise of LAB_EXERCISES) {
      const response = correctResponse(exercise);
      const first = gradeExercise(exercise, response);
      expect(gradeExercise(exercise, response)).toEqual(first);
      const altered: LabExercise = {
        ...exercise,
        groundTruth: 'ALTERED GROUND TRUTH',
        reasoning: 'ALTERED REASONING',
      };
      expect(gradeExercise(altered, response)).toEqual(first);
      expect(gradeExercise(altered, createEmptyResponse())).toEqual(
        gradeExercise(exercise, createEmptyResponse()),
      );
    }
  });

  it('accepts harmless case, spacing and curly-quote variation in written answers', () => {
    for (const exercise of LAB_EXERCISES) {
      if (exercise.type === 'fill-in-the-blank') {
        const fields: Record<string, string> = {};
        for (const field of exercise.fields)
          fields[field.fieldId] = `  ${field.modelAnswer.toUpperCase()}  `;
        expect(gradeExercise(exercise, { fields }).correct).toBe(true);
      }
      if (exercise.type === 'text-entry') {
        const model = exercise.modelAnswer;
        const variants = [`  ${model.toUpperCase()} `, `${model}.`];
        for (const variant of variants) {
          const result = gradeExercise(exercise, { fields: { [exercise.fieldId]: variant } });
          expect(result.correct, `${exercise.id}: “${variant}”`).toBe(true);
        }
      }
      if (exercise.type === 'sentence-correction') {
        const model = exercise.modelAnswer;
        // Extra whitespace and a trailing full stop are tolerated, but capitalisation is part of the answer.
        expect(
          gradeExercise(exercise, { fields: { [exercise.fieldId]: `  ${model}.  ` } }).correct,
        ).toBe(true);
        expect(
          gradeExercise(exercise, { fields: { [exercise.fieldId]: model.toUpperCase() } }).correct,
        ).toBe(false);
      }
    }
  });

  it('marks partial and wrong answers precisely', () => {
    const dropdown = getExerciseById('dd-01');
    if (!dropdown || dropdown.type !== 'dropdown-selection')
      throw new Error('dd-01 fixture missing');
    const fields = dropdown.segments.filter((s) => s.kind === 'dropdown');
    const partial = gradeExercise(dropdown, {
      fields: { [fields[0]!.fieldId]: fields[0]!.correctOptionId },
    });
    expect(partial.correct).toBe(false);
    expect(partial.score).toBe(1);
    expect(partial.maxScore).toBe(2);
    expect(partial.details.filter((detail) => detail.correct)).toHaveLength(1);
    expect(partial.details.find((detail) => !detail.correct)?.received).toBe('Nothing selected');

    const multi = getExerciseById('ms-01');
    if (!multi || multi.type !== 'multi-select') throw new Error('ms-01 fixture missing');
    const subset = gradeExercise(multi, { choices: [multi.correctChoiceIds[0]!] });
    expect(subset.correct).toBe(false);
    const reversed = [...multi.correctChoiceIds].reverse();
    expect(gradeExercise(multi, { choices: reversed }).correct).toBe(true);

    const order = getExerciseById('wa-01');
    if (!order || order.type !== 'word-arrangement') throw new Error('wa-01 fixture missing');
    expect(gradeExercise(order, { order: [...order.correctOrder].reverse() }).correct).toBe(false);
    expect(gradeExercise(order, { order: order.correctOrder.slice(1) }).correct).toBe(false);

    const match = getExerciseById('ma-01');
    if (!match || match.type !== 'matching') throw new Error('ma-01 fixture missing');
    const wrongMatches = Object.fromEntries(
      match.correctPairs.map((pair) => [pair.leftId, 'not-a-right-id']),
    );
    const wrongMatch = gradeExercise(match, { matches: wrongMatches });
    expect(wrongMatch.correct).toBe(false);
    expect(wrongMatch.score).toBe(0);

    const choice = getExerciseById('mcg-01');
    if (!choice || choice.type !== 'multiple-choice-grammar')
      throw new Error('mcg-01 fixture missing');
    const wrongChoiceId = choice.choices.find((item) => item.id !== choice.correctChoiceId)!.id;
    const wrongChoice = gradeExercise(choice, { choices: [wrongChoiceId] });
    expect(wrongChoice.correct).toBe(false);
    expect(wrongChoice.details[0]?.received).not.toBe(wrongChoice.details[0]?.expected);
  });
});

describe('demonstration plans', () => {
  it('builds a schema-valid plan from fixture answers that solves every exercise when applied', () => {
    for (const exercise of LAB_EXERCISES) {
      const plan = buildDemoPlan(exercise);
      const validation = validateAutomationPlan(plan);
      expect(validation.ok, `${exercise.id} plan invalid`).toBe(true);
      expect(plan.exerciseId).toBe(exercise.id);
      expect(plan.actions.at(-1)).toEqual({ kind: 'submit', questionId: exercise.questionId });
      expect(
        plan.actions.every(
          (action) =>
            action.kind === 'submit' ||
            action.kind === 'advance' ||
            action.questionId === exercise.questionId,
        ),
      ).toBe(true);
      const response = applyPlan(plan);
      const grade = gradeExercise(exercise, response);
      expect(grade.correct, `${exercise.id} demo plan did not solve the exercise`).toBe(true);
      expect(plan.actions.length).toBeLessThanOrEqual(10);
    }
  });

  it('optionally appends a next-navigation action', () => {
    const exercise = LAB_EXERCISES[0]!;
    const plan = buildDemoPlan(exercise, true);
    expect(plan.actions.at(-1)).toEqual({ kind: 'advance', direction: 'next' });
    expect(validateAutomationPlan(plan).ok).toBe(true);
    expect(plan.actions.length).toBe(buildDemoPlan(exercise).actions.length + 1);
  });
});

describe('Laboratory progress persistence', () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = new Map<string, string>(Object.entries(initial));
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it('round-trips progress and sanitises stored records', () => {
    const storage = fakeStorage();
    const progress: LabProgress = createInitialProgress();
    progress.index = 2;
    progress.records['mcg-01'] = { response: { choices: ['b'] }, submitted: true, hintsShown: 1 };
    saveProgress(progress, storage);
    expect(storage.data.has(PROGRESS_STORAGE_KEY)).toBe(true);
    const loaded = loadProgress(storage);
    expect(loaded.index).toBe(2);
    expect(loaded.records['mcg-01']).toEqual({
      response: { choices: ['b'], fields: {}, order: [], matches: {} },
      submitted: true,
      hintsShown: 1,
    });

    const summary = summarizeProgress(loaded);
    expect(summary.total).toBe(LAB_EXERCISES.length);
    expect(summary.submitted).toBe(1);
    expect(summary.correct).toBe(
      gradeExercise(getExerciseById('mcg-01')!, { choices: ['b'] }).correct ? 1 : 0,
    );
    expect(summary.byType['multiple-choice-grammar']?.submitted).toBe(1);
  });

  it('falls back to a clean session on corrupt or incompatible data', () => {
    expect(loadProgress(fakeStorage({ [PROGRESS_STORAGE_KEY]: '{not json' }))).toEqual(
      createInitialProgress(),
    );
    expect(
      loadProgress(
        fakeStorage({ [PROGRESS_STORAGE_KEY]: JSON.stringify({ version: 99, index: 4 }) }),
      ),
    ).toEqual(createInitialProgress());
    expect(loadProgress(null)).toEqual(createInitialProgress());
    const sanitized = loadProgress(
      fakeStorage({
        [PROGRESS_STORAGE_KEY]: JSON.stringify({
          version: 1,
          index: 9999,
          complete: false,
          records: {
            'mcg-01': {
              response: { choices: ['a', 42], fields: { bad: 7 } },
              submitted: true,
              hintsShown: 99,
            },
            'unknown-id': { response: {}, submitted: true, hintsShown: 1 },
          },
        }),
      }),
    );
    expect(sanitized.index).toBe(LAB_EXERCISES.length - 1);
    expect(sanitized.records['unknown-id']).toBeUndefined();
    expect(sanitized.records['mcg-01']?.hintsShown).toBe(getExerciseById('mcg-01')!.hints.length);
    expect(sanitized.records['mcg-01']?.response.choices).toEqual(['a']);
    expect(getRecord(sanitized, 'mcg-02')).toEqual(createEmptyRecord());
  });

  it('handles a failing storage backend without throwing', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadProgress(throwing)).toEqual(createInitialProgress());
    expect(() => saveProgress(createInitialProgress(), throwing)).not.toThrow();
  });
});
