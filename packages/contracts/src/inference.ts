import { z } from 'zod';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  MAX_INFERENCE_TIMEOUT_MS,
  MIN_INFERENCE_TIMEOUT_MS,
} from './constants';

export const InferenceTaskSchema = z.enum([
  'grammar-explanation',
  'sentence-improvement',
  'vocabulary-context',
  'reading-comprehension',
  'extractive-summary-enrichment',
  'concept-clarification',
  'practice-hint',
  'user-question',
]);
export type InferenceTask = z.infer<typeof InferenceTaskSchema>;

export const InferenceModeSchema = z.enum(['off', 'deterministic-local', 'ollama-loopback']);
export type InferenceMode = z.infer<typeof InferenceModeSchema>;

export const InferenceProviderIdSchema = z.enum(['deterministic-local', 'ollama-loopback']);
export type InferenceProviderId = z.infer<typeof InferenceProviderIdSchema>;

/** True only for credential-free HTTP(S) origin URLs on a loopback host. */
export function isLoopbackEndpointUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') return false;
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return false;
  return true;
}

export const LoopbackEndpointSchema = z
  .string()
  .trim()
  .min(7)
  .max(200)
  .refine(isLoopbackEndpointUrl, {
    message: 'Enter an http:// loopback endpoint origin such as http://127.0.0.1:11434.',
  });
export type LoopbackEndpoint = z.infer<typeof LoopbackEndpointSchema>;

export const OllamaModelNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/, 'Use an installed Ollama model name.');
export type OllamaModelName = z.infer<typeof OllamaModelNameSchema>;

export const InferenceTimeoutMsSchema = z
  .number()
  .int()
  .min(MIN_INFERENCE_TIMEOUT_MS)
  .max(MAX_INFERENCE_TIMEOUT_MS);

export const DEFAULT_INFERENCE_SETTINGS = {
  ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT,
  ollamaModel: DEFAULT_OLLAMA_MODEL,
  inferenceTimeoutMs: 30_000,
} as const;

export const InferenceConfidenceSchema = z.enum(['low', 'medium', 'high']);

/** Strict structured output requested from any inference provider. */
export const InferenceContentSchema = z.strictObject({
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(2_000),
  suggestions: z.array(z.string().min(1).max(400)).max(6),
  explanation: z.string().min(1).max(3_000),
  confidence: InferenceConfidenceSchema,
  limitations: z.array(z.string().min(1).max(300)).max(6),
});
export type InferenceContent = z.infer<typeof InferenceContentSchema>;

export const InferenceResultSchema = z.strictObject({
  task: InferenceTaskSchema,
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(2_000),
  suggestions: z.array(z.string().min(1).max(400)).max(6),
  explanation: z.string().min(1).max(3_000),
  confidence: InferenceConfidenceSchema,
  limitations: z.array(z.string().min(1).max(300)).max(6),
  source: InferenceProviderIdSchema,
  validated: z.literal(true),
});
export type InferenceResult = z.infer<typeof InferenceResultSchema>;

export const InferenceRunPayloadSchema = z.strictObject({
  task: InferenceTaskSchema,
  inputText: z.string().min(1).max(12_000),
  context: z.string().max(6_000).optional(),
  question: z.string().max(2_000).optional(),
  /** Optional client-generated id used by a later cancel request. */
  runId: z
    .string()
    .min(8)
    .max(128)
    .regex(/^[a-zA-Z0-9._:-]+$/)
    .optional(),
  /** Explicit user action marker; requests without it are rejected by schema. */
  userInitiated: z.literal(true),
});
export type InferenceRunPayload = z.infer<typeof InferenceRunPayloadSchema>;

export const InferencePrivacySummarySchema = z.strictObject({
  filtered: z.literal(true),
  totalRedactions: z.number().int().min(0),
  redactedCategories: z.array(z.string().min(1).max(40)).max(12),
  truncated: z.boolean(),
  inputCharacters: z.number().int().min(0),
  boundedCharacters: z.number().int().min(0),
  external: z.boolean(),
});
export type InferencePrivacySummary = z.infer<typeof InferencePrivacySummarySchema>;

export const InferenceRunDataSchema = z.strictObject({
  result: InferenceResultSchema,
  provider: InferenceProviderIdSchema,
  model: z.string().max(120).nullable(),
  external: z.boolean(),
  durationMs: z.number().int().min(0).max(120_000),
  privacy: InferencePrivacySummarySchema,
});
export type InferenceRunData = z.infer<typeof InferenceRunDataSchema>;

export const InferenceStatusDataSchema = z.strictObject({
  mode: InferenceModeSchema,
  localDeterministicAvailable: z.literal(true),
  loopbackOnly: z.literal(true),
  cloudFallback: z.literal(false),
  ollama: z.strictObject({
    endpoint: z.string().max(200),
    configured: z.boolean(),
    available: z.boolean(),
    detail: z.string().max(300).nullable(),
    models: z.array(OllamaModelNameSchema).max(100),
    selectedModel: z.string().max(120).nullable(),
    timeoutMs: z.number().int().min(1).max(120_000),
  }),
  disclosure: z.string().max(500),
});
export type InferenceStatusData = z.infer<typeof InferenceStatusDataSchema>;

export const InferenceModelsDataSchema = z.strictObject({
  endpoint: z.string().max(200),
  available: z.boolean(),
  models: z.array(OllamaModelNameSchema).max(100),
  selectedModel: z.string().max(120).nullable(),
  modelInstalled: z.boolean(),
  detail: z.string().max(300).nullable(),
});
export type InferenceModelsData = z.infer<typeof InferenceModelsDataSchema>;
