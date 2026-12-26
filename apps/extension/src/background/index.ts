import {
  CONTENT_PROTOCOL_VERSION,
  type ContentCancelRequest,
  type ContentExtractionRequest,
  type ContentExtractionResponse,
} from '@lexion/contracts';
import { ChromeLocalBackend, StorageService } from '@lexion/storage';
import {
  createExtensionRouter,
  RouterError,
  type RouterContentClient,
  type RouterTab,
  type RouterTabs,
} from './router';

const storage = new StorageService(new ChromeLocalBackend(chrome.storage.local));

function toRouterTab(tab: chrome.tabs.Tab): RouterTab | null {
  if (tab.id === undefined || tab.id < 0) return null;
  return {
    tabId: tab.id,
    title: tab.title ?? '',
    url: tab.url ?? tab.pendingUrl ?? '',
    windowId: tab.windowId ?? -1,
  };
}

const tabs: RouterTabs = {
  async getActiveTab() {
    const queries: chrome.tabs.QueryInfo[] = [
      { active: true, lastFocusedWindow: true },
      { active: true, currentWindow: true },
    ];
    for (const query of queries) {
      try {
        const [tab] = await chrome.tabs.query(query);
        if (tab) {
          const mapped = toRouterTab(tab);
          if (mapped) return mapped;
        }
      } catch {
        // Try the next query strategy.
      }
    }
    return null;
  },
  async getTab(tabId: number) {
    try {
      const tab = await chrome.tabs.get(tabId);
      return toRouterTab(tab);
    } catch {
      return null;
    }
  },
};

function describeChromeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const content: RouterContentClient = {
  async extract(
    tabId: number,
    request: ContentExtractionRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ContentExtractionResponse> {
    const signal = options?.signal;
    let cancelSent = false;
    const notifyCancel = (): void => {
      if (cancelSent) return;
      cancelSent = true;
      const cancelRequest: ContentCancelRequest = {
        protocolVersion: CONTENT_PROTOCOL_VERSION,
        id: `cancel-${request.id}`.slice(0, 128),
        type: 'lexion.content.cancel',
        payload: { targetId: request.id },
      };
      void chrome.tabs.sendMessage(tabId, cancelRequest).catch(() => undefined);
    };
    const onAbort = (): void => notifyCancel();
    if (signal?.aborted) notifyCancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      if (signal?.aborted) {
        throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
      }
      let firstError = '';
      try {
        const reply = (await chrome.tabs.sendMessage(tabId, request)) as
          ContentExtractionResponse | undefined;
        if (signal?.aborted) {
          throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
        }
        if (reply) return reply;
      } catch (error) {
        if (error instanceof RouterError) throw error;
        firstError = describeChromeError(error);
      }
      if (signal?.aborted) {
        throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
      }

      // No listener yet: inject the packaged content script under activeTab, then retry.
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      } catch (error) {
        const message = `${firstError} ${describeChromeError(error)}`.toLowerCase();
        if (
          message.includes('cannot access') ||
          message.includes('missing host permission') ||
          message.includes('not allowed') ||
          message.includes('cannot be scripted') ||
          message.includes('chrome://') ||
          message.includes('extensions gallery')
        ) {
          throw new RouterError(
            'TAB_ACCESS_DENIED',
            'LEXION does not have access to this tab yet. Open the page, click the LEXION toolbar icon once, then analyse the page.',
          );
        }
        throw new RouterError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          'The page interaction layer could not be started on this tab. Reload the page and try again.',
        );
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (signal?.aborted) {
          throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
        }
        try {
          const reply = (await chrome.tabs.sendMessage(tabId, request)) as
            ContentExtractionResponse | undefined;
          if (signal?.aborted) {
            throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
          }
          if (reply) return reply;
        } catch (error) {
          if (error instanceof RouterError) throw error;
          // The listener may still be registering; retry briefly.
        }
        await delay(40);
      }
      throw new RouterError(
        'CONTENT_SCRIPT_UNAVAILABLE',
        'The page did not respond to LEXION. Reload the page and try again.',
      );
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  },
};

const router = createExtensionRouter({
  storage,
  tabs,
  content,
  extensionVersion:
    chrome.runtime.getManifest().version_name ?? chrome.runtime.getManifest().version,
  userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  browser: {
    sidePanelSupported: typeof chrome.sidePanel !== 'undefined',
    scriptingSupported: typeof chrome.scripting !== 'undefined',
  },
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  void router
    .handle(message)
    .then((response) => sendResponse(response))
    .catch(() =>
      sendResponse({
        ok: false,
        requestId: null,
        error: {
          code: 'UNKNOWN',
          message: 'The background worker could not process the request.',
          details: null,
        },
      }),
    );
  return true;
});

const initialise = (): void => {
  void storage.init().catch((error: unknown) => {
    console.warn(
      '[LEXION] storage initialisation failed',
      error instanceof Error ? error.message : 'unknown error',
    );
  });
};

chrome.runtime.onInstalled.addListener(() => {
  initialise();
  if (chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function') {
    void chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch(() => undefined);
  }
});
chrome.runtime.onStartup.addListener(initialise);
initialise();
