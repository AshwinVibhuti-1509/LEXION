import { z } from 'zod';
import {
  ExtensionSettingsPatchSchema,
  ExtensionSettingsSchema,
  HistoryEntrySchema,
  STORE_SCHEMA_VERSION,
  ThemePreferenceSchema,
  VocabularyItemSchema,
  createDefaultSettings,
  type ExtensionSettings,
  type ExtensionSettingsPatch,
  type HistoryEntry,
} from '@lexion/contracts';

export const PersistedStateSchema = z.strictObject({
  schemaVersion: z.literal(STORE_SCHEMA_VERSION),
  settings: ExtensionSettingsSchema,
  history: z.array(HistoryEntrySchema).max(100),
  vocabulary: z.array(VocabularyItemSchema).max(500),
  meta: z.strictObject({
    createdAt: z.string().min(10).max(40),
    updatedAt: z.string().min(10).max(40),
    lastRecoveryAt: z.string().min(10).max(40).nullable(),
    recoveryCount: z.number().int().min(0),
  }),
});
export type PersistedState = z.infer<typeof PersistedStateSchema>;

export const RecoveryRecordSchema = z.strictObject({
  recoveredAt: z.string().min(10).max(40),
  reason: z.string().min(1).max(300),
  seenSchemaVersion: z.union([z.number(), z.string(), z.null()]),
  recoveryCount: z.number().int().min(1),
});
export type RecoveryRecord = z.infer<typeof RecoveryRecordSchema>;

/** Legacy v0 state used to prove forward migration. */
export const LegacyStateV0Schema = z.strictObject({
  schemaVersion: z.literal(0),
  settings: z
    .strictObject({
      theme: ThemePreferenceSchema.optional(),
      historyEnabled: z.boolean().optional(),
      maxHistoryEntries: z.number().int().min(1).max(100).optional(),
    })
    .optional(),
  history: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(80),
        title: z.string().max(240),
        url: z.string().max(2048),
        analyzedAt: z.string().min(10).max(40),
        characterCount: z.number().int().min(0),
        wordCount: z.number().int().min(0),
        findingCount: z.number().int().min(0),
      }),
    )
    .max(100)
    .optional(),
  vocabulary: z.array(VocabularyItemSchema).max(500).optional(),
});
export type LegacyStateV0 = z.infer<typeof LegacyStateV0Schema>;

export function createDefaultState(now: Date): PersistedState {
  const iso = now.toISOString();
  return {
    schemaVersion: STORE_SCHEMA_VERSION,
    settings: createDefaultSettings(),
    history: [],
    vocabulary: [],
    meta: {
      createdAt: iso,
      updatedAt: iso,
      lastRecoveryAt: null,
      recoveryCount: 0,
    },
  };
}

export type MigrationResult =
  | { status: 'default'; state: PersistedState }
  | { status: 'migrated'; state: PersistedState; fromVersion: number }
  | { status: 'valid'; state: PersistedState }
  | { status: 'corrupt'; reason: string; seenSchemaVersion: number | string | null }
  | { status: 'future'; seenVersion: number };

function migrateV0ToV1(raw: unknown, now: Date): PersistedState {
  const legacy = LegacyStateV0Schema.parse(raw);
  const base = createDefaultState(now);
  const settings: ExtensionSettings = {
    ...base.settings,
    ...(legacy.settings?.theme ? { theme: legacy.settings.theme } : {}),
    ...(legacy.settings?.historyEnabled !== undefined
      ? { historyEnabled: legacy.settings.historyEnabled }
      : {}),
    ...(legacy.settings?.maxHistoryEntries !== undefined
      ? { maxHistoryEntries: legacy.settings.maxHistoryEntries }
      : {}),
  };
  const history: HistoryEntry[] = (legacy.history ?? [])
    .slice(0, settings.maxHistoryEntries)
    .map((entry) => ({
      id: entry.id,
      title: entry.title.slice(0, 240),
      url: entry.url.slice(0, 2048),
      source: 'page',
      analyzedAt: entry.analyzedAt,
      characterCount: entry.characterCount,
      wordCount: entry.wordCount,
      findingCount: entry.findingCount,
      languageCode: 'unknown',
      topFindings: [],
    }));
  return {
    ...base,
    settings,
    history: settings.historyEnabled ? history : [],
    vocabulary: legacy.vocabulary ?? [],
  };
}

/**
 * Pure migration/validation entry point. `null` means "no saved state".
 * Unknown or corrupt payloads are reported, never silently trusted.
 */
export function interpretStoredState(raw: unknown, now: Date): MigrationResult {
  if (raw === null || raw === undefined) {
    return { status: 'default', state: createDefaultState(now) };
  }
  let seenVersion: number | string | null = null;
  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    const value = (raw as { schemaVersion?: unknown }).schemaVersion;
    if (typeof value === 'number' || typeof value === 'string') seenVersion = value;
  } else {
    seenVersion = typeof raw;
  }
  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    const version = (raw as { schemaVersion?: unknown }).schemaVersion;
    if (typeof version === 'number' && Number.isInteger(version)) {
      if (version > STORE_SCHEMA_VERSION) {
        return { status: 'future', seenVersion: version };
      }
      if (version === 0) {
        try {
          return { status: 'migrated', state: migrateV0ToV1(raw, now), fromVersion: 0 };
        } catch (error) {
          return {
            status: 'corrupt',
            reason: `Legacy migration failed: ${describeError(error)}`,
            seenSchemaVersion: 0,
          };
        }
      }
      if (version !== STORE_SCHEMA_VERSION) {
        return {
          status: 'corrupt',
          reason: `No migration path from schema version ${version}.`,
          seenSchemaVersion: version,
        };
      }
    }
  }
  const parsed = PersistedStateSchema.safeParse(raw);
  if (parsed.success) {
    return { status: 'valid', state: normalizeState(parsed.data) };
  }
  const firstIssue = parsed.error.issues[0];
  const reason = firstIssue
    ? `Schema validation failed at ${firstIssue.path.join('.') || '(root)'}: ${firstIssue.message}`
    : 'Schema validation failed.';
  return { status: 'corrupt', reason: reason.slice(0, 300), seenSchemaVersion: seenVersion };
}

function normalizeState(state: PersistedState): PersistedState {
  const max = state.settings.maxHistoryEntries;
  return {
    ...state,
    history: state.history.slice(0, max),
  };
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  return String(error).slice(0, 300);
}

export const StoragePatchSchema = ExtensionSettingsPatchSchema;
export type StoragePatch = ExtensionSettingsPatch;
