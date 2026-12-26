import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Headphones,
  Lightbulb,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  LearningAnalyticsStore,
  recommendNextActivity,
  summarizeLearning,
  type AdaptiveRecommendation,
  type LearningState,
  type VocabularyOutcome,
} from '@lexion/learning-analytics';
import {
  ListeningPlayer,
  MANUAL_TRANSCRIPT_HINT,
  RECORDING_DISCLOSURE,
  RecordingController,
  SPEECH_RECOGNITION_DISCLOSURE,
  SpeechRecognitionController,
  matchTranscript,
  type ListeningState,
  type RecorderSnapshot,
  type RecognitionStatus,
  type TranscriptMatchResult,
} from '@lexion/speech-engine';
import { Alert, Badge, Button, ProgressBar, selectClass } from '@lexion/design-system';
import {
  STUDIO_ACTIVITIES,
  STUDIO_ADAPTIVE_CATALOG,
  getStudioActivity,
  validateStudioContent,
  type StudioActivity,
} from '../lib/studio-content';

interface RunnerResult {
  correct: boolean;
  detail: string;
}

const KIND_LABELS: Record<StudioActivity['kind'], string> = {
  listening: 'Listening comprehension',
  transcript: 'Transcript dictation',
  vocabulary: 'Vocabulary revision',
  grammar: 'Grammar reasoning',
  reading: 'Reading comprehension',
  mixed: 'Mixed review',
};

const KIND_ICONS = {
  listening: Headphones,
  transcript: Volume2,
  vocabulary: BookOpen,
  grammar: Lightbulb,
  reading: ClipboardList,
  mixed: Sparkles,
} as const;

const INITIAL_RECORDER_SNAPSHOT: RecorderSnapshot = {
  status: 'idle',
  elapsedMs: 0,
  mimeType: null,
  error: null,
  hasRecording: false,
  disclosure: RECORDING_DISCLOSURE,
};

function ListeningControls({ activity }: { activity: StudioActivity }) {
  const [player] = useState(() => new ListeningPlayer());
  const [snapshot, setSnapshot] = useState<ListeningState>(() => player.getSnapshot());

  useEffect(() => {
    const unsubscribe = player.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      player.dispose();
    };
  }, [player]);

  const supported = snapshot.supported;
  const status = snapshot.status;

  return (
    <div
      data-testid="listening-controls"
      className="space-y-2 rounded-lg border border-line bg-bg-tint/60 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={Play}
          data-testid="listening-play"
          onClick={() => player.play(activity.passage)}
        >
          Play passage
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={Pause}
          disabled={status !== 'speaking'}
          onClick={() => player.pause()}
        >
          Pause
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={status !== 'paused'}
          onClick={() => player.resume()}
        >
          Resume
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={Square}
          data-testid="listening-stop"
          disabled={status === 'idle' || status === 'unsupported' || status === 'ended'}
          onClick={() => player.stop()}
        >
          Stop
        </Button>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <span>Speed</span>
          <select
            className={selectClass}
            aria-label="Listening speed"
            value={snapshot.rate}
            onChange={(event) => player.setRate(Number(event.target.value))}
          >
            {[0.7, 0.85, 1, 1.15, 1.3].map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted" data-testid="listening-status">
        Playback: <strong className="font-semibold text-ink">{status}</strong>
        {snapshot?.lastError ? ` · ${snapshot.lastError}` : ''}
      </p>
      <p className="text-[11px] leading-relaxed text-muted">
        Read-aloud uses your browser’s speech synthesiser where one is available. Voice availability
        and quality vary, playback never starts automatically, and it is not a pronunciation
        assessment. If audio is unavailable, open the transcript below.
      </p>
      {!supported ? (
        <p className="text-xs text-warning">Speech synthesis is unavailable in this browser.</p>
      ) : null}
    </div>
  );
}

function TranscriptPractice({
  activity,
  transcriptText,
  onTranscriptChange,
}: {
  activity: StudioActivity;
  transcriptText: string;
  onTranscriptChange: (value: string) => void;
}) {
  const recorderRef = useRef<RecordingController | null>(null);
  const [recorder, setRecorder] = useState<RecorderSnapshot>(INITIAL_RECORDER_SNAPSHOT);
  const recognitionRef = useRef<SpeechRecognitionController | null>(null);
  const [recognitionEnabled, setRecognitionEnabled] = useState(false);
  const [recognitionStatus, setRecognitionStatus] = useState<RecognitionStatus>('disabled');
  const [recognitionError, setRecognitionError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new RecordingController();
    recorderRef.current = controller;
    const unsubscribe = controller.subscribe(setRecorder);
    return () => {
      unsubscribe();
      controller.dispose();
      recorderRef.current = null;
    };
  }, []);

  useEffect(
    () => () => {
      recognitionRef.current?.dispose();
      recognitionRef.current = null;
    },
    [],
  );

  const toggleRecognition = (enabled: boolean) => {
    recognitionRef.current?.dispose();
    recognitionRef.current = null;
    setRecognitionEnabled(enabled);
    setRecognitionError(null);
    if (!enabled) {
      setRecognitionStatus('disabled');
      return;
    }
    const controller = new SpeechRecognitionController({ enabled: true });
    recognitionRef.current = controller;
    setRecognitionStatus(controller.getStatus());
    controller.subscribe((status, error) => {
      setRecognitionStatus(status);
      setRecognitionError(error);
    });
  };

  const recorderStatus = recorder?.status ?? 'idle';

  return (
    <div className="space-y-3 rounded-lg border border-line bg-bg-tint/60 p-3">
      <div className="flex items-start gap-2 text-sm text-ink-soft">
        <Mic size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-ink">Microphone recording (optional)</p>
          <p className="text-xs leading-relaxed text-muted">{RECORDING_DISCLOSURE}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon={Mic}
          data-testid="recorder-start"
          disabled={recorderStatus === 'requesting' || recorderStatus === 'recording'}
          onClick={() => void recorderRef.current?.start()}
        >
          Start recording
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={Square}
          data-testid="recorder-stop"
          disabled={recorderStatus !== 'requesting' && recorderStatus !== 'recording'}
          onClick={() => recorderRef.current?.stop()}
        >
          Stop recording
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={Trash2}
          disabled={!recorder?.hasRecording && recorderStatus === 'idle'}
          onClick={() => recorderRef.current?.discard()}
        >
          Discard recording
        </Button>
      </div>
      <p className="text-xs text-muted" data-testid="recorder-status" aria-live="polite">
        Recorder: <strong className="font-semibold text-ink">{recorderStatus}</strong> ·{' '}
        {((recorder?.elapsedMs ?? 0) / 1000).toFixed(1)}s ·{' '}
        {recorder?.hasRecording ? 'buffer held in memory' : 'no recording stored'}
        {recorder?.error ? ` · ${recorder.error}` : ''}
      </p>

      <div className="border-t border-line pt-3">
        <label className="flex items-start gap-2.5 text-xs text-ink-soft">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--lx-accent)]"
            checked={recognitionEnabled}
            onChange={(event) => toggleRecognition(event.target.checked)}
            aria-label="Enable experimental browser speech recognition"
          />
          <span>
            <span className="block text-sm font-semibold text-ink">
              Enable experimental browser speech recognition
            </span>
            <span className="block leading-relaxed text-muted">
              {SPEECH_RECOGNITION_DISCLOSURE}
            </span>
          </span>
        </label>
        {recognitionEnabled ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={Mic}
              data-testid="recognition-start"
              disabled={recognitionStatus === 'listening'}
              onClick={() =>
                recognitionRef.current?.start((result) => {
                  if (result.transcript) onTranscriptChange(result.transcript.slice(0, 2_000));
                })
              }
            >
              Start speech recognition
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={Square}
              disabled={recognitionStatus !== 'listening'}
              onClick={() => recognitionRef.current?.stop()}
            >
              Stop speech recognition
            </Button>
            <span className="text-xs text-muted" data-testid="recognition-status">
              Recognition: <strong className="font-semibold text-ink">{recognitionStatus}</strong>
              {recognitionError ? ` · ${recognitionError}` : ''}
            </span>
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted" data-testid="recognition-status">
            Recognition: <strong className="font-semibold text-ink">disabled</strong> (default)
          </p>
        )}
      </div>

      <div className="space-y-1.5 border-t border-line pt-3">
        <label
          htmlFor={`transcript-${activity.id}`}
          className="block text-sm font-semibold text-ink"
        >
          Your transcript
        </label>
        <textarea
          id={`transcript-${activity.id}`}
          data-testid="transcript-input"
          className="min-h-20 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          maxLength={2_000}
          value={transcriptText}
          placeholder="Type what you heard, or use the optional controls above."
          onChange={(event) => onTranscriptChange(event.target.value)}
        />
        <p className="text-[11px] leading-relaxed text-muted">{MANUAL_TRANSCRIPT_HINT}</p>
      </div>
    </div>
  );
}

function StudioRunner({
  activity,
  store,
  onRecorded,
}: {
  activity: StudioActivity;
  store: LearningAnalyticsStore;
  onRecorded: () => void;
}) {
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [result, setResult] = useState<RunnerResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [transcriptText, setTranscriptText] = useState('');
  const [match, setMatch] = useState<TranscriptMatchResult | null>(null);
  const [showPassage, setShowPassage] = useState(false);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    startedAtRef.current = Date.now();
  }, [activity.id]);

  const hiddenByDefault = activity.transcriptMode || activity.kind === 'listening';
  const passageVisible = !hiddenByDefault || showPassage;

  const record = useCallback(
    (correct: boolean, detail: string) => {
      const session = store.startSession('studio');
      store.recordAttempt({
        sessionId: session.id,
        activityId: activity.id,
        exerciseType: `studio-${activity.kind}`,
        topic: activity.topic,
        skill: activity.skill,
        correctness: correct,
        errorCategory: correct ? 'none' : activity.errorCategory,
        durationMs: Math.min(
          30 * 60 * 1_000,
          startedAtRef.current > 0 ? Math.max(0, Date.now() - startedAtRef.current) : 0,
        ),
        hintsUsed: Math.min(20, hintsShown),
      });
      if (activity.vocabWord) {
        const outcome: VocabularyOutcome = correct
          ? hintsShown > 0
            ? 'review'
            : 'known'
          : 'again';
        store.recordVocabularyReview({
          word: activity.vocabWord,
          outcome,
          context: activity.passage.slice(0, 300),
        });
      }
      setResult({ correct, detail });
      onRecorded();
    },
    [activity, hintsShown, onRecorded, store],
  );

  const submitChoice = () => {
    setFormError(null);
    if (selectedChoice === null) {
      setFormError('Choose an answer before submitting.');
      return;
    }
    const correct = selectedChoice === activity.correctIndex;
    record(
      correct,
      correct
        ? `Correct. ${activity.explanation}`
        : `Not quite. The best answer is “${activity.choices[activity.correctIndex]}”. ${activity.explanation}`,
    );
  };

  const compareTranscript = () => {
    setFormError(null);
    if (!transcriptText.trim()) {
      setFormError('Type what you heard or use the optional speech controls first.');
      return;
    }
    const comparison = matchTranscript(activity.passage, transcriptText);
    setMatch(comparison);
    setShowPassage(true);
    const correct = comparison.tokenAccuracy >= 0.85;
    const percent = Math.round(comparison.tokenAccuracy * 100);
    record(
      correct,
      `Word-sequence overlap: ${percent}% (${comparison.matchedWords} of ${comparison.referenceWordCount} reference words matched in order). ${activity.explanation}`,
    );
  };

  const resetItem = () => {
    setSelectedChoice(null);
    setHintsShown(0);
    setResult(null);
    setFormError(null);
    setTranscriptText('');
    setMatch(null);
    setShowPassage(false);
    startedAtRef.current = Date.now();
  };

  const KindIcon = KIND_ICONS[activity.kind];

  return (
    <article
      data-testid="studio-runner"
      data-studio-activity={activity.id}
      className="min-w-0 space-y-4 rounded-lx-lg border border-line border-t-2 border-t-accent/70 bg-elevated p-4 text-ink shadow-card sm:p-5"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">
            <KindIcon size={12} aria-hidden="true" /> {KIND_LABELS[activity.kind]}
          </Badge>
          <Badge tone="peach">{activity.difficulty}</Badge>
          <Badge tone="neutral">{activity.skill}</Badge>
          <Badge tone="neutral">topic: {activity.topic}</Badge>
        </div>
        <h2 className="font-display text-xl font-bold leading-snug text-ink">{activity.title}</h2>
        <p className="text-sm leading-relaxed text-ink-soft">{activity.instructions}</p>
      </header>

      <ListeningControls activity={activity} />

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {activity.transcriptMode ? 'Reference transcript' : 'Passage'}
          </p>
          {hiddenByDefault ? (
            <Button
              size="sm"
              variant="ghost"
              icon={Eye}
              data-testid="toggle-passage"
              onClick={() => setShowPassage((value) => !value)}
            >
              {showPassage
                ? 'Hide transcript'
                : activity.transcriptMode
                  ? 'Show reference transcript'
                  : 'Show transcript fallback'}
            </Button>
          ) : null}
        </div>
        {passageVisible ? (
          <blockquote
            data-testid="studio-passage"
            className="rounded-lg border border-line bg-bg-tint/70 px-3.5 py-3 text-sm leading-relaxed text-ink-soft"
          >
            {activity.passage}
          </blockquote>
        ) : (
          <p className="rounded-lg border border-dashed border-line px-3.5 py-3 text-xs text-muted">
            {activity.transcriptMode
              ? 'Listen first. The reference transcript stays hidden until you compare or reveal it.'
              : 'Listen first. Open the transcript fallback if speech playback is unavailable.'}
          </p>
        )}
      </section>

      {activity.transcriptMode ? (
        <TranscriptPractice
          activity={activity}
          transcriptText={transcriptText}
          onTranscriptChange={setTranscriptText}
        />
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">{activity.question}</legend>
          <div className="space-y-1.5">
            {activity.choices.map((choice, index) => (
              <label
                key={choice}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-soft has-checked:border-accent has-checked:bg-accent-soft/40"
              >
                <input
                  type="radio"
                  name={`studio-choice-${activity.id}`}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--lx-accent)]"
                  value={index}
                  checked={selectedChoice === index}
                  disabled={result !== null}
                  onChange={() => setSelectedChoice(index)}
                />
                <span className="min-w-0 break-words">{choice}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {activity.transcriptMode ? (
        <p className="text-sm font-semibold text-ink">{activity.question}</p>
      ) : null}

      {formError ? (
        <Alert tone="warning" role="alert">
          {formError}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {activity.transcriptMode ? (
          <Button
            icon={CheckCircle2}
            data-testid="studio-compare"
            disabled={result !== null}
            onClick={compareTranscript}
          >
            {result ? 'Transcript compared' : 'Compare transcript'}
          </Button>
        ) : (
          <Button
            icon={CheckCircle2}
            data-testid="studio-submit"
            disabled={result !== null}
            onClick={submitChoice}
          >
            {result ? 'Answer submitted' : 'Submit answer'}
          </Button>
        )}
        <Button
          size="sm"
          variant="secondary"
          icon={Lightbulb}
          data-testid="studio-hint"
          disabled={hintsShown >= activity.hints.length}
          onClick={() => setHintsShown((count) => Math.min(activity.hints.length, count + 1))}
        >
          {hintsShown >= activity.hints.length
            ? 'All hints shown'
            : `Reveal hint ${hintsShown + 1} of ${activity.hints.length}`}
        </Button>
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={resetItem}>
          Try again
        </Button>
      </div>

      {hintsShown > 0 ? (
        <section
          data-testid="studio-hints"
          className="space-y-1.5 rounded-lg border border-line bg-bg-tint/60 px-3.5 py-3"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Hints · {hintsShown} of {activity.hints.length} revealed
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
            {activity.hints.slice(0, hintsShown).map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {match ? (
        <section
          data-testid="studio-transcript-match"
          className="space-y-1.5 rounded-lg border border-line bg-bg-tint/60 px-3.5 py-3 text-sm text-ink-soft"
        >
          <p className="font-semibold text-ink">
            Transcript comparison: {Math.round(match.tokenAccuracy * 100)}% word overlap (
            {match.matchedWords} of {match.referenceWordCount} reference words; your transcript has{' '}
            {match.transcriptWordCount} words)
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">
            {match.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {result ? (
        <section
          data-testid="studio-result"
          data-correct={result.correct ? 'true' : 'false'}
          aria-live="polite"
          className={
            result.correct
              ? 'flex items-start gap-2.5 rounded-lg border border-success/40 bg-success-soft px-3.5 py-3 text-sm text-success'
              : 'flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-3 text-sm text-warning'
          }
        >
          {result.correct ? (
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <XCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">{result.correct ? 'Correct' : 'Review this one'}</p>
            <p className="leading-relaxed">{result.detail}</p>
            <p className="text-xs opacity-90">
              Attempt recorded locally. Hints used: {hintsShown}. This practice record is not a
              grade or an assessment result.
            </p>
          </div>
        </section>
      ) : null}
    </article>
  );
}

export function PracticeStudio() {
  const [boot] = useState(() => {
    const store = new LearningAnalyticsStore();
    const initResult = store.init();
    return { store, initResult };
  });
  const { store, initResult } = boot;
  const [state, setState] = useState<LearningState>(() => store.getSnapshot());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastAttemptedId, setLastAttemptedId] = useState<string | null>(null);
  const [clock, setClock] = useState(() => new Date().toISOString());
  const [exportText, setExportText] = useState('');
  const [importText, setImportText] = useState('');
  const [dataMessage, setDataMessage] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const contentIssues = useMemo(() => validateStudioContent(), []);
  const summary = useMemo(() => summarizeLearning(state), [state]);
  const usage = store.getUsage();
  const selected = selectedId ? getStudioActivity(selectedId) : undefined;

  const recommendation: AdaptiveRecommendation | null = useMemo(() => {
    try {
      return recommendNextActivity(STUDIO_ADAPTIVE_CATALOG, state, {
        now: clock,
        previousActivityId: lastAttemptedId,
      });
    } catch {
      return null;
    }
  }, [clock, lastAttemptedId, state]);

  const syncState = useCallback(() => {
    setState(store.getSnapshot());
    setClock(new Date().toISOString());
  }, [store]);

  const handleRecorded = useCallback(() => {
    if (selectedId) setLastAttemptedId(selectedId);
    syncState();
  }, [selectedId, syncState]);

  const refreshRecommendation = () => {
    setClock(new Date().toISOString());
    syncState();
  };

  const handleExport = () => {
    setDataError(null);
    setDataMessage(null);
    try {
      setExportText(JSON.stringify(store.exportData(), null, 2));
      setDataMessage(
        'Analytics exported below. The export stays in this browser until you copy it.',
      );
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'Export failed.');
    }
  };

  const handleDownload = () => {
    if (!exportText) return;
    const blob = new Blob([exportText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'lexion-learning-export.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    setDataError(null);
    setDataMessage(null);
    if (!importText.trim()) {
      setDataError('Paste an exported analytics JSON payload first.');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(importText);
      const outcome = store.importData(parsed);
      syncState();
      setDataMessage(
        `Import complete: ${outcome.attempts} attempt(s) and ${outcome.vocabularyReviews} vocabulary review(s) stored (${outcome.duplicateAttempts} duplicate attempt id(s) skipped).`,
      );
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'Import failed.');
    }
  };

  const handleClear = () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        'Clear all Practice Studio analytics stored in this browser? This deletes attempts, sessions and vocabulary review history. It cannot be undone.',
      )
    ) {
      return;
    }
    setDataError(null);
    try {
      store.clearAll();
      syncState();
      setExportText('');
      setImportText('');
      setDataMessage('All Practice Studio analytics were deleted from this browser.');
    } catch (error) {
      setDataError(error instanceof Error ? error.message : 'Could not clear analytics.');
    }
  };

  const topicEntries = summary.topics;
  const vocabEntries = Object.entries(summary.vocabularyByWord).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  return (
    <div data-testid="practice-studio" className="min-w-0 space-y-5">
      <section className="lx-hero lx-paper-grid overflow-hidden space-y-3 rounded-lx-lg border border-line px-4 py-5 shadow-card sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
              <p className="lx-kicker">Practice Studio · original LEXION content</p>
              <span className="lx-folio text-[10px] tracking-[0.16em] text-muted">
                Vol. 01 · 13 activities
              </span>
            </div>
            <h2 className="font-display text-2xl font-extrabold leading-tight text-ink">
              Listen, reason, revise — with transparent local analytics.
            </h2>
            <p className="text-sm leading-relaxed text-ink-soft">
              Original listening, transcript, vocabulary, grammar and reading practice with
              explainable hints, a deterministic adaptive scheduler, optional speech tools and
              versioned local progress. Everything runs in this browser; there are no accounts and
              no external requests.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="accent" icon={ShieldCheck}>
                Local analytics · version 1
              </Badge>
              <Badge tone="peach" icon={Sparkles}>
                {STUDIO_ACTIVITIES.length} original studio activities
              </Badge>
              <Badge tone="neutral" icon={Headphones}>
                Speech tools optional
              </Badge>
            </div>
          </div>
          <div className="w-full max-w-xs space-y-2 rounded-lg border border-line border-t-2 border-t-accent/70 bg-elevated/90 px-3.5 py-3 shadow-card">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
              <p className="lx-kicker">Local progress</p>
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={refreshRecommendation}>
                Refresh
              </Button>
            </div>
            <ProgressBar
              value={summary.correctAttempts}
              max={Math.max(1, summary.totalAttempts)}
              label="Practice accuracy"
              tone="accent"
              size="md"
            />
            <p className="text-xs text-muted" data-testid="studio-progress">
              {summary.totalAttempts} attempt(s) · {Math.round(summary.accuracy * 100)}% accuracy ·{' '}
              {summary.vocabularyReviews} vocabulary review(s)
            </p>
            <p className="text-[11px] leading-relaxed text-muted">
              Stored only in this browser under <code>lexion.learning.analytics.v1</code>. Export,
              import or delete it below.
            </p>
          </div>
        </div>
      </section>

      {contentIssues.length > 0 ? (
        <Alert tone="danger" title="Studio content validation failed">
          <ul className="list-disc pl-4 text-xs">
            {contentIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {initResult.recovered ? (
        <Alert tone="warning" title="Local analytics recovered" role="status">
          <span data-testid="studio-recovery">
            {initResult.reason} A clean analytics store was created (recovery count{' '}
            {state.meta.recoveryCount}). Previous unreadable data could not be kept.
          </span>
        </Alert>
      ) : null}
      {initResult.readOnly ? (
        <Alert tone="warning" title="Local analytics are read-only" role="status">
          {initResult.reason} Newer-version data was left untouched.
        </Alert>
      ) : null}

      {dataMessage ? (
        <Alert tone="success" role="status">
          {dataMessage}
        </Alert>
      ) : null}
      {dataError ? (
        <Alert tone="danger" title="Analytics action failed" role="alert">
          {dataError}
        </Alert>
      ) : null}

      <section
        data-testid="studio-recommendation"
        className="min-w-0 space-y-3 rounded-lx-lg border border-line bg-elevated p-4 shadow-card sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Deterministic adaptive recommendation
            </p>
            <h2 className="font-display text-lg font-bold text-ink">
              {recommendation ? recommendation.activity.title : 'No recommendation available'}
            </h2>
            {recommendation ? (
              <p className="text-xs leading-relaxed text-muted">
                Mode: <strong className="text-ink">{recommendation.mode}</strong> · topic{' '}
                {recommendation.topic} · score {recommendation.score} · algorithm{' '}
                {recommendation.algorithm} · transparent heuristic, not a measurement of learning
                efficacy.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={refreshRecommendation}>
              Recompute
            </Button>
            {recommendation ? (
              <Button
                size="sm"
                icon={Play}
                data-testid="studio-start-recommended"
                onClick={() => setSelectedId(recommendation.activity.id)}
              >
                Start recommended activity
              </Button>
            ) : null}
          </div>
        </div>
        {recommendation ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">
              Topic history: {recommendation.mastery.attempts} attempt(s)
              {recommendation.mastery.lastPracticedAt
                ? ` · ${Math.round(recommendation.mastery.accuracy * 100)}% accuracy · last practised ${recommendation.mastery.daysSincePractice ?? 0} day(s) ago`
                : ' · not practised yet'}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">
              {recommendation.reasons.map((reason) => (
                <li key={`${reason.code}-${reason.explanation}`}>
                  <strong className="font-semibold text-ink">{reason.code}</strong>:{' '}
                  {reason.explanation}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section aria-label="Studio activities" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line pb-2">
          <div className="space-y-1">
            <p className="lx-kicker">
              <span
                aria-hidden="true"
                className="mr-2 inline-block h-px w-5 bg-accent align-middle"
              />
              Index
            </p>
            <h2 className="font-display text-lg font-bold text-ink">Choose an activity</h2>
          </div>
          <span className="lx-folio text-[10px] tracking-[0.14em] text-muted">
            {STUDIO_ACTIVITIES.length} entries
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STUDIO_ACTIVITIES.map((activity, index) => {
            const Icon = KIND_ICONS[activity.kind];
            const active = selectedId === activity.id;
            return (
              <button
                key={activity.id}
                type="button"
                data-testid={`studio-activity-${activity.id}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => setSelectedId(activity.id)}
                className={
                  active
                    ? 'flex min-w-0 items-start gap-2.5 rounded-lg border border-accent border-t-2 border-t-accent bg-accent-soft/50 px-3 py-2.5 text-left text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
                    : 'flex min-w-0 items-start gap-2.5 rounded-lg border border-line border-t-2 border-t-line-strong/50 bg-elevated px-3 py-2.5 text-left text-ink outline-none hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
                }
              >
                <span
                  aria-hidden="true"
                  className="lx-folio mt-0.5 shrink-0 text-[10px] text-muted"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <Icon size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{activity.title}</span>
                  <span className="block text-[11px] text-muted">
                    {KIND_LABELS[activity.kind]} · {activity.difficulty} · {activity.topic}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {selected ? (
        <StudioRunner
          key={selected.id}
          activity={selected}
          store={store}
          onRecorded={handleRecorded}
        />
      ) : (
        <p className="rounded-lg border border-dashed border-line px-4 py-4 text-sm text-muted">
          Pick an activity above or start the deterministic recommendation. Listening and transcript
          activities include read-aloud, optional microphone recording with immediate stop and
          cleanup, disabled-by-default speech recognition and manual transcript entry.
        </p>
      )}

      <section
        data-testid="studio-analytics"
        className="min-w-0 space-y-4 rounded-lx-lg border border-line bg-elevated p-4 shadow-card sm:p-5"
      >
        <div className="space-y-1 border-b border-line pb-3">
          <p className="lx-kicker">
            <span
              aria-hidden="true"
              className="mr-2 inline-block h-px w-5 bg-accent align-middle"
            />
            Notes
          </p>
          <h2 className="font-display text-lg font-bold text-ink">Progress & analytics</h2>
          <p className="text-xs leading-relaxed text-muted">
            Sessions, attempts, correctness, error categories, topic performance and vocabulary
            review history are stored locally with schema version 1. Invalid timestamps and
            duplicate ids are handled defensively. Nothing here is uploaded.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-muted">Attempts</p>
            <p className="font-display text-xl font-bold text-ink">{summary.totalAttempts}</p>
            <p className="text-[11px] text-muted">
              {summary.correctAttempts} correct · {Math.round(summary.accuracy * 100)}% accuracy
            </p>
          </div>
          <div className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-muted">Topics practised</p>
            <p className="font-display text-xl font-bold text-ink">{topicEntries.length}</p>
            <p className="text-[11px] text-muted">
              {summary.vocabularyReviews} vocabulary review record(s)
            </p>
          </div>
          <div className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-muted">Local storage</p>
            <p className="font-display text-xl font-bold text-ink">
              {usage.bytes.toLocaleString()} B
            </p>
            <p className="text-[11px] text-muted">
              limit {usage.maxBytes.toLocaleString()} B · trimmed {usage.trimmedAttempts} attempt(s)
            </p>
          </div>
        </div>

        {topicEntries.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-0 border-collapse text-left text-sm">
              <caption className="sr-only">Topic performance summary</caption>
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="py-2 pr-2 font-semibold">
                    Topic
                  </th>
                  <th scope="col" className="py-2 pr-2 font-semibold">
                    Attempts
                  </th>
                  <th scope="col" className="py-2 pr-2 font-semibold">
                    Accuracy
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    Error categories
                  </th>
                </tr>
              </thead>
              <tbody>
                {topicEntries.map((topic) => (
                  <tr key={topic.topic} className="border-b border-line/60 text-ink-soft">
                    <td className="py-2 pr-2 font-medium text-ink">{topic.topic}</td>
                    <td className="py-2 pr-2">
                      {topic.attempts} ({topic.correct} correct)
                    </td>
                    <td className="py-2 pr-2">{Math.round(topic.accuracy * 100)}%</td>
                    <td className="py-2 text-xs">
                      {Object.entries(topic.errorCategories)
                        .map(([category, count]) => `${category}: ${count}`)
                        .join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-muted">
            No attempts yet. Submit an activity to populate local analytics.
          </p>
        )}

        {vocabEntries.length > 0 ? (
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-ink">Vocabulary review history</h3>
            <ul className="flex flex-wrap gap-2">
              {vocabEntries.map(([word, entry]) => (
                <li
                  key={word}
                  className="rounded-full border border-line bg-bg-tint/60 px-3 py-1 text-xs text-ink-soft"
                >
                  <strong className="font-semibold text-ink">{word}</strong> · {entry.reviews}{' '}
                  review(s) · last: {entry.lastOutcome}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold text-ink">Export</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={Download} onClick={handleExport}>
                Create export
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={Download}
                disabled={!exportText}
                onClick={handleDownload}
              >
                Download JSON
              </Button>
            </div>
            <label htmlFor="studio-export" className="sr-only">
              Exported analytics JSON
            </label>
            <textarea
              id="studio-export"
              data-testid="studio-export-json"
              readOnly
              value={exportText}
              placeholder="Exported versioned analytics JSON appears here."
              className="min-h-32 w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink-soft outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </div>
          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold text-ink">Import</h3>
            <label htmlFor="studio-import" className="sr-only">
              Analytics JSON to import
            </label>
            <textarea
              id="studio-import"
              data-testid="studio-import-json"
              value={importText}
              placeholder="Paste a LEXION learning export JSON payload here."
              className="min-h-32 w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink-soft outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onChange={(event) => setImportText(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={Upload} onClick={handleImport}>
                Import JSON
              </Button>
              <Button size="sm" variant="danger" icon={Trash2} onClick={handleClear}>
                Delete all analytics
              </Button>
            </div>
            <p className="text-[11px] text-muted">
              Imports validate strictly and merge by id; duplicates are skipped. Export, import and
              deletion affect only this browser’s Practice Studio analytics.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
