/**
 * Speech-synthesis listening controller.
 *
 * Read-aloud playback is local to the browser's speech synthesizer where one
 * exists. No claim is made about voice availability, audio quality or
 * pronunciation accuracy, and playback never starts automatically.
 */

export type ListeningStatus = 'idle' | 'speaking' | 'paused' | 'ended' | 'unsupported' | 'error';

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  onend: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface SpeechSynthesizerLike {
  speak(utterance: SpeechUtteranceLike): void;
  cancel(): void;
  pause?(): void;
  resume?(): void;
  speaking?: boolean;
  paused?: boolean;
  getVoices?(): unknown[];
}

export interface ListeningPlayerOptions {
  synth?: SpeechSynthesizerLike | null;
  utteranceFactory?: (text: string) => SpeechUtteranceLike;
  lang?: string;
  rate?: number;
}

export interface ListeningState {
  status: ListeningStatus;
  rate: number;
  lastError: string | null;
  supported: boolean;
}

function defaultSynth(): SpeechSynthesizerLike | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { speechSynthesis?: SpeechSynthesizerLike })
    .speechSynthesis;
  return candidate ?? null;
}

function defaultUtterance(text: string): SpeechUtteranceLike {
  const Utterance = (
    globalThis as unknown as {
      SpeechSynthesisUtterance?: new (text: string) => SpeechUtteranceLike;
    }
  ).SpeechSynthesisUtterance;
  if (!Utterance) {
    return {
      text,
      lang: 'en-US',
      rate: 1,
      pitch: 1,
      volume: 1,
      onend: null,
      onerror: null,
    };
  }
  return new Utterance(text);
}

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.min(1.5, Math.max(0.5, Math.round(rate * 10) / 10));
}

export class ListeningPlayer {
  private readonly synth: SpeechSynthesizerLike | null;
  private readonly utteranceFactory: (text: string) => SpeechUtteranceLike;
  private readonly lang: string;
  private state: ListeningState;
  private readonly listeners = new Set<(state: ListeningState) => void>();
  private generation = 0;

  constructor(options: ListeningPlayerOptions = {}) {
    this.synth = options.synth === undefined ? defaultSynth() : options.synth;
    this.utteranceFactory = options.utteranceFactory ?? defaultUtterance;
    this.lang = options.lang ?? 'en-US';
    this.state = {
      status: this.synth ? 'idle' : 'unsupported',
      rate: clampSpeechRate(options.rate ?? 1),
      lastError: null,
      supported: this.synth !== null,
    };
  }

  getSnapshot(): ListeningState {
    return { ...this.state };
  }

  subscribe(listener: (state: ListeningState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(next: Partial<ListeningState>): void {
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener(this.getSnapshot());
  }

  setRate(rate: number): void {
    this.emit({ rate: clampSpeechRate(rate) });
  }

  /** Explicit user-triggered playback. Cancels any previous utterance. */
  play(text: string): boolean {
    if (!this.synth) {
      this.emit({
        status: 'unsupported',
        lastError:
          'Speech synthesis is not available in this browser. Read the transcript manually.',
      });
      return false;
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) {
      this.emit({ status: 'error', lastError: 'There is no listening text to read aloud.' });
      return false;
    }
    this.generation += 1;
    const generation = this.generation;
    try {
      this.synth.cancel();
    } catch {
      // Some synthesizers throw when idle; playback can still be attempted.
    }
    const utterance = this.utteranceFactory(clean.slice(0, 6_000));
    utterance.lang = this.lang;
    utterance.rate = this.state.rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.onend = () => {
      if (generation !== this.generation) return;
      this.emit({ status: 'ended', lastError: null });
    };
    utterance.onerror = () => {
      if (generation !== this.generation) return;
      this.emit({
        status: 'error',
        lastError: 'Read-aloud playback failed or was interrupted. Use the transcript instead.',
      });
    };
    this.emit({ status: 'speaking', lastError: null });
    try {
      this.synth.speak(utterance);
      return true;
    } catch {
      this.emit({
        status: 'error',
        lastError: 'Read-aloud playback could not start. Use the transcript instead.',
      });
      return false;
    }
  }

  pause(): void {
    if (!this.synth || this.state.status !== 'speaking') return;
    try {
      this.synth.pause?.();
      this.emit({ status: 'paused' });
    } catch {
      this.emit({ status: 'error', lastError: 'Playback could not be paused.' });
    }
  }

  resume(): void {
    if (!this.synth || this.state.status !== 'paused') return;
    try {
      this.synth.resume?.();
      this.emit({ status: 'speaking' });
    } catch {
      this.emit({ status: 'error', lastError: 'Playback could not be resumed.' });
    }
  }

  stop(): void {
    this.generation += 1;
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore cancellation failures; state still becomes idle.
      }
    }
    if (this.state.status !== 'unsupported') {
      this.emit({ status: 'idle', lastError: null });
    }
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
