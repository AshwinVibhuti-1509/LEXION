import {
  CONTENT_PROTOCOL_VERSION,
  ContentCancelRequestSchema,
  ContentExtractionRequestSchema,
  ContentExtractionResponseSchema,
  type ContentExtractionResponse,
} from '@lexion/contracts';
import {
  ExtractionCancelledError,
  captureSelectionFromWindow,
  createDefaultExtractionOptions,
  extractPageDocumentAsync,
} from '@lexion/page-intelligence';

/**
 * LEXION content interaction layer (content protocol v1).
 *
 * Injected on demand by the background worker through `chrome.scripting` under
 * the activeTab permission. It performs read-only extraction of the visible
 * document and the user's current selection. It never reads form values,
 * cookies, storage or clipboard contents and never executes page scripts.
 */
(function registerLexionContentLayer(): void {
  const scope = globalThis as typeof globalThis & { __lexionContentLayerVersion?: number };
  if (scope.__lexionContentLayerVersion === CONTENT_PROTOCOL_VERSION) return;
  scope.__lexionContentLayerVersion = CONTENT_PROTOCOL_VERSION;

  const errorResponse = (
    requestId: string | null,
    code:
      | 'INVALID_REQUEST'
      | 'NO_SELECTION'
      | 'UNSUPPORTED_PAGE'
      | 'EXTRACTION_FAILED'
      | 'EXTRACTION_CANCELLED',
    message: string,
  ): ContentExtractionResponse =>
    ContentExtractionResponseSchema.parse({
      ok: false,
      requestId,
      error: { code, message: message.slice(0, 300) },
    });

  const activeExtractions = new Map<string, AbortController>();

  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    const cancelParsed = ContentCancelRequestSchema.safeParse(message);
    if (cancelParsed.success) {
      const controller = activeExtractions.get(cancelParsed.data.payload.targetId);
      controller?.abort();
      sendResponse({ ok: true, cancelled: controller !== undefined });
      return false;
    }
    const parsed = ContentExtractionRequestSchema.safeParse(message);
    if (!parsed.success) {
      // Not a content-layer request; stay silent so other listeners can respond.
      return false;
    }
    const request = parsed.data;
    const controller = new AbortController();
    activeExtractions.set(request.id, controller);
    void (async () => {
      try {
        if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
          sendResponse(
            errorResponse(
              request.id,
              'UNSUPPORTED_PAGE',
              'LEXION can only read regular web pages.',
            ),
          );
          return;
        }
        const options = createDefaultExtractionOptions({ ...request.payload.options });
        const selection =
          options.scope === 'selection'
            ? captureSelectionFromWindow(document, window, options.maxCharacters)
            : null;
        if (controller.signal.aborted) throw new ExtractionCancelledError();
        if (options.scope === 'selection' && (!selection || !selection.text.trim())) {
          sendResponse(
            errorResponse(
              request.id,
              'NO_SELECTION',
              'Select some text on the page first, then choose “Analyse selection” again.',
            ),
          );
          return;
        }
        const documentModel = await extractPageDocumentAsync(document, options, selection, {
          signal: controller.signal,
          yieldEveryNodes: 200,
          timeSliceMs: 8,
        });
        if (controller.signal.aborted) throw new ExtractionCancelledError();
        sendResponse(
          ContentExtractionResponseSchema.parse({
            ok: true,
            requestId: request.id,
            data: documentModel,
          }),
        );
      } catch (error) {
        if (error instanceof ExtractionCancelledError || controller.signal.aborted) {
          sendResponse(
            errorResponse(request.id, 'EXTRACTION_CANCELLED', 'Page analysis was cancelled.'),
          );
          return;
        }
        sendResponse(
          errorResponse(
            request.id,
            'EXTRACTION_FAILED',
            'The page could not be read. Reload the page and try again.',
          ),
        );
      } finally {
        if (activeExtractions.get(request.id) === controller) {
          activeExtractions.delete(request.id);
        }
      }
    })();
    return true;
  });
})();
