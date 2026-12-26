import { CheckCircle2, Circle, RotateCcw, Trophy, XCircle } from 'lucide-react';
import {
  EXERCISE_TYPE_LABELS,
  EXERCISE_TYPES,
  LAB_EXERCISES,
  gradeExercise,
} from '@lexion/test-fixtures';
import {
  Button,
  Card,
  ProgressBar,
  SectionHeading,
  StatGrid,
  StatTile,
  StatusPill,
} from '@lexion/design-system';
import type { LabProgress } from '../lib/progress';
import { summarizeProgress } from '../lib/progress';

export interface CompletionViewProps {
  progress: LabProgress;
  onReview: (exerciseId: string) => void;
  onReset: () => void;
}

export function CompletionView({ progress, onReview, onReset }: CompletionViewProps) {
  const summary = summarizeProgress(progress);
  const accuracy =
    summary.submitted > 0 ? Math.round((summary.correct / summary.submitted) * 100) : 0;

  return (
    <div className="space-y-4" data-lexion-complete="true" data-testid="completion-view">
      <Card className="space-y-4">
        <SectionHeading
          as="h2"
          title="Session review"
          description="A local snapshot of this practice session. Nothing is uploaded and no grade is recorded anywhere else."
          actions={<StatusPill status="ok">Session complete</StatusPill>}
        />

        <StatGrid>
          <StatTile label="Exercises" value={summary.total} />
          <StatTile label="Submitted" value={summary.submitted} />
          <StatTile label="Correct" value={summary.correct} />
          <StatTile
            label="Accuracy"
            value={summary.submitted > 0 ? `${accuracy}%` : '—'}
            hint="Of submitted answers"
          />
        </StatGrid>

        <div className="space-y-1.5">
          <ProgressBar
            value={summary.submitted}
            max={summary.total}
            label="Exercises submitted"
            tone="accent"
            size="md"
          />
          <p className="text-xs text-muted">
            {summary.submitted} of {summary.total} exercises submitted. Unsubmitted exercises are
            counted as not yet practised, not as wrong.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            icon={Trophy}
            onClick={() => onReview(LAB_EXERCISES[LAB_EXERCISES.length - 1]!.id)}
          >
            Review last exercise
          </Button>
          <Button variant="secondary" icon={RotateCcw} onClick={onReset}>
            Reset session
          </Button>
        </div>
      </Card>

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          title="Results by exercise type"
          description="Ten original types, at least two fixtures each."
        />
        <ul className="space-y-2">
          {EXERCISE_TYPES.map((type) => {
            const bucket = summary.byType[type] ?? { total: 0, submitted: 0, correct: 0 };
            return (
              <li key={type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {EXERCISE_TYPE_LABELS[type]}
                  </p>
                  <ProgressBar
                    value={bucket.correct}
                    max={bucket.total}
                    label={`${EXERCISE_TYPE_LABELS[type]} correct`}
                    tone={
                      bucket.correct === bucket.total && bucket.submitted === bucket.total
                        ? 'success'
                        : 'accent'
                    }
                  />
                </div>
                <p className="text-xs tabular-nums text-muted">
                  {bucket.correct}/{bucket.total} correct · {bucket.submitted} submitted
                </p>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          title="All exercises"
          description="Choose Review to reopen any exercise with its submitted answer."
        />
        <ul className="grid gap-2 sm:grid-cols-2">
          {LAB_EXERCISES.map((exercise) => {
            const record = progress.records[exercise.id];
            const submitted = record?.submitted === true;
            const correct =
              submitted && record ? gradeExercise(exercise, record.response).correct : false;
            return (
              <li
                key={exercise.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-tint/60 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {submitted ? (
                    correct ? (
                      <CheckCircle2
                        size={16}
                        className="shrink-0 text-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle size={16} className="shrink-0 text-danger" aria-hidden="true" />
                    )
                  ) : (
                    <Circle size={16} className="shrink-0 text-muted" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {exercise.id} · {exercise.title}
                    </p>
                    <p className="text-[11px] text-muted">
                      {EXERCISE_TYPE_LABELS[exercise.type]} ·{' '}
                      {submitted ? (correct ? 'Correct' : 'Incorrect') : 'Not submitted'}
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onReview(exercise.id)}
                  aria-label={`Review ${exercise.id}`}
                >
                  Review
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
