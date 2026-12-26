// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  ExtensionSettingsPatchSchema,
  ExtensionSettingsSchema,
  InferenceContentSchema,
  InferenceTimeoutMsSchema,
  LoopbackEndpointSchema,
  OllamaModelNameSchema,
} from '@lexion/contracts';
import { createOllamaLoopbackProvider, discoverLoopbackModels } from '@lexion/inference-engine';
import { captureSelectionFromWindow } from '@lexion/page-intelligence';
import {
  RecordingController,
  type MediaRecorderLike,
  type MediaStreamLike,
} from '@lexion/speech-engine';

/**
 * Mandate III after-fix reproduction of the five scenarios recorded in
 * evidence/m09/baseline/pre-fix-reproduction.log on the 0.7.0 baseline.
 * Each test mirrors the corresponding baseline failure: on the baseline all
 * five failed; here every one must pass. This file is separate from the
 * detailed unit/integration suites and exists only as symmetric before/after
 * evidence for LEX-D010, D011, D012, D013 and the speech lifecycle.
 */

function streamingResponse(
  chunks: string[],
  overrides: {
    url?: string;
    redirected?: boolean;
    jsonSpy?: ReturnType<typeof vi.fn>;
  } = {},
): Response {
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
  const json = overrides.jsonSpy ?? vi.fn();
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    body,
    url: overrides.url ?? 'http://127.0.0.1:11434/api/chat',
    redirected: overrides.redirected ?? false,
    json,
    text: vi.fn(),
    arrayBuffer: vi.fn(),
  } as unknown as Response;
}

function assistantEnvelope(content: string): string {
  return JSON.stringify({ message: { content } });
}

const VALID_CONTENT = {
  title: 'Safe title',
  summary: 'Safe summary',
  suggestions: ['One suggestion'],
  explanation: 'Safe explanation',
  confidence: 'low' as const,
  limitations: ['Deterministic only.'],
};

describe('Mandate III after-fix reproduction', () => {
  it('D010: rejects redirected responses and requests redirect:error', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const provider = createOllamaLoopbackProvider({
      endpoint: 'http://127.0.0.1:11434',
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return streamingResponse([assistantEnvelope(JSON.stringify(VALID_CONTENT))], {
          redirected: true,
        });
      }) as unknown as typeof fetch,
    });
    await expect(
      provider.generate({ task: 'grammar-explanation', inputText: 'Ordinary sentence.' }),
    ).rejects.toMatchObject({ code: 'NETWORK_BLOCKED' });
    expect(calls[0]?.init?.redirect).toBe('error');
  });

  it('D011: captures a partial selection whose common ancestor is itself a text node', () => {
    document.open();
    document.write(
      '<!doctype html><html><body><p id="p">Alpha beta gamma delta.</p></body></html>',
    );
    document.close();
    const textNode = document.getElementById('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 5);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(captureSelectionFromWindow(document, window).text).toBe('Alpha');
  });

  it('D013: rejects an oversized response stream before materialising it', async () => {
    const jsonSpy = vi.fn();
    const encoder = new TextEncoder();
    const paddingChunk = 'b'.repeat(8_192);
    const paddingChunks = Array.from({ length: 40 }, () => paddingChunk);
    const chunks = [
      '{"padding":"',
      ...paddingChunks,
      `","message":{"content":${JSON.stringify(JSON.stringify(VALID_CONTENT))}}}`,
    ];
    let delivered = 0;
    let index = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index >= chunks.length) {
          controller.close();
          return;
        }
        delivered += 1;
        controller.enqueue(encoder.encode(chunks[index]!));
        index += 1;
      },
    });
    const response = {
      ok: true,
      status: 200,
      headers: new Headers(),
      body,
      url: 'http://127.0.0.1:11434/api/chat',
      redirected: false,
      json: jsonSpy,
      text: vi.fn(),
      arrayBuffer: vi.fn(),
    } as unknown as Response;
    const provider = createOllamaLoopbackProvider({
      fetchImpl: (async () => response) as unknown as typeof fetch,
    });
    await expect(
      provider.generate({ task: 'grammar-explanation', inputText: 'Ordinary sentence.' }),
    ).rejects.toMatchObject({ code: 'OUTPUT_TOO_LARGE' });
    // The byte budget must stop the stream well before all padding is consumed,
    // even though the assistant content itself is small and valid.
    expect(delivered).toBeLessThan(chunks.length);
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it('D012: exposes valid runtime inference configuration fields and model discovery', () => {
    const settings = ExtensionSettingsSchema.parse({
      schemaVersion: 1,
      theme: 'system',
      historyEnabled: true,
      maxHistoryEntries: 25,
      processingCharLimit: 50_000,
      inferenceMode: 'ollama-loopback',
      ollamaEndpoint: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen3.5:9b',
      inferenceTimeoutMs: 20_000,
      speechRecognitionEnabled: false,
    });
    expect(settings).toMatchObject({
      inferenceMode: 'ollama-loopback',
      ollamaEndpoint: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen3.5:9b',
      inferenceTimeoutMs: 20_000,
    });
    const patch = ExtensionSettingsPatchSchema.safeParse({
      ollamaEndpoint: 'http://127.0.0.1:11434',
      ollamaModel: 'qwen3.5:9b',
      inferenceTimeoutMs: 20_000,
    });
    expect(patch.success).toBe(true);
    expect(LoopbackEndpointSchema.safeParse('https://api.example.com').success).toBe(false);
    expect(OllamaModelNameSchema.safeParse('qwen3.5:9b').success).toBe(true);
    expect(InferenceTimeoutMsSchema.safeParse(20_000).success).toBe(true);
    expect(InferenceContentSchema.safeParse(VALID_CONTENT).success).toBe(true);
    expect(typeof discoverLoopbackModels).toBe('function');
  });

  it('speech lifecycle: prevents a stale permission response from corrupting a newer active session', async () => {
    const holders: Array<{
      resolve?: (stream: MediaStreamLike) => void;
      reject?: (error: Error) => void;
    }> = [];
    const track = { kind: 'audio', stop: vi.fn() };
    const stream: MediaStreamLike = { getTracks: () => [track as never] };
    const recorder: MediaRecorderLike = {
      state: 'inactive',
      mimeType: 'audio/webm',
      ondataavailable: null,
      onstop: null,
      onerror: null,
      start: vi.fn(() => {
        recorder.state = 'recording';
      }),
      stop: vi.fn(() => {
        recorder.state = 'inactive';
        recorder.onstop?.();
      }),
    };
    const controller = new RecordingController({
      backend: {
        getUserMedia: vi.fn(
          () =>
            new Promise<MediaStreamLike>((resolve, reject) => {
              holders.push({ resolve, reject });
            }),
        ),
        createRecorder: vi.fn(() => recorder),
      },
    });

    const firstStart = controller.start();
    controller.stop();
    const secondStart = controller.start();
    holders[1]?.resolve?.(stream);
    expect(await secondStart).toBe(true);
    holders[0]?.reject?.(new Error('NotAllowedError'));
    expect(await firstStart).toBe(false);
    expect(controller.getSnapshot().status).toBe('recording');
    controller.dispose();
  });
});
