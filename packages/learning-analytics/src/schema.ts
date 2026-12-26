import { z } from 'zod';

export const LEARNING_SCHEMA_VERSION = 1 as const;
export const LEARNING_STORAGE_KEY = 'lexion.learning.analytics.v1';
export const LEARNING_EXPORT_FORMAT = 'lexion-learning-export' as const;

export const LEARNING_LIMITS = {
  maxAttempts: 5_000,
  maxSessions: 200,
  maxVocabularyReviews: 2_000,
  maxStorageBytes: 512_000,
  maxDurationMs: 30 * 60 * 1_000,
  maxHintsUsed: 20,
} as const;

export const AttemptErrorCategorySchema = z.enum([
  'none',
  'agreement',
  'tense',
  'word-choice',
  'spelling',
  'punctuation',
  'structure',
  'vocabulary',
  'comprehension',
  'inference',
  'listening',
  'other',
]);
export type AttemptErrorCategory = z.infer<typeof AttemptErrorCategorySchema>;

export const AttemptSchema = z.strictObject({
  id: z.string().min(1).max(80),
  sessionId: z.string().min(1).max(80),
  activityId: z.string().min(1).max(100),
  exerciseType: z.string().min(1).max(60),
  topic: z.string().min(1).max(80),
  skill: z.string().max(160).optional(),
  correctness: z.boolean(),
  errorCategory: AttemptErrorCategorySchema,
  timestamp: z.string().min(10).max(40),
  durationMs: z.number().int().min(0).max(LEARNING_LIMITS.maxDurationMs),
  hintsUsed: z.number().int().min(0).max(LEARNING_LIMITS.maxHintsUsed),
});
export type Attempt = z.infer<typeof AttemptSchema>;

export const VocabularyOutcomeSchema = z.enum(['again', 'review', 'known']);
export type VocabularyOutcome = z.infer<typeof VocabularyOutcomeSchema>;

export const VocabularyReviewSchema = z.strictObject({
  id: z.string().min(1).max(80),
  word: z.string().min(1).max(64),
  reviewedAt: z.string().min(10).max(40),
  outcome: VocabularyOutcomeSchema,
  context: z.string().max(300).nullable(),
});
export type VocabularyReview = z.infer<typeof VocabularyReviewSchema>;

export const LearningSessionSchema = z.strictObject({
  id: z.string().min(1).max(80),
  kind: z.enum(['core', 'studio', 'adaptive']),
  startedAt: z.string().min(10).max(40),
  endedAt: z.string().min(10).max(40).nullable(),
});
export type LearningSession = z.infer<typeof LearningSessionSchema>;

export const LearningStateSchema = z.strictObject({
  schemaVersion: z.literal(LEARNING_SCHEMA_VERSION),
  createdAt: z.string().min(10).max(40),
  updatedAt: z.string().min(10).max(40),
  sessions: z.array(LearningSessionSchema).max(LEARNING_LIMITS.maxSessions),
  attempts: z.array(AttemptSchema).max(LEARNING_LIMITS.maxAttempts),
  vocabularyReviews: z.array(VocabularyReviewSchema).max(LEARNING_LIMITS.maxVocabularyReviews),
  meta: z.strictObject({
    recoveryCount: z.number().int().min(0),
    lastRecoveryAt: z.string().min(10).max(40).nullable(),
    trimmedAttempts: z.number().int().min(0),
    trimmedVocabularyReviews: z.number().int().min(0),
    trimmedSessions: z.number().int().min(0),
  }),
});
export type LearningState = z.infer<typeof LearningStateSchema>;

export const LearningExportSchema = z.strictObject({
  format: z.literal(LEARNING_EXPORT_FORMAT),
  exportVersion: z.literal(1),
  exportedAt: z.string().min(10).max(40),
  state: LearningStateSchema,
});
export type LearningExport = z.infer<typeof LearningExportSchema>;

export const AdaptiveActivitySchema = z.strictObject({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(160),
  topic: z.string().min(1).max(80),
  skill: z.string().max(160),
  kind: z.enum(['listening', 'transcript', 'vocabulary', 'grammar', 'reading', 'mixed']),
  difficulty: z.enum(['foundation', 'intermediate', 'advanced']),
});
export type AdaptiveActivity = z.infer<typeof AdaptiveActivitySchema>;

export function createDefaultLearningState(now: string): LearningState {
  return {
    schemaVersion: LEARNING_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    sessions: [],
    attempts: [],
    vocabularyReviews: [],
    meta: {
      recoveryCount: 0,
      lastRecoveryAt: null,
      trimmedAttempts: 0,
      trimmedVocabularyReviews: 0,
      trimmedSessions: 0,
    },
  };
}

export function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 10 || value.length > 40) return false;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return false;
  const year = new Date(parsed).getUTCFullYear();
  return year >= 2000 && year <= 2100;
}
