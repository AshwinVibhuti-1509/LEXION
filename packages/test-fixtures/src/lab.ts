import type { Difficulty, ExerciseType } from '@lexion/contracts';

export type ChoiceExerciseType =
  'multiple-choice-grammar' | 'vocabulary-selection' | 'reading-comprehension';

export interface Choice {
  id: string;
  label: string;
}

interface LabBase {
  id: string;
  type: ExerciseType;
  questionId: string;
  difficulty: Difficulty;
  skill: string;
  title: string;
  instructions: string;
  /** Human-readable ground truth, kept separate from the reasoning shown to learners. */
  groundTruth: string;
  /** Explanation of why the answer is correct; never used for automatic grading. */
  reasoning: string;
  hints: string[];
}

export interface MultipleChoiceExercise extends LabBase {
  type: 'multiple-choice-grammar' | 'vocabulary-selection';
  prompt: string;
  choices: Choice[];
  correctChoiceId: string;
}

export interface ReadingComprehensionExercise extends LabBase {
  type: 'reading-comprehension';
  passageTitle: string;
  passage: string;
  prompt: string;
  choices: Choice[];
  correctChoiceId: string;
}

export interface DropdownSegmentText {
  kind: 'text';
  text: string;
}

export interface DropdownSegmentField {
  kind: 'dropdown';
  fieldId: string;
  label: string;
  options: Choice[];
  correctOptionId: string;
}

export interface DropdownExercise extends LabBase {
  type: 'dropdown-selection';
  intro: string;
  segments: Array<DropdownSegmentText | DropdownSegmentField>;
}

export interface BlankField {
  fieldId: string;
  label: string;
  accepted: string[];
  modelAnswer: string;
}

export interface FillBlankExercise extends LabBase {
  type: 'fill-in-the-blank';
  prompt: string;
  wordBank: string[];
  fields: BlankField[];
}

export interface SentenceCorrectionExercise extends LabBase {
  type: 'sentence-correction';
  sentence: string;
  fieldId: 'correction';
  errorFocus: string;
  acceptedAnswers: string[];
  modelAnswer: string;
}

export interface WordArrangementExercise extends LabBase {
  type: 'word-arrangement';
  prompt: string;
  /** Items are rendered in this (shuffled) bank order. */
  items: Choice[];
  correctOrder: string[];
}

export interface MatchingExercise extends LabBase {
  type: 'matching';
  prompt: string;
  leftItems: Choice[];
  rightItems: Choice[];
  correctPairs: Array<{ leftId: string; rightId: string }>;
}

export interface MultiSelectExercise extends LabBase {
  type: 'multi-select';
  prompt: string;
  choices: Choice[];
  correctChoiceIds: string[];
}

export interface TextEntryExercise extends LabBase {
  type: 'text-entry';
  prompt: string;
  fieldId: 'response';
  inputLabel: string;
  placeholder: string;
  acceptedAnswers: string[];
  modelAnswer: string;
}

export type LabExercise =
  | MultipleChoiceExercise
  | ReadingComprehensionExercise
  | DropdownExercise
  | FillBlankExercise
  | SentenceCorrectionExercise
  | WordArrangementExercise
  | MatchingExercise
  | MultiSelectExercise
  | TextEntryExercise;

export type ChoiceResponseExercise = MultipleChoiceExercise | ReadingComprehensionExercise;

/** A learner or automation response in the normalized Laboratory shape. */
export interface ExerciseResponse {
  choices?: string[];
  fields?: Record<string, string>;
  order?: string[];
  matches?: Record<string, string>;
}

export interface GradeDetail {
  fieldId: string;
  label: string;
  correct: boolean;
  expected: string;
  received: string;
}

export interface GradeResult {
  correct: boolean;
  score: number;
  maxScore: number;
  details: GradeDetail[];
}

export function createEmptyResponse(): ExerciseResponse {
  return { choices: [], fields: {}, order: [], matches: {} };
}

export function normalizeWordAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^["']+|["']+$/g, '')
    .replace(/[.!?;:,]+$/g, '')
    .trim();
}

export function normalizeSentenceAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .trim();
}

function sameSet(a: string[], b: string[]): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const value of setA) if (!setB.has(value)) return false;
  return true;
}

function choiceLabel(choices: Choice[], id: string): string {
  return choices.find((choice) => choice.id === id)?.label ?? id;
}

function resultFromDetails(details: GradeDetail[]): GradeResult {
  const maxScore = Math.max(1, details.length);
  const score = details.filter((detail) => detail.correct).length;
  return {
    correct: details.length > 0 && score === details.length,
    score,
    maxScore,
    details,
  };
}

/** Deterministic, transparent grading. Reasoning text is never consulted. */
export function gradeExercise(exercise: LabExercise, response: ExerciseResponse): GradeResult {
  switch (exercise.type) {
    case 'multiple-choice-grammar':
    case 'vocabulary-selection':
    case 'reading-comprehension': {
      const selected = response.choices ?? [];
      const received =
        selected.length > 0 ? choiceLabel(exercise.choices, selected[0]!) : 'No answer selected';
      return resultFromDetails([
        {
          fieldId: 'choice',
          label: 'Selected option',
          correct: selected.length === 1 && selected[0] === exercise.correctChoiceId,
          expected: choiceLabel(exercise.choices, exercise.correctChoiceId),
          received,
        },
      ]);
    }
    case 'multi-select': {
      const selected = response.choices ?? [];
      return resultFromDetails([
        {
          fieldId: 'choices',
          label: 'Selected options',
          correct: selected.length > 0 && sameSet(selected, exercise.correctChoiceIds),
          expected: exercise.correctChoiceIds
            .map((id) => choiceLabel(exercise.choices, id))
            .join(' · '),
          received:
            selected.length > 0
              ? selected.map((id) => choiceLabel(exercise.choices, id)).join(' · ')
              : 'No options selected',
        },
      ]);
    }
    case 'dropdown-selection': {
      const fields = response.fields ?? {};
      const details: GradeDetail[] = exercise.segments
        .filter((segment): segment is DropdownSegmentField => segment.kind === 'dropdown')
        .map((segment) => ({
          fieldId: segment.fieldId,
          label: segment.label,
          correct: fields[segment.fieldId] === segment.correctOptionId,
          expected: choiceLabel(segment.options, segment.correctOptionId),
          received: fields[segment.fieldId]
            ? choiceLabel(segment.options, fields[segment.fieldId]!)
            : 'Nothing selected',
        }));
      return resultFromDetails(details);
    }
    case 'fill-in-the-blank': {
      const fields = response.fields ?? {};
      const details: GradeDetail[] = exercise.fields.map((field) => {
        const received = fields[field.fieldId] ?? '';
        const normalized = normalizeWordAnswer(received);
        return {
          fieldId: field.fieldId,
          label: field.label,
          correct:
            normalized.length > 0 &&
            field.accepted.some((answer) => normalizeWordAnswer(answer) === normalized),
          expected: field.modelAnswer,
          received: received.trim() || 'Left blank',
        };
      });
      return resultFromDetails(details);
    }
    case 'sentence-correction': {
      const received = response.fields?.[exercise.fieldId] ?? '';
      const normalized = normalizeSentenceAnswer(received);
      return resultFromDetails([
        {
          fieldId: exercise.fieldId,
          label: 'Corrected sentence',
          correct:
            normalized.length > 0 &&
            exercise.acceptedAnswers.some(
              (answer) => normalizeSentenceAnswer(answer) === normalized,
            ),
          expected: exercise.modelAnswer,
          received: received.trim() || 'Left blank',
        },
      ]);
    }
    case 'word-arrangement': {
      const order = response.order ?? [];
      const expectedText = exercise.correctOrder
        .map((id) => choiceLabel(exercise.items, id))
        .join(' ');
      return resultFromDetails([
        {
          fieldId: 'order',
          label: 'Word order',
          correct:
            order.length === exercise.correctOrder.length &&
            order.every((id, index) => id === exercise.correctOrder[index]),
          expected: expectedText,
          received:
            order.length > 0
              ? order.map((id) => choiceLabel(exercise.items, id)).join(' ')
              : 'Nothing arranged',
        },
      ]);
    }
    case 'matching': {
      const matches = response.matches ?? {};
      const details: GradeDetail[] = exercise.correctPairs.map((pair) => {
        const received = matches[pair.leftId] ?? '';
        return {
          fieldId: pair.leftId,
          label: choiceLabel(exercise.leftItems, pair.leftId),
          correct: received === pair.rightId,
          expected: choiceLabel(exercise.rightItems, pair.rightId),
          received: received ? choiceLabel(exercise.rightItems, received) : 'Not matched',
        };
      });
      return resultFromDetails(details);
    }
    case 'text-entry': {
      const received = response.fields?.[exercise.fieldId] ?? '';
      const normalized = normalizeWordAnswer(received);
      return resultFromDetails([
        {
          fieldId: exercise.fieldId,
          label: exercise.inputLabel,
          correct:
            normalized.length > 0 &&
            exercise.acceptedAnswers.some((answer) => normalizeWordAnswer(answer) === normalized),
          expected: exercise.modelAnswer,
          received: received.trim() || 'Left blank',
        },
      ]);
    }
  }
}

/** Returns the fields an exercise expects, used by the demo automation plan builder. */
export function describeExerciseTargets(exercise: LabExercise): string {
  switch (exercise.type) {
    case 'multiple-choice-grammar':
    case 'vocabulary-selection':
    case 'reading-comprehension':
      return `Choose 1 of ${exercise.choices.length} options`;
    case 'multi-select':
      return `Choose ${exercise.correctChoiceIds.length} of ${exercise.choices.length} options`;
    case 'dropdown-selection':
      return `Set ${exercise.segments.filter((segment) => segment.kind === 'dropdown').length} dropdown(s)`;
    case 'fill-in-the-blank':
      return `Fill ${exercise.fields.length} field(s)`;
    case 'sentence-correction':
      return 'Edit 1 sentence field';
    case 'word-arrangement':
      return `Order ${exercise.correctOrder.length} item(s) from ${exercise.items.length}`;
    case 'matching':
      return `Match ${exercise.correctPairs.length} pair(s)`;
    case 'text-entry':
      return 'Fill 1 response field';
  }
}
