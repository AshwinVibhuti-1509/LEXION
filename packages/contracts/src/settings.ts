import { z } from 'zod';
import { LIMITS, STORE_SCHEMA_VERSION } from './constants';
import {
  DEFAULT_INFERENCE_SETTINGS,
  InferenceModeSchema,
  InferenceTimeoutMsSchema,
  LoopbackEndpointSchema,
  OllamaModelNameSchema,
} from './inference';

export const ThemePreferenceSchema = z.enum(['system', 'dark', 'light']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const ExtensionSettingsSchema = z.strictObject({
  schemaVersion: z.literal(STORE_SCHEMA_VERSION),
  theme: ThemePreferenceSchema,
  historyEnabled: z.boolean(),
  maxHistoryEntries: z.number().int().min(1).max(LIMITS.maxHistoryEntries),
  processingCharLimit: z
    .number()
    .int()
    .min(LIMITS.minProcessingChars)
    .max(LIMITS.maxProcessingChars),
  /** Optional local intelligence mode. Never permits cloud providers. */
  inferenceMode: InferenceModeSchema.default('deterministic-local'),
  /** Loopback-only Ollama origin and installed model selection. Defaults send nothing. */
  ollamaEndpoint: LoopbackEndpointSchema.default(DEFAULT_INFERENCE_SETTINGS.ollamaEndpoint),
  ollamaModel: OllamaModelNameSchema.default(DEFAULT_INFERENCE_SETTINGS.ollamaModel),
  inferenceTimeoutMs: InferenceTimeoutMsSchema.default(
    DEFAULT_INFERENCE_SETTINGS.inferenceTimeoutMs,
  ),
  /** Speech recognition is disabled by default and may use browser/cloud services if enabled. */
  speechRecognitionEnabled: z.boolean().default(false),
});
export type ExtensionSettings = z.infer<typeof ExtensionSettingsSchema>;

/** Partial settings update. Unknown keys and empty patches are rejected. */
export const ExtensionSettingsPatchSchema = z
  .strictObject({
    theme: ThemePreferenceSchema.optional(),
    historyEnabled: z.boolean().optional(),
    maxHistoryEntries: z.number().int().min(1).max(LIMITS.maxHistoryEntries).optional(),
    processingCharLimit: z
      .number()
      .int()
      .min(LIMITS.minProcessingChars)
      .max(LIMITS.maxProcessingChars)
      .optional(),
    inferenceMode: InferenceModeSchema.optional(),
    ollamaEndpoint: LoopbackEndpointSchema.optional(),
    ollamaModel: OllamaModelNameSchema.optional(),
    inferenceTimeoutMs: InferenceTimeoutMsSchema.optional(),
    speechRecognitionEnabled: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'Settings patch must contain at least one field.',
  })
  .refine((patch) => !(patch.historyEnabled === false && patch.maxHistoryEntries !== undefined), {
    message: 'Cannot change maxHistoryEntries while disabling history in the same patch.',
  });
export type ExtensionSettingsPatch = z.infer<typeof ExtensionSettingsPatchSchema>;

export function createDefaultSettings(): ExtensionSettings {
  return {
    schemaVersion: STORE_SCHEMA_VERSION,
    theme: 'system',
    historyEnabled: true,
    maxHistoryEntries: LIMITS.defaultHistoryEntries,
    processingCharLimit: LIMITS.defaultProcessingChars,
    inferenceMode: 'deterministic-local',
    ollamaEndpoint: DEFAULT_INFERENCE_SETTINGS.ollamaEndpoint,
    ollamaModel: DEFAULT_INFERENCE_SETTINGS.ollamaModel,
    inferenceTimeoutMs: DEFAULT_INFERENCE_SETTINGS.inferenceTimeoutMs,
    speechRecognitionEnabled: false,
  };
}
