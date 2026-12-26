import {
  ExtensionRequestSchema,
  ExtensionResponseSchema,
  MESSAGE_PROTOCOL_VERSION,
  type ExtensionRequest,
  type ExtensionResponse,
} from '@lexion/contracts';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type RequestInput = DistributiveOmit<ExtensionRequest, 'protocolVersion' | 'id'>;

export async function waitForAbortable<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  makeAbortError: () => Error,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => undefined);
    throw makeAbortError();
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      promise.catch(() => undefined);
      reject(makeAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export function createRequestId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `req-${random}`.slice(0, 120);
}

/** Sends a validated request to the background worker and validates the reply envelope. */
export async function sendLexionRequest<T = unknown>(
  input: RequestInput,
): Promise<ExtensionResponse<T>> {
  let request: ExtensionRequest;
  try {
    request = ExtensionRequestSchema.parse({
      ...input,
      protocolVersion: MESSAGE_PROTOCOL_VERSION,
      id: createRequestId(),
    });
  } catch (error) {
    return {
      ok: false,
      requestId: null,
      error: {
        code: 'INVALID_REQUEST',
        message: 'The request was rejected before sending.',
        details: error instanceof Error ? error.message.slice(0, 300) : null,
      },
    };
  }

  try {
    const raw: unknown = await chrome.runtime.sendMessage(request);
    const parsed = ExtensionResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        requestId: request.id,
        error: {
          code: 'UNKNOWN',
          message:
            'The background worker returned an unexpected response. Reload the extension and try again.',
          details: null,
        },
      };
    }
    return parsed.data as ExtensionResponse<T>;
  } catch {
    return {
      ok: false,
      requestId: request.id,
      error: {
        code: 'UNKNOWN',
        message:
          'LEXION could not reach its background worker. Reload the extension and try again.',
        details: null,
      },
    };
  }
}

export function errorMessageOf(error: { message: string; code: string }): string {
  return `${error.message} (${error.code})`;
}

/** Opens the browser side panel for the current window. Returns false when unsupported. */
export async function openSidePanel(): Promise<boolean> {
  try {
    const sidePanel = chrome.sidePanel as
      { open?: (options: { windowId?: number }) => Promise<void> } | undefined;
    if (!sidePanel || typeof sidePanel.open !== 'function') return false;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId === undefined) return false;
    await sidePanel.open({ windowId: tab.windowId });
    return true;
  } catch {
    return false;
  }
}

/** Opens a URL in a new browser tab (used for the Laboratory sandbox). */
export async function openExternalTab(url: string): Promise<boolean> {
  try {
    await chrome.tabs.create({ url });
    return true;
  } catch {
    return false;
  }
}
