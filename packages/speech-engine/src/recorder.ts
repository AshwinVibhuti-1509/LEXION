/**
 * Explicit, user-initiated microphone recording controller (M06).
 *
 * Recording never starts on construction or automatically. The visible state
 * progresses through idle -> requesting -> recording -> stopped/error.
 * `stop()` is synchronous and stops every MediaStreamTrack immediately, even
 * while a permission prompt is still pending. No audio is uploaded anywhere by
 * this module; buffered chunks are discarded when recording stops or fails.
 */

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'stopped' | 'error';

export interface MediaTrackLike {
  kind?: string;
  stop(): void;
}

export interface MediaStreamLike {
  getTracks(): MediaTrackLike[];
}

export interface MediaRecorderLike {
  state?: 'inactive' | 'recording' | 'paused';
  mimeType?: string;
  ondataavailable?: ((event: { data: Blob }) => void) | null;
  onstop?: (() => void) | null;
  onerror?: ((event: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
}

export interface RecordingBackend {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStreamLike>;
  createRecorder(stream: MediaStreamLike): MediaRecorderLike;
}

export interface RecorderSnapshot {
  status: RecorderStatus;
  elapsedMs: number;
  mimeType: string | null;
  error: string | null;
  hasRecording: boolean;
  /** Short disclosure suitable for visible UI. */
  disclosure: string;
}

export interface RecordingControllerOptions {
  backend?: RecordingBackend | null;
  now?: () => number;
  tickMs?: number;
  timesliceMs?: number;
  maxDurationMs?: number;
}

export const RECORDING_DISCLOSURE =
  'Recording starts only when you press Start recording. The browser may show a microphone permission prompt. Audio is held only temporarily while recording and is discarded when you stop, fail, reset or leave this session. No audio is uploaded or persisted.';

function defaultBackend(): RecordingBackend | null {
  if (typeof navigator === 'undefined') return null;
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') return null;
  const Recorder = (
    globalThis as unknown as { MediaRecorder?: new (stream: MediaStream) => MediaRecorderLike }
  ).MediaRecorder;
  if (!Recorder) return null;
  return {
    getUserMedia: (constraints) =>
      mediaDevices.getUserMedia(constraints) as Promise<MediaStreamLike>,
    createRecorder: (stream) => new Recorder(stream as unknown as MediaStream),
  };
}

export class RecordingController {
  private readonly backend: RecordingBackend | null;
  private readonly now: () => number;
  private readonly tickMs: number;
  private readonly timesliceMs: number;
  private readonly maxDurationMs: number;
  private status: RecorderStatus = 'idle';
  private startedAt: number | null = null;
  private stoppedAt: number | null = null;
  private stream: MediaStreamLike | null = null;
  private recorder: MediaRecorderLike | null = null;
  private chunks: Blob[] = [];
  private error: string | null = null;
  private resultBlob: Blob | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private cancelRequested = false;
  private generation = 0;
  private readonly listeners = new Set<(snapshot: RecorderSnapshot) => void>();

  constructor(options: RecordingControllerOptions = {}) {
    this.backend = options.backend === undefined ? defaultBackend() : options.backend;
    this.now = options.now ?? (() => Date.now());
    this.tickMs = Math.max(50, options.tickMs ?? 250);
    this.timesliceMs = Math.max(50, options.timesliceMs ?? 250);
    this.maxDurationMs = Math.max(1_000, options.maxDurationMs ?? 120_000);
  }

  getSnapshot(): RecorderSnapshot {
    const activeEnd = this.stoppedAt ?? this.now();
    const elapsedMs =
      this.startedAt === null
        ? 0
        : Math.max(0, Math.min(this.maxDurationMs, activeEnd - this.startedAt));
    return {
      status: this.status,
      elapsedMs,
      mimeType: this.recorder?.mimeType ?? null,
      error: this.error,
      hasRecording: this.resultBlob !== null,
      disclosure: RECORDING_DISCLOSURE,
    };
  }

  /** Internal lifecycle diagnostic used by regression tests to prove cleanup. */
  getBufferedChunkCount(): number {
    return this.chunks.length;
  }

  subscribe(listener: (snapshot: RecorderSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) listener(snapshot);
  }

  private clearTicker(): void {
    if (this.ticker !== null) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  private stopTracks(stream: MediaStreamLike | null = this.stream): void {
    if (!stream) return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Continue stopping remaining tracks.
      }
    }
    if (stream === this.stream) this.stream = null;
  }

  /** Explicit user action to start microphone capture. */
  async start(): Promise<boolean> {
    if (this.status === 'requesting' || this.status === 'recording') return false;
    if (!this.backend) {
      this.status = 'error';
      this.error =
        'Microphone recording is not available in this browser. Use manual transcript entry.';
      this.emit();
      return false;
    }
    // Invalidate any leftover callbacks from a previous stop/discard before
    // starting a fresh permission request generation.
    this.stopTracks();
    this.clearTicker();
    this.generation += 1;
    const generation = this.generation;
    this.cancelRequested = false;
    this.recorder = null;
    this.status = 'requesting';
    this.error = null;
    this.resultBlob = null;
    this.chunks = [];
    this.startedAt = null;
    this.stoppedAt = null;
    this.emit();

    let acquired: MediaStreamLike;
    try {
      acquired = await this.backend.getUserMedia({ audio: true });
    } catch {
      if (generation !== this.generation) {
        // A stale permission rejection must never overwrite a newer session.
        return false;
      }
      this.status = 'error';
      this.error =
        'Microphone permission was denied or no microphone was available. Manual transcript entry still works.';
      this.emit();
      return false;
    }

    if (generation !== this.generation || this.cancelRequested) {
      // The user pressed Stop (or a newer session started) while the prompt was
      // open: stop every acquired track immediately and leave current state alone.
      this.stopTracks(acquired);
      return false;
    }

    let recorder: MediaRecorderLike | null = null;
    try {
      this.stream = acquired;
      recorder = this.backend.createRecorder(acquired);
      this.recorder = recorder;
      const captureRecorder = recorder;
      captureRecorder.ondataavailable = (event) => {
        if (generation !== this.generation || this.recorder !== captureRecorder) return;
        if (event.data && event.data.size > 0) this.chunks.push(event.data);
      };
      captureRecorder.onerror = () => {
        if (generation !== this.generation || this.recorder !== captureRecorder) return;
        this.status = 'error';
        this.error = 'Recording failed. Stop and try again, or use manual transcript entry.';
        this.cleanupAfterFailure();
      };
      captureRecorder.onstop = () => {
        if (generation !== this.generation || this.recorder !== captureRecorder) return;
        this.finalizeStopped();
      };
      this.startedAt = this.now();
      this.stoppedAt = null;
      captureRecorder.start(this.timesliceMs);
      this.status = 'recording';
      this.clearTicker();
      this.ticker = setInterval(() => {
        if (this.status !== 'recording' || this.startedAt === null) return;
        if (this.now() - this.startedAt >= this.maxDurationMs) {
          this.stop();
          return;
        }
        this.emit();
      }, this.tickMs);
      this.emit();
      return true;
    } catch {
      this.stopTracks(acquired);
      if (this.recorder === recorder) this.recorder = null;
      if (generation !== this.generation) return false;
      this.status = 'error';
      this.error = 'Recording could not start. Use manual transcript entry instead.';
      this.emit();
      return false;
    }
  }

  private cleanupAfterFailure(): void {
    // Invalidate this recorder before stopping tracks so late dataavailable and
    // onstop callbacks cannot append or transition the failed session.
    this.generation += 1;
    this.clearTicker();
    this.stopTracks();
    this.recorder = null;
    this.chunks = [];
    this.resultBlob = null;
    this.stoppedAt = this.now();
    this.emit();
  }

  private finalizeStopped(): void {
    this.clearTicker();
    this.stopTracks();
    this.stoppedAt = this.now();
    // There is no playback/export/upload consumer. Discard the buffered audio
    // immediately after stopping so the disclosure remains truthful.
    this.resultBlob = null;
    this.chunks = [];
    this.recorder = null;
    this.status = 'stopped';
    this.emit();
  }

  /**
   * Immediate stop: stops all tracks synchronously and cancels any pending
   * permission request. Finalization of buffered audio occurs in `onstop`.
   */
  stop(): void {
    if (this.status === 'idle' || this.status === 'stopped' || this.status === 'error') return;
    this.cancelRequested = true;
    this.clearTicker();
    if (this.status === 'requesting') {
      // Invalidate the pending getUserMedia request; its late resolution only
      // stops its own tracks and never mutates this state.
      this.generation += 1;
      this.stopTracks();
      this.recorder = null;
      this.stoppedAt = this.now();
      this.status = 'stopped';
      this.emit();
      return;
    }
    const recorder = this.recorder;
    this.stopTracks();
    this.stoppedAt = this.now();
    if (!recorder) {
      this.status = 'stopped';
      this.emit();
      return;
    }
    // Keep this generation live until finalization so the recorder's final
    // dataavailable/onstop callbacks are accepted, while a new start() will
    // increment the generation and make all of these callbacks stale.
    this.status = 'stopped';
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // Recorder may already be inactive; cleanup still proceeds.
    }
    if (this.recorder === recorder) {
      queueMicrotask(() => {
        if (this.status === 'stopped' && this.recorder === recorder) {
          this.finalizeStopped();
        }
      });
    }
    this.emit();
  }

  /** Discards the in-memory recording and returns to idle. */
  discard(): void {
    if (this.status === 'recording' || this.status === 'requesting') this.stop();
    this.generation += 1;
    this.clearTicker();
    this.stopTracks();
    this.chunks = [];
    this.resultBlob = null;
    this.recorder = null;
    this.startedAt = null;
    this.stoppedAt = null;
    this.error = null;
    this.status = 'idle';
    this.emit();
  }

  dispose(): void {
    this.stop();
    this.generation += 1;
    this.clearTicker();
    this.stopTracks();
    this.chunks = [];
    this.resultBlob = null;
    this.recorder = null;
    this.listeners.clear();
  }
}
