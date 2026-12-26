/** Shared protocol and limit constants. These values are part of the public contract. */
export const MESSAGE_PROTOCOL_VERSION = 1 as const;
export const CONTENT_PROTOCOL_VERSION = 1 as const;
export const STORE_SCHEMA_VERSION = 1 as const;
export const DOCUMENT_SCHEMA_VERSION = 1 as const;
export const LANGUAGE_SCHEMA_VERSION = 1 as const;

export const PRODUCT_NAME = 'LEXION' as const;
export const PRODUCT_TAGLINE = 'Intelligence beyond the page.' as const;
export const DEFAULT_LABORATORY_URL = 'http://localhost:4173/' as const;
export const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434' as const;
export const DEFAULT_OLLAMA_MODEL = 'qwen3.5:9b' as const;
export const DEFAULT_INFERENCE_TIMEOUT_MS = 30_000;
export const MIN_INFERENCE_TIMEOUT_MS = 1_000;
export const MAX_INFERENCE_TIMEOUT_MS = 120_000;

export const LIMITS = {
  /** Hard ceiling for language input length (characters). */
  maxLanguageInput: 200_000,
  /** Default configurable webpage extraction ceiling. */
  defaultProcessingChars: 50_000,
  minProcessingChars: 5_000,
  maxProcessingChars: 60_000,
  maxDocumentBlocks: 600,
  maxListItems: 100,
  maxTableRows: 80,
  maxTableColumns: 12,
  maxSelectionChars: 20_000,
  maxHistoryEntries: 100,
  defaultHistoryEntries: 25,
  maxTitleChars: 240,
  maxUrlChars: 2_048,
  maxFindings: 80,
  maxParagraphs: 120,
  maxSentences: 400,
  maxWords: 12_000,
  maxAutomationActions: 24,
  defaultAutomationTimeoutMs: 4_000,
  defaultAutomationRetries: 2,
  maxAutomationRetries: 3,
} as const;
