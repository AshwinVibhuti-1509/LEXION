import type { ExerciseType } from '@lexion/contracts';
import { GRAMMAR_VOCAB_EXERCISES } from './exercises-a';
import { READING_AND_REASONING_EXERCISES } from './exercises-b';
import type { LabExercise } from './lab';

/** All Laboratory fixtures. Every exercise, passage and explanation is original project content. */
export const LAB_EXERCISES: readonly LabExercise[] = [
  ...GRAMMAR_VOCAB_EXERCISES,
  ...READING_AND_REASONING_EXERCISES,
];

export const EXERCISE_TYPES: readonly ExerciseType[] = [
  'multiple-choice-grammar',
  'vocabulary-selection',
  'fill-in-the-blank',
  'sentence-correction',
  'dropdown-selection',
  'reading-comprehension',
  'word-arrangement',
  'matching',
  'multi-select',
  'text-entry',
];

export const EXERCISE_TYPE_LABELS: Readonly<Record<ExerciseType, string>> = {
  'multiple-choice-grammar': 'Multiple-choice grammar',
  'vocabulary-selection': 'Vocabulary selection',
  'fill-in-the-blank': 'Fill in the blank',
  'sentence-correction': 'Sentence correction',
  'dropdown-selection': 'Dropdown selection',
  'reading-comprehension': 'Reading comprehension',
  'word-arrangement': 'Word arrangement',
  matching: 'Matching',
  'multi-select': 'Multi-select',
  'text-entry': 'Text entry',
};

export function exercisesByType(type: ExerciseType): LabExercise[] {
  return LAB_EXERCISES.filter((exercise) => exercise.type === type);
}

export function getExerciseById(id: string): LabExercise | undefined {
  return LAB_EXERCISES.find((exercise) => exercise.id === id);
}

export function countExercisesByType(): Record<ExerciseType, number> {
  const counts = Object.fromEntries(EXERCISE_TYPES.map((type) => [type, 0])) as Record<
    ExerciseType,
    number
  >;
  for (const exercise of LAB_EXERCISES) counts[exercise.type] += 1;
  return counts;
}

/** Structural invariants checked by unit tests and at Laboratory start-up. */
export function validateLaboratoryFixtures(): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  const questionIds = new Set<string>();
  for (const exercise of LAB_EXERCISES) {
    if (ids.has(exercise.id)) issues.push(`Duplicate exercise id: ${exercise.id}`);
    ids.add(exercise.id);
    if (questionIds.has(exercise.questionId))
      issues.push(`Duplicate question id: ${exercise.questionId}`);
    questionIds.add(exercise.questionId);
    const choiceIds = (choices: Array<{ id: string }>, label: string): Set<string> => {
      const set = new Set<string>();
      for (const choice of choices) {
        if (set.has(choice.id))
          issues.push(`${exercise.id}: duplicate ${label} id “${choice.id}”.`);
        set.add(choice.id);
      }
      return set;
    };
    switch (exercise.type) {
      case 'multiple-choice-grammar':
      case 'vocabulary-selection':
      case 'reading-comprehension': {
        const set = choiceIds(exercise.choices, 'choice');
        if (!set.has(exercise.correctChoiceId))
          issues.push(`${exercise.id}: correct choice missing.`);
        if (set.size < 2) issues.push(`${exercise.id}: needs at least two choices.`);
        break;
      }
      case 'multi-select': {
        const set = choiceIds(exercise.choices, 'choice');
        if (exercise.correctChoiceIds.length < 2)
          issues.push(`${exercise.id}: multi-select needs at least two correct options.`);
        for (const id of exercise.correctChoiceIds) {
          if (!set.has(id)) issues.push(`${exercise.id}: correct choice “${id}” missing.`);
        }
        break;
      }
      case 'dropdown-selection': {
        const fields = exercise.segments.filter((segment) => segment.kind === 'dropdown');
        if (fields.length === 0) issues.push(`${exercise.id}: needs at least one dropdown.`);
        const fieldIds = new Set<string>();
        for (const field of fields) {
          if (fieldIds.has(field.fieldId))
            issues.push(`${exercise.id}: duplicate field id “${field.fieldId}”.`);
          fieldIds.add(field.fieldId);
          if (!field.options.some((option) => option.id === field.correctOptionId)) {
            issues.push(`${exercise.id}: correct option missing for “${field.fieldId}”.`);
          }
        }
        break;
      }
      case 'fill-in-the-blank': {
        if (exercise.fields.length === 0) issues.push(`${exercise.id}: no blanks.`);
        for (const field of exercise.fields) {
          if (field.accepted.length === 0)
            issues.push(`${exercise.id}: blank “${field.fieldId}” has no accepted answer.`);
        }
        break;
      }
      case 'sentence-correction': {
        if (exercise.acceptedAnswers.length === 0)
          issues.push(`${exercise.id}: no accepted correction.`);
        break;
      }
      case 'word-arrangement': {
        const set = choiceIds(exercise.items, 'item');
        const orderSet = new Set(exercise.correctOrder);
        if (orderSet.size !== exercise.correctOrder.length)
          issues.push(`${exercise.id}: duplicate ids in correctOrder.`);
        if (orderSet.size !== set.size)
          issues.push(`${exercise.id}: correctOrder must use every item exactly once.`);
        for (const id of exercise.correctOrder)
          if (!set.has(id)) issues.push(`${exercise.id}: order item “${id}” missing.`);
        break;
      }
      case 'matching': {
        const left = choiceIds(exercise.leftItems, 'left item');
        const right = choiceIds(exercise.rightItems, 'right item');
        if (exercise.correctPairs.length !== left.size)
          issues.push(`${exercise.id}: every left item needs a match.`);
        for (const pair of exercise.correctPairs) {
          if (!left.has(pair.leftId) || !right.has(pair.rightId))
            issues.push(`${exercise.id}: invalid match pair.`);
        }
        break;
      }
      case 'text-entry': {
        if (exercise.acceptedAnswers.length === 0)
          issues.push(`${exercise.id}: no accepted answer.`);
        break;
      }
    }
  }
  for (const type of EXERCISE_TYPES) {
    const count = LAB_EXERCISES.filter((exercise) => exercise.type === type).length;
    if (count < 2)
      issues.push(`Exercise type “${type}” has only ${count} fixture(s); at least 2 are required.`);
  }
  return issues;
}
