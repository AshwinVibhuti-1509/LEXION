import { X } from 'lucide-react';
import type { ExerciseResponse, LabExercise } from '@lexion/test-fixtures';
import { cn, controlClass, selectClass } from '@lexion/design-system';

export interface ExerciseFieldsProps {
  exercise: LabExercise;
  response: ExerciseResponse;
  submitted: boolean;
  onChange: (updater: (previous: ExerciseResponse) => ExerciseResponse) => void;
}

const choiceRowClass = (selected: boolean, submitted: boolean): string =>
  cn(
    'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm leading-relaxed transition-colors',
    selected
      ? 'border-accent bg-accent-soft text-accent-soft-ink'
      : 'border-line bg-elevated text-ink hover:bg-bg-tint',
    submitted && 'cursor-default',
  );

function Prompt({ children }: { children: string }) {
  return <p className="text-[15px] font-medium leading-relaxed text-ink">{children}</p>;
}

export function ExerciseFields({ exercise, response, submitted, onChange }: ExerciseFieldsProps) {
  const setField = (fieldId: string, value: string) => {
    onChange((previous) => ({
      ...previous,
      fields: { ...(previous.fields ?? {}), [fieldId]: value },
    }));
  };
  const setMatch = (leftId: string, rightId: string) => {
    onChange((previous) => ({
      ...previous,
      matches: { ...(previous.matches ?? {}), [leftId]: rightId },
    }));
  };

  switch (exercise.type) {
    case 'multiple-choice-grammar':
    case 'vocabulary-selection': {
      const selected = response.choices ?? [];
      return (
        <div className="space-y-3">
          <Prompt>{exercise.prompt}</Prompt>
          <fieldset className="space-y-2">
            <legend className="lx-sr-only">Choose one answer</legend>
            {exercise.choices.map((choice) => {
              const checked = selected[0] === choice.id;
              return (
                <label
                  key={choice.id}
                  data-lexion-choice-id={choice.id}
                  className={choiceRowClass(checked, submitted)}
                >
                  <input
                    type="radio"
                    name={`${exercise.questionId}-choice`}
                    value={choice.id}
                    checked={checked}
                    disabled={submitted}
                    onChange={() => onChange((previous) => ({ ...previous, choices: [choice.id] }))}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--lx-accent)]"
                  />
                  <span>
                    <span className="mr-1.5 font-semibold">{choice.id.toUpperCase()}.</span>
                    {choice.label}
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>
      );
    }

    case 'reading-comprehension': {
      const selected = response.choices ?? [];
      return (
        <div className="space-y-4">
          <div className="space-y-2 rounded-lg border border-line bg-bg-tint/70 px-3.5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              {exercise.passageTitle}
            </p>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
              {exercise.passage}
            </p>
          </div>
          <Prompt>{exercise.prompt}</Prompt>
          <fieldset className="space-y-2">
            <legend className="lx-sr-only">Choose one answer</legend>
            {exercise.choices.map((choice) => {
              const checked = selected[0] === choice.id;
              return (
                <label
                  key={choice.id}
                  data-lexion-choice-id={choice.id}
                  className={choiceRowClass(checked, submitted)}
                >
                  <input
                    type="radio"
                    name={`${exercise.questionId}-choice`}
                    value={choice.id}
                    checked={checked}
                    disabled={submitted}
                    onChange={() => onChange((previous) => ({ ...previous, choices: [choice.id] }))}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--lx-accent)]"
                  />
                  <span>
                    <span className="mr-1.5 font-semibold">{choice.id.toUpperCase()}.</span>
                    {choice.label}
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>
      );
    }

    case 'multi-select': {
      const selected = response.choices ?? [];
      return (
        <div className="space-y-3">
          <Prompt>{exercise.prompt}</Prompt>
          <fieldset className="space-y-2">
            <legend className="lx-sr-only">Select all that apply</legend>
            {exercise.choices.map((choice) => {
              const checked = selected.includes(choice.id);
              return (
                <label
                  key={choice.id}
                  data-lexion-choice-id={choice.id}
                  className={choiceRowClass(checked, submitted)}
                >
                  <input
                    type="checkbox"
                    value={choice.id}
                    checked={checked}
                    disabled={submitted}
                    onChange={(event) =>
                      onChange((previous) => {
                        const current = previous.choices ?? [];
                        const next = event.target.checked
                          ? [...current.filter((id) => id !== choice.id), choice.id]
                          : current.filter((id) => id !== choice.id);
                        return { ...previous, choices: next };
                      })
                    }
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--lx-accent)]"
                  />
                  <span>
                    <span className="mr-1.5 font-semibold">{choice.id.toUpperCase()}.</span>
                    {choice.label}
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>
      );
    }

    case 'dropdown-selection': {
      const fields = response.fields ?? {};
      return (
        <div className="space-y-3">
          <Prompt>{exercise.intro}</Prompt>
          <div className="rounded-lg border border-line bg-bg-tint/60 px-3.5 py-3.5">
            <p className="flex flex-wrap items-center gap-y-2 text-[15px] leading-8 text-ink">
              {exercise.segments.map((segment, index) =>
                segment.kind === 'text' ? (
                  <span key={`text-${index}`} className="whitespace-pre-wrap">
                    {segment.text}
                  </span>
                ) : (
                  <label
                    key={segment.fieldId}
                    className="mx-0.5 inline-flex flex-col gap-0.5 align-middle"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide leading-none text-muted">
                      {segment.label}
                    </span>
                    <select
                      data-lexion-field-id={segment.fieldId}
                      aria-label={segment.label}
                      className={cn(selectClass, 'min-w-24 py-1 text-sm')}
                      value={fields[segment.fieldId] ?? ''}
                      disabled={submitted}
                      onChange={(event) => setField(segment.fieldId, event.target.value)}
                    >
                      <option value="">Choose…</option>
                      {segment.options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ),
              )}
            </p>
          </div>
        </div>
      );
    }

    case 'fill-in-the-blank': {
      const fields = response.fields ?? {};
      return (
        <div className="space-y-3">
          <Prompt>{exercise.prompt}</Prompt>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-muted">Word bank:</span>
            {exercise.wordBank.map((word) => (
              <span
                key={word}
                className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-soft"
              >
                {word}
              </span>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {exercise.fields.map((field) => (
              <label key={field.fieldId} className="block space-y-1">
                <span className="block text-xs font-semibold text-ink-soft">{field.label}</span>
                <input
                  type="text"
                  data-lexion-field-id={field.fieldId}
                  className={controlClass}
                  value={fields[field.fieldId] ?? ''}
                  disabled={submitted}
                  onChange={(event) => setField(field.fieldId, event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            ))}
          </div>
        </div>
      );
    }

    case 'sentence-correction': {
      const fields = response.fields ?? {};
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Sentence to correct
          </p>
          <blockquote className="rounded-lg border border-line bg-bg-tint/70 px-3.5 py-3 text-[15px] leading-relaxed text-ink">
            {exercise.sentence}
          </blockquote>
          <label className="block space-y-1">
            <span className="block text-xs font-semibold text-ink-soft">
              Your corrected sentence
            </span>
            <textarea
              data-lexion-field-id={exercise.fieldId}
              className={cn(controlClass, 'min-h-20 resize-y leading-relaxed')}
              value={fields[exercise.fieldId] ?? ''}
              disabled={submitted}
              onChange={(event) => setField(exercise.fieldId, event.target.value)}
              placeholder="Rewrite the whole sentence correctly."
              spellCheck={false}
            />
          </label>
        </div>
      );
    }

    case 'word-arrangement': {
      const order = response.order ?? [];
      const labelOf = (id: string): string =>
        exercise.items.find((item) => item.id === id)?.label ?? id;
      const toggle = (id: string) => {
        onChange((previous) => {
          const current = previous.order ?? [];
          return {
            ...previous,
            order: current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
          };
        });
      };
      return (
        <div className="space-y-4">
          <Prompt>{exercise.prompt}</Prompt>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Your sentence
            </p>
            <ol
              className="flex min-h-14 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-line-strong/70 bg-bg-tint/60 p-2"
              aria-label="Your arranged sentence"
            >
              {order.length === 0 ? (
                <li className="px-1 text-xs text-muted">
                  Choose items from the bank below in the right order.
                </li>
              ) : (
                order.map((id, index) => (
                  <li
                    key={id}
                    data-lexion-answer-item={id}
                    className="inline-flex items-center gap-1 rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-1 text-sm font-medium text-accent-soft-ink"
                  >
                    <span className="text-[10px] font-semibold opacity-70">{index + 1}</span>
                    <span>{labelOf(id)}</span>
                    {!submitted ? (
                      <button
                        type="button"
                        onClick={() => toggle(id)}
                        aria-label={`Remove “${labelOf(id)}” from the sentence`}
                        className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md hover:bg-accent/15"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))
              )}
            </ol>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Word bank</p>
            <div className="flex flex-wrap gap-2">
              {exercise.items.map((item) => {
                const pressed = order.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-lexion-order-item={item.id}
                    aria-pressed={pressed}
                    disabled={submitted}
                    onClick={() => toggle(item.id)}
                    className={cn(
                      'min-h-9 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed',
                      pressed
                        ? 'border-line bg-surface text-muted line-through'
                        : 'border-line-strong bg-elevated text-ink hover:bg-surface',
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    case 'matching': {
      const matches = response.matches ?? {};
      return (
        <div className="space-y-3">
          <Prompt>{exercise.prompt}</Prompt>
          <ul className="space-y-2">
            {exercise.leftItems.map((left) => (
              <li
                key={left.id}
                className="grid gap-2 rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] sm:items-center"
              >
                <label
                  htmlFor={`match-${exercise.id}-${left.id}`}
                  className="text-sm font-semibold text-ink"
                >
                  {left.label}
                </label>
                <select
                  id={`match-${exercise.id}-${left.id}`}
                  data-lexion-match-select={left.id}
                  className={selectClass}
                  value={matches[left.id] ?? ''}
                  disabled={submitted}
                  onChange={(event) => setMatch(left.id, event.target.value)}
                >
                  <option value="">Choose a match…</option>
                  {exercise.rightItems.map((right) => (
                    <option key={right.id} value={right.id}>
                      {right.label}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </div>
      );
    }

    case 'text-entry': {
      const fields = response.fields ?? {};
      return (
        <div className="space-y-3">
          <Prompt>{exercise.prompt}</Prompt>
          <label className="block max-w-md space-y-1">
            <span className="block text-xs font-semibold text-ink-soft">{exercise.inputLabel}</span>
            <input
              type="text"
              data-lexion-field-id={exercise.fieldId}
              className={controlClass}
              value={fields[exercise.fieldId] ?? ''}
              disabled={submitted}
              onChange={(event) => setField(exercise.fieldId, event.target.value)}
              placeholder={exercise.placeholder}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </div>
      );
    }
  }
}
