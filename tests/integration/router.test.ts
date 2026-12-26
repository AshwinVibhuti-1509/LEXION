import { describe, expect, it, vi } from 'vitest';
import {
  CONTENT_PROTOCOL_VERSION,
  DOCUMENT_SCHEMA_VERSION,
  DiagnosticsDataSchema,
  ExtensionResponseSchema,
  LIMITS,
  MESSAGE_PROTOCOL_VERSION,
  PageAnalysisDataSchema,
  PongSchema,
  REQUEST_TYPES,
  type ContentExtractionRequest,
  type ContentExtractionResponse,
  type PageDocument,
} from '@lexion/contracts';
import { MemoryBackend, StorageService } from '@lexion/storage';
import {
  RouterError,
  createExtensionRouter,
  type ExtensionRouterDeps,
  type RouterContentClient,
  type RouterTab,
  type RouterTabs,
} from '../../apps/extension/src/background/router';

/* --------------------------------- Helpers -------------------------------- */

let requestCounter = 0;
function req(
  type: string,
  payload: Record<string, unknown> = {},
  id?: string,
): Record<string, unknown> {
  requestCounter += 1;
  return {
    protocolVersion: MESSAGE_PROTOCOL_VERSION,
    id: id ?? `req-test-${String(requestCounter).padStart(4, '0')}`,
    type,
    payload,
  };
}

const SAMPLE_TEXT =
  'The library opens at nine every morning. Visitors are welcome to read quietly in the main room.';

function makeDocument(overrides: Partial<PageDocument> = {}): PageDocument {
  const text = overrides.selection ?? SAMPLE_TEXT;
  const blocks =
    overrides.blocks ??
    (overrides.selection
      ? [{ id: 'b1', kind: 'selection' as const, text, inMainContent: true }]
      : [{ id: 'b1', kind: 'paragraph' as const, text, inMainContent: true }]);
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    url: 'https://example.test/guide',
    title: 'Guide page',
    lang: 'en',
    selection: null,
    selectionContext: null,
    blocks,
    stats: {
      blockCount: blocks.length,
      headingCount: 0,
      paragraphCount: blocks.filter((block) => block.kind === 'paragraph').length,
      listCount: 0,
      tableCount: 0,
      formLabelCount: 0,
      characterCount: text.length,
      wordCount: text.split(/\s+/).length,
      duplicateBlocksRemoved: 0,
      truncated: false,
    },
    limits: {
      maxCharacters: LIMITS.defaultProcessingChars,
      maxBlocks: LIMITS.maxDocumentBlocks,
      maxListItems: LIMITS.maxListItems,
      maxTableRows: LIMITS.maxTableRows,
      maxTableColumns: LIMITS.maxTableColumns,
    },
    warnings: [],
    ...overrides,
  };
}

interface HarnessOptions {
  tabs?: RouterTab[];
  activeTabId?: number | null;
  extract?: (
    tabId: number,
    request: ContentExtractionRequest,
    options?: { signal?: AbortSignal },
  ) => Promise<ContentExtractionResponse>;
  backend?: MemoryBackend;
}

function createHarness(options: HarnessOptions = {}) {
  const tabs: RouterTab[] = options.tabs ?? [
    {
      tabId: 7,
      title: 'Guide page — Example',
      url: 'https://example.test/guide?token=secret#part',
      windowId: 1,
    },
  ];
  const activeTabId =
    options.activeTabId === undefined ? (tabs[0]?.tabId ?? null) : options.activeTabId;
  let idCounter = 0;
  const now = () => new Date('2026-02-01T12:00:00.000Z');
  const backend = options.backend ?? new MemoryBackend();
  const storage = new StorageService(backend, { now, idFactory: () => `gen-${(idCounter += 1)}` });

  const calls: ContentExtractionRequest[] = [];
  const defaultExtract = async (
    _tabId: number,
    request: ContentExtractionRequest,
    _options?: { signal?: AbortSignal },
  ): Promise<ContentExtractionResponse> => {
    const selectionScope = request.payload.options.scope === 'selection';
    return {
      ok: true,
      requestId: request.id,
      data: selectionScope
        ? makeDocument({
            selection: 'She go to the library every Saturday morning.',
            selectionContext: {
              nearestHeading: 'Practice',
              surroundingBlock: 'She go to the library every Saturday morning.',
            },
          })
        : makeDocument(),
    };
  };
  const content: RouterContentClient = {
    extract: async (tabId, request, extractOptions) => {
      calls.push(request);
      return (options.extract ?? defaultExtract)(tabId, request, extractOptions);
    },
  };
  const tabsApi: RouterTabs = {
    getActiveTab: async () => tabs.find((tab) => tab.tabId === activeTabId) ?? null,
    getTab: async (tabId) => tabs.find((tab) => tab.tabId === tabId) ?? null,
  };
  const deps: ExtensionRouterDeps = {
    storage,
    tabs: tabsApi,
    content,
    extensionVersion: '0.7.0-test',
    userAgent: 'Vitest/1.0 (jsdom)',
    now,
    idFactory: () => `gen-${(idCounter += 1)}`,
    browser: { sidePanelSupported: true, scriptingSupported: true },
  };
  const router = createExtensionRouter(deps);
  return { router, storage, backend, calls, tabs, content, deps };
}

/* ---------------------------------- Tests --------------------------------- */

describe('extension router — protocol and diagnostics', () => {
  it('answers ping with a schema-valid pong after lazy storage initialisation', async () => {
    const { router } = createHarness();
    const response = await router.handle(req(REQUEST_TYPES.PING));
    expect(ExtensionResponseSchema.safeParse(response).success).toBe(true);
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('expected success');
    const pong = PongSchema.parse(response.data);
    expect(pong).toMatchObject({
      product: 'LEXION',
      protocolVersion: MESSAGE_PROTOCOL_VERSION,
      extensionVersion: '0.7.0-test',
      initializedAt: '2026-02-01T12:00:00.000Z',
    });
  });

  it('rejects malformed envelopes with INVALID_REQUEST and preserves safe request ids', async () => {
    const { router, storage } = createHarness();
    const wrongVersion = await router.handle({
      protocolVersion: 2,
      id: 'req-wrong-version',
      type: 'lexion.ping',
      payload: {},
    });
    expect(wrongVersion).toMatchObject({
      ok: false,
      requestId: 'req-wrong-version',
      error: { code: 'INVALID_REQUEST' },
    });
    const unsafeId = await router.handle({
      protocolVersion: 1,
      id: '<script>',
      type: 'lexion.ping',
      payload: {},
    });
    expect(unsafeId).toMatchObject({
      ok: false,
      requestId: null,
      error: { code: 'INVALID_REQUEST' },
    });
    const notAnObject = await router.handle('hello');
    expect(notAnObject).toMatchObject({
      ok: false,
      requestId: null,
      error: { code: 'INVALID_REQUEST' },
    });
    const extraPayload = await router.handle({
      protocolVersion: 1,
      id: 'req-extra-payload',
      type: 'lexion.ping',
      payload: { unexpected: true },
    });
    expect(extraPayload).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    // Invalid envelopes must never initialise or touch storage.
    expect(() => storage.getSnapshot()).toThrow();
  });

  it('reports bounded diagnostics including page operation outcomes', async () => {
    const { router } = createHarness();
    const before = await router.handle(req(REQUEST_TYPES.DIAGNOSTICS_GET));
    expect(before.ok).toBe(true);
    if (!before.ok) throw new Error('expected success');
    const first = DiagnosticsDataSchema.parse(before.data);
    expect(first.browser).toEqual({ sidePanelSupported: true, scriptingSupported: true });
    expect(first.storage).toMatchObject({
      schemaVersion: 1,
      recoveryCount: 0,
      historyCount: 0,
      vocabularyCount: 0,
    });
    expect(first.page.lastOperation).toBeNull();

    await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }));
    const afterSuccess = await router.handle(req(REQUEST_TYPES.DIAGNOSTICS_GET));
    if (!afterSuccess.ok) throw new Error('expected success');
    const second = DiagnosticsDataSchema.parse(afterSuccess.data);
    expect(second.page).toMatchObject({
      lastOperation: 'page.analyze',
      lastSuccessAt: '2026-02-01T12:00:00.000Z',
      lastErrorAt: null,
      lastErrorCode: null,
    });
    expect(second.storage.historyCount).toBe(1);
    expect(second.messageCount).toBe(3);
    expect(second.userAgent.length).toBeLessThanOrEqual(400);
  });
});

describe('extension router — page context and analysis', () => {
  it('returns sanitised active-tab context and flags unsupported pages', async () => {
    const { router } = createHarness();
    const context = await router.handle(req(REQUEST_TYPES.PAGE_CONTEXT_GET));
    expect(context.ok).toBe(true);
    if (!context.ok) throw new Error('expected success');
    expect(context.data).toEqual({
      tabId: 7,
      title: 'Guide page — Example',
      url: 'https://example.test/guide',
      origin: 'https://example.test',
      supported: true,
      restriction: null,
    });

    const restricted = createHarness({
      tabs: [{ tabId: 3, title: 'Extensions', url: 'chrome://extensions/', windowId: 1 }],
    });
    const restrictedContext = await restricted.router.handle(req(REQUEST_TYPES.PAGE_CONTEXT_GET));
    if (!restrictedContext.ok) throw new Error('expected success');
    expect(restrictedContext.data).toMatchObject({
      supported: false,
      url: 'chrome://extensions',
      origin: '',
    });
    expect((restrictedContext.data as { restriction: string | null }).restriction).toMatch(
      /cannot be inspected/i,
    );

    const noTab = createHarness({ tabs: [], activeTabId: null });
    const missing = await noTab.router.handle(req(REQUEST_TYPES.PAGE_CONTEXT_GET));
    expect(missing).toMatchObject({ ok: false, error: { code: 'NO_ACTIVE_TAB' } });
  });

  it('extracts and analyses the active page, records compact sanitised history and passes the configured limit', async () => {
    const { router, calls, storage } = createHarness();
    await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { processingCharLimit: 20_000 } }),
    );
    const response = await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }));
    expect(ExtensionResponseSchema.safeParse(response).success).toBe(true);
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('expected success');
    const data = PageAnalysisDataSchema.parse(response.data);
    expect(data.document.title).toBe('Guide page');
    expect(data.language?.language.code).toBe('en');
    expect(data.language?.findings).toEqual([]);
    expect(data.language?.reading?.summary.length).toBeGreaterThan(10);
    expect(data.historyEntryId).toMatch(/^h-gen-/);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      protocolVersion: CONTENT_PROTOCOL_VERSION,
      type: 'lexion.content.extract',
      payload: { options: { scope: 'page', maxCharacters: 20_000 } },
    });

    const history = storage.listHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: data.historyEntryId,
      title: 'Guide page',
      url: 'https://example.test/guide',
      source: 'page',
      findingCount: 0,
      languageCode: 'en',
    });
    // Full page text is never retained in history.
    expect(JSON.stringify(history[0])).not.toContain('Visitors are welcome');
  });

  it('analyses only the captured selection in selection scope and records the source', async () => {
    const { router, calls, storage } = createHarness();
    const response = await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'selection' }));
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('expected success');
    const data = PageAnalysisDataSchema.parse(response.data);
    expect(calls[0]?.payload.options.scope).toBe('selection');
    expect(data.language?.findings.map((finding) => finding.ruleId)).toContain(
      'grammar.subject-verb.pronoun-base',
    );
    expect(storage.listHistory()[0]).toMatchObject({
      source: 'selection',
      findingCount: data.language?.findings.length,
    });
  });

  it('surfaces NO_SELECTION, unsupported pages, malformed content replies and empty pages as structured errors', async () => {
    const noSelection = createHarness({
      extract: async (_tabId, request) => ({
        ok: false,
        requestId: request.id,
        error: { code: 'NO_SELECTION', message: 'Select some text on the page first.' },
      }),
    });
    const selectionResponse = await noSelection.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'selection' }),
    );
    expect(selectionResponse).toMatchObject({ ok: false, error: { code: 'NO_SELECTION' } });
    expect(noSelection.storage.listHistory()).toHaveLength(0);

    const unsupported = createHarness({
      tabs: [
        {
          tabId: 2,
          title: 'Store',
          url: 'https://chromewebstore.google.com/detail/abc',
          windowId: 1,
        },
      ],
    });
    const unsupportedResponse = await unsupported.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }),
    );
    expect(unsupportedResponse).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_PAGE' } });
    expect(unsupported.calls).toHaveLength(0);

    const malformed = createHarness({
      extract: async () => ({ ok: true, requestId: 'x' }) as unknown as ContentExtractionResponse,
    });
    const malformedResponse = await malformed.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }),
    );
    expect(malformedResponse).toMatchObject({
      ok: false,
      error: { code: 'CONTENT_SCRIPT_UNAVAILABLE' },
    });

    const denied = createHarness({
      extract: async () => {
        throw new RouterError('TAB_ACCESS_DENIED', 'The browser did not allow access to this tab.');
      },
    });
    const deniedResponse = await denied.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }),
    );
    expect(deniedResponse).toMatchObject({ ok: false, error: { code: 'TAB_ACCESS_DENIED' } });
    const diagnostics = await denied.router.handle(req(REQUEST_TYPES.DIAGNOSTICS_GET));
    if (!diagnostics.ok) throw new Error('expected success');
    expect(DiagnosticsDataSchema.parse(diagnostics.data).page).toMatchObject({
      lastOperation: 'page.analyze',
      lastErrorCode: 'TAB_ACCESS_DENIED',
      lastErrorAt: '2026-02-01T12:00:00.000Z',
    });

    const emptyPage = createHarness({
      extract: async (_tabId, request) => ({
        ok: true,
        requestId: request.id,
        data: makeDocument({
          blocks: [],
          stats: {
            blockCount: 0,
            headingCount: 0,
            paragraphCount: 0,
            listCount: 0,
            tableCount: 0,
            formLabelCount: 0,
            characterCount: 0,
            wordCount: 0,
            duplicateBlocksRemoved: 0,
            truncated: false,
          },
        }),
      }),
    });
    const emptyResponse = await emptyPage.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }),
    );
    expect(emptyResponse).toMatchObject({ ok: false, error: { code: 'EXTRACTION_FAILED' } });
  });

  it('LEX-D010/D011: cancels pending page extraction through PAGE_ANALYZE_CANCEL with runId', async () => {
    let seenSignal: AbortSignal | undefined;
    const { router, storage } = createHarness({
      extract: async (_tabId, request, extractOptions) => {
        seenSignal = extractOptions?.signal;
        return new Promise<ContentExtractionResponse>((resolve) => {
          extractOptions?.signal?.addEventListener('abort', () => {
            resolve({
              ok: false,
              requestId: request.id,
              error: { code: 'EXTRACTION_CANCELLED', message: 'cancelled' },
            });
          });
        });
      },
    });
    const runId = 'run-page-cancel-0001';
    const pending = router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page', runId }));
    await vi.waitFor(() => expect(seenSignal).toBeDefined());
    const cancel = await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE_CANCEL, { runId }));
    expect(cancel).toMatchObject({ ok: true, data: { cancelled: true } });
    expect(seenSignal?.aborted).toBe(true);
    const response = await pending;
    expect(response).toMatchObject({ ok: false, error: { code: 'EXTRACTION_CANCELLED' } });
    expect(storage.getSnapshot().history).toHaveLength(0);
    const diagnostics = await router.handle(req(REQUEST_TYPES.DIAGNOSTICS_GET));
    if (!diagnostics.ok) throw new Error('expected success');
    expect(DiagnosticsDataSchema.parse(diagnostics.data).page).toMatchObject({
      lastOperation: 'page.analyze',
      lastErrorCode: 'EXTRACTION_CANCELLED',
      lastErrorAt: '2026-02-01T12:00:00.000Z',
    });
    const unknown = await router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE_CANCEL, { runId: 'run-page-unknown-1' }),
    );
    expect(unknown).toMatchObject({ ok: true, data: { cancelled: false } });

    const cancelledReply = createHarness({
      extract: async (_tabId, request) => ({
        ok: false,
        requestId: request.id,
        error: { code: 'EXTRACTION_CANCELLED', message: 'Cancelled by page layer.' },
      }),
    });
    const cancelledResponse = await cancelledReply.router.handle(
      req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }),
    );
    expect(cancelledResponse).toMatchObject({
      ok: false,
      error: { code: 'EXTRACTION_CANCELLED' },
    });
  });

  it('skips history when history is disabled and clears existing entries when it is turned off', async () => {
    const { router, storage } = createHarness();
    const first = await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }));
    expect(first.ok).toBe(true);
    expect(storage.listHistory()).toHaveLength(1);

    const disable = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { historyEnabled: false } }),
    );
    expect(disable).toMatchObject({ ok: true });
    expect(storage.listHistory()).toHaveLength(0);

    const second = await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }));
    if (!second.ok) throw new Error('expected success');
    expect(PageAnalysisDataSchema.parse(second.data).historyEntryId).toBeNull();
    expect(storage.listHistory()).toHaveLength(0);

    const list = await router.handle(req(REQUEST_TYPES.HISTORY_LIST, {}));
    expect(list).toMatchObject({
      ok: true,
      data: { entries: [], total: 0, historyEnabled: false },
    });
  });
});

describe('extension router — language, vocabulary, settings and history', () => {
  it('analyses pasted text within the configured character limit and sanitises its source URL', async () => {
    const { router, storage } = createHarness();
    await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { processingCharLimit: 5_000 } }),
    );
    const longText =
      'The students review their notes carefully before the seminar each week. '.repeat(90);
    const response = await router.handle(
      req(REQUEST_TYPES.LANGUAGE_ANALYZE, {
        text: longText,
        title: '  Draft essay  ',
        sourceUrl: 'https://example.test/drafts/one?token=abc#intro',
      }),
    );
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('expected success');
    const data = response.data as {
      language: { summary: { truncated: boolean; characters: number }; language: { code: string } };
      historyEntryId: string | null;
    };
    expect(data.language.language.code).toBe('en');
    expect(data.language.summary.truncated).toBe(true);
    expect(data.language.summary.characters).toBeLessThanOrEqual(5_000);
    expect(data.historyEntryId).not.toBeNull();
    const entry = storage.listHistory()[0]!;
    expect(entry).toMatchObject({
      title: 'Draft essay',
      url: 'https://example.test/drafts/one',
      source: 'text',
    });
  });

  it('looks up vocabulary, manages the saved list and reports duplicates', async () => {
    const { router } = createHarness();
    const lookup = await router.handle(
      req(REQUEST_TYPES.VOCABULARY_LOOKUP, {
        word: 'careful',
        context: 'The summary is careful and clear.',
      }),
    );
    expect(lookup.ok).toBe(true);
    if (!lookup.ok) throw new Error('expected success');
    expect(lookup.data).toMatchObject({
      lookup: { status: 'found', normalized: 'careful', partOfSpeechHint: 'likely-adjective' },
    });

    const unknown = await router.handle(req(REQUEST_TYPES.VOCABULARY_LOOKUP, { word: 'zzqxwv' }));
    expect(unknown).toMatchObject({
      ok: true,
      data: { lookup: { status: 'unknown', entries: [] } },
    });

    const add = await router.handle(
      req(REQUEST_TYPES.VOCABULARY_ADD, { word: 'Careful', note: 'adjective' }),
    );
    expect(add.ok).toBe(true);
    if (!add.ok) throw new Error('expected success');
    const added = add.data as {
      item: { id: string; word: string; note: string | null };
      added: boolean;
    };
    expect(added.added).toBe(true);
    expect(added.item).toMatchObject({ word: 'careful', note: 'adjective' });

    const duplicate = await router.handle(
      req(REQUEST_TYPES.VOCABULARY_ADD, { word: '  careful ' }),
    );
    expect(duplicate).toMatchObject({ ok: true, data: { added: false } });

    const invalid = await router.handle(req(REQUEST_TYPES.VOCABULARY_ADD, { word: '123' }));
    expect(invalid).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

    const list = await router.handle(req(REQUEST_TYPES.VOCABULARY_LIST));
    expect(list.ok).toBe(true);
    if (!list.ok) throw new Error('expected success');
    expect((list.data as { items: unknown[] }).items).toHaveLength(1);

    const removed = await router.handle(
      req(REQUEST_TYPES.VOCABULARY_REMOVE, { id: added.item.id }),
    );
    expect(removed).toMatchObject({ ok: true, data: { removed: true } });
    const removedAgain = await router.handle(
      req(REQUEST_TYPES.VOCABULARY_REMOVE, { id: added.item.id }),
    );
    expect(removedAgain).toMatchObject({ ok: true, data: { removed: false } });
  });

  it('validates settings patches, lists and clears history, and resets all data', async () => {
    const { router, storage } = createHarness();
    const initial = await router.handle(req(REQUEST_TYPES.SETTINGS_GET));
    expect(initial).toMatchObject({
      ok: true,
      data: { settings: { theme: 'system', historyEnabled: true, maxHistoryEntries: 25 } },
    });

    const invalid = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { processingCharLimit: 10 } }),
    );
    expect(invalid).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    const conflicting = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, {
        patch: { historyEnabled: false, maxHistoryEntries: 5 },
      }),
    );
    expect(conflicting).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    const updated = await router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { theme: 'dark', maxHistoryEntries: 10 } }),
    );
    expect(updated).toMatchObject({
      ok: true,
      data: { settings: { theme: 'dark', maxHistoryEntries: 10 } },
    });

    await router.handle(req(REQUEST_TYPES.PAGE_ANALYZE, { scope: 'page' }));
    await router.handle(
      req(REQUEST_TYPES.LANGUAGE_ANALYZE, {
        text: 'She go to the library every day.',
        title: 'One',
      }),
    );
    await router.handle(
      req(REQUEST_TYPES.LANGUAGE_ANALYZE, {
        text: 'They have went to the museum twice this month.',
        title: 'Two',
      }),
    );

    const limited = await router.handle(req(REQUEST_TYPES.HISTORY_LIST, { limit: 2 }));
    expect(limited.ok).toBe(true);
    if (!limited.ok) throw new Error('expected success');
    const limitedData = limited.data as {
      entries: Array<{ id: string; title: string }>;
      total: number;
      historyEnabled: boolean;
    };
    expect(limitedData.entries).toHaveLength(2);
    expect(limitedData.total).toBe(3);
    expect(limitedData.historyEnabled).toBe(true);

    const deleted = await router.handle(
      req(REQUEST_TYPES.HISTORY_DELETE, { id: limitedData.entries[0]!.id }),
    );
    expect(deleted).toMatchObject({ ok: true, data: { deleted: true } });
    const deletedMissing = await router.handle(
      req(REQUEST_TYPES.HISTORY_DELETE, { id: 'not-there' }),
    );
    expect(deletedMissing).toMatchObject({ ok: true, data: { deleted: false } });

    await router.handle(req(REQUEST_TYPES.VOCABULARY_ADD, { word: 'lucid' }));
    const reset = await router.handle(req(REQUEST_TYPES.DATA_RESET));
    expect(reset).toMatchObject({
      ok: true,
      data: {
        reset: true,
        settings: { theme: 'system', historyEnabled: true, maxHistoryEntries: 25 },
      },
    });
    expect(storage.listHistory()).toHaveLength(0);
    expect(storage.listVocabulary()).toHaveLength(0);
    const cleared = await router.handle(req(REQUEST_TYPES.HISTORY_CLEAR));
    expect(cleared).toMatchObject({ ok: true, data: { cleared: 0 } });
  });

  it('maps storage failures to STORAGE_ERROR without crashing the worker', async () => {
    const backend = new MemoryBackend();
    const harness = createHarness({ backend });
    await harness.router.handle(req(REQUEST_TYPES.PING));
    (backend as unknown as { set: (key: string, value: unknown) => Promise<void> }).set =
      async () => {
        throw new Error('disk full');
      };
    const failed = await harness.router.handle(
      req(REQUEST_TYPES.SETTINGS_UPDATE, { patch: { theme: 'dark' } }),
    );
    expect(failed).toMatchObject({ ok: false, error: { code: 'STORAGE_ERROR' } });
    const settings = await harness.router.handle(req(REQUEST_TYPES.SETTINGS_GET));
    expect(settings).toMatchObject({ ok: true, data: { settings: { theme: 'system' } } });
  });
});
