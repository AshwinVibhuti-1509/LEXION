/**
 * Optional browser speech-recognition adapter (M06).
 *
 * Speech recognition is disabled by default. If the learner explicitly turns
 * it on, the adapter may create the browser's SpeechRecognition API, which can
 * depend on a browser vendor's cloud service and may not be available. The UI
 * always discloses this and manual transcript entry remains the primary
 * fallback. This module never ships audio anywhere itself.
 */

export const SPEECH_RECOGNITION_DISCLOSURE =
  'Browser speech recognition is off by default. If you enable it, some browsers send audio to an online speech service; availability and privacy depend on the browser. Typing your transcript manually always works.';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
}

export interface RecognitionOptions {
  /** Defaults to false. Recognition API is never created unless explicitly true. */
  enabled?: boolean;
  factory?: () => SpeechRecognitionLike | null;
  lang?: string;
}

export type RecognitionStatus = 'disabled' | 'idle' | 'listening' | 'finished' | 'error';

export const MANUAL_TRANSCRIPT_HINT =
  'Use manual transcript entry: listen or read the prompt, type what you heard, then compare your words with the reference transcript. Matching checks words only, not pronunciation.';

function defaultFactory(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export interface RecognitionResult {
  transcript: string;
  isFinal: boolean;
}

export function isSpeechRecognitionSupported(): boolean {
  return defaultFactory() !== null;
}

export class SpeechRecognitionController {
  private readonly enabled: boolean;
  private readonly factory: () => SpeechRecognitionLike | null;
  private readonly lang: string;
  private recognition: SpeechRecognitionLike | null = null;
  private status: RecognitionStatus;
  private lastError: string | null = null;
  private readonly listeners = new Set<(status: RecognitionStatus, error: string | null) => void>();

  constructor(options: RecognitionOptions = {}) {
    this.enabled = options.enabled === true;
    this.factory = options.factory ?? defaultFactory;
    this.lang = options.lang ?? 'en-US';
    this.status = this.enabled ? 'idle' : 'disabled';
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getStatus(): RecognitionStatus {
    return this.status;
  }

  getError(): string | null {
    return this.lastError;
  }

  subscribe(listener: (status: RecognitionStatus, error: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(next: RecognitionStatus, error: string | null = null): void {
    this.status = next;
    this.lastError = error;
    for (const listener of this.listeners) listener(next, error);
  }

  start(onResult: (result: RecognitionResult) => void): boolean {
    if (!this.enabled) {
      this.emit(
        'disabled',
        'Speech recognition is disabled by default. Enable it explicitly or use manual transcript entry.',
      );
      return false;
    }
    if (this.status === 'listening') return false;
    if (this.recognition) {
      try {
        this.recognition.abort?.();
      } catch {
        // Ignore stale recognizer cleanup failures.
      }
      this.recognition = null;
    }
    let recognition: SpeechRecognitionLike | null;
    try {
      recognition = this.factory();
    } catch {
      recognition = null;
    }
    if (!recognition) {
      this.emit(
        'error',
        'Browser speech recognition is unavailable. Type your transcript manually instead.',
      );
      return false;
    }
    this.recognition = recognition;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = this.lang;
    const isCurrent = (): boolean => this.recognition === recognition;
    recognition.onresult = (event) => {
      if (!isCurrent()) return;
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const alternative = result?.[0];
        if (alternative?.transcript) {
          onResult({ transcript: alternative.transcript, isFinal: Boolean(result.isFinal) });
        }
      }
    };
    recognition.onerror = (event) => {
      if (!isCurrent()) return;
      this.recognition = null;
      this.detach(recognition);
      this.emit(
        'error',
        `Speech recognition error${event.error ? ` (${event.error})` : ''}. Type your transcript manually instead.`,
      );
    };
    recognition.onend = () => {
      if (!isCurrent()) return;
      this.recognition = null;
      this.detach(recognition);
      if (this.status === 'listening') this.emit('finished');
    };
    try {
      recognition.start();
      if (!isCurrent()) return false;
      this.emit('listening');
      return true;
    } catch {
      this.recognition = null;
      this.detach(recognition);
      this.emit(
        'error',
        'Speech recognition could not start. Type your transcript manually instead.',
      );
      return false;
    }
  }

  private detach(recognition: SpeechRecognitionLike): void {
    try {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
    } catch {
      // Ignore adapters that reject handler cleanup.
    }
  }

  stop(): void {
    const recognition = this.recognition;
    this.recognition = null;
    if (recognition) {
      this.detach(recognition);
      try {
        recognition.stop();
      } catch {
        // Ignore stop failures.
      }
    }
    if (this.status === 'listening') this.emit('finished');
  }

  dispose(): void {
    const recognition = this.recognition;
    this.recognition = null;
    if (recognition) {
      this.detach(recognition);
      try {
        recognition.abort?.();
      } catch {
        // Ignore abort failures.
      }
    }
    this.listeners.clear();
  }
}
