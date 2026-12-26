import { z } from 'zod';
import { LANGUAGE_SCHEMA_VERSION, LIMITS } from './constants';

/**
 * Qualitative confidence only. LEXION does not report model-style probabilities
 * or calibrated numeric confidence unless a calibration methodology is validated.
 */
export const ConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const FindingCategorySchema = z.enum([
  'grammar',
  'punctuation',
  'capitalization',
  'spelling',
  'word-choice',
  'structure',
]);
export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const FindingSeveritySchema = z.enum(['info', 'suggestion', 'warning']);
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;

export const TextFragmentSchema = z.strictObject({
  text: z.string().min(1).max(2000),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  sentenceIndex: z.number().int().min(0).optional(),
});
export type TextFragment = z.infer<typeof TextFragmentSchema>;

export const FindingSchema = z.strictObject({
  id: z.string().min(1).max(80),
  ruleId: z.string().min(1).max(80),
  category: FindingCategorySchema,
  severity: FindingSeveritySchema,
  title: z.string().min(1).max(160),
  fragment: TextFragmentSchema,
  observation: z.string().min(1).max(500),
  suggestion: z.string().min(1).max(1000).nullable(),
  explanation: z.string().min(1).max(1_500),
  rule: z.string().min(1).max(200),
  evidence: z.string().min(1).max(500),
  confidence: ConfidenceSchema,
  limitations: z.array(z.string().min(1).max(300)).max(8),
});
export type Finding = z.infer<typeof FindingSchema>;

export const PartOfSpeechSchema = z.enum([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'determiner',
  'other',
]);
export type PartOfSpeech = z.infer<typeof PartOfSpeechSchema>;

export const LexiconEntrySchema = z.strictObject({
  word: z.string().min(1).max(64),
  partOfSpeech: PartOfSpeechSchema,
  definition: z.string().min(1).max(500),
  example: z.string().min(1).max(300),
});
export type LexiconEntry = z.infer<typeof LexiconEntrySchema>;

export const PartOfSpeechHintSchema = z.enum([
  'likely-noun',
  'likely-verb',
  'likely-adjective',
  'likely-adverb',
  'ambiguous',
]);
export type PartOfSpeechHint = z.infer<typeof PartOfSpeechHintSchema>;

export const VocabularyLookupSchema = z.strictObject({
  word: z.string().min(1).max(80),
  normalized: z.string().min(1).max(64),
  status: z.enum(['found', 'unknown']),
  entries: z.array(LexiconEntrySchema).max(6),
  templateExamples: z.array(z.string().min(1).max(300)).max(3),
  partOfSpeechHint: PartOfSpeechHintSchema.nullable(),
  contextNote: z.string().max(500).nullable(),
  limitations: z.array(z.string().max(300)).max(6),
});
export type VocabularyLookup = z.infer<typeof VocabularyLookupSchema>;

export const ReadingParagraphSchema = z.strictObject({
  index: z.number().int().min(0),
  text: z.string().max(LIMITS.maxLanguageInput),
  sentenceCount: z.number().int().min(0),
  wordCount: z.number().int().min(0),
  characterCount: z.number().int().min(0),
});
export type ReadingParagraph = z.infer<typeof ReadingParagraphSchema>;

export const ReadingKeywordSchema = z.strictObject({
  term: z.string().min(1).max(60),
  frequency: z.number().int().min(1),
  /** Normalised heuristic importance in [0, 1]; not a probability. */
  score: z.number().min(0).max(1),
});
export type ReadingKeyword = z.infer<typeof ReadingKeywordSchema>;

export const ReadingSentenceSchema = z.strictObject({
  index: z.number().int().min(0),
  paragraphIndex: z.number().int().min(0),
  text: z.string().max(4000),
  importance: z.enum(['high', 'medium', 'low']),
  /** Heuristic feature score in [0, 1]; not a probability or confidence value. */
  importanceScore: z.number().min(0).max(1),
  reasons: z.array(z.string().max(200)).max(6),
});
export type ReadingSentence = z.infer<typeof ReadingSentenceSchema>;

export const ReadabilitySchema = z.strictObject({
  fleschReadingEase: z.number().nullable(),
  fleschKincaidGrade: z.number().nullable(),
  avgWordsPerSentence: z.number().nullable(),
  avgSyllablesPerWord: z.number().nullable(),
  interpretation: z.string().max(300),
  limitations: z.array(z.string().max(300)).max(6),
});
export type Readability = z.infer<typeof ReadabilitySchema>;

export const ReadingEvidenceSchema = z.strictObject({
  label: z.string().min(1).max(80),
  quote: z.string().min(1).max(1000),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});
export type ReadingEvidence = z.infer<typeof ReadingEvidenceSchema>;

export const ReadingReportSchema = z.strictObject({
  paragraphs: z.array(ReadingParagraphSchema).max(LIMITS.maxParagraphs),
  keywords: z.array(ReadingKeywordSchema).max(40),
  sentences: z.array(ReadingSentenceSchema).max(LIMITS.maxSentences),
  summary: z.string().max(6000),
  summarySentenceIndices: z.array(z.number().int().min(0)).max(20),
  summaryMethod: z.string().max(300),
  readability: ReadabilitySchema,
  mainIdea: z
    .strictObject({
      statement: z.string().max(1200),
      supportingSentenceIndices: z.array(z.number().int().min(0)).max(6),
    })
    .nullable(),
  evidence: z.array(ReadingEvidenceSchema).max(20),
});
export type ReadingReport = z.infer<typeof ReadingReportSchema>;

export const LanguageSummarySchema = z.strictObject({
  findingCount: z.number().int().min(0),
  sentences: z.number().int().min(0),
  words: z.number().int().min(0),
  characters: z.number().int().min(0),
  paragraphs: z.number().int().min(0),
  truncated: z.boolean(),
  findingsByCategory: z.record(z.string(), z.number().int().min(0)),
});
export type LanguageSummary = z.infer<typeof LanguageSummarySchema>;

export const LanguageReportSchema = z.strictObject({
  schemaVersion: z.literal(LANGUAGE_SCHEMA_VERSION),
  language: z.strictObject({
    code: z.enum(['en', 'unknown']),
    confidence: ConfidenceSchema,
    rationale: z.string().min(1).max(400),
  }),
  summary: LanguageSummarySchema,
  findings: z.array(FindingSchema).max(LIMITS.maxFindings),
  reading: ReadingReportSchema.nullable(),
  limitations: z.array(z.string().max(300)).max(12),
});
export type LanguageReport = z.infer<typeof LanguageReportSchema>;
