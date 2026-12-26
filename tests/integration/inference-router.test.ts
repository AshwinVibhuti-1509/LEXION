import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  InferenceModelsDataSchema,
  InferenceRunDataSchema,
  InferenceStatusDataSchema,
  MESSAGE_PROTOCOL_VERSION,
  REQUEST_TYPES,
} from '@lexion/contracts';
import { InferenceProviderError, type OllamaDiscoveryResult } from '@lexion/inference-engine';
import { MemoryBackend, StorageService } from '@lexion/storage';
import {
  createExtensionRouter,
  type ExtensionRouterDeps,
} from '../../apps/extension/src/background/router';

let counter = 0;
function req(type: string, payload: Record<string, unknown> = {}) {
  counter += 1;
  return {
    protocolVersion: MESSAGE_PROTOCOL_VERSION,
    id: `inference-req-${String(counter).padStart(4, '0')}`,
    type,
    payload,
  };
}

function harness(overrides: Partial<ExtensionRouterDeps> = {}) {
  const backend = new MemoryBackend();
  const storage = new StorageService(backend, { now: () => new Date('2026-02-01T12:00:00Z') });
  const deps: ExtensionRouterDeps = {
    storage,
    tabs: {
      getActiveTab: async () => null,
      getTab: async () => null,
    },
    content: {
      extract: async () => {
        throw new Error('not used');
      },
    },
    extensionVersion: '0.7.0-test',
    userAgent: 'Vitest',
    browser: { sidePanelSupported: true, scriptingSupported: true },
    ...overrides,
  };
  return { router: createExtensionRouter(deps), storage };
}

describe('inference request integration (M05)', () => {
  it('runs deterministic local assistance only on explicit user action and reports privacy', async () => {
    const { router, storage } = harness();
    const response = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'grammar-explanation',
        inputText: 'Contact ada@example.test. Each of the students have a notebook.',
        question: 'Why is have wrong?',
        userInitiated: true,
      }),
    );
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('expected success');
    const data = InferenceRunDataSchema.parse(response.data);
    expect(data.provider).toBe('deterministic-local');
    expect(data.external).toBe(false);
    expect(data.result.validated).toBe(true);
    expect(data.result.task).toBe('grammar-explanation');
    expect(data.privacy.filtered).toBe(true);
    expect(data.privacy.totalRedactions).toBe(1);
    expect(data.privacy.redactedCategories).toContain('email');
    // No raw text or AI response is stored in history/vocabulary.
    expect(storage.getSnapshot().history).toHaveLength(0);
    expect(storage.getSnapshot().vocabulary).toHaveLength(0);
  });

  it('rejects missing explicit action, empty filtered input and disabled mode', async () => {
    const { router } = harness();
    const missing = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'practice-hint',
        inputText: 'Practice prompt',
      }),
    );
    expect(missing.ok).toBe(false);
    if (missing.ok) throw new Error('expected failure');
    expect(missing.error.code).toBe('INVALID_REQUEST');

    const secretOnly = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'practice-hint',
        inputText: 'password=hunter2secret12345678901234567890',
        userInitiated: true,
      }),
    );
    // A pure secret is redacted before processing and never echoed back.
    expect(secretOnly.ok).toBe(true);
    if (!secretOnly.ok) throw new Error('expected redacted success');
    expect(JSON.stringify(secretOnly.data)).not.toContain('hunter2secret');
    const secretData = InferenceRunDataSchema.parse(secretOnly.data);
    expect(secretData.privacy.totalRedactions).toBeGreaterThan(0);
    expect(secretData.privacy.redactedCategories).toContain('secret-assignment');
    expect(secretData.result.summary).not.toContain('hunter2secret');

    await router.handle(req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { inferenceMode: 'off' } }));
    const disabled = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'practice-hint',
        inputText: 'A normal practice prompt.',
        userInitiated: true,
      }),
    );
    expect(disabled.ok).toBe(false);
    if (disabled.ok) throw new Error('expected failure');
    expect(disabled.error.code).toBe('INFERENCE_DISABLED');
  });

  it('calls an injected mock provider, validates strict output and maps failures', async () => {
    const generate = vi.fn(async () => ({
      title: 'Mock title',
      summary: 'Mock summary',
      suggestions: ['Step'],
      explanation: 'Mock explanation',
      confidence: 'high' as const,
      limitations: ['Mock limitation'],
    }));
    const { router } = harness({
      inference: {
        deterministicProvider: {
          id: 'deterministic-local',
          external: false,
          model: null,
          generate,
        },
      },
    });
    const ok = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'user-question',
        inputText: 'The seminar begins at nine.',
        question: 'When does it begin?',
        userInitiated: true,
      }),
    );
    expect(ok.ok).toBe(true);
    expect(generate).toHaveBeenCalledTimes(1);
    const firstArg = (
      generate.mock.calls[0] as unknown as [{ inputText: string; question?: string }]
    )[0];
    expect(firstArg.question).toBe('When does it begin?');

    const invalidHarness = harness({
      inference: {
        deterministicProvider: {
          id: 'deterministic-local',
          external: false,
          model: null,
          generate: async () => ({ title: 'incomplete' }) as never,
        },
      },
    });
    const invalid = await invalidHarness.router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'user-question',
        inputText: 'The seminar begins at nine.',
        userInitiated: true,
      }),
    );
    expect(invalid.ok).toBe(false);
    if (invalid.ok) throw new Error('expected failure');
    expect(invalid.error.code).toBe('INFERENCE_FAILED');

    const failingHarness = harness({
      inference: {
        deterministicProvider: {
          id: 'deterministic-local',
          external: false,
          model: null,
          generate: async () => {
            throw new InferenceProviderError('PROVIDER_UNAVAILABLE', 'down');
          },
        },
      },
    });
    const unavailable = await failingHarness.router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'user-question',
        inputText: 'The seminar begins at nine.',
        userInitiated: true,
      }),
    );
    expect(unavailable.ok).toBe(false);
    if (unavailable.ok) throw new Error('expected failure');
    expect(unavailable.error.code).toBe('INFERENCE_UNAVAILABLE');
  });

  it('reports status with no cloud fallback and bounds loopback availability checks', async () => {
    const checkOllama = vi.fn(async () => ({
      available: true,
      endpoint: 'http://127.0.0.1:11434',
      detail: 'Loopback test stub.',
    }));
    const { router } = harness({
      inference: { checkOllama, ollamaEndpoint: 'http://127.0.0.1:11434' },
    });
    const deterministic = await router.handle(req(REQUEST_TYPES.INFERENCE_STATUS));
    expect(deterministic.ok).toBe(true);
    if (!deterministic.ok) throw new Error('expected success');
    const statusA = InferenceStatusDataSchema.parse(deterministic.data);
    expect(statusA.mode).toBe('deterministic-local');
    expect(statusA.cloudFallback).toBe(false);
    expect(statusA.loopbackOnly).toBe(true);
    expect(checkOllama).not.toHaveBeenCalled();

    await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { inferenceMode: 'ollama-loopback' } }),
    );
    const loopback = await router.handle(req(REQUEST_TYPES.INFERENCE_STATUS));
    if (!loopback.ok) throw new Error('expected success');
    const statusB = InferenceStatusDataSchema.parse(loopback.data);
    expect(statusB.mode).toBe('ollama-loopback');
    expect(statusB.ollama.configured).toBe(true);
    expect(statusB.ollama.available).toBe(true);
    expect(statusB.ollama.timeoutMs).toBe(30_000);
    expect(checkOllama).toHaveBeenCalledWith('http://127.0.0.1:11434', 2000);
  });

  it('LEX-D012: persists validated loopback endpoint, model and timeout settings', async () => {
    const { router, storage } = harness();
    const initial = await router.handle(req(REQUEST_TYPES.SETTINGS_GET));
    expect(initial).toMatchObject({
      ok: true,
      data: {
        settings: {
          inferenceMode: 'deterministic-local',
          ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT,
          ollamaModel: DEFAULT_OLLAMA_MODEL,
          inferenceTimeoutMs: 30_000,
          speechRecognitionEnabled: false,
        },
      },
    });

    const invalidEndpoint = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, {
        patch: { ollamaEndpoint: 'https://api.example.com' },
      }),
    );
    expect(invalidEndpoint).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    const invalidModel = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { ollamaModel: 'bad model name!' } }),
    );
    expect(invalidModel).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    const invalidTimeout = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { inferenceTimeoutMs: 999 } }),
    );
    expect(invalidTimeout).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

    const updated = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, {
        patch: {
          ollamaEndpoint: 'http://localhost:11500',
          ollamaModel: 'llama3:8b',
          inferenceTimeoutMs: 45_000,
        },
      }),
    );
    expect(updated).toMatchObject({
      ok: true,
      data: {
        settings: {
          ollamaEndpoint: 'http://localhost:11500',
          ollamaModel: 'llama3:8b',
          inferenceTimeoutMs: 45_000,
        },
      },
    });
    expect(storage.getSnapshot().settings).toMatchObject({
      ollamaEndpoint: 'http://localhost:11500',
      ollamaModel: 'llama3:8b',
      inferenceTimeoutMs: 45_000,
    });
    const reset = await router.handle(req(REQUEST_TYPES.DATA_RESET));
    expect(reset).toMatchObject({
      ok: true,
      data: {
        settings: {
          ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT,
          ollamaModel: DEFAULT_OLLAMA_MODEL,
          inferenceTimeoutMs: 30_000,
        },
      },
    });
  });

  it('LEX-D012: reports installed models, selected model status and connection tests', async () => {
    const discoverOllama = vi.fn(async (options: { endpoint?: string; timeoutMs?: number }) => {
      return {
        endpoint: options.endpoint ?? DEFAULT_OLLAMA_ENDPOINT,
        available: true,
        models: ['llama3:8b', 'qwen3.5:9b'],
        detail: 'Loopback test stub.',
        timedOut: false,
        cancelled: false,
      } satisfies OllamaDiscoveryResult;
    });
    const { router } = harness({ inference: { discoverOllama } });
    await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, {
        patch: {
          inferenceMode: 'ollama-loopback',
          ollamaEndpoint: 'http://[::1]:11434',
          ollamaModel: 'llama3:8b',
          inferenceTimeoutMs: 45_000,
        },
      }),
    );
    const statusResponse = await router.handle(req(REQUEST_TYPES.INFERENCE_STATUS));
    expect(statusResponse.ok).toBe(true);
    if (!statusResponse.ok) throw new Error('expected success');
    const status = InferenceStatusDataSchema.parse(statusResponse.data);
    expect(status.mode).toBe('ollama-loopback');
    expect(status.ollama).toMatchObject({
      endpoint: 'http://[::1]:11434',
      available: true,
      models: ['llama3:8b', 'qwen3.5:9b'],
      selectedModel: 'llama3:8b',
      timeoutMs: 45_000,
    });
    expect(status.ollama.detail).toMatch(/Selected model “llama3:8b” is installed locally/);
    expect(discoverOllama).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'http://[::1]:11434', timeoutMs: 2000 }),
    );

    const modelsResponse = await router.handle(
      req(REQUEST_TYPES.INFERENCE_MODELS, { endpoint: 'http://localhost:11434' }),
    );
    expect(modelsResponse.ok).toBe(true);
    if (!modelsResponse.ok) throw new Error('expected success');
    const modelsData = InferenceModelsDataSchema.parse(modelsResponse.data);
    expect(modelsData).toMatchObject({
      endpoint: 'http://localhost:11434',
      available: true,
      models: ['llama3:8b', 'qwen3.5:9b'],
      selectedModel: 'llama3:8b',
      modelInstalled: true,
    });
    expect(modelsData.detail).toMatch(/Connected/);
    expect(discoverOllama).toHaveBeenLastCalledWith(
      expect.objectContaining({ endpoint: 'http://localhost:11434', timeoutMs: 5000 }),
    );

    const missingModel = await router.handle(
      req(REQUEST_TYPES.INFERENCE_TEST, {
        endpoint: 'http://127.0.0.1:11434',
        model: 'mistral:7b',
      }),
    );
    expect(missingModel.ok).toBe(true);
    if (!missingModel.ok) throw new Error('expected success');
    const missingData = InferenceModelsDataSchema.parse(missingModel.data);
    expect(missingData).toMatchObject({
      endpoint: 'http://127.0.0.1:11434',
      available: true,
      selectedModel: 'mistral:7b',
      modelInstalled: false,
    });
    expect(missingData.detail).toMatch(/not installed locally/);

    const invalidEndpoint = await router.handle(
      req(REQUEST_TYPES.INFERENCE_TEST, { endpoint: 'https://api.example.com' }),
    );
    expect(invalidEndpoint).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
  });

  it('LEX-D012: cancels pending connection tests and reports INFERENCE_CANCELLED', async () => {
    let seenSignal: AbortSignal | undefined;
    let release: ((value: OllamaDiscoveryResult) => void) | undefined;
    const discoverOllama = vi.fn(
      (options: { signal?: AbortSignal }) =>
        new Promise<OllamaDiscoveryResult>((resolve) => {
          seenSignal = options.signal;
          release = resolve;
        }),
    );
    const { router } = harness({ inference: { discoverOllama } });
    const runId = 'run-model-test-0001';
    const pending = router.handle(
      req(REQUEST_TYPES.INFERENCE_TEST, {
        endpoint: 'http://127.0.0.1:11434',
        model: 'qwen3.5:9b',
        runId,
      }),
    );
    await vi.waitFor(() => expect(discoverOllama).toHaveBeenCalledTimes(1));
    const cancel = await router.handle(req(REQUEST_TYPES.INFERENCE_CANCEL, { runId }));
    expect(cancel).toMatchObject({ ok: true, data: { cancelled: true } });
    expect(seenSignal?.aborted).toBe(true);
    const response = await pending;
    expect(response).toMatchObject({ ok: false, error: { code: 'INFERENCE_CANCELLED' } });
    release?.({
      endpoint: 'http://127.0.0.1:11434',
      available: false,
      models: [],
      detail: null,
      timedOut: false,
      cancelled: true,
    });
    const unknown = await router.handle(
      req(REQUEST_TYPES.INFERENCE_CANCEL, { runId: 'run-unknown-0001' }),
    );
    expect(unknown).toMatchObject({ ok: true, data: { cancelled: false } });
  });

  it('LEX-D012/D013: cancels pending inference runs without storing results', async () => {
    let seenSignal: AbortSignal | undefined;
    let markCalled: (() => void) | undefined;
    const called = new Promise<void>((resolve) => {
      markCalled = resolve;
    });
    const generate = vi.fn((_request: unknown, options?: { signal?: AbortSignal }) => {
      seenSignal = options?.signal;
      markCalled?.();
      return new Promise<never>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () =>
          reject(new InferenceProviderError('PROVIDER_CANCELLED', 'cancelled')),
        );
      });
    });
    const { router, storage } = harness({
      inference: {
        deterministicProvider: {
          id: 'deterministic-local',
          external: false,
          model: null,
          generate: generate as never,
        },
      },
    });
    const runId = 'run-inference-cancel-1';
    const pending = router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'grammar-explanation',
        inputText: 'A normal sentence to check.',
        userInitiated: true,
        runId,
      }),
    );
    await called;
    const cancel = await router.handle(req(REQUEST_TYPES.INFERENCE_CANCEL, { runId }));
    expect(cancel).toMatchObject({ ok: true, data: { cancelled: true } });
    expect(seenSignal?.aborted).toBe(true);
    const response = await pending;
    expect(response).toMatchObject({ ok: false, error: { code: 'INFERENCE_CANCELLED' } });
    expect(storage.getSnapshot().history).toHaveLength(0);
  });

  it('LEX-D013: enforces the configured run timeout and maps it to INFERENCE_UNAVAILABLE', async () => {
    vi.useFakeTimers();
    try {
      const generate = vi.fn((_request: unknown, options?: { signal?: AbortSignal }) => {
        return new Promise<never>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () =>
            reject(new InferenceProviderError('PROVIDER_CANCELLED', 'aborted')),
          );
        });
      });
      const { router } = harness({
        inference: {
          deterministicProvider: {
            id: 'deterministic-local',
            external: false,
            model: null,
            generate: generate as never,
          },
        },
      });
      const update = await router.handle(
        req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { inferenceTimeoutMs: 1000 } }),
      );
      expect(update).toMatchObject({ ok: true });
      const pending = router.handle(
        req(REQUEST_TYPES.INFERENCE_RUN, {
          task: 'user-question',
          inputText: 'Visible sentence for a timeout check.',
          userInitiated: true,
        }),
      );
      await vi.advanceTimersByTimeAsync(1000);
      const response = await pending;
      expect(response).toMatchObject({ ok: false, error: { code: 'INFERENCE_UNAVAILABLE' } });
      if (!response.ok) expect(response.error.message).toMatch(/timeout/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('LEX-D008 downstream: assistant input is not persisted to history, vocabulary or diagnostics', async () => {
    const { router, storage } = harness();
    const marker = 'downstreamcanary42@example.test';
    const run = await router.handle(
      req(REQUEST_TYPES.INFERENCE_RUN, {
        task: 'grammar-explanation',
        inputText: `Contact ${marker} about the sentence "Each of the students have a notebook."`,
        question: 'Why is have wrong?',
        userInitiated: true,
      }),
    );
    expect(run.ok).toBe(true);
    const history = await router.handle(req(REQUEST_TYPES.HISTORY_LIST, { limit: 50 }));
    const diagnostics = await router.handle(req(REQUEST_TYPES.DIAGNOSTICS_GET, {}));
    const snapshot = JSON.stringify(storage.getSnapshot());
    for (const [label, value] of [
      ['run response', JSON.stringify(run)],
      ['history response', JSON.stringify(history)],
      ['diagnostics response', JSON.stringify(diagnostics)],
      ['storage snapshot', snapshot],
    ] as const) {
      expect(value, `${label} leaked the raw input`).not.toContain('downstreamcanary42');
    }
    expect(storage.getSnapshot().history).toHaveLength(0);
    expect(storage.getSnapshot().vocabulary).toHaveLength(0);
    expect(diagnostics.ok && JSON.stringify(diagnostics.data)).toContain('"historyCount":0');
  });
});
