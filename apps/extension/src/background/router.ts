import {
  CONTENT_PROTOCOL_VERSION,
  ContentExtractionRequestSchema,
  ContentExtractionResponseSchema,
  ExtensionRequestSchema,
  InferenceContentSchema,
  InferenceModelsDataSchema,
  InferenceResultSchema,
  InferenceRunDataSchema,
  InferenceStatusDataSchema,
  LIMITS,
  MESSAGE_PROTOCOL_VERSION,
  PageDocumentSchema,
  type ContentExtractionRequest,
  type ContentExtractionResponse,
  type DiagnosticsData,
  type ExtensionErrorCode,
  type ExtensionRequest,
  type ExtensionResponse,
  type InferenceMode,
  type PageAnalysisData,
  type PageContext,
  type Pong,
} from '@lexion/contracts';
import { analyzeText, lookupVocabulary, type AnalyzeTextOptions } from '@lexion/language-engine';
import {
  InferenceProviderError,
  createDeterministicLocalProvider,
  createOllamaLoopbackProvider,
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  discoverLoopbackModels,
  filterInferenceInput,
  type InferenceProvider,
  type OllamaDiscoveryResult,
} from '@lexion/inference-engine';
import {
  assessPageAccessibility,
  createDefaultExtractionOptions,
  documentToAnalysisText,
  sanitizeUrlForRecord,
} from '@lexion/page-intelligence';
import { StorageError, type StorageService } from '@lexion/storage';
import { waitForAbortable } from '../shared/client';

export class RouterError extends Error {
  constructor(
    public readonly code: ExtensionErrorCode,
    message: string,
    public readonly details: string | null = null,
  ) {
    super(message);
    this.name = 'RouterError';
  }
}

export interface RouterTab {
  tabId: number;
  title: string;
  url: string;
  windowId: number;
}

export interface RouterTabs {
  getActiveTab(): Promise<RouterTab | null>;
  getTab(tabId: number): Promise<RouterTab | null>;
}

export interface RouterContentClient {
  /** Injects the content script if needed, sends the extraction request and validates the reply. */
  extract(
    tabId: number,
    request: ContentExtractionRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ContentExtractionResponse>;
}

export interface RouterInferenceOptions {
  deterministicProvider?: InferenceProvider;
  ollamaProvider?: InferenceProvider;
  ollamaEndpoint?: string;
  checkOllama?: (
    endpoint?: string,
    timeoutMs?: number,
  ) => Promise<{ available: boolean; endpoint: string; detail: string | null }>;
  discoverOllama?: (options: {
    endpoint?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }) => Promise<OllamaDiscoveryResult>;
}

export interface ExtensionRouterDeps {
  storage: StorageService;
  tabs: RouterTabs;
  content: RouterContentClient;
  extensionVersion: string;
  userAgent: string;
  now?: () => Date;
  idFactory?: () => string;
  browser?: { sidePanelSupported: boolean; scriptingSupported: boolean };
  analyzeOptions?: AnalyzeTextOptions;
  inference?: RouterInferenceOptions;
}

export interface ExtensionRouter {
  handle(raw: unknown): Promise<ExtensionResponse>;
}

interface PageDiagnostics {
  lastOperation: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCode: string | null;
}

function toStorageRouterError(error: unknown): RouterError {
  if (error instanceof RouterError) return error;
  if (error instanceof StorageError) {
    switch (error.code) {
      case 'INVALID_INPUT':
      case 'INVALID_PATCH':
        return new RouterError('INVALID_REQUEST', error.message);
      case 'NOT_FOUND':
        return new RouterError('NOT_FOUND', error.message);
      default:
        return new RouterError('STORAGE_ERROR', error.message);
    }
  }
  return new RouterError('UNKNOWN', 'An unexpected internal error occurred.');
}

/**
 * Pure request router shared by the real service worker and integration tests.
 * All chrome.* access is injected through `tabs` and `content`.
 */
export function createExtensionRouter(deps: ExtensionRouterDeps): ExtensionRouter {
  const now = deps.now ?? (() => new Date());
  const idFactory = deps.idFactory ?? (() => crypto.randomUUID());
  const analyzeOptions = deps.analyzeOptions ?? {};
  let initPromise: Promise<void> | null = null;
  let messageCount = 0;
  const activeInferenceRuns = new Map<string, AbortController>();
  const activePageRuns = new Map<string, AbortController>();
  const registerRun = (
    map: Map<string, AbortController>,
    keys: string[],
    controller: AbortController,
  ) => {
    for (const key of keys) map.set(key, controller);
  };
  const unregisterRun = (
    map: Map<string, AbortController>,
    keys: string[],
    controller: AbortController,
  ) => {
    for (const key of keys) {
      if (map.get(key) === controller) map.delete(key);
    }
  };
  const pageDiagnostics: PageDiagnostics = {
    lastOperation: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCode: null,
  };

  const ensureInitialized = async (): Promise<void> => {
    if (!initPromise) {
      initPromise = deps.storage.init().then(() => undefined);
    }
    await initPromise;
  };

  const settings = async () => deps.storage.getSnapshot().settings;

  const makeHistoryId = (): string => `h-${idFactory()}`.slice(0, 80);

  const resolveTab = async (tabId?: number): Promise<RouterTab> => {
    const tab =
      tabId !== undefined ? await deps.tabs.getTab(tabId) : await deps.tabs.getActiveTab();
    if (!tab) {
      throw new RouterError('NO_ACTIVE_TAB', 'No active browser tab is available to analyse.');
    }
    return tab;
  };

  const buildPageContext = (tab: RouterTab): PageContext => {
    const access = assessPageAccessibility(tab.url);
    let origin: string;
    try {
      origin = new URL(tab.url).origin.slice(0, 300);
      if (origin === 'null') origin = '';
    } catch {
      origin = '';
    }
    return {
      tabId: tab.tabId,
      title: (tab.title || '').slice(0, 300),
      url: sanitizeUrlForRecord(tab.url),
      origin,
      supported: access.supported,
      restriction: access.restriction,
    };
  };

  const recordPageSuccess = (operation: string): void => {
    pageDiagnostics.lastOperation = operation;
    pageDiagnostics.lastSuccessAt = now().toISOString();
  };

  const recordPageError = (operation: string, code: string): void => {
    pageDiagnostics.lastOperation = operation;
    pageDiagnostics.lastErrorAt = now().toISOString();
    pageDiagnostics.lastErrorCode = code;
  };

  const handlePageAnalyze = async (
    request: Extract<ExtensionRequest, { type: 'lexion.page.analyze' }>,
  ): Promise<PageAnalysisData> => {
    const operation =
      request.payload.scope === 'selection' ? 'page.analyze.selection' : 'page.analyze';
    const controller = new AbortController();
    const runKeys = [
      request.id,
      ...(request.payload.runId !== undefined ? [request.payload.runId] : []),
    ];
    registerRun(activePageRuns, runKeys, controller);
    try {
      const tab = await resolveTab(request.payload.tabId);
      const access = assessPageAccessibility(tab.url);
      if (!access.supported) {
        throw new RouterError(
          'UNSUPPORTED_PAGE',
          access.restriction ?? 'This page cannot be inspected by LEXION.',
        );
      }
      if (controller.signal.aborted) {
        throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
      }
      const currentSettings = await settings();
      const options = createDefaultExtractionOptions({
        scope: request.payload.scope,
        maxCharacters: currentSettings.processingCharLimit,
      });
      const contentRequest = ContentExtractionRequestSchema.parse({
        protocolVersion: CONTENT_PROTOCOL_VERSION,
        id: request.id,
        type: 'lexion.content.extract',
        payload: { options },
      });
      const rawResponse = await waitForAbortable(
        deps.content.extract(tab.tabId, contentRequest, {
          signal: controller.signal,
        }),
        controller.signal,
        () => new Error('Page analysis aborted.'),
      );
      if (controller.signal.aborted) {
        throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
      }
      const parsedResponse = ContentExtractionResponseSchema.safeParse(rawResponse);
      if (!parsedResponse.success) {
        throw new RouterError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          'The page interaction layer returned an invalid response. Reload the page and try again.',
        );
      }
      const response = parsedResponse.data;
      if (!response.ok) {
        if (response.error.code === 'NO_SELECTION') {
          throw new RouterError('NO_SELECTION', response.error.message);
        }
        if (response.error.code === 'UNSUPPORTED_PAGE') {
          throw new RouterError('UNSUPPORTED_PAGE', response.error.message);
        }
        if (response.error.code === 'INVALID_REQUEST') {
          throw new RouterError('INVALID_REQUEST', response.error.message);
        }
        if (response.error.code === 'EXTRACTION_CANCELLED') {
          throw new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
        }
        throw new RouterError('EXTRACTION_FAILED', response.error.message);
      }
      const document = PageDocumentSchema.parse(response.data);
      const analysisText =
        request.payload.scope === 'selection'
          ? (document.selection ?? '')
          : documentToAnalysisText(document, 'main').text;
      if (!analysisText.trim()) {
        throw new RouterError(
          'EXTRACTION_FAILED',
          request.payload.scope === 'selection'
            ? 'The selected text could not be read.'
            : 'No readable text was found on this page.',
        );
      }
      const language = analyzeText(analysisText, {
        ...analyzeOptions,
        maxChars: Math.min(
          analyzeOptions.maxChars ?? LIMITS.maxLanguageInput,
          currentSettings.processingCharLimit,
        ),
      });
      let historyEntryId: string | null = null;
      if (currentSettings.historyEnabled) {
        const entry = {
          id: makeHistoryId(),
          title: (document.title || tab.title || 'Untitled page').slice(0, LIMITS.maxTitleChars),
          url: sanitizeUrlForRecord(tab.url, LIMITS.maxUrlChars),
          source:
            request.payload.scope === 'selection' ? ('selection' as const) : ('page' as const),
          analyzedAt: now().toISOString(),
          characterCount: language.summary.characters,
          wordCount: language.summary.words,
          findingCount: language.summary.findingCount,
          languageCode: language.language.code,
          topFindings: language.findings.slice(0, 4).map((finding) => ({
            title: finding.title,
            category: finding.category,
            confidence: finding.confidence,
          })),
        };
        const { stored } = await deps.storage.addHistory(entry);
        historyEntryId = stored ? entry.id : null;
      }
      recordPageSuccess(operation);
      return { document, language, historyEntryId };
    } catch (error) {
      if (controller.signal.aborted) {
        const cancelled = new RouterError('EXTRACTION_CANCELLED', 'Page analysis was cancelled.');
        recordPageError(operation, cancelled.code);
        throw cancelled;
      }
      recordPageError(operation, error instanceof RouterError ? error.code : 'EXTRACTION_FAILED');
      throw error;
    } finally {
      unregisterRun(activePageRuns, runKeys, controller);
    }
  };

  const handleLanguageAnalyze = async (
    request: Extract<ExtensionRequest, { type: 'lexion.language.analyze' }>,
  ) => {
    const currentSettings = await settings();
    const language = analyzeText(request.payload.text, {
      ...analyzeOptions,
      maxChars: Math.min(
        analyzeOptions.maxChars ?? LIMITS.maxLanguageInput,
        currentSettings.processingCharLimit,
      ),
    });
    let historyEntryId: string | null = null;
    if (currentSettings.historyEnabled) {
      const entry = {
        id: makeHistoryId(),
        title: (request.payload.title?.trim() || 'Pasted text').slice(0, LIMITS.maxTitleChars),
        url: sanitizeUrlForRecord(request.payload.sourceUrl ?? '', LIMITS.maxUrlChars),
        source: 'text' as const,
        analyzedAt: now().toISOString(),
        characterCount: language.summary.characters,
        wordCount: language.summary.words,
        findingCount: language.summary.findingCount,
        languageCode: language.language.code,
        topFindings: language.findings.slice(0, 4).map((finding) => ({
          title: finding.title,
          category: finding.category,
          confidence: finding.confidence,
        })),
      };
      const { stored } = await deps.storage.addHistory(entry);
      historyEntryId = stored ? entry.id : null;
    }
    return { language, historyEntryId };
  };

  const inferenceProvider = (
    mode: InferenceMode,
    currentSettings?: { ollamaEndpoint: string; ollamaModel: string; inferenceTimeoutMs: number },
  ): InferenceProvider | null => {
    if (mode === 'off') return null;
    if (mode === 'deterministic-local') {
      return deps.inference?.deterministicProvider ?? createDeterministicLocalProvider();
    }
    if (deps.inference?.ollamaProvider) return deps.inference.ollamaProvider;
    return createOllamaLoopbackProvider({
      endpoint:
        deps.inference?.ollamaEndpoint ??
        currentSettings?.ollamaEndpoint ??
        DEFAULT_OLLAMA_ENDPOINT,
      model: currentSettings?.ollamaModel ?? DEFAULT_OLLAMA_MODEL,
      timeoutMs: currentSettings?.inferenceTimeoutMs,
    });
  };

  const discoveryFor = async (
    endpoint: string | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<OllamaDiscoveryResult> => {
    if (deps.inference?.discoverOllama) {
      return deps.inference.discoverOllama({ endpoint, timeoutMs, signal });
    }
    return discoverLoopbackModels({ endpoint, timeoutMs, signal });
  };

  const discoveryDetail = (
    discovery: OllamaDiscoveryResult,
    selectedModel: string | null,
    available: boolean,
  ): string | null => {
    if (!available) return discovery.detail ? discovery.detail.slice(0, 300) : null;
    if (!selectedModel) {
      return discovery.models.length > 0
        ? `Connected. ${discovery.models.length} installed model(s) reported by Ollama.`
        : 'Connected. No Ollama models are installed locally; install one in Ollama yourself (LEXION never downloads models).';
    }
    if (!discovery.models.includes(selectedModel)) {
      return discovery.models.length > 0
        ? `Connected. Selected model “${selectedModel}” is not installed locally; choose an installed model or keep deterministic-local mode.`
        : 'Connected. No Ollama models are installed locally; install one in Ollama yourself (LEXION never downloads models).';
    }
    return `Connected. Selected model “${selectedModel}” is installed locally.`;
  };

  const handleInferenceModels = async (
    request: Extract<
      ExtensionRequest,
      { type: 'lexion.inference.models' | 'lexion.inference.test' }
    >,
  ) => {
    const controller = new AbortController();
    const runId = 'runId' in request.payload ? request.payload.runId : undefined;
    const runKeys = [request.id, ...(runId !== undefined ? [runId] : [])];
    registerRun(activeInferenceRuns, runKeys, controller);
    try {
      const currentSettings = await settings();
      if (controller.signal.aborted) {
        throw new RouterError('INFERENCE_CANCELLED', 'Connection test was cancelled.');
      }
      const endpoint =
        request.payload.endpoint ??
        deps.inference?.ollamaEndpoint ??
        currentSettings.ollamaEndpoint;
      const selectedModel =
        request.type === 'lexion.inference.test' &&
        'model' in request.payload &&
        request.payload.model
          ? request.payload.model
          : currentSettings.ollamaModel;
      const started = Date.now();
      const discovery = await waitForAbortable(
        discoveryFor(
          endpoint,
          Math.min(currentSettings.inferenceTimeoutMs, 5_000),
          controller.signal,
        ),
        controller.signal,
        () => new Error('Connection test aborted.'),
      );
      if (controller.signal.aborted) {
        throw new RouterError('INFERENCE_CANCELLED', 'Connection test was cancelled.');
      }
      const elapsed = Math.max(0, Date.now() - started);
      const detail = discoveryDetail(discovery, selectedModel, discovery.available);
      return InferenceModelsDataSchema.parse({
        endpoint: discovery.endpoint.slice(0, 200),
        available: discovery.available,
        models: discovery.models,
        selectedModel: selectedModel.slice(0, 120),
        modelInstalled: discovery.available && discovery.models.includes(selectedModel),
        detail: detail ? `${detail} (${elapsed} ms)` : null,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new RouterError('INFERENCE_CANCELLED', 'Connection test was cancelled.');
      }
      throw error;
    } finally {
      unregisterRun(activeInferenceRuns, runKeys, controller);
    }
  };

  const inferenceStatus = async () => {
    const currentSettings = await settings();
    const mode = currentSettings.inferenceMode;
    const endpoint =
      deps.inference?.ollamaEndpoint ?? currentSettings.ollamaEndpoint ?? DEFAULT_OLLAMA_ENDPOINT;
    const selectedModel = currentSettings.ollamaModel;
    const timeoutMs = currentSettings.inferenceTimeoutMs;
    let ollama: { available: boolean; endpoint: string; detail: string | null };
    let models: string[] = [];
    if (mode === 'ollama-loopback') {
      try {
        if (deps.inference?.checkOllama) {
          ollama = await deps.inference.checkOllama(endpoint, Math.min(timeoutMs, 2_000));
        } else {
          const discovery = await discoveryFor(endpoint, Math.min(timeoutMs, 2_000), undefined);
          ollama = {
            available: discovery.available,
            endpoint: discovery.endpoint,
            detail: discoveryDetail(discovery, selectedModel, discovery.available),
          };
          models = discovery.models;
        }
      } catch {
        ollama = {
          available: false,
          endpoint,
          detail: 'Loopback availability check failed; deterministic local mode remains available.',
        };
      }
    } else {
      ollama = {
        available: false,
        endpoint,
        detail: 'Availability is checked only when loopback Ollama mode is selected.',
      };
    }
    return InferenceStatusDataSchema.parse({
      mode,
      localDeterministicAvailable: true,
      loopbackOnly: true,
      cloudFallback: false,
      ollama: {
        endpoint: ollama.endpoint.slice(0, 200),
        configured: mode === 'ollama-loopback',
        available: ollama.available,
        detail: ollama.detail ? ollama.detail.slice(0, 300) : null,
        models,
        selectedModel: selectedModel ? selectedModel.slice(0, 120) : null,
        timeoutMs,
      },
      disclosure:
        'Optional local AI assistance runs only after an explicit button press. Deterministic-local mode sends nothing over the network. Loopback Ollama mode contacts only 127.0.0.1/localhost/::1 and never falls back to a cloud provider. Sensitive patterns are redacted and inputs are bounded, but free text can still contain personal details—review before using a local model.',
    });
  };

  const handleInferenceRun = async (
    request: Extract<ExtensionRequest, { type: 'lexion.inference.run' }>,
  ) => {
    const controller = new AbortController();
    const runKeys = [
      request.id,
      ...(request.payload.runId !== undefined ? [request.payload.runId] : []),
    ];
    registerRun(activeInferenceRuns, runKeys, controller);
    let timedOut = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let cleanupTimeout = false;
    try {
      const currentSettings = await settings();
      if (controller.signal.aborted) {
        throw new RouterError('INFERENCE_CANCELLED', 'Local assistance was cancelled.');
      }
      if (currentSettings.inferenceMode === 'off') {
        throw new RouterError(
          'INFERENCE_DISABLED',
          'AI assistance is turned off in Settings. Enable deterministic-local assistance to use this panel.',
        );
      }
      if (request.payload.userInitiated !== true) {
        throw new RouterError(
          'INFERENCE_PRIVACY_BLOCKED',
          'AI assistance runs only after an explicit user action.',
        );
      }
      const filtered = filterInferenceInput({
        inputText: request.payload.inputText,
        ...(request.payload.context !== undefined ? { context: request.payload.context } : {}),
        ...(request.payload.question !== undefined ? { question: request.payload.question } : {}),
      });
      if (!filtered.fields.inputText.trim()) {
        throw new RouterError(
          'INFERENCE_PRIVACY_BLOCKED',
          'The filtered input is empty. Enter text that is not only a sensitive value.',
        );
      }
      const provider = inferenceProvider(currentSettings.inferenceMode, currentSettings);
      if (!provider) {
        throw new RouterError('INFERENCE_DISABLED', 'AI assistance is not available in this mode.');
      }
      const timeoutMs = Math.max(1_000, Math.min(120_000, currentSettings.inferenceTimeoutMs));
      timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      cleanupTimeout = true;
      const started = Date.now();
      try {
        const generated = await waitForAbortable(
          provider.generate(
            { task: request.payload.task, ...filtered.fields },
            { signal: controller.signal },
          ),
          controller.signal,
          () => new InferenceProviderError('PROVIDER_CANCELLED', 'Local inference was cancelled.'),
        );
        const content = InferenceContentSchema.parse(generated);
        const result = InferenceResultSchema.parse({
          task: request.payload.task,
          ...content,
          source: provider.id,
          validated: true,
        });
        const data = InferenceRunDataSchema.parse({
          result,
          provider: provider.id,
          model: provider.model,
          external: provider.external,
          durationMs: Math.max(0, Date.now() - started),
          privacy: {
            filtered: true,
            totalRedactions: filtered.privacy.totalRedactions,
            redactedCategories: filtered.privacy.redactedCategories,
            truncated: filtered.privacy.truncated,
            inputCharacters: filtered.privacy.inputCharacters,
            boundedCharacters: filtered.privacy.boundedCharacters,
            external: provider.external,
          },
        });
        return data;
      } catch (error) {
        if (error instanceof RouterError) throw error;
        if (error instanceof InferenceProviderError) {
          if (error.code === 'NETWORK_BLOCKED') {
            throw new RouterError('INFERENCE_PRIVACY_BLOCKED', error.message);
          }
          if (error.code === 'PROVIDER_CANCELLED') {
            if (timedOut) {
              throw new RouterError(
                'INFERENCE_UNAVAILABLE',
                'The selected loopback model did not respond within the configured timeout. Deterministic local assistance remains available in Settings; no cloud fallback was attempted.',
              );
            }
            throw new RouterError('INFERENCE_CANCELLED', 'Local assistance was cancelled.');
          }
          if (error.code === 'PROVIDER_TIMEOUT') {
            throw new RouterError(
              'INFERENCE_UNAVAILABLE',
              'The selected loopback model did not respond within the configured timeout. Deterministic local assistance remains available in Settings; no cloud fallback was attempted.',
            );
          }
          if (error.code === 'PROVIDER_UNAVAILABLE') {
            throw new RouterError(
              'INFERENCE_UNAVAILABLE',
              'The selected loopback model is not available. Deterministic local assistance remains available in Settings; no cloud fallback was attempted.',
            );
          }
          if (error.code === 'OUTPUT_TOO_LARGE' || error.code === 'OUTPUT_TOO_DEEP') {
            throw new RouterError(
              'INFERENCE_FAILED',
              'The provider response exceeded the local output budget and was discarded.',
            );
          }
          throw new RouterError(
            'INFERENCE_FAILED',
            'The provider response failed local validation and was discarded.',
          );
        }
        throw new RouterError(
          'INFERENCE_FAILED',
          'Local AI assistance failed validation. Nothing was stored or sent to a cloud service.',
        );
      }
    } finally {
      if (cleanupTimeout && timeout !== undefined) clearTimeout(timeout);
      unregisterRun(activeInferenceRuns, runKeys, controller);
    }
  };

  const dispatch = async (request: ExtensionRequest): Promise<unknown> => {
    switch (request.type) {
      case 'lexion.ping': {
        return {
          product: 'LEXION',
          protocolVersion: MESSAGE_PROTOCOL_VERSION,
          extensionVersion: deps.extensionVersion,
          initializedAt: deps.storage.getSnapshot().meta.createdAt,
        } satisfies Pong;
      }
      case 'lexion.page.context': {
        const tab = await resolveTab();
        return buildPageContext(tab);
      }
      case 'lexion.page.analyze':
        return handlePageAnalyze(request);
      case 'lexion.language.analyze':
        return handleLanguageAnalyze(request);
      case 'lexion.vocabulary.lookup': {
        const lookup = lookupVocabulary(request.payload.word, {
          ...(request.payload.context !== undefined ? { context: request.payload.context } : {}),
        });
        return { lookup };
      }
      case 'lexion.vocabulary.list':
        return { items: deps.storage.listVocabulary() };
      case 'lexion.vocabulary.add': {
        const { word, note } = request.payload;
        return deps.storage.addVocabulary({ word, ...(note !== undefined ? { note } : {}) });
      }
      case 'lexion.vocabulary.remove':
        return { removed: await deps.storage.removeVocabulary(request.payload.id) };
      case 'lexion.settings.get':
        return { settings: await settings() };
      case 'lexion.settings.update':
        return { settings: await deps.storage.updateSettings(request.payload.patch) };
      case 'lexion.history.list': {
        const currentSettings = await settings();
        const entries = deps.storage.listHistory(request.payload.limit);
        const total = deps.storage.listHistory().length;
        return { entries, total, historyEnabled: currentSettings.historyEnabled };
      }
      case 'lexion.history.delete':
        return { deleted: await deps.storage.deleteHistory(request.payload.id) };
      case 'lexion.history.clear':
        return { cleared: await deps.storage.clearHistory() };
      case 'lexion.data.reset': {
        await deps.storage.resetAll();
        return { reset: true, settings: await settings() };
      }
      case 'lexion.inference.run':
        return handleInferenceRun(request);
      case 'lexion.inference.status':
        return inferenceStatus();
      case 'lexion.inference.models':
      case 'lexion.inference.test':
        return handleInferenceModels(request);
      case 'lexion.inference.cancel': {
        const controller = activeInferenceRuns.get(request.payload.runId);
        if (!controller) return { cancelled: false };
        controller.abort();
        return { cancelled: true };
      }
      case 'lexion.page.cancel': {
        const controller = activePageRuns.get(request.payload.runId);
        if (!controller) return { cancelled: false };
        controller.abort();
        return { cancelled: true };
      }
      case 'lexion.diagnostics.get': {
        const snapshot = deps.storage.getSnapshot();
        const recovery = await deps.storage.getRecoveryInfo();
        const data: DiagnosticsData = {
          extensionVersion: deps.extensionVersion,
          protocolVersion: MESSAGE_PROTOCOL_VERSION,
          userAgent: deps.userAgent.slice(0, 400),
          initializedAt: snapshot.meta.createdAt,
          storage: {
            schemaVersion: snapshot.schemaVersion,
            recoveryCount: snapshot.meta.recoveryCount,
            lastRecoveryAt: snapshot.meta.lastRecoveryAt,
            historyCount: snapshot.history.length,
            vocabularyCount: snapshot.vocabulary.length,
          },
          page: { ...pageDiagnostics },
          messageCount,
          browser: {
            sidePanelSupported: deps.browser?.sidePanelSupported ?? false,
            scriptingSupported: deps.browser?.scriptingSupported ?? false,
          },
        };
        if (recovery) {
          // Recovery metadata is already reflected on snapshot.meta; kept here to exercise the read path.
          data.storage.recoveryCount = Math.max(data.storage.recoveryCount, recovery.recoveryCount);
        }
        return data;
      }
    }
  };

  return {
    async handle(raw: unknown): Promise<ExtensionResponse> {
      messageCount += 1;
      const parsed = ExtensionRequestSchema.safeParse(raw);
      if (!parsed.success) {
        const rawId =
          raw &&
          typeof raw === 'object' &&
          'id' in raw &&
          typeof (raw as { id?: unknown }).id === 'string'
            ? (raw as { id: string }).id
            : null;
        const requestId = rawId && /^[a-zA-Z0-9._:-]{8,128}$/.test(rawId) ? rawId : null;
        return {
          ok: false,
          requestId,
          error: {
            code: 'INVALID_REQUEST',
            message: 'The request did not match the LEXION message protocol.',
            details: parsed.error.issues[0]?.message ?? null,
          },
        };
      }
      const request = parsed.data;
      try {
        await ensureInitialized();
        const data = await dispatch(request);
        return { ok: true, requestId: request.id, data };
      } catch (error) {
        const routerError = toStorageRouterError(error);
        return {
          ok: false,
          requestId: request.id,
          error: {
            code: routerError.code,
            message: routerError.message.slice(0, 500),
            details: routerError.details ? routerError.details.slice(0, 500) : null,
          },
        };
      }
    },
  };
}
