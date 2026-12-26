import { CheckCircle2, Lightbulb, XCircle } from 'lucide-react';
import type { ExerciseResponse, LabExercise } from '@lexion/test-fixtures';
import { gradeExercise } from '@lexion/test-fixtures';
import { Button, Card, SectionHeading, StatusPill } from '@lexion/design-system';

export interface HintsPanelProps {
  exercise: LabExercise;
  hintsShown: number;
  submitted: boolean;
  onRevealHint: () => void;
}

export function HintsPanel({ exercise, hintsShown, submitted, onRevealHint }: HintsPanelProps) {
  const revealed = Math.min(hintsShown, exercise.hints.length);
  return (
    <section
      aria-label="Hints"
      className="space-y-2 rounded-lg border border-line bg-bg-tint/60 px-3.5 py-3"
      data-testid="hints-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <Lightbulb size={14} className="text-accent" aria-hidden="true" />
          Hints · {revealed} of {exercise.hints.length} revealed
        </p>
        {revealed < exercise.hints.length && !submitted ? (
          <Button variant="secondary" size="sm" icon={Lightbulb} onClick={onRevealHint}>
            Reveal hint {revealed + 1}
          </Button>
        ) : null}
      </div>
      {revealed === 0 ? (
        <p className="text-xs leading-relaxed text-muted">
          Try the exercise first. Hints reveal one at a time on request, and the answer is never
          shown before you submit.
        </p>
      ) : (
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-ink-soft">
          {exercise.hints.slice(0, revealed).map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

export interface ResultPanelProps {
  exercise: LabExercise;
  response: ExerciseResponse;
}

/**
 * Post-submission feedback. The answer check is produced only by the
 * deterministic grader; the ground truth and reasoning are rendered in a
 * separate, clearly labelled panel and are never consulted while grading.
 */
export function ResultPanel({ exercise, response }: ResultPanelProps) {
  const result = gradeExercise(exercise, response);
  return (
    <section
      className="space-y-3"
      aria-label="Answer check"
      data-testid="exercise-result"
      data-correct={result.correct}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <SectionHeading
          as="h3"
          title="Answer check"
          description={`Score ${result.score} of ${result.maxScore}. Graded deterministically from your submitted answer.`}
        />
        <StatusPill status={result.correct ? 'ok' : 'error'}>
          {result.correct ? 'Correct' : 'Not yet correct'}
        </StatusPill>
      </div>

      <ul className="space-y-2">
        {result.details.map((detail) => (
          <li
            key={detail.fieldId}
            className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5 text-sm"
            data-testid="grade-detail"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-ink">{detail.label}</p>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  detail.correct ? 'text-success' : 'text-danger'
                }`}
              >
                {detail.correct ? (
                  <CheckCircle2 size={14} aria-hidden="true" />
                ) : (
                  <XCircle size={14} aria-hidden="true" />
                )}
                {detail.correct ? 'Correct' : 'Incorrect'}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Expected: <span className="font-medium text-ink">{detail.expected}</span>
            </p>
            <p className="text-xs leading-relaxed text-muted">
              Your answer: <span className="font-medium text-ink">{detail.received}</span>
            </p>
          </li>
        ))}
      </ul>

      <Card tone="surface" className="space-y-2" data-testid="reasoning-panel">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
          Ground truth &amp; reasoning · for learning, never used for grading
        </p>
        <p className="text-sm leading-relaxed text-ink">
          <span className="font-semibold">Ground truth:</span> {exercise.groundTruth}
        </p>
        {exercise.type === 'sentence-correction' ? (
          <p className="text-sm leading-relaxed text-ink">
            <span className="font-semibold">Error focus:</span> {exercise.errorFocus}
          </p>
        ) : null}
        <p className="text-sm leading-relaxed text-ink-soft">{exercise.reasoning}</p>
      </Card>
    </section>
  );
}
