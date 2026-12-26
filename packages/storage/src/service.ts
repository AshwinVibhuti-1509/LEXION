import {
  ExtensionSettingsPatchSchema,
  HistoryEntrySchema,
  VocabularyItemSchema,
  type ExtensionSettings,
  type ExtensionSettingsPatch,
  type HistoryEntry,
  type VocabularyItem,
} from '@lexion/contracts';
import type { KeyValueBackend } from './backend';
import {
  PersistedStateSchema,
  RecoveryRecordSchema,
  createDefaultState,
  describeError,
  interpretStoredState,
  type PersistedState,
  type RecoveryRecord,
} from './schema';

export const STORAGE_KEY = 'lexion.state';
export const RECOVERY_KEY = 'lexion.state.recovery';
export const MAX_VOCABULARY_ITEMS = 500;

export type StorageErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_PATCH'
  | 'STORAGE_WRITE_FAILED'
  | 'STORAGE_READ_ONLY_FUTURE_VERSION'
  | 'VOCABULARY_LIMIT_REACHED'
  | 'NOT_FOUND';

export class StorageError extends Error {
  constructor(
    public readonly code: StorageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

export interface StorageServiceOptions {
  key?: string;
  recoveryKey?: string;
  now?: () => Date;
  idFactory?: () => string;
}

export interface StorageInitResult {
  state: PersistedState;
  recovered: boolean;
  migratedFrom: number | null;
  readOnly: boolean;
  recoveryReason: string | null;
}

export function normalizeVocabularyWord(word: string): string {
  return word.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Single-writer, schema-validated storage coordinator.
 * Writes are serialized; a failed write restores the last known-good in-memory state.
 */
export class StorageService {
  private readonly key: string;
  private readonly recoveryKey: string;
  private readonly now: () => Date;
  private readonly idFactory: () => string;
  private state: PersistedState | null = null;
  private initialized = false;
  private readOnlyReason: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly backend: KeyValueBackend,
    options: StorageServiceOptions = {},
  ) {
    this.key = options.key ?? STORAGE_KEY;
    this.recoveryKey = options.recoveryKey ?? RECOVERY_KEY;
    this.now = options.now ?? (() => new Date());
    this.idFactory =
      options.idFactory ??
      (() =>
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private requireState(): PersistedState {
    if (!this.initialized || !this.state) {
      throw new StorageError('NOT_FOUND', 'Storage has not been initialized.');
    }
    return this.state;
  }

  private async persist(next: PersistedState): Promise<void> {
    try {
      PersistedStateSchema.parse(next);
      await this.backend.set(this.key, next);
    } catch (error) {
      throw new StorageError(
        'STORAGE_WRITE_FAILED',
        `Could not save local data: ${describeError(error)}`,
      );
    }
  }

  async init(): Promise<StorageInitResult> {
    return this.exclusive(async () => {
      if (this.initialized && this.state) {
        return {
          state: structuredClone(this.state),
          recovered: false,
          migratedFrom: null,
          readOnly: this.readOnlyReason !== null,
          recoveryReason: this.readOnlyReason,
        };
      }
      const now = this.now();
      let raw: unknown;
      try {
        raw = await this.backend.get(this.key);
      } catch (error) {
        // Unreadable storage is treated like corruption: recover to defaults in memory.
        raw = { __readError: describeError(error) };
      }
      const interpreted = interpretStoredState(raw, now);

      if (interpreted.status === 'future') {
        this.state = createDefaultState(now);
        this.readOnlyReason = `Stored data uses newer schema version ${interpreted.seenVersion}; it was left untouched.`;
        this.initialized = true;
        return {
          state: structuredClone(this.state),
          recovered: false,
          migratedFrom: null,
          readOnly: true,
          recoveryReason: this.readOnlyReason,
        };
      }

      const iso = now.toISOString();

      if (interpreted.status === 'valid') {
        this.state = interpreted.state;
        this.initialized = true;
        return {
          state: structuredClone(this.state),
          recovered: false,
          migratedFrom: null,
          readOnly: false,
          recoveryReason: null,
        };
      }

      if (interpreted.status === 'migrated') {
        await this.persist(interpreted.state);
        this.state = interpreted.state;
        this.initialized = true;
        return {
          state: structuredClone(this.state),
          recovered: false,
          migratedFrom: interpreted.fromVersion,
          readOnly: false,
          recoveryReason: null,
        };
      }

      if (interpreted.status === 'default') {
        await this.persist(interpreted.state);
        this.state = interpreted.state;
        this.initialized = true;
        return {
          state: structuredClone(this.state),
          recovered: false,
          migratedFrom: null,
          readOnly: false,
          recoveryReason: null,
        };
      }

      // Corrupt state: increment recovery count, quarantine a bounded diagnostic record, reset.
      let previousCount = 0;
      try {
        const existing = await this.backend.get(this.recoveryKey);
        const parsed = RecoveryRecordSchema.safeParse(existing);
        if (parsed.success) previousCount = parsed.data.recoveryCount;
      } catch {
        previousCount = 0;
      }
      const recoveryCount = previousCount + 1;
      const record: RecoveryRecord = {
        recoveredAt: iso,
        reason: interpreted.reason,
        seenSchemaVersion: interpreted.seenSchemaVersion,
        recoveryCount,
      };
      const recoveredState: PersistedState = {
        ...createDefaultState(now),
        meta: {
          createdAt: iso,
          updatedAt: iso,
          lastRecoveryAt: iso,
          recoveryCount,
        },
      };
      try {
        await this.backend.set(this.recoveryKey, record);
        await this.persist(recoveredState);
      } catch (error) {
        if (error instanceof StorageError) throw error;
        throw new StorageError('STORAGE_WRITE_FAILED', describeError(error));
      }
      this.state = recoveredState;
      this.initialized = true;
      return {
        state: structuredClone(this.state),
        recovered: true,
        migratedFrom: null,
        readOnly: false,
        recoveryReason: interpreted.reason,
      };
    });
  }

  getSnapshot(): PersistedState {
    return structuredClone(this.requireState());
  }

  isReadOnly(): boolean {
    return this.readOnlyReason !== null;
  }

  async updateSettings(patch: ExtensionSettingsPatch): Promise<ExtensionSettings> {
    const parsedPatch = ExtensionSettingsPatchSchema.safeParse(patch);
    if (!parsedPatch.success) {
      throw new StorageError('INVALID_PATCH', 'The settings update was not valid.');
    }
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      const next = structuredClone(current);
      const cleanPatch = parsedPatch.data;
      if (cleanPatch.theme !== undefined) next.settings.theme = cleanPatch.theme;
      if (cleanPatch.historyEnabled !== undefined) {
        next.settings.historyEnabled = cleanPatch.historyEnabled;
        if (!cleanPatch.historyEnabled) next.history = [];
      }
      if (cleanPatch.maxHistoryEntries !== undefined) {
        next.settings.maxHistoryEntries = cleanPatch.maxHistoryEntries;
      }
      if (cleanPatch.processingCharLimit !== undefined) {
        next.settings.processingCharLimit = cleanPatch.processingCharLimit;
      }
      if (cleanPatch.inferenceMode !== undefined) {
        next.settings.inferenceMode = cleanPatch.inferenceMode;
      }
      if (cleanPatch.ollamaEndpoint !== undefined) {
        next.settings.ollamaEndpoint = cleanPatch.ollamaEndpoint;
      }
      if (cleanPatch.ollamaModel !== undefined) {
        next.settings.ollamaModel = cleanPatch.ollamaModel;
      }
      if (cleanPatch.inferenceTimeoutMs !== undefined) {
        next.settings.inferenceTimeoutMs = cleanPatch.inferenceTimeoutMs;
      }
      if (cleanPatch.speechRecognitionEnabled !== undefined) {
        next.settings.speechRecognitionEnabled = cleanPatch.speechRecognitionEnabled;
      }
      next.history = next.history.slice(0, next.settings.maxHistoryEntries);
      next.meta.updatedAt = this.now().toISOString();
      await this.persist(next);
      this.state = next;
      return structuredClone(next.settings);
    });
  }

  listHistory(limit?: number): HistoryEntry[] {
    const current = this.requireState();
    const sorted = [...current.history].sort((a, b) =>
      a.analyzedAt < b.analyzedAt ? 1 : a.analyzedAt > b.analyzedAt ? -1 : 0,
    );
    const clamped =
      limit === undefined ? sorted.length : Math.max(0, Math.min(limit, sorted.length));
    return structuredClone(sorted.slice(0, clamped));
  }

  async addHistory(entry: HistoryEntry): Promise<{ stored: boolean }> {
    const parsed = HistoryEntrySchema.safeParse(entry);
    if (!parsed.success) {
      throw new StorageError('INVALID_INPUT', 'History entry failed validation.');
    }
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      if (!current.settings.historyEnabled) return { stored: false };
      const next = structuredClone(current);
      next.history = [
        parsed.data,
        ...next.history.filter((item) => item.id !== parsed.data.id),
      ].slice(0, next.settings.maxHistoryEntries);
      next.meta.updatedAt = this.now().toISOString();
      await this.persist(next);
      this.state = next;
      return { stored: true };
    });
  }

  async deleteHistory(id: string): Promise<boolean> {
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      const next = structuredClone(current);
      const before = next.history.length;
      next.history = next.history.filter((entry) => entry.id !== id);
      if (next.history.length === before) return false;
      next.meta.updatedAt = this.now().toISOString();
      await this.persist(next);
      this.state = next;
      return true;
    });
  }

  async clearHistory(): Promise<number> {
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      const removed = current.history.length;
      const next = structuredClone(current);
      next.history = [];
      next.meta.updatedAt = this.now().toISOString();
      await this.persist(next);
      this.state = next;
      return removed;
    });
  }

  listVocabulary(): VocabularyItem[] {
    return structuredClone(this.requireState().vocabulary);
  }

  async addVocabulary(input: {
    word: string;
    note?: string | null;
  }): Promise<{ item: VocabularyItem; added: boolean }> {
    const word = normalizeVocabularyWord(input.word);
    const note =
      input.note === undefined
        ? null
        : input.note === null
          ? null
          : input.note.trim().slice(0, 300) || null;
    if (!/^[a-z][a-z' -]*$/.test(word) || word.length > 64) {
      throw new StorageError('INVALID_INPUT', 'Enter a single English word or short term.');
    }
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      const existing = current.vocabulary.find(
        (item) => normalizeVocabularyWord(item.word) === word,
      );
      const iso = this.now().toISOString();
      if (existing) {
        if (input.note !== undefined && existing.note !== note) {
          const next = structuredClone(current);
          const target = next.vocabulary.find((item) => item.id === existing.id);
          if (target) target.note = note;
          next.meta.updatedAt = iso;
          await this.persist(next);
          this.state = next;
          return { item: { ...existing, note }, added: false };
        }
        return { item: structuredClone(existing), added: false };
      }
      if (current.vocabulary.length >= MAX_VOCABULARY_ITEMS) {
        throw new StorageError(
          'VOCABULARY_LIMIT_REACHED',
          'The vocabulary list is full. Remove a word before adding another.',
        );
      }
      const item: VocabularyItem = {
        id: this.idFactory(),
        word,
        note,
        addedAt: iso,
      };
      VocabularyItemSchema.parse(item);
      const next = structuredClone(current);
      next.vocabulary = [item, ...next.vocabulary];
      next.meta.updatedAt = iso;
      await this.persist(next);
      this.state = next;
      return { item: structuredClone(item), added: true };
    });
  }

  async removeVocabulary(id: string): Promise<boolean> {
    return this.exclusive(async () => {
      const current = this.requireState();
      this.assertWritable();
      const next = structuredClone(current);
      const before = next.vocabulary.length;
      next.vocabulary = next.vocabulary.filter((item) => item.id !== id);
      if (next.vocabulary.length === before) return false;
      next.meta.updatedAt = this.now().toISOString();
      await this.persist(next);
      this.state = next;
      return true;
    });
  }

  async resetAll(): Promise<PersistedState> {
    return this.exclusive(async () => {
      this.requireState();
      this.assertWritable();
      const next = createDefaultState(this.now());
      await this.persist(next);
      try {
        await this.backend.remove(this.recoveryKey);
      } catch {
        // Recovery metadata is diagnostic only; state reset is already saved.
      }
      this.state = next;
      return structuredClone(next);
    });
  }

  async getRecoveryInfo(): Promise<RecoveryRecord | null> {
    try {
      const raw = await this.backend.get(this.recoveryKey);
      const parsed = RecoveryRecordSchema.safeParse(raw);
      return parsed.success ? structuredClone(parsed.data) : null;
    } catch {
      return null;
    }
  }

  private assertWritable(): void {
    if (this.readOnlyReason) {
      throw new StorageError('STORAGE_READ_ONLY_FUTURE_VERSION', this.readOnlyReason);
    }
  }
}
