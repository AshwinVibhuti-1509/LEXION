import { describe, expect, it, vi } from 'vitest';
import {
  InferenceContentSchema,
  InferenceRunPayloadSchema,
  InferenceTaskSchema,
  type InferenceTask,
} from '@lexion/contracts';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  InferenceProviderError,
  OLLAMA_OUTPUT_LIMITS,
  assertBoundedJsonDepth,
  assertLoopbackEndpoint,
  checkLoopbackAvailability,
  createDeterministicLocalProvider,
  createOllamaLoopbackProvider,
  discoverLoopbackModels,
  filterInferenceInput,
  previewFilteredRequest,
  redactSensitiveText,
} from '@lexion/inference-engine';

const TASKS = InferenceTaskSchema.options;

const VALID_CONTENT = {
  title: 'Local model title',
  summary: 'Local model summary',
  suggestions: ['Suggestion one'],
  explanation: 'Explanation from loopback model.',
  confidence: 'high' as const,
  limitations: ['Not independent verification.'],
};

function assistantEnvelope(content: string): string {
  return JSON.stringify({ message: { content } });
}

function validAssistantResponse(): Response {
  return new Response(assistantEnvelope(JSON.stringify(VALID_CONTENT)), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeStreamResponse(
  chunks: string[],
  properties: Record<string, unknown> = {},
): {
  response: Response;
  json: ReturnType<typeof vi.fn>;
  text: ReturnType<typeof vi.fn>;
  arrayBuffer: ReturnType<typeof vi.fn>;
} {
  const encoder = new TextEncoder();
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index]!));
      index += 1;
    },
  });
  const json = vi.fn();
  const text = vi.fn();
  const arrayBuffer = vi.fn();
  const response = {
    ok: true,
    status: 200,
    headers: new Headers(),
    body,
    url: 'http://127.0.0.1:11434/api/chat',
    redirected: false,
    json,
    text,
    arrayBuffer,
    ...properties,
  } as unknown as Response;
  return { response, json, text, arrayBuffer };
}

function hangingFetch(): typeof fetch {
  return vi.fn(
    (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  ) as unknown as typeof fetch;
}

const GENERATE_REQUEST = {
  task: 'user-question' as const,
  inputText: 'Visible filtered text.',
  question: 'What does the text say?',
};

describe('optional local inference engine (M05)', () => {
  it('uses the exact privacy-filtered bounded fields and never exposes raw secrets', () => {
    const raw = [
      'Contact ada@example.test or visit https://example.test/private?token=abc.',
      'Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz123456',
      'password=hunter2secret card 4111 1111 1111 1111 from 192.168.1.42 call +1 555 123 4567 token sk-abcdefghijklmnopqrstuvwxyz123456',
    ].join('\n');
    const filtered = filterInferenceInput({ inputText: raw, question: 'What is my email?' });
    expect(filtered.privacy.totalRedactions).toBeGreaterThanOrEqual(6);
    expect(filtered.privacy.redactedCategories).toEqual(
      expect.arrayContaining([
        'api-token',
        'authorization',
        'email',
        'ip-address',
        'payment-number',
        'phone-number',
        'url',
      ]),
    );
    const exposed = JSON.stringify(filtered);
    for (const secret of [
      'ada@example.test',
      'example.test/private',
      'hunter2secret',
      '4111',
      '192.168.1.42',
      'sk-abcdefghijklmnopqrstuvwxyz123456',
    ]) {
      expect(exposed).not.toContain(secret);
    }
    expect(filtered.fields.inputText).toContain('[REDACTED_EMAIL]');
    expect(filtered.fields.inputText).toContain('[REDACTED_URL]');
    expect(filtered.privacy.inputCharacters).toBeGreaterThan(0);
    expect(filtered.privacy.boundedCharacters).toBeLessThanOrEqual(20_000);
    expect(previewFilteredRequest({ inputText: raw }).privacy.totalRedactions).toBe(
      filtered.privacy.totalRedactions,
    );
  });

  it('truncates overlong inputs and strips unsafe control characters', () => {
    const long = `safe\u0007 text ${'word '.repeat(3_000)}`;
    const filtered = filterInferenceInput({
      inputText: long,
      context: 'context '.repeat(2_000),
      question: 'q'.repeat(5_000),
    });
    expect(filtered.privacy.truncated).toBe(true);
    expect(filtered.fields.inputText.length).toBeLessThanOrEqual(12_000);
    expect(filtered.fields.context?.length ?? 0).toBeLessThanOrEqual(6_000);
    expect(filtered.fields.question?.length ?? 0).toBeLessThanOrEqual(2_000);
    expect(filtered.fields.inputText).not.toContain('\u0007');
    expect(redactSensitiveText('plain visible sentence').text).toBe('plain visible sentence');
  });

  it.each(TASKS)(
    'deterministic provider returns strict schema-valid output for %s',
    async (task) => {
      const provider = createDeterministicLocalProvider();
      const filtered = filterInferenceInput({
        inputText:
          'Each of the students have a notebook. The editor insisted that the report be submitted.',
        context: 'The report discusses how students review notes carefully before the seminar.',
        question: 'What should the report explain?',
      });
      const content = await provider.generate({ task, ...filtered.fields });
      expect(InferenceContentSchema.safeParse(content).success).toBe(true);
      expect(content.title.length).toBeGreaterThan(0);
      expect(content.suggestions.length).toBeGreaterThan(0);
      expect(content.limitations.length).toBeGreaterThan(0);
      expect(provider.external).toBe(false);
      expect(provider.model).toBeNull();
    },
  );

  it('validates structured output strictly and rejects extra or missing keys', () => {
    const good = {
      title: 'Title',
      summary: 'Summary',
      suggestions: ['One step'],
      explanation: 'Because.',
      confidence: 'medium' as const,
      limitations: ['Local template.'],
    };
    expect(InferenceContentSchema.safeParse(good).success).toBe(true);
    expect(InferenceContentSchema.safeParse({ ...good, extra: true }).success).toBe(false);
    expect(InferenceContentSchema.safeParse({ ...good, confidence: 'certain' }).success).toBe(
      false,
    );
    const { explanation: _omitted, ...missing } = good;
    void _omitted;
    expect(InferenceContentSchema.safeParse(missing).success).toBe(false);
  });

  it('requires explicit userInitiated true on the request payload', () => {
    const base = {
      task: 'practice-hint' as InferenceTask,
      inputText: 'Practice question.',
    };
    expect(InferenceRunPayloadSchema.safeParse({ ...base, userInitiated: true }).success).toBe(
      true,
    );
    expect(InferenceRunPayloadSchema.safeParse(base).success).toBe(false);
    expect(InferenceRunPayloadSchema.safeParse({ ...base, userInitiated: false }).success).toBe(
      false,
    );
    expect(
      InferenceRunPayloadSchema.safeParse({ ...base, userInitiated: true, extra: 1 }).success,
    ).toBe(false);
  });

  it('allows only credential-free loopback origin endpoints', () => {
    expect(assertLoopbackEndpoint('http://127.0.0.1:11434').port).toBe('11434');
    expect(assertLoopbackEndpoint('http://localhost:11434/').host).toBe('localhost');
    expect(assertLoopbackEndpoint('http://[::1]:11434').host).toBe('::1');
    for (const endpoint of [
      'https://api.example.com',
      'http://10.0.0.5:11434',
      'http://user:pass@127.0.0.1:11434',
      'http://127.0.0.1:11434/api/chat',
      'http://127.0.0.1:11434?x=1',
      'file:///etc/passwd',
      'not-a-url',
    ]) {
      expect(() => assertLoopbackEndpoint(endpoint), endpoint).toThrow(InferenceProviderError);
    }
  });

  it('drives the optional Ollama provider via an injected loopback fetch and validates JSON', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              title: 'Local model title',
              summary: 'Local model summary',
              suggestions: ['Suggestion one'],
              explanation: 'Explanation from loopback model.',
              confidence: 'high',
              limitations: ['Not independent verification.'],
            }),
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const provider = createOllamaLoopbackProvider({
      endpoint: DEFAULT_OLLAMA_ENDPOINT,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await provider.generate({
      task: 'grammar-explanation',
      inputText: 'Filtered text [REDACTED_EMAIL]',
      question: 'Explain',
    });
    expect(result.title).toBe('Local model title');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(provider.external).toBe(false);
    const body = JSON.parse(String(calls[0]!.init?.body)) as {
      model: string;
      stream: boolean;
      format: string;
    };
    expect(body.stream).toBe(false);
    expect(body.format).toBe('json');
  });

  it('rejects invalid, oversized or non-ok Ollama output and never falls back', async () => {
    const invalid = createOllamaLoopbackProvider({
      fetchImpl: (async () =>
        new Response(JSON.stringify({ message: { content: '{"title":"only"}' } }), {
          status: 200,
        })) as unknown as typeof fetch,
    });
    await expect(
      invalid.generate({ task: 'user-question', inputText: 'text', question: 'why' }),
    ).rejects.toMatchObject({ code: 'OUTPUT_INVALID' });

    const unavailable = createOllamaLoopbackProvider({
      fetchImpl: (async () => {
        throw new Error('connection refused');
      }) as unknown as typeof fetch,
    });
    await expect(
      unavailable.generate({ task: 'user-question', inputText: 'text', question: 'why' }),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });

    const blocked = createOllamaLoopbackProvider({
      endpoint: 'https://api.example.com',
      fetchImpl: (async () => new Response('{}')) as unknown as typeof fetch,
    });
    await expect(
      blocked.generate({ task: 'user-question', inputText: 'text', question: 'why' }),
    ).rejects.toMatchObject({ code: 'NETWORK_BLOCKED' });
  });

  it('checks loopback availability with a bounded injected fetch', async () => {
    const ok = await checkLoopbackAvailability({
      fetchImpl: (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch,
    });
    expect(ok.available).toBe(true);
    const down = await checkLoopbackAvailability({
      fetchImpl: (async () => {
        throw new Error('down');
      }) as unknown as typeof fetch,
    });
    expect(down.available).toBe(false);
    const forbidden = await checkLoopbackAvailability({
      endpoint: 'http://example.com:11434',
      fetchImpl: (async () => new Response('{}')) as unknown as typeof fetch,
    });
    expect(forbidden.available).toBe(false);
  });

  it('LEX-D010: enforces loopback-only requests and rejects redirects or off-origin response URLs', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return validAssistantResponse();
    });
    const provider = createOllamaLoopbackProvider({
      endpoint: 'http://127.0.0.1:11434',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await provider.generate(GENERATE_REQUEST);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });

    const blockedCases: Array<{ label: string; makeResponse: () => Response }> = [
      {
        label: 'redirected response flag',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            redirected: true,
            url: 'http://127.0.0.1:11434/api/chat',
          }).response,
      },
      {
        label: '3xx status code',
        makeResponse: () => fakeStreamResponse([], { ok: false, status: 302, url: '' }).response,
      },
      {
        label: 'remote response URL',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'https://api.example.com/api/chat',
          }).response,
      },
      {
        label: 'different loopback origin',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'http://127.0.0.1:11435/api/chat',
          }).response,
      },
      {
        label: 'localhost versus 127.0.0.1 origin mismatch',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'http://localhost:11434/api/chat',
          }).response,
      },
      {
        label: 'invalid response URL',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'not a valid url',
          }).response,
      },
      {
        label: 'credentialed response URL',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'http://user:pass@127.0.0.1:11434/api/chat',
          }).response,
      },
      {
        label: 'non-loopback response host',
        makeResponse: () =>
          fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
            url: 'http://127.0.0.2:11434/api/chat',
          }).response,
      },
    ];
    for (const { label, makeResponse } of blockedCases) {
      const blocked = createOllamaLoopbackProvider({
        fetchImpl: (async () => makeResponse()) as unknown as typeof fetch,
      });
      await expect(blocked.generate(GENERATE_REQUEST), label).rejects.toMatchObject({
        code: 'NETWORK_BLOCKED',
      });
    }

    const matched = createOllamaLoopbackProvider({
      fetchImpl: (async () =>
        fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
          url: 'http://127.0.0.1:11434/api/chat',
        }).response) as unknown as typeof fetch,
    });
    await expect(matched.generate(GENERATE_REQUEST)).resolves.toMatchObject({
      title: VALID_CONTENT.title,
    });

    let remoteCalled = false;
    const remote = createOllamaLoopbackProvider({
      endpoint: 'https://api.example.com',
      fetchImpl: (async () => {
        remoteCalled = true;
        return validAssistantResponse();
      }) as unknown as typeof fetch,
    });
    await expect(remote.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'NETWORK_BLOCKED',
    });
    expect(remoteCalled).toBe(false);
  });

  it('LEX-D013: rejects oversized or deeply nested responses before JSON parsing', async () => {
    const oversized = fakeStreamResponse([
      '{"message":{"content":"',
      'a'.repeat(OLLAMA_OUTPUT_LIMITS.maxResponseBytes),
      '"}}',
    ]);
    const oversizeProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => oversized.response) as unknown as typeof fetch,
    });
    await expect(oversizeProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_TOO_LARGE',
    });
    expect(oversized.json).not.toHaveBeenCalled();

    const declaredLength = fakeStreamResponse([], {
      headers: new Headers({
        'content-length': String(OLLAMA_OUTPUT_LIMITS.maxResponseBytes + 1),
      }),
      body: null,
    });
    const lengthProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => declaredLength.response) as unknown as typeof fetch,
    });
    await expect(lengthProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_TOO_LARGE',
    });
    expect(declaredLength.json).not.toHaveBeenCalled();

    const deepOuter = fakeStreamResponse([
      `${'['.repeat(OLLAMA_OUTPUT_LIMITS.maxJsonDepth + 4)}0${']'.repeat(OLLAMA_OUTPUT_LIMITS.maxJsonDepth + 4)}`,
    ]);
    const deepOuterProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => deepOuter.response) as unknown as typeof fetch,
    });
    await expect(deepOuterProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_TOO_DEEP',
    });
    expect(deepOuter.json).not.toHaveBeenCalled();

    const deepAssistant = fakeStreamResponse([
      assistantEnvelope(
        `${'['.repeat(OLLAMA_OUTPUT_LIMITS.maxAssistantJsonDepth + 3)}0${']'.repeat(OLLAMA_OUTPUT_LIMITS.maxAssistantJsonDepth + 3)}`,
      ),
    ]);
    const deepAssistantProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => deepAssistant.response) as unknown as typeof fetch,
    });
    await expect(deepAssistantProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_TOO_DEEP',
    });
    expect(deepAssistant.json).not.toHaveBeenCalled();

    const longAssistant = fakeStreamResponse([
      assistantEnvelope('x'.repeat(OLLAMA_OUTPUT_LIMITS.maxAssistantContentChars + 1)),
    ]);
    const longAssistantProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => longAssistant.response) as unknown as typeof fetch,
    });
    await expect(longAssistantProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_TOO_LARGE',
    });

    const invalidJson = fakeStreamResponse(['not json']);
    const invalidJsonProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => invalidJson.response) as unknown as typeof fetch,
    });
    await expect(invalidJsonProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'OUTPUT_INVALID',
    });

    const serverError = fakeStreamResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
      ok: false,
      status: 500,
    });
    const serverErrorProvider = createOllamaLoopbackProvider({
      fetchImpl: (async () => serverError.response) as unknown as typeof fetch,
    });
    await expect(serverErrorProvider.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });

    const tooDeep = () => new InferenceProviderError('OUTPUT_TOO_DEEP', 'too deep');
    expect(() =>
      assertBoundedJsonDepth('{"a":[1,{"b":"[[[[[[[[[[[[[[[[["}]}', 4, tooDeep),
    ).not.toThrow();
    expect(() => assertBoundedJsonDepth('[[[[[', 4, tooDeep)).toThrow(InferenceProviderError);
  });

  it('LEX-D010/D013: bounds provider timeouts and explicit cancellation', async () => {
    const timed = createOllamaLoopbackProvider({
      timeoutMs: 50,
      fetchImpl: hangingFetch(),
    });
    await expect(timed.generate(GENERATE_REQUEST)).rejects.toMatchObject({
      code: 'PROVIDER_TIMEOUT',
    });

    const controller = new AbortController();
    const cancellable = createOllamaLoopbackProvider({ fetchImpl: hangingFetch() });
    const pending = cancellable.generate(GENERATE_REQUEST, { signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'PROVIDER_CANCELLED' });

    const preAborted = new AbortController();
    preAborted.abort();
    let fetchCalled = false;
    const preCancelled = createOllamaLoopbackProvider({
      fetchImpl: (async () => {
        fetchCalled = true;
        return validAssistantResponse();
      }) as unknown as typeof fetch,
    });
    await expect(
      preCancelled.generate(GENERATE_REQUEST, { signal: preAborted.signal }),
    ).rejects.toMatchObject({ code: 'PROVIDER_CANCELLED' });
    expect(fetchCalled).toBe(false);
  });

  it('LEX-D012: discovers installed models via GET /api/tags only, never pulling models', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const discovery = await discoverLoopbackModels({
      endpoint: 'http://localhost:11434',
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify({
            models: [
              { name: 'qwen3.5:9b' },
              { name: 'llama3:8b' },
              { model: 'mistral:7b' },
              { name: 'qwen3.5:9b' },
              { name: '../evil' },
              { name: 'bad name' },
              { name: 42 },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }) as unknown as typeof fetch,
    });
    expect(discovery.available).toBe(true);
    expect(discovery.models).toEqual(['llama3:8b', 'mistral:7b', 'qwen3.5:9b']);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://localhost:11434/api/tags');
    expect(calls[0]?.init).toMatchObject({
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(calls.some((call) => call.url.includes('pull') || call.url.includes('download'))).toBe(
      false,
    );

    const redirect = await discoverLoopbackModels({
      fetchImpl: (async () =>
        fakeStreamResponse([JSON.stringify({ models: [{ name: 'qwen3.5:9b' }] })], {
          redirected: true,
          url: 'http://127.0.0.1:11434/api/tags',
        }).response) as unknown as typeof fetch,
    });
    expect(redirect.available).toBe(false);

    const redirectStatus = await discoverLoopbackModels({
      fetchImpl: (async () =>
        fakeStreamResponse([], {
          ok: false,
          status: 302,
          url: 'http://127.0.0.1:11434/api/tags',
        }).response) as unknown as typeof fetch,
    });
    expect(redirectStatus.available).toBe(false);

    const offOrigin = await discoverLoopbackModels({
      fetchImpl: (async () =>
        fakeStreamResponse([JSON.stringify({ models: [] })], {
          url: 'https://api.example.com/api/tags',
        }).response) as unknown as typeof fetch,
    });
    expect(offOrigin.available).toBe(false);

    const httpError = await discoverLoopbackModels({
      fetchImpl: (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch,
    });
    expect(httpError.available).toBe(false);
    expect(httpError.models).toEqual([]);
    expect(httpError.detail).toMatch(/HTTP 503/);

    const oversized = await discoverLoopbackModels({
      fetchImpl: (async () =>
        fakeStreamResponse(
          ['{"models":[', `"${'a'.repeat(OLLAMA_OUTPUT_LIMITS.maxTagsBytes)}"`, ']}'],
          { url: 'http://127.0.0.1:11434/api/tags' },
        ).response) as unknown as typeof fetch,
    });
    expect(oversized.available).toBe(false);
    expect(oversized.models).toEqual([]);

    const tooDeep = await discoverLoopbackModels({
      fetchImpl: (async () =>
        fakeStreamResponse(['['.repeat(20) + '0' + ']'.repeat(20)], {
          url: 'http://127.0.0.1:11434/api/tags',
        }).response) as unknown as typeof fetch,
    });
    expect(tooDeep.available).toBe(false);

    let invalidEndpointCalled = false;
    const invalidEndpoint = await discoverLoopbackModels({
      endpoint: 'https://api.example.com',
      fetchImpl: (async () => {
        invalidEndpointCalled = true;
        return new Response('{}');
      }) as unknown as typeof fetch,
    });
    expect(invalidEndpoint.available).toBe(false);
    expect(invalidEndpointCalled).toBe(false);

    const timedOut = await discoverLoopbackModels({
      timeoutMs: 50,
      fetchImpl: hangingFetch(),
    });
    expect(timedOut.available).toBe(false);
    expect(timedOut.timedOut).toBe(true);

    const preAborted = new AbortController();
    preAborted.abort();
    const preCancelled = await discoverLoopbackModels({
      signal: preAborted.signal,
      fetchImpl: (async () => {
        throw new Error('should not be called');
      }) as unknown as typeof fetch,
    });
    expect(preCancelled.cancelled).toBe(true);

    const controller = new AbortController();
    const pending = discoverLoopbackModels({
      signal: controller.signal,
      fetchImpl: hangingFetch(),
    });
    await Promise.resolve();
    controller.abort();
    const cancelled = await pending;
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.available).toBe(false);
  });
});
