import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '@lexion/contracts';
import {
  MemoryBackend,
  RECOVERY_KEY,
  STORAGE_KEY,
  StorageError,
  StorageService,
  type KeyValueBackend,
} from '@lexion/storage';

const fixedNow = () => new Date('2026-01-15T10:00:00.000Z');

function makeHistoryEntry(index: number): HistoryEntry {
  return {
    id: `h-${index}`,
    title: `Analysis ${index}`,
    url: 'https://example.test/article',
    source: 'page',
    analyzedAt: '2026-01-15T10:00:00.000Z',
    characterCount: 1200,
    wordCount: 200,
    findingCount: 2,
    languageCode: 'en',
    topFindings: [{ title: 'Repeated word', category: 'grammar', confidence: 'high' }],
  };
}

describe('StorageService', () => {
  it('initialises a clean, versioned state on first run', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow, idFactory: () => 'fixed' });
    const result = await service.init();
    expect(result.recovered).toBe(false);
    expect(result.migratedFrom).toBeNull();
    expect(result.readOnly).toBe(false);
    expect(service.getSnapshot().schemaVersion).toBe(1);
    expect(service.getSnapshot().settings.theme).toBe('system');
    expect(backend.snapshot()[STORAGE_KEY]).toMatchObject({ schemaVersion: 1 });
  });

  it('migrates legacy v0 state to schema v1', async () => {
    const backend = new MemoryBackend({
      [STORAGE_KEY]: {
        schemaVersion: 0,
        settings: { theme: 'dark', maxHistoryEntries: 10 },
        history: [
          {
            id: 'legacy-1',
            title: 'Legacy entry',
            url: 'https://example.test/old',
            analyzedAt: '2025-12-01T09:00:00.000Z',
            characterCount: 500,
            wordCount: 80,
            findingCount: 1,
          },
        ],
      },
    });
    const service = new StorageService(backend, { now: fixedNow });
    const result = await service.init();
    expect(result.migratedFrom).toBe(0);
    expect(result.recovered).toBe(false);
    const snapshot = service.getSnapshot();
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.settings.theme).toBe('dark');
    expect(snapshot.history).toHaveLength(1);
    expect(snapshot.history[0]).toMatchObject({
      id: 'legacy-1',
      source: 'page',
      languageCode: 'unknown',
    });
  });

  it('defaults the new Ollama/inference settings when loading pre-Mandate-III v1 state', async () => {
    const backend = new MemoryBackend({
      [STORAGE_KEY]: {
        schemaVersion: 1,
        settings: {
          schemaVersion: 1,
          theme: 'light',
          historyEnabled: true,
          maxHistoryEntries: 20,
          processingCharLimit: 50_000,
          inferenceMode: 'deterministic-local',
          speechRecognitionEnabled: false,
        },
        history: [],
        vocabulary: [],
        meta: {
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          lastRecoveryAt: null,
          recoveryCount: 0,
        },
      },
    });
    const service = new StorageService(backend, { now: fixedNow });
    const result = await service.init();
    expect(result.recovered).toBe(false);
    expect(service.getSnapshot().settings).toMatchObject({
      theme: 'light',
      ollamaEndpoint: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen3.5:9b',
      inferenceTimeoutMs: 30_000,
    });

    await expect(
      service.updateSettings({ ollamaEndpoint: 'https://api.example.com' }),
    ).rejects.toMatchObject({ code: 'INVALID_PATCH' });
    await expect(
      service.updateSettings({ ollamaModel: 'not a model name!' }),
    ).rejects.toMatchObject({ code: 'INVALID_PATCH' });
    await expect(service.updateSettings({ inferenceTimeoutMs: 500 })).rejects.toMatchObject({
      code: 'INVALID_PATCH',
    });
    const updated = await service.updateSettings({
      ollamaEndpoint: 'http://localhost:11500',
      ollamaModel: 'llama3:8b',
      inferenceTimeoutMs: 60_000,
    });
    expect(updated).toMatchObject({
      ollamaEndpoint: 'http://localhost:11500',
      ollamaModel: 'llama3:8b',
      inferenceTimeoutMs: 60_000,
    });
    expect(service.getSnapshot().settings).toMatchObject({
      ollamaEndpoint: 'http://localhost:11500',
      ollamaModel: 'llama3:8b',
      inferenceTimeoutMs: 60_000,
    });
    const persisted = backend.snapshot()[STORAGE_KEY] as {
      settings: { ollamaEndpoint: string; inferenceTimeoutMs: number };
    };
    expect(persisted.settings.ollamaEndpoint).toBe('http://localhost:11500');
    expect(persisted.settings.inferenceTimeoutMs).toBe(60_000);
  });

  it('recovers from corrupt state without throwing and records the recovery', async () => {
    const backend = new MemoryBackend({ [STORAGE_KEY]: { schemaVersion: 1, settings: 'nope' } });
    const service = new StorageService(backend, { now: fixedNow });
    const result = await service.init();
    expect(result.recovered).toBe(true);
    expect(result.recoveryReason).toMatch(/schema|validation|corrupt/i);
    const snapshot = service.getSnapshot();
    expect(snapshot.meta.recoveryCount).toBe(1);
    expect(snapshot.meta.lastRecoveryAt).toBe('2026-01-15T10:00:00.000Z');
    expect(snapshot.settings.theme).toBe('system');
    const recovery = await service.getRecoveryInfo();
    expect(recovery?.recoveryCount).toBe(1);
    expect(backend.snapshot()[RECOVERY_KEY]).toBeDefined();
  });

  it('treats non-object raw storage as corrupt', async () => {
    const backend = new MemoryBackend({ [STORAGE_KEY]: 'just a string' });
    const service = new StorageService(backend, { now: fixedNow });
    const result = await service.init();
    expect(result.recovered).toBe(true);
    expect(result.readOnly).toBe(false);
  });

  it('opens newer schema versions read-only and refuses writes', async () => {
    const backend = new MemoryBackend({
      [STORAGE_KEY]: {
        schemaVersion: 99,
        settings: {},
        history: [],
        vocabulary: [],
        meta: {
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          lastRecoveryAt: null,
          recoveryCount: 0,
        },
      },
    });
    const service = new StorageService(backend, { now: fixedNow });
    const result = await service.init();
    expect(result.readOnly).toBe(true);
    expect(service.isReadOnly()).toBe(true);
    await expect(service.updateSettings({ theme: 'dark' })).rejects.toMatchObject({
      code: 'STORAGE_READ_ONLY_FUTURE_VERSION',
    });
    // The stored payload must be left untouched.
    expect((backend.snapshot()[STORAGE_KEY] as { schemaVersion: number }).schemaVersion).toBe(99);
  });

  it('serialises concurrent writes and keeps the newest state', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    await Promise.all([
      service.updateSettings({ theme: 'dark' }),
      service.updateSettings({ historyEnabled: true }),
      service.updateSettings({ maxHistoryEntries: 40 }),
    ]);
    const settings = service.getSnapshot().settings;
    expect(settings.theme).toBe('dark');
    expect(settings.maxHistoryEntries).toBe(40);
    const stored = backend.snapshot()[STORAGE_KEY] as {
      settings: { theme: string; maxHistoryEntries: number };
    };
    expect(stored.settings.theme).toBe('dark');
    expect(stored.settings.maxHistoryEntries).toBe(40);
  });

  it('rejects invalid settings patches without mutating state', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    await expect(service.updateSettings({ processingCharLimit: 10 })).rejects.toBeInstanceOf(
      StorageError,
    );
    await expect(
      service.updateSettings({ historyEnabled: false, maxHistoryEntries: 5 }),
    ).rejects.toMatchObject({
      code: 'INVALID_PATCH',
    });
    expect(service.getSnapshot().settings.processingCharLimit).toBe(50_000);
  });

  it('caps history at the configured size and drops the oldest entries', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    await service.updateSettings({ maxHistoryEntries: 3 });
    for (let index = 0; index < 6; index += 1) {
      const { stored } = await service.addHistory(makeHistoryEntry(index));
      expect(stored).toBe(true);
    }
    const history = service.listHistory();
    expect(history).toHaveLength(3);
    expect(history.map((entry) => entry.id)).toEqual(['h-5', 'h-4', 'h-3']);
  });

  it('does not record history while history is disabled', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    await service.updateSettings({ historyEnabled: false });
    const { stored } = await service.addHistory(makeHistoryEntry(1));
    expect(stored).toBe(false);
    expect(service.listHistory()).toHaveLength(0);
  });

  it('deduplicates vocabulary case-insensitively and enforces the 500-entry ceiling', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    const first = await service.addVocabulary({ word: 'Resilient', note: 'adjective' });
    expect(first.added).toBe(true);
    const second = await service.addVocabulary({ word: '  resilient ' });
    expect(second.added).toBe(false);
    expect(service.listVocabulary()).toHaveLength(1);

    for (let index = 1; index < 500; index += 1) {
      const suffix = `${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`;
      await service.addVocabulary({ word: `w${suffix}` });
    }
    expect(service.listVocabulary()).toHaveLength(500);
    await expect(service.addVocabulary({ word: 'overflow' })).rejects.toMatchObject({
      code: 'VOCABULARY_LIMIT_REACHED',
    });
  });

  it('resets all data back to defaults', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    await service.updateSettings({ theme: 'dark' });
    await service.addVocabulary({ word: 'lucid' });
    await service.addHistory(makeHistoryEntry(1));
    await service.resetAll();
    const snapshot = service.getSnapshot();
    expect(snapshot.settings.theme).toBe('system');
    expect(snapshot.vocabulary).toHaveLength(0);
    expect(snapshot.history).toHaveLength(0);
  });

  it('rolls back in-memory state when a backend write fails', async () => {
    const backend = new MemoryBackend();
    const service = new StorageService(backend, { now: fixedNow });
    await service.init();
    const failing: KeyValueBackend = {
      get: (key) => backend.get(key),
      remove: (key) => backend.remove(key),
      set: async () => {
        throw new Error('disk full');
      },
    };
    // The service keeps its own backend reference; simulate by replacing set on the instance.
    (backend as unknown as { set: KeyValueBackend['set'] }).set = failing.set;
    await expect(service.updateSettings({ theme: 'dark' })).rejects.toMatchObject({
      code: 'STORAGE_WRITE_FAILED',
    });
    expect(service.getSnapshot().settings.theme).toBe('system');
  });
});
