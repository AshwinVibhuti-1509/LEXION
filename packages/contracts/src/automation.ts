import { z } from 'zod';
import { LIMITS } from './constants';

export const ExerciseTypeSchema = z.enum([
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
]);
export type ExerciseType = z.infer<typeof ExerciseTypeSchema>;

export const DifficultySchema = z.enum(['foundation', 'intermediate', 'advanced']);
export type Difficulty = z.infer<typeof DifficultySchema>;

const IdentifierSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'Identifiers are limited to [a-zA-Z0-9_-].');

export const AutomationActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('choose'),
    questionId: IdentifierSchema,
    choiceIds: z.array(IdentifierSchema).min(1).max(12),
  }),
  z.strictObject({
    kind: z.literal('fill-field'),
    questionId: IdentifierSchema,
    fieldId: IdentifierSchema,
    value: z.string().max(2000),
  }),
  z.strictObject({
    kind: z.literal('order'),
    questionId: IdentifierSchema,
    itemIds: z.array(IdentifierSchema).min(1).max(30),
  }),
  z.strictObject({
    kind: z.literal('match'),
    questionId: IdentifierSchema,
    pairs: z
      .array(z.strictObject({ leftId: IdentifierSchema, rightId: IdentifierSchema }))
      .min(1)
      .max(20),
  }),
  z.strictObject({
    kind: z.literal('submit'),
    questionId: IdentifierSchema,
  }),
  z.strictObject({
    kind: z.literal('advance'),
    direction: z.enum(['next', 'previous']),
  }),
]);
export type AutomationAction = z.infer<typeof AutomationActionSchema>;

export const AutomationPlanSchema = z.strictObject({
  exerciseId: IdentifierSchema,
  actions: z.array(AutomationActionSchema).min(1).max(LIMITS.maxAutomationActions),
});
export type AutomationPlan = z.infer<typeof AutomationPlanSchema>;

export const AutomationErrorCodeSchema = z.enum([
  'ORIGIN_NOT_ALLOWED',
  'INVALID_PLAN',
  'EXERCISE_NOT_FOUND',
  'UNSUPPORTED_EXERCISE',
  'INVALID_ACTION',
  'STALE_EXERCISE',
  'ALREADY_SUBMITTED',
  'TIMEOUT',
  'CANCELLED',
  'ACTION_LIMIT_EXCEEDED',
  'RETRY_LIMIT_EXCEEDED',
  'TARGET_NOT_FOUND',
  'NAVIGATION_INTERRUPTED',
  'UNKNOWN',
]);
export type AutomationErrorCode = z.infer<typeof AutomationErrorCodeSchema>;

export const AutomationErrorSchema = z.strictObject({
  code: AutomationErrorCodeSchema,
  message: z.string().min(1).max(500),
  step: z.number().int().min(0).nullable(),
  recoverable: z.boolean(),
});
export type AutomationError = z.infer<typeof AutomationErrorSchema>;

export const AutomationEventSchema = z.strictObject({
  sequence: z.number().int().min(0),
  elapsedMs: z.number().min(0),
  level: z.enum(['info', 'success', 'warning', 'error']),
  type: z.enum([
    'run-started',
    'recognized',
    'action-started',
    'action-completed',
    'action-retried',
    'validation',
    'run-completed',
    'run-failed',
    'run-cancelled',
  ]),
  message: z.string().min(1).max(400),
  actionIndex: z.number().int().min(0).nullable(),
});
export type AutomationEvent = z.infer<typeof AutomationEventSchema>;

export const AutomationResultSchema = z.strictObject({
  status: z.enum(['completed', 'failed', 'cancelled']),
  origin: z.string().min(1).max(300),
  exerciseId: z.string().min(1).max(64),
  exerciseType: ExerciseTypeSchema.nullable(),
  completedActions: z.number().int().min(0),
  totalActions: z.number().int().min(0),
  error: AutomationErrorSchema.nullable(),
  history: z.array(AutomationEventSchema).max(200),
  durationMs: z.number().min(0),
});
export type AutomationResult = z.infer<typeof AutomationResultSchema>;

export const RecognitionResultSchema = z.strictObject({
  detected: z.boolean(),
  exerciseId: z.string().nullable(),
  exerciseType: ExerciseTypeSchema.nullable(),
  questionIds: z.array(z.string()).max(40),
  submitted: z.boolean(),
  supported: z.boolean(),
  reason: z.string().max(300).nullable(),
});
export type RecognitionResult = z.infer<typeof RecognitionResultSchema>;
