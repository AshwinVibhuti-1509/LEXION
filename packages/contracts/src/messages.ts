import { z } from 'zod';
import { LIMITS, MESSAGE_PROTOCOL_VERSION } from './constants';
import { ExtensionSettingsPatchSchema, ExtensionSettingsSchema } from './settings';
import { HistoryEntrySchema, VocabularyItemSchema } from './history';
import { LanguageReportSchema, VocabularyLookupSchema } from './language';
import { PageDocumentSchema } from './documents';
import {
  InferenceRunPayloadSchema,
  LoopbackEndpointSchema,
  OllamaModelNameSchema,
} from './inference';

export const REQUEST_TYPES = {
  PING: 'lexion.ping',
  PAGE_CONTEXT_GET: 'lexion.page.context',
  PAGE_ANALYZE: 'lexion.page.analyze',
  LANGUAGE_ANALYZE: 'lexion.language.analyze',
  VOCABULARY_LOOKUP: 'lexion.vocabulary.lookup',
  VOCABULARY_LIST: 'lexion.vocabulary.list',
  VOCABULARY_ADD: 'lexion.vocabulary.add',
  VOCABULARY_REMOVE: 'lexion.vocabulary.remove',
  SETTINGS_GET: 'lexion.settings.get',
  SETTINGS_UPDATE: 'lexion.settings.update',
  HISTORY_LIST: 'lexion.history.list',
  HISTORY_DELETE: 'lexion.history.delete',
  HISTORY_CLEAR: 'lexion.history.clear',
  DATA_RESET: 'lexion.data.reset',
  DIAGNOSTICS_GET: 'lexion.diagnostics.get',
  INFERENCE_RUN: 'lexion.inference.run',
  INFERENCE_CANCEL: 'lexion.inference.cancel',
  INFERENCE_STATUS: 'lexion.inference.status',
  INFERENCE_MODELS: 'lexion.inference.models',
  INFERENCE_TEST: 'lexion.inference.test',
  PAGE_ANALYZE_CANCEL: 'lexion.page.cancel',
} as const;

const RequestIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Request ids may contain [a-zA-Z0-9._:-] only.');

const EmptyPayloadSchema = z.strictObject({});

export const PageContextSchema = z.strictObject({
  tabId: z.number().int().positive().nullable(),
  title: z.string().max(300),
  url: z.string().max(LIMITS.maxUrlChars),
  origin: z.string().max(300),
  supported: z.boolean(),
  restriction: z.string().max(240).nullable(),
});
export type PageContext = z.infer<typeof PageContextSchema>;

export const PageAnalyzePayloadSchema = z.strictObject({
  scope: z.enum(['page', 'selection']),
  tabId: z.number().int().positive().optional(),
  runId: z
    .string()
    .min(8)
    .max(128)
    .regex(/^[a-zA-Z0-9._:-]+$/)
    .optional(),
});
export type PageAnalyzePayload = z.infer<typeof PageAnalyzePayloadSchema>;

const RunIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Run ids may contain [a-zA-Z0-9._:-] only.');

export const InferenceCancelPayloadSchema = z.strictObject({
  runId: RunIdSchema,
});
export const InferenceModelsPayloadSchema = z.strictObject({
  endpoint: LoopbackEndpointSchema.optional(),
  runId: RunIdSchema.optional(),
});
export const InferenceTestPayloadSchema = z.strictObject({
  endpoint: LoopbackEndpointSchema.optional(),
  model: OllamaModelNameSchema.optional(),
  runId: RunIdSchema.optional(),
});
export const PageAnalyzeCancelPayloadSchema = z.strictObject({
  runId: RunIdSchema,
});

export const LanguageAnalyzePayloadSchema = z.strictObject({
  text: z.string().min(1).max(LIMITS.maxLanguageInput),
  title: z.string().max(300).optional(),
  sourceUrl: z.string().max(LIMITS.maxUrlChars).optional(),
});
export type LanguageAnalyzePayload = z.infer<typeof LanguageAnalyzePayloadSchema>;

export const VocabularyLookupPayloadSchema = z.strictObject({
  word: z.string().min(1).max(80),
  context: z.string().max(2000).optional(),
});
export const VocabularyAddPayloadSchema = z.strictObject({
  word: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z][A-Za-z' -]*$/, 'Enter a single English word or short term.'),
  note: z.string().max(300).nullable().optional(),
});
export const VocabularyRemovePayloadSchema = z.strictObject({
  id: z.string().min(1).max(80),
});
export const HistoryDeletePayloadSchema = z.strictObject({
  id: z.string().min(1).max(80),
});
export const HistoryListPayloadSchema = z.strictObject({
  limit: z.number().int().min(1).max(LIMITS.maxHistoryEntries).optional(),
});
export const SettingsUpdatePayloadSchema = z.strictObject({
  patch: ExtensionSettingsPatchSchema,
});

/** Discriminated union of every request the extension background worker accepts. */
export const ExtensionRequestSchema = z.discriminatedUnion('type', [
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.PING),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.PAGE_CONTEXT_GET),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.PAGE_ANALYZE),
    payload: PageAnalyzePayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.LANGUAGE_ANALYZE),
    payload: LanguageAnalyzePayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.VOCABULARY_LOOKUP),
    payload: VocabularyLookupPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.VOCABULARY_LIST),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.VOCABULARY_ADD),
    payload: VocabularyAddPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.VOCABULARY_REMOVE),
    payload: VocabularyRemovePayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.SETTINGS_GET),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.SETTINGS_UPDATE),
    payload: SettingsUpdatePayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.HISTORY_LIST),
    payload: HistoryListPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.HISTORY_DELETE),
    payload: HistoryDeletePayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.HISTORY_CLEAR),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.DATA_RESET),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.DIAGNOSTICS_GET),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.INFERENCE_RUN),
    payload: InferenceRunPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.INFERENCE_STATUS),
    payload: EmptyPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.INFERENCE_MODELS),
    payload: InferenceModelsPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.INFERENCE_TEST),
    payload: InferenceTestPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.INFERENCE_CANCEL),
    payload: InferenceCancelPayloadSchema,
  }),
  z.strictObject({
    protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
    id: RequestIdSchema,
    type: z.literal(REQUEST_TYPES.PAGE_ANALYZE_CANCEL),
    payload: PageAnalyzeCancelPayloadSchema,
  }),
]);
export type ExtensionRequest = z.infer<typeof ExtensionRequestSchema>;
export type ExtensionRequestType = ExtensionRequest['type'];

export const ExtensionErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'UNSUPPORTED_PAGE',
  'NO_ACTIVE_TAB',
  'NO_SELECTION',
  'TAB_ACCESS_DENIED',
  'EXTRACTION_FAILED',
  'CONTENT_SCRIPT_UNAVAILABLE',
  'NOT_FOUND',
  'STORAGE_ERROR',
  'INFERENCE_DISABLED',
  'INFERENCE_UNAVAILABLE',
  'INFERENCE_PRIVACY_BLOCKED',
  'INFERENCE_FAILED',
  'INFERENCE_CANCELLED',
  'EXTRACTION_CANCELLED',
  'UNKNOWN',
]);
export type ExtensionErrorCode = z.infer<typeof ExtensionErrorCodeSchema>;

export const ExtensionErrorSchema = z.strictObject({
  code: ExtensionErrorCodeSchema,
  message: z.string().min(1).max(500),
  details: z.string().max(500).nullable(),
});
export type ExtensionError = z.infer<typeof ExtensionErrorSchema>;

export const ExtensionSuccessResponseSchema = z.strictObject({
  ok: z.literal(true),
  requestId: z.string().nullable(),
  data: z.unknown(),
});
export const ExtensionErrorResponseSchema = z.strictObject({
  ok: z.literal(false),
  requestId: z.string().nullable(),
  error: ExtensionErrorSchema,
});
export const ExtensionResponseSchema = z.discriminatedUnion('ok', [
  ExtensionSuccessResponseSchema,
  ExtensionErrorResponseSchema,
]);
export type ExtensionSuccessResponse<T = unknown> = {
  ok: true;
  requestId: string | null;
  data: T;
};
export type ExtensionErrorResponse = z.infer<typeof ExtensionErrorResponseSchema>;
export type ExtensionResponse<T = unknown> = ExtensionSuccessResponse<T> | ExtensionErrorResponse;

/* ---- Typed payloads for successful responses ---- */

export const PongSchema = z.strictObject({
  product: z.literal('LEXION'),
  protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
  extensionVersion: z.string(),
  initializedAt: z.string(),
});
export type Pong = z.infer<typeof PongSchema>;

export const SettingsDataSchema = z.strictObject({ settings: ExtensionSettingsSchema });
export type SettingsData = z.infer<typeof SettingsDataSchema>;

export const HistoryListDataSchema = z.strictObject({
  entries: z.array(HistoryEntrySchema),
  total: z.number().int().min(0),
  historyEnabled: z.boolean(),
});
export type HistoryListData = z.infer<typeof HistoryListDataSchema>;

export const VocabularyListDataSchema = z.strictObject({
  items: z.array(VocabularyItemSchema),
});
export type VocabularyListData = z.infer<typeof VocabularyListDataSchema>;

export const VocabularyAddDataSchema = z.strictObject({
  item: VocabularyItemSchema,
  added: z.boolean(),
});
export type VocabularyAddData = z.infer<typeof VocabularyAddDataSchema>;

export const VocabularyLookupDataSchema = z.strictObject({
  lookup: VocabularyLookupSchema,
});
export type VocabularyLookupData = z.infer<typeof VocabularyLookupDataSchema>;

export const PageAnalysisDataSchema = z.strictObject({
  document: PageDocumentSchema,
  language: LanguageReportSchema.nullable(),
  historyEntryId: z.string().max(80).nullable(),
});
export type PageAnalysisData = z.infer<typeof PageAnalysisDataSchema>;

export const LanguageAnalysisDataSchema = z.strictObject({
  language: LanguageReportSchema,
  historyEntryId: z.string().max(80).nullable(),
});
export type LanguageAnalysisData = z.infer<typeof LanguageAnalysisDataSchema>;

export const DiagnosticsDataSchema = z.strictObject({
  extensionVersion: z.string(),
  protocolVersion: z.literal(MESSAGE_PROTOCOL_VERSION),
  userAgent: z.string().max(400),
  initializedAt: z.string(),
  storage: z.strictObject({
    schemaVersion: z.number().int(),
    recoveryCount: z.number().int().min(0),
    lastRecoveryAt: z.string().nullable(),
    historyCount: z.number().int().min(0),
    vocabularyCount: z.number().int().min(0),
  }),
  page: z.strictObject({
    lastOperation: z.string().max(80).nullable(),
    lastSuccessAt: z.string().nullable(),
    lastErrorAt: z.string().nullable(),
    lastErrorCode: z.string().max(80).nullable(),
  }),
  messageCount: z.number().int().min(0),
  browser: z.strictObject({
    sidePanelSupported: z.boolean(),
    scriptingSupported: z.boolean(),
  }),
});
export type DiagnosticsData = z.infer<typeof DiagnosticsDataSchema>;
