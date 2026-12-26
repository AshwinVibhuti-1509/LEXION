import { z } from 'zod';
import { CONTENT_PROTOCOL_VERSION, DOCUMENT_SCHEMA_VERSION, LIMITS } from './constants';

export const DocumentBlockKindSchema = z.enum([
  'heading',
  'paragraph',
  'list',
  'table',
  'quote',
  'form_label',
  'selection',
  'caption',
]);
export type DocumentBlockKind = z.infer<typeof DocumentBlockKindSchema>;

export const FormControlKindSchema = z.enum(['input', 'select', 'textarea', 'button', 'other']);
export type FormControlKind = z.infer<typeof FormControlKindSchema>;

export const DocumentBlockSchema = z.strictObject({
  id: z.string().min(1).max(64),
  kind: DocumentBlockKindSchema,
  text: z.string().min(1).max(LIMITS.maxProcessingChars),
  level: z.number().int().min(1).max(6).optional(),
  listItems: z.array(z.string().min(1).max(2000)).max(LIMITS.maxListItems).optional(),
  tableRows: z
    .array(z.array(z.string().max(1000)).max(LIMITS.maxTableColumns))
    .max(LIMITS.maxTableRows)
    .optional(),
  formControlKind: FormControlKindSchema.optional(),
  inMainContent: z.boolean(),
});
export type DocumentBlock = z.infer<typeof DocumentBlockSchema>;

export const DocumentLimitsSchema = z.strictObject({
  maxCharacters: z.number().int().min(1).max(LIMITS.maxProcessingChars),
  maxBlocks: z.number().int().min(1).max(LIMITS.maxDocumentBlocks),
  maxListItems: z.number().int().min(1).max(LIMITS.maxListItems),
  maxTableRows: z.number().int().min(1).max(LIMITS.maxTableRows),
  maxTableColumns: z.number().int().min(1).max(LIMITS.maxTableColumns),
});
export type DocumentLimits = z.infer<typeof DocumentLimitsSchema>;

export const DocumentStatsSchema = z.strictObject({
  blockCount: z.number().int().min(0),
  headingCount: z.number().int().min(0),
  paragraphCount: z.number().int().min(0),
  listCount: z.number().int().min(0),
  tableCount: z.number().int().min(0),
  formLabelCount: z.number().int().min(0),
  characterCount: z.number().int().min(0),
  wordCount: z.number().int().min(0),
  duplicateBlocksRemoved: z.number().int().min(0),
  truncated: z.boolean(),
});
export type DocumentStats = z.infer<typeof DocumentStatsSchema>;

export const PageDocumentSchema = z.strictObject({
  schemaVersion: z.literal(DOCUMENT_SCHEMA_VERSION),
  url: z.string().max(LIMITS.maxUrlChars),
  title: z.string().max(512),
  lang: z.string().max(35).nullable(),
  selection: z.string().max(LIMITS.maxSelectionChars).nullable(),
  selectionContext: z
    .strictObject({
      nearestHeading: z.string().max(300).nullable(),
      surroundingBlock: z.string().max(1000).nullable(),
    })
    .nullable(),
  blocks: z.array(DocumentBlockSchema).max(LIMITS.maxDocumentBlocks),
  stats: DocumentStatsSchema,
  limits: DocumentLimitsSchema,
  warnings: z.array(z.string().max(300)).max(20),
});
export type PageDocument = z.infer<typeof PageDocumentSchema>;

export const ExtractionOptionsSchema = z.strictObject({
  scope: z.enum(['page', 'selection']),
  maxCharacters: z.number().int().min(1_000).max(LIMITS.maxProcessingChars),
  maxBlocks: z.number().int().min(10).max(LIMITS.maxDocumentBlocks),
  maxListItems: z.number().int().min(1).max(LIMITS.maxListItems),
  maxTableRows: z.number().int().min(1).max(LIMITS.maxTableRows),
  maxTableColumns: z.number().int().min(1).max(LIMITS.maxTableColumns),
});
export type ExtractionOptions = z.infer<typeof ExtractionOptionsSchema>;

/** Message sent from the background worker to the injected content script. */
export const ContentExtractionRequestSchema = z.strictObject({
  protocolVersion: z.literal(CONTENT_PROTOCOL_VERSION),
  id: z.string().min(1).max(128),
  type: z.literal('lexion.content.extract'),
  payload: z.strictObject({ options: ExtractionOptionsSchema }),
});
export type ContentExtractionRequest = z.infer<typeof ContentExtractionRequestSchema>;

/** Cooperative cancel sent by the background worker to the content script. */
export const ContentCancelRequestSchema = z.strictObject({
  protocolVersion: z.literal(CONTENT_PROTOCOL_VERSION),
  id: z.string().min(1).max(128),
  type: z.literal('lexion.content.cancel'),
  payload: z.strictObject({ targetId: z.string().min(1).max(128) }),
});
export type ContentCancelRequest = z.infer<typeof ContentCancelRequestSchema>;

export const ContentRequestSchema = z.discriminatedUnion('type', [
  ContentExtractionRequestSchema,
  ContentCancelRequestSchema,
]);
export type ContentRequest = z.infer<typeof ContentRequestSchema>;

export const ContentExtractionSuccessSchema = z.strictObject({
  ok: z.literal(true),
  requestId: z.string(),
  data: PageDocumentSchema,
});
export const ContentExtractionErrorSchema = z.strictObject({
  ok: z.literal(false),
  requestId: z.string().nullable(),
  error: z.strictObject({
    code: z.enum([
      'INVALID_REQUEST',
      'NO_SELECTION',
      'UNSUPPORTED_PAGE',
      'EXTRACTION_FAILED',
      'EXTRACTION_CANCELLED',
    ]),
    message: z.string(),
  }),
});
export const ContentExtractionResponseSchema = z.discriminatedUnion('ok', [
  ContentExtractionSuccessSchema,
  ContentExtractionErrorSchema,
]);
export type ContentExtractionResponse = z.infer<typeof ContentExtractionResponseSchema>;
