import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ListeningPlayer,
  MANUAL_TRANSCRIPT_HINT,
  RECORDING_DISCLOSURE,
  RecordingController,
  SPEECH_RECOGNITION_DISCLOSURE,
  SpeechRecognitionController,
  clampSpeechRate,
  matchTranscript,
  normalizeTranscript,
  type MediaRecorderLike,
  type MediaStreamLike,
  type MediaTrackLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
  type SpeechSynthesizerLike,
  type SpeechUtteranceLike,
} from '@lexion/speech-engine';

afterEach(() => {
  vi.useRealTimers();
});

function fakeSynth() {
  const spoken: SpeechUtteranceLike[] = [];
  const synth: SpeechSynthesizerLike & { spoken: SpeechUtteranceLike[] } = {
    spoken,
    speak: vi.fn((utterance: SpeechUtteranceLike) => {
      spoken.push(utterance);
    }),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  return synth;
}

function utterance(text: string): SpeechUtteranceLike {
  return {
    text,
    lang: '',
    rate: 1,
    pitch: 1,
    volume: 1,
    onend: null,
    onerror: null,
  };
}

function fakeRecorderBackend() {
  const tracks: Array<{ kind?: string; stop: ReturnType<typeof vi.fn> }> = [];
  const stream: MediaStreamLike = {
    getTracks: () => tracks as unknown as MediaTrackLike[],
  };
  const start = vi.fn((_timeslice?: number) => {
    recorder.state = 'recording';
  });
  const stop = vi.fn(() => {
    recorder.state = 'inactive';
    recorder.onstop?.();
  });
  const recorder: MediaRecorderLike = {
    state: 'inactive',
    mimeType: 'audio/webm',
    ondataavailable: null,
    onstop: null,
    onerror: null,
    start,
    stop,
  };
  const createTrack = () => ({
    kind: 'audio',
    stop: vi.fn(),
  });
  const getUserMedia = vi.fn(async () => {
    tracks.push(createTrack());
    return stream;
  });
  return {
    tracks,
    stream,
    recorder,
    start,
    stop,
    backend: {
      getUserMedia,
      createRecorder: vi.fn(() => recorder),
    },
  };
}

function fakeRecognition() {
  const start = vi.fn();
  const stop = vi.fn();
  const abort = vi.fn();
  const recognition: SpeechRecognitionLike = {
    continuous: false,
    interimResults: false,
    lang: '',
    onresult: null,
    onerror: null,
    onend: null,
    start,
    stop,
    abort,
  };
  return Object.assign(recognition, { start, stop, abort });
}

describe('listening read-aloud player (M06)', () => {
  it('starts only on explicit play and reports state transitions', () => {
    const synth = fakeSynth();
    const player = new ListeningPlayer({ synth, utteranceFactory: utterance });
    expect(player.getSnapshot()).toMatchObject({ status: 'idle', supported: true });
    expect(synth.speak).not.toHaveBeenCalled();
    expect(player.play('  The   quiet library opens at nine.  ')).toBe(true);
    expect(player.getSnapshot().status).toBe('speaking');
    expect(synth.spoken[0]?.text).toBe('The quiet library opens at nine.');
    expect(synth.spoken[0]?.lang).toBe('en-US');
    const current = synth.spoken[0]!;
    current.onend?.();
    expect(player.getSnapshot().status).toBe('ended');
  });

  it('clamps rate, pauses, resumes, cancels and ignores stale callbacks', () => {
    const synth = fakeSynth();
    const player = new ListeningPlayer({ synth, utteranceFactory: utterance });
    player.setRate(9);
    expect(player.getSnapshot().rate).toBe(1.5);
    player.setRate(0.1);
    expect(player.getSnapshot().rate).toBe(0.5);
    expect(clampSpeechRate(Number.NaN)).toBe(1);
    player.setRate(1.1);
    player.play('First passage.');
    const first = synth.spoken[0]!;
    player.pause();
    expect(player.getSnapshot().status).toBe('paused');
    player.resume();
    expect(player.getSnapshot().status).toBe('speaking');
    player.play('Second passage.');
    expect(player.getSnapshot().status).toBe('speaking');
    first.onend?.();
    expect(player.getSnapshot().status).toBe('speaking');
    player.stop();
    expect(synth.cancel).toHaveBeenCalled();
    expect(player.getSnapshot().status).toBe('idle');
    synth.spoken[1]?.onerror?.({});
    expect(player.getSnapshot().status).toBe('idle');
  });

  it('handles unsupported synthesis and blank text without throwing', () => {
    const unsupported = new ListeningPlayer({ synth: null });
    expect(unsupported.getSnapshot().status).toBe('unsupported');
    expect(unsupported.play('Hello')).toBe(false);
    expect(unsupported.getSnapshot().lastError).toMatch(/Read the transcript manually/i);

    const synth = fakeSynth();
    const blank = new ListeningPlayer({ synth, utteranceFactory: utterance });
    expect(blank.play('   ')).toBe(false);
    expect(blank.getSnapshot().status).toBe('error');
    expect(synth.cancel).not.toHaveBeenCalled();
  });
});

describe('microphone recording controller (M06)', () => {
  it('starts only on request, exposes visible state, records chunks and stops tracks immediately', async () => {
    vi.useFakeTimers();
    let now = 1_000;
    const { tracks, recorder, backend } = fakeRecorderBackend();
    const controller = new RecordingController({
      backend,
      now: () => now,
      tickMs: 100,
      timesliceMs: 100,
    });
    expect(controller.getSnapshot().status).toBe('idle');
    expect(controller.getSnapshot().disclosure).toBe(RECORDING_DISCLOSURE);
    expect(tracks).toHaveLength(0);
    expect(backend.getUserMedia).not.toHaveBeenCalled();

    const states: string[] = [];
    controller.subscribe((snapshot) => states.push(snapshot.status));
    const startPromise = controller.start();
    expect(controller.getSnapshot().status).toBe('requesting');
    await startPromise;
    expect(controller.getSnapshot().status).toBe('recording');
    expect(recorder.start).toHaveBeenCalledWith(100);
    now = 1_450;
    vi.advanceTimersByTime(100);
    expect(controller.getSnapshot().elapsedMs).toBe(450);

    recorder.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/webm' }) });
    controller.stop();
    expect(controller.getSnapshot().status).toBe('stopped');
    expect(recorder.stop).toHaveBeenCalled();
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('stopped');
    expect(snapshot.hasRecording).toBe(false);
    expect(states).toEqual(expect.arrayContaining(['requesting', 'recording', 'stopped']));
    controller.dispose();
  });

  it('stops tracks belonging to a stream that resolves after the user pressed Stop', async () => {
    const { tracks, backend, recorder } = fakeRecorderBackend();
    const holder: { resolve?: (stream: MediaStreamLike) => void } = {};
    const pending = new Promise<MediaStreamLike>((resolve) => {
      holder.resolve = resolve;
    });
    const getTrack = { kind: 'audio', stop: vi.fn() };
    const lateStream: MediaStreamLike = {
      getTracks: () => [getTrack],
    };
    backend.getUserMedia.mockImplementation(() => pending);
    const controller = new RecordingController({ backend });
    const startPromise = controller.start();
    expect(controller.getSnapshot().status).toBe('requesting');
    controller.stop();
    expect(controller.getSnapshot().status).toBe('stopped');
    holder.resolve?.(lateStream);
    await startPromise;
    expect(getTrack.stop).toHaveBeenCalledTimes(1);
    expect(tracks).toHaveLength(0);
    expect(recorder.start).not.toHaveBeenCalled();
    expect(controller.getSnapshot().status).toBe('stopped');
  });

  it('reports permission denial and unsupported browsers honestly', async () => {
    const { backend } = fakeRecorderBackend();
    backend.getUserMedia.mockRejectedValue(new Error('NotAllowedError'));
    const denied = new RecordingController({ backend });
    expect(await denied.start()).toBe(false);
    expect(denied.getSnapshot().status).toBe('error');
    expect(denied.getSnapshot().error).toMatch(/permission was denied/i);

    const unsupported = new RecordingController({ backend: null });
    expect(await unsupported.start()).toBe(false);
    expect(unsupported.getSnapshot().status).toBe('error');
    expect(unsupported.getSnapshot().error).toMatch(/manual transcript/i);
  });

  it('discards in-memory recording data and handles errors cleanly', async () => {
    const { recorder, backend, tracks } = fakeRecorderBackend();
    const controller = new RecordingController({ backend });
    await controller.start();
    recorder.ondataavailable?.({ data: new Blob(['chunk']) });
    controller.stop();
    await Promise.resolve();
    expect(controller.getSnapshot().hasRecording).toBe(false);
    controller.discard();
    expect(controller.getSnapshot()).toMatchObject({
      status: 'idle',
      hasRecording: false,
      elapsedMs: 0,
    });

    await controller.start();
    expect(tracks.every((track) => track.stop.mock.calls.length >= 0)).toBe(true);
    recorder.onerror?.({});
    expect(controller.getSnapshot().status).toBe('error');
    expect(controller.getSnapshot().error).toMatch(/Recording failed/i);
    expect(tracks[tracks.length - 1]?.stop).toHaveBeenCalled();
  });

  it('D019: failure invalidates callbacks and discards buffered chunks before late events', async () => {
    const { recorder, backend, tracks } = fakeRecorderBackend();
    const controller = new RecordingController({ backend });
    await controller.start();
    const staleData = recorder.ondataavailable;
    const staleStop = recorder.onstop;
    staleData?.({ data: new Blob(['synthetic-audio']) });
    expect(controller.getBufferedChunkCount()).toBe(1);

    recorder.onerror?.({ type: 'synthetic-recorder-error' });
    expect(controller.getSnapshot().status).toBe('error');
    expect(controller.getBufferedChunkCount()).toBe(0);
    expect(controller.getSnapshot().hasRecording).toBe(false);
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);

    // Callbacks retained by the synthetic backend after failure are stale.
    staleData?.({ data: new Blob(['late-audio']) });
    staleStop?.();
    expect(controller.getBufferedChunkCount()).toBe(0);
    expect(controller.getSnapshot().status).toBe('error');

    controller.dispose();
    controller.dispose();
    expect(controller.getBufferedChunkCount()).toBe(0);
  });
});

describe('speech lifecycle hardening (Mandate III Part A)', () => {
  it('ignores a stale permission rejection and never overwrites a newer active session', async () => {
    const { recorder, stream, backend: base } = fakeRecorderBackend();
    const holders: Array<{
      resolve?: (stream: MediaStreamLike) => void;
      reject?: (error: Error) => void;
    }> = [];
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStreamLike>((resolve, reject) => {
          holders.push({ resolve, reject });
        }),
    );
    const backend = {
      getUserMedia,
      createRecorder: vi.fn(() => recorder),
    };
    const controller = new RecordingController({ backend });
    const firstStart = controller.start();
    expect(holders).toHaveLength(1);
    expect(controller.getSnapshot().status).toBe('requesting');

    // Stop cancels the pending prompt; start a fresh session that records.
    controller.stop();
    expect(controller.getSnapshot().status).toBe('stopped');
    const secondStart = controller.start();
    expect(holders).toHaveLength(2);
    holders[1]?.resolve?.(stream);
    expect(await secondStart).toBe(true);
    expect(controller.getSnapshot().status).toBe('recording');
    expect(base.getUserMedia).not.toHaveBeenCalled();

    // A late permission rejection from the abandoned earlier prompt must not
    // turn the active recording into an error state.
    holders[0]?.reject?.(new Error('NotAllowedError'));
    expect(await firstStart).toBe(false);
    expect(controller.getSnapshot().status).toBe('recording');
    expect(controller.getSnapshot().error).toBeNull();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('stops late-resolving tracks after Stop and ignores stale recorder callbacks', async () => {
    const recorders: Array<ReturnType<typeof fakeRecorderBackend>['recorder']> = [];
    const tracks: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
    const streams: MediaStreamLike[] = [];
    let pendingResolve: ((stream: MediaStreamLike) => void) | undefined;
    const getUserMedia = vi.fn(async () => {
      if (pendingResolve) {
        return new Promise<MediaStreamLike>((resolve) => {
          pendingResolve = resolve;
        });
      }
      const track = { kind: 'audio', stop: vi.fn() };
      tracks.push(track);
      const stream: MediaStreamLike = { getTracks: () => [track as never] };
      streams.push(stream);
      return stream;
    });
    const backend = {
      getUserMedia,
      createRecorder: vi.fn(() => {
        const holder = fakeRecorderBackend();
        recorders.push(holder.recorder);
        return holder.recorder;
      }),
    };
    const controller = new RecordingController({ backend });
    expect(await controller.start()).toBe(true);
    expect(controller.getSnapshot().status).toBe('recording');
    const firstRecorder = recorders[0]!;
    const firstData = firstRecorder.ondataavailable;
    const firstStop = firstRecorder.onstop;
    const firstError = firstRecorder.onerror;

    controller.stop();
    await Promise.resolve();
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().status).toBe('stopped');

    // Start a fresh session; stale callbacks from the first recorder must be ignored.
    expect(await controller.start()).toBe(true);
    expect(controller.getSnapshot().status).toBe('recording');
    firstData?.({ data: new Blob(['stale-audio']) });
    firstError?.({});
    firstStop?.();
    expect(controller.getSnapshot().status).toBe('recording');
    expect(controller.getSnapshot().hasRecording).toBe(false);

    // Stop while a permission prompt is pending, then resolve it: its tracks stop.
    controller.stop();
    const lateTrack = { kind: 'audio', stop: vi.fn() };
    const lateStream = { getTracks: () => [lateTrack as never] };
    let resolvePending: ((stream: MediaStreamLike) => void) | undefined;
    backend.getUserMedia.mockImplementationOnce(
      () =>
        new Promise<MediaStreamLike>((resolve) => {
          resolvePending = resolve;
        }),
    );
    const pendingStart = controller.start();
    expect(controller.getSnapshot().status).toBe('requesting');
    controller.stop();
    resolvePending?.(lateStream);
    expect(await pendingStart).toBe(false);
    expect(lateTrack.stop).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().status).toBe('stopped');
    controller.dispose();
  });

  it('cleans up tracks, recorder callbacks and pending promises on discard and dispose', async () => {
    let resolvePending: ((stream: MediaStreamLike) => void) | undefined;
    const lateTrack = { kind: 'audio', stop: vi.fn() };
    const backend = {
      getUserMedia: vi.fn(
        () =>
          new Promise<MediaStreamLike>((resolve) => {
            resolvePending = resolve;
          }),
      ),
      createRecorder: vi.fn(),
    };
    const controller = new RecordingController({ backend });
    const states: string[] = [];
    controller.subscribe((snapshot) => states.push(snapshot.status));
    const startPromise = controller.start();
    controller.discard();
    expect(controller.getSnapshot()).toMatchObject({
      status: 'idle',
      hasRecording: false,
      elapsedMs: 0,
    });
    resolvePending?.({ getTracks: () => [lateTrack as never] });
    expect(await startPromise).toBe(false);
    expect(lateTrack.stop).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().status).toBe('idle');
    expect(states).toEqual(['requesting', 'stopped', 'idle']);

    const { backend: activeBackend, tracks, recorder } = fakeRecorderBackend();
    const active = new RecordingController({ backend: activeBackend });
    await active.start();
    active.dispose();
    expect(tracks[0]?.stop).toHaveBeenCalledTimes(1);
    expect(active.getSnapshot().status).toBe('stopped');
    const received: string[] = [];
    active.subscribe((snapshot) => received.push(snapshot.status));
    recorder.ondataavailable?.({ data: new Blob(['after-dispose']) });
    recorder.onstop?.();
    recorder.onerror?.({});
    expect(received).toEqual([]);
    expect(active.getSnapshot().hasRecording).toBe(false);
  });

  it('ignores stale recognition handlers and detaches them on stop, error and dispose', () => {
    const created: Array<ReturnType<typeof fakeRecognition>> = [];
    const controller = new SpeechRecognitionController({
      enabled: true,
      factory: () => {
        const recognition = fakeRecognition();
        created.push(recognition);
        return recognition;
      },
    });
    const events: Array<{ transcript: string; isFinal: boolean }> = [];
    expect(controller.start((result) => events.push(result))).toBe(true);
    const first = created[0]!;
    const firstHandlers = {
      onresult: first.onresult,
      onerror: first.onerror,
      onend: first.onend,
    };
    expect(controller.getStatus()).toBe('listening');

    controller.stop();
    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(first.onresult).toBeNull();
    expect(first.onerror).toBeNull();
    expect(first.onend).toBeNull();
    expect(controller.getStatus()).toBe('finished');

    expect(controller.start((result) => events.push(result))).toBe(true);
    const second = created[1]!;
    // Late callbacks from the previous recognizer must not touch the new session.
    firstHandlers.onerror?.({ error: 'network' });
    firstHandlers.onend?.();
    firstHandlers.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript: 'stale' } } },
    } as unknown as SpeechRecognitionEventLike);
    expect(controller.getStatus()).toBe('listening');
    expect(events).toEqual([]);

    second.onerror?.({ error: 'not-allowed' });
    expect(controller.getStatus()).toBe('error');
    expect(second.onerror).toBeNull();
    expect(second.onend).toBeNull();
    // A follow-up end event after an error neither overwrites the error status
    // nor leaves handlers attached.
    second.onend?.();
    expect(controller.getStatus()).toBe('error');
    expect(controller.getError()).toMatch(/not-allowed/);
    controller.stop();
    expect(controller.getStatus()).toBe('error');
    expect(controller.getError()).toMatch(/not-allowed/);

    expect(controller.start(() => undefined)).toBe(true);
    const third = created[2]!;
    controller.dispose();
    expect(third.abort).toHaveBeenCalledTimes(1);
    expect(third.onresult).toBeNull();
    expect(third.onerror).toBeNull();
    expect(third.onend).toBeNull();
    third.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript: 'late' } } },
    } as unknown as SpeechRecognitionEventLike);
    expect(events).toEqual([]);
  });

  it('handles recognition start failures without leaving handlers attached', () => {
    const recognition = fakeRecognition();
    recognition.start.mockImplementation(() => {
      throw new Error('InvalidStateError');
    });
    const controller = new SpeechRecognitionController({
      enabled: true,
      factory: () => recognition,
    });
    expect(controller.start(() => undefined)).toBe(false);
    expect(controller.getStatus()).toBe('error');
    expect(controller.getError()).toMatch(/could not start/i);
    expect(recognition.onresult).toBeNull();
    expect(recognition.onerror).toBeNull();
    expect(recognition.onend).toBeNull();
    recognition.onend?.();
    expect(controller.getStatus()).toBe('error');
  });
});

describe('speech recognition and transcript matching (M06)', () => {
  it('keeps speech recognition disabled by default without touching the factory', () => {
    const factory = vi.fn(() => fakeRecognition());
    const controller = new SpeechRecognitionController({ factory });
    expect(controller.isEnabled()).toBe(false);
    expect(controller.getStatus()).toBe('disabled');
    expect(controller.start(() => undefined)).toBe(false);
    expect(factory).not.toHaveBeenCalled();
    expect(controller.getError()).toMatch(/disabled by default/i);
    expect(SPEECH_RECOGNITION_DISCLOSURE).toMatch(/off by default/i);
    expect(SPEECH_RECOGNITION_DISCLOSURE).toMatch(/online speech service/i);
    expect(MANUAL_TRANSCRIPT_HINT).toMatch(/not pronunciation/i);
  });

  it('uses recognition only on explicit enable and forwards final/interim transcripts', () => {
    const recognition = fakeRecognition();
    const controller = new SpeechRecognitionController({
      enabled: true,
      factory: () => recognition,
    });
    const results: Array<{ transcript: string; isFinal: boolean }> = [];
    expect(controller.start((result) => results.push(result))).toBe(true);
    expect(controller.getStatus()).toBe('listening');
    expect(recognition.start).toHaveBeenCalledTimes(1);
    const event = {
      resultIndex: 0,
      results: {
        length: 2,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript: 'The library opens at nine.', confidence: 0.8 },
        },
        1: { isFinal: false, length: 1, 0: { transcript: 'next' } },
      },
    } as unknown as SpeechRecognitionEventLike;
    recognition.onresult?.(event);
    expect(results).toEqual([
      { transcript: 'The library opens at nine.', isFinal: true },
      { transcript: 'next', isFinal: false },
    ]);
    recognition.onend?.();
    expect(controller.getStatus()).toBe('finished');
    controller.dispose();
  });

  it('handles unavailable recognition and browser errors with manual fallback guidance', () => {
    const unavailable = new SpeechRecognitionController({
      enabled: true,
      factory: () => null,
    });
    expect(unavailable.start(() => undefined)).toBe(false);
    expect(unavailable.getStatus()).toBe('error');
    expect(unavailable.getError()).toMatch(/Type your transcript manually/i);

    const recognition = fakeRecognition();
    const failing = new SpeechRecognitionController({
      enabled: true,
      factory: () => recognition,
    });
    failing.start(() => undefined);
    recognition.onerror?.({ error: 'network' });
    expect(failing.getStatus()).toBe('error');
    expect(failing.getError()).toMatch(/network/);
    expect(failing.getError()).toMatch(/manually/i);
  });

  it('compares transcript words deterministically without claiming acoustic assessment', () => {
    expect(normalizeTranscript('  “The library opens—at nine!” ')).toEqual([
      'the',
      'library',
      'opens',
      'at',
      'nine',
    ]);
    const exact = matchTranscript('The library opens at nine.', 'the library opens at nine');
    expect(exact.exactWordSequence).toBe(true);
    expect(exact.tokenAccuracy).toBe(1);
    expect(exact.method).toBe('token-lcs-v1');
    expect(exact.limitations.join(' ')).toMatch(/not an acoustic or phoneme-level/i);
    const partial = matchTranscript('The library opens at nine.', 'the library closes at noon');
    expect(partial.exactWordSequence).toBe(false);
    expect(partial.matchedWords).toBe(3);
    expect(partial.tokenAccuracy).toBeCloseTo(0.6, 5);
    const empty = matchTranscript('', 'anything');
    expect(empty.tokenAccuracy).toBe(0);
    expect(empty.exactWordSequence).toBe(false);
  });
});
