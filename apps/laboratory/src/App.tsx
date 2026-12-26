import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  GraduationCap,
  Headphones,
  MonitorPlay,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ThemePreference } from '@lexion/contracts';
import {
  EXERCISE_TYPE_LABELS,
  LAB_EXERCISES,
  validateLaboratoryFixtures,
  type ExerciseResponse,
} from '@lexion/test-fixtures';
import {
  Alert,
  Badge,
  BrandMark,
  Button,
  ProgressBar,
  SegmentedControl,
  ThemeSwitcher,
  applyThemeToDocument,
  watchSystemTheme,
  type SegmentedOption,
} from '@lexion/design-system';
import {
  createEmptyRecord,
  createInitialProgress,
  getRecord,
  loadProgress,
  saveProgress,
  summarizeProgress,
  type LabProgress,
} from './lib/progress';
import { ExerciseFields } from './components/ExerciseFields';
import { HintsPanel, ResultPanel } from './components/ExerciseFeedback';
import { DemoPanel } from './components/DemoPanel';
import { ExerciseNavigator } from './components/ExerciseNavigator';
import { CompletionView } from './components/CompletionView';
import { PracticeStudio } from './components/PracticeStudio';
import { STUDIO_ACTIVITIES, validateStudioContent } from './lib/studio-content';

type LabMode = 'learner' | 'demo';
type LabView = 'exercises' | 'studio';

const THEME_KEY = 'lexion.laboratory.theme';
const MODE_KEY = 'lexion.laboratory.mode';

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<LabMode>> = [
  { value: 'learner', label: 'Learner mode', icon: GraduationCap },
  { value: 'demo', label: 'Demonstration mode', icon: MonitorPlay },
];

function readPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preferences are optional; ignore storage failures.
  }
}

function initialTheme(): ThemePreference {
  const stored = readPreference(THEME_KEY);
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
}

function initialMode(): LabMode {
  return readPreference(MODE_KEY) === 'demo' ? 'demo' : 'learner';
}

const DIFFICULTY_LABELS: Record<string, string> = {
  foundation: 'Foundation',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export function App() {
  const [progress, setProgress] = useState<LabProgress>(() => loadProgress());
  const [theme, setTheme] = useState<ThemePreference>(() => initialTheme());
  const [mode, setMode] = useState<LabMode>(() => initialMode());
  const [view, setView] = useState<LabView>('exercises');
  const [epoch, setEpoch] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const lastExerciseRef = useRef<string | null>(null);

  const fixtureIssues = useMemo(() => validateLaboratoryFixtures(), []);
  const studioIssues = useMemo(() => validateStudioContent(), []);
  const summary = useMemo(() => summarizeProgress(progress), [progress]);

  const exercise = LAB_EXERCISES[progress.index] ?? LAB_EXERCISES[0]!;
  const record = getRecord(progress, exercise.id);
  const isLast = progress.index === LAB_EXERCISES.length - 1;

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    const apply = () => {
      applyThemeToDocument(theme);
    };
    apply();
    writePreference(THEME_KEY, theme);
    if (theme !== 'system') return;
    return watchSystemTheme(apply);
  }, [theme]);

  useEffect(() => {
    writePreference(MODE_KEY, mode);
  }, [mode]);

  useEffect(() => {
    if (progress.complete) return;
    if (lastExerciseRef.current !== null && lastExerciseRef.current !== exercise.id) {
      headingRef.current?.focus({ preventScroll: true });
    }
    lastExerciseRef.current = exercise.id;
  }, [exercise.id, progress.complete]);

  const updateResponse = useCallback(
    (updater: (previous: ExerciseResponse) => ExerciseResponse) => {
      const exerciseId = exercise.id;
      setProgress((previous) => {
        const current = getRecord(previous, exerciseId);
        if (current.submitted) return previous;
        return {
          ...previous,
          records: {
            ...previous.records,
            [exerciseId]: { ...current, response: updater(current.response) },
          },
        };
      });
    },
    [exercise.id],
  );

  const submitAnswer = useCallback(() => {
    const exerciseId = exercise.id;
    setNotice(null);
    setProgress((previous) => {
      const current = getRecord(previous, exerciseId);
      if (current.submitted) return previous;
      return {
        ...previous,
        records: { ...previous.records, [exerciseId]: { ...current, submitted: true } },
      };
    });
  }, [exercise.id]);

  const revealHint = useCallback(() => {
    const exerciseId = exercise.id;
    setProgress((previous) => {
      const current = getRecord(previous, exerciseId);
      const max = LAB_EXERCISES.find((item) => item.id === exerciseId)?.hints.length ?? 0;
      return {
        ...previous,
        records: {
          ...previous.records,
          [exerciseId]: { ...current, hintsShown: Math.min(max, current.hintsShown + 1) },
        },
      };
    });
  }, [exercise.id]);

  const resetExercise = useCallback(() => {
    const exerciseId = exercise.id;
    setProgress((previous) => ({
      ...previous,
      records: { ...previous.records, [exerciseId]: createEmptyRecord() },
    }));
    setEpoch((value) => value + 1);
    setNotice(`Exercise ${exerciseId} was reset. You can answer it again from a clean state.`);
  }, [exercise.id]);

  const resetSession = useCallback(() => {
    setProgress(createInitialProgress());
    setEpoch((value) => value + 1);
    setNotice('Session reset. All answers, hints and progress in this sandbox were cleared.');
  }, []);

  const goNext = useCallback(() => {
    setNotice(null);
    setProgress((previous) =>
      previous.index >= LAB_EXERCISES.length - 1
        ? { ...previous, complete: true }
        : { ...previous, index: previous.index + 1 },
    );
  }, []);

  const goPrevious = useCallback(() => {
    setNotice(null);
    setProgress((previous) => {
      if (previous.complete) return { ...previous, complete: false };
      return { ...previous, index: Math.max(0, previous.index - 1) };
    });
  }, []);

  const selectExercise = useCallback((exerciseId: string) => {
    const index = LAB_EXERCISES.findIndex((item) => item.id === exerciseId);
    if (index < 0) return;
    setNotice(null);
    setProgress((previous) => ({ ...previous, index, complete: false }));
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <a href="#lab-main" className="lx-skip-link">
        Skip to Laboratory content
      </a>

      <header className="lx-masthead sticky top-0 z-30">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark size="md" showTagline />
            <span className="hidden h-8 w-px bg-line sm:inline-block" aria-hidden="true" />
            <span className="hidden rounded-md border border-accent/25 bg-accent-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-accent-soft-ink sm:inline-flex">
              Laboratory
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              label="Laboratory mode"
              value={mode}
              options={MODE_OPTIONS}
              onChange={setMode}
            />
            <ThemeSwitcher value={theme} onChange={setTheme} size="md" />
          </div>
        </div>
      </header>

      <main
        id="lab-main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 outline-none sm:px-6"
      >
        <section className="lx-hero lx-paper-grid overflow-hidden rounded-lx-lg border border-line shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-5 px-4 py-5 sm:px-6 sm:py-6">
            <div className="min-w-0 max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                <p className="lx-kicker">LEXION Laboratory · Studio edition</p>
                <span className="lx-folio text-[10px] tracking-[0.16em] text-muted">
                  Vol. 01 · 1.0.0-rc.3
                </span>
              </div>
              <h1 className="font-display text-2xl font-extrabold leading-tight text-ink sm:text-3xl">
                Original exercises. Transparent grading. Observable automation.
              </h1>
              <p className="text-sm leading-relaxed text-ink-soft">
                An independent educational sandbox for practising English and watching the LEXION
                automation engine drive LEXION’s own fixtures through a visible, validated plan. It
                is not connected to any school, exam board, employer or assessment provider.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge tone="accent" icon={ShieldCheck}>
                  Local sandbox · on-device
                </Badge>
                <Badge tone="peach" icon={Sparkles}>
                  10 exercise types · {LAB_EXERCISES.length} original fixtures
                </Badge>
                <Badge tone="neutral" icon={Headphones}>
                  Practice Studio · {STUDIO_ACTIVITIES.length} original activities
                </Badge>
                <Badge tone="neutral" icon={FlaskConical}>
                  Not an assessment service
                </Badge>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-2 rounded-lg border border-line bg-elevated/90 px-3.5 py-3 shadow-card">
              <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                <p className="lx-kicker">Session progress</p>
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetSession}>
                  Reset session
                </Button>
              </div>
              <ProgressBar
                value={summary.submitted}
                max={summary.total}
                label="Exercises submitted"
                tone="accent"
                size="md"
              />
              <p className="font-display text-sm font-bold text-ink">
                {summary.submitted} of {summary.total} submitted · {summary.correct} correct
              </p>
              <p className="text-[11px] leading-relaxed text-muted">
                Progress is stored in this browser only. Resetting clears every answer, hint and
                result.
              </p>
            </div>
          </div>
        </section>

        {fixtureIssues.length > 0 ? (
          <Alert tone="danger" title="Fixture validation failed">
            <ul className="list-disc pl-4 text-xs">
              {fixtureIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {studioIssues.length > 0 ? (
          <Alert tone="danger" title="Practice Studio content validation failed">
            <ul className="list-disc pl-4 text-xs">
              {studioIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        <nav aria-label="Laboratory view" className="flex flex-wrap items-stretch gap-2">
          <Button
            size="md"
            variant={view === 'exercises' ? 'primary' : 'secondary'}
            icon={GraduationCap}
            data-testid="laboratory-view-exercises"
            aria-current={view === 'exercises' ? 'page' : undefined}
            onClick={() => setView('exercises')}
          >
            <span aria-hidden="true" className="lx-folio mr-1 text-[10px] opacity-75">
              01
            </span>
            Guided exercises
          </Button>
          <Button
            size="md"
            variant={view === 'studio' ? 'primary' : 'secondary'}
            icon={Headphones}
            data-testid="laboratory-view-studio"
            aria-current={view === 'studio' ? 'page' : undefined}
            onClick={() => setView('studio')}
          >
            <span aria-hidden="true" className="lx-folio mr-1 text-[10px] opacity-75">
              02
            </span>
            Practice Studio
          </Button>
        </nav>

        {notice ? (
          <Alert tone="info" role="status">
            {notice}
          </Alert>
        ) : null}

        {view === 'studio' ? <PracticeStudio /> : null}

        {view === 'exercises' ? (
          <ExerciseNavigator
            progress={progress}
            currentExerciseId={progress.complete ? null : exercise.id}
            onSelect={selectExercise}
          />
        ) : null}

        {view === 'exercises' ? (
          progress.complete ? (
            <CompletionView progress={progress} onReview={selectExercise} onReset={resetSession} />
          ) : (
            <div
              className={
                mode === 'demo'
                  ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]'
                  : 'space-y-4'
              }
            >
              <div className="min-w-0 space-y-4">
                <article
                  data-lexion-exercise={exercise.id}
                  data-lexion-exercise-type={exercise.type}
                  data-lexion-submitted={record.submitted ? 'true' : 'false'}
                  className="space-y-4 rounded-lx-lg border border-line bg-elevated p-4 text-ink shadow-card sm:p-5"
                >
                  <header className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{EXERCISE_TYPE_LABELS[exercise.type]}</Badge>
                      <Badge tone="peach">
                        {DIFFICULTY_LABELS[exercise.difficulty] ?? exercise.difficulty}
                      </Badge>
                      <Badge tone="neutral">{exercise.skill}</Badge>
                      <span className="ml-auto text-[11px] font-medium text-muted">
                        Exercise {progress.index + 1} of {LAB_EXERCISES.length} · {exercise.id}
                      </span>
                    </div>
                    <h2
                      ref={headingRef}
                      tabIndex={-1}
                      className="font-display text-xl font-bold leading-snug text-ink outline-none"
                    >
                      {exercise.title}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-soft">{exercise.instructions}</p>
                  </header>

                  <div data-lexion-question={exercise.questionId} className="space-y-4">
                    <ExerciseFields
                      exercise={exercise}
                      response={record.response}
                      submitted={record.submitted}
                      onChange={updateResponse}
                    />

                    {record.submitted ? (
                      <ResultPanel exercise={exercise} response={record.response} />
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                      <Button
                        icon={CheckCircle2}
                        data-lexion-submit="true"
                        disabled={record.submitted}
                        onClick={submitAnswer}
                      >
                        {record.submitted ? 'Answer submitted' : 'Submit answer'}
                      </Button>
                      <Button variant="secondary" icon={RotateCcw} onClick={resetExercise}>
                        Reset exercise
                      </Button>
                      {record.submitted ? (
                        <span className="text-xs text-muted">
                          Submitted answers are locked. Reset the exercise to try again.
                        </span>
                      ) : (
                        <span className="text-xs text-muted">
                          Grading is deterministic and shown only after you submit.
                        </span>
                      )}
                    </div>
                  </div>

                  <HintsPanel
                    exercise={exercise}
                    hintsShown={record.hintsShown}
                    submitted={record.submitted}
                    onRevealHint={revealHint}
                  />
                </article>

                <nav
                  aria-label="Exercise navigation"
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <Button
                    variant="secondary"
                    icon={ArrowLeft}
                    data-lexion-advance="previous"
                    disabled={progress.index === 0}
                    onClick={goPrevious}
                  >
                    Previous exercise
                  </Button>
                  <p className="text-xs text-muted">
                    {progress.index + 1} / {LAB_EXERCISES.length}
                  </p>
                  <Button
                    icon={ArrowRight}
                    iconPosition="end"
                    data-lexion-advance="next"
                    onClick={goNext}
                  >
                    {isLast ? 'Finish & review' : 'Next exercise'}
                  </Button>
                </nav>
              </div>

              {mode === 'demo' ? (
                <aside aria-label="Automation demonstration" className="min-w-0">
                  <DemoPanel exercise={exercise} epoch={epoch} isLast={isLast} />
                </aside>
              ) : null}
            </div>
          )
        ) : null}
      </main>

      <footer className="border-t border-line bg-bg-tint/55">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-[11px] text-muted sm:px-6">
          <span className="lx-folio text-[10px] uppercase tracking-[0.14em]">
            LEXION Laboratory 1.0.0-rc.3 · Peach &amp; Rose Edition
          </span>
          <span>
            Original fixtures &amp; studio content · deterministic grading · no app network requests
            · optional browser speech services are disclosed
          </span>
        </div>
      </footer>
    </div>
  );
}
