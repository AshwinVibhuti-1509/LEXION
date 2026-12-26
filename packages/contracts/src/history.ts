import { z } from 'zod';
import { ConfidenceSchema, FindingCategorySchema } from './language';
import { LIMITS } from './constants';

export const HistorySourceSchema = z.enum(['page', 'selection', 'text']);
export type HistorySource = z.infer<typeof HistorySourceSchema>;

/**
 * Compact, locally stored analysis summary. LEXION deliberately does not retain
 * full extracted page text in history.
 */
export const HistoryEntrySchema = z.strictObject({
  id: z.string().min(1).max(80),
  title: z.string().max(LIMITS.maxTitleChars),
  url: z.string().max(LIMITS.maxUrlChars),
  source: HistorySourceSchema,
  analyzedAt: z.string().min(10).max(40),
  characterCount: z.number().int().min(0),
  wordCount: z.number().int().min(0),
  findingCount: z.number().int().min(0),
  languageCode: z.enum(['en', 'unknown']),
  topFindings: z
    .array(
      z.strictObject({
        title: z.string().min(1).max(160),
        category: FindingCategorySchema,
        confidence: ConfidenceSchema,
      }),
    )
    .max(4),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export const VocabularyItemSchema = z.strictObject({
  id: z.string().min(1).max(80),
  word: z.string().min(1).max(64),
  note: z.string().max(300).nullable(),
  addedAt: z.string().min(10).max(40),
});
export type VocabularyItem = z.infer<typeof VocabularyItemSchema>;
