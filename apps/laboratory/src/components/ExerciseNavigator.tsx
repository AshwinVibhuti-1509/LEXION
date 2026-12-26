import { CheckCircle2, Circle, ListTree, XCircle } from 'lucide-react';
import {
  EXERCISE_TYPE_LABELS,
  EXERCISE_TYPES,
  exercisesByType,
  gradeExercise,
} from '@lexion/test-fixtures';
import { cn } from '@lexion/design-system';
import type { LabProgress } from '../lib/progress';
import { summarizeProgress } from '../lib/progress';

export interface ExerciseNavigatorProps {
  progress: LabProgress;
  currentExerciseId: string | null;
  onSelect: (exerciseId: string) => void;
}

export function ExerciseNavigator({
  progress,
  currentExerciseId,
  onSelect,
}: ExerciseNavigatorProps) {
  const summary = summarizeProgress(progress);
  return (
    <details
      className="rounded-lx-lg border border-line bg-elevated shadow-card"
      data-testid="exercise-navigator"
    >
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-ink">
        <span className="flex items-center gap-2">
          <ListTree size={16} className="text-accent" aria-hidden="true" />
          Exercise navigator
          <span className="font-normal text-muted">
            {summary.total} original exercises · {EXERCISE_TYPES.length} types
          </span>
        </span>
        <span className="text-xs font-medium text-muted">
          {summary.submitted} submitted · {summary.correct} correct
        </span>
      </summary>
      <div className="grid gap-2.5 border-t border-line px-4 py-3 sm:grid-cols-2">
        {EXERCISE_TYPES.map((type) => {
          const exercises = exercisesByType(type);
          const bucket = summary.byType[type];
          return (
            <section key={type} aria-label={EXERCISE_TYPE_LABELS[type]} className="space-y-1.5">
              <h3 className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <span>{EXERCISE_TYPE_LABELS[type]}</span>
                <span className="normal-case tracking-normal">
                  {bucket?.correct ?? 0}/{bucket?.total ?? exercises.length} correct
                </span>
              </h3>
              <ul className="flex flex-wrap gap-1.5">
                {exercises.map((exercise) => {
                  const record = progress.records[exercise.id];
                  const submitted = record?.submitted === true;
                  const correct =
                    submitted && record ? gradeExercise(exercise, record.response).correct : false;
                  const statusText = !submitted
                    ? 'not submitted'
                    : correct
                      ? 'correct'
                      : 'incorrect';
                  const current = currentExerciseId === exercise.id;
                  return (
                    <li key={exercise.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(exercise.id)}
                        aria-label={`${exercise.id}: ${exercise.title} — ${statusText}`}
                        aria-current={current ? 'true' : undefined}
                        title={`${exercise.id} · ${exercise.title} (${statusText})`}
                        className={cn(
                          'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                          current
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-line bg-bg-tint/60 text-ink-soft hover:border-line-strong hover:text-ink',
                        )}
                      >
                        {submitted ? (
                          correct ? (
                            <CheckCircle2 size={13} className="text-success" aria-hidden="true" />
                          ) : (
                            <XCircle size={13} className="text-danger" aria-hidden="true" />
                          )
                        ) : (
                          <Circle size={13} className="opacity-60" aria-hidden="true" />
                        )}
                        {exercise.id}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </details>
  );
}
