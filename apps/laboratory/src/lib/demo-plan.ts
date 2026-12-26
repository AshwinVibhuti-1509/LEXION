import type { AutomationAction, AutomationPlan } from '@lexion/contracts';
import type { LabExercise } from '@lexion/test-fixtures';

/**
 * Builds a demonstration automation plan from a Laboratory fixture.
 *
 * The plan is derived from the fixture's model answer purely so that the
 * Laboratory can exercise the automation engine end-to-end. It is labelled as
 * automation testing inside the sandbox — it is not language reasoning and the
 * language engine never consults fixture answers.
 */
export function buildDemoPlan(exercise: LabExercise, includeAdvance = false): AutomationPlan {
  const questionId = exercise.questionId;
  const actions: AutomationAction[] = [];

  switch (exercise.type) {
    case 'multiple-choice-grammar':
    case 'vocabulary-selection':
    case 'reading-comprehension':
      actions.push({ kind: 'choose', questionId, choiceIds: [exercise.correctChoiceId] });
      break;
    case 'multi-select':
      actions.push({ kind: 'choose', questionId, choiceIds: [...exercise.correctChoiceIds] });
      break;
    case 'dropdown-selection':
      for (const segment of exercise.segments) {
        if (segment.kind === 'dropdown') {
          actions.push({
            kind: 'fill-field',
            questionId,
            fieldId: segment.fieldId,
            value: segment.correctOptionId,
          });
        }
      }
      break;
    case 'fill-in-the-blank':
      for (const field of exercise.fields) {
        actions.push({
          kind: 'fill-field',
          questionId,
          fieldId: field.fieldId,
          value: field.modelAnswer,
        });
      }
      break;
    case 'sentence-correction':
      actions.push({
        kind: 'fill-field',
        questionId,
        fieldId: exercise.fieldId,
        value: exercise.modelAnswer,
      });
      break;
    case 'word-arrangement':
      actions.push({ kind: 'order', questionId, itemIds: [...exercise.correctOrder] });
      break;
    case 'matching':
      actions.push({
        kind: 'match',
        questionId,
        pairs: exercise.correctPairs.map((pair) => ({
          leftId: pair.leftId,
          rightId: pair.rightId,
        })),
      });
      break;
    case 'text-entry':
      actions.push({
        kind: 'fill-field',
        questionId,
        fieldId: exercise.fieldId,
        value: exercise.modelAnswer,
      });
      break;
  }

  actions.push({ kind: 'submit', questionId });
  if (includeAdvance) actions.push({ kind: 'advance', direction: 'next' });

  return { exerciseId: exercise.id, actions };
}
