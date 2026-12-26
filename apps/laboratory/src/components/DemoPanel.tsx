import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleAlert,
  Info,
  ListChecks,
  MonitorPlay,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  XCircle,
} from 'lucide-react';
import type { AutomationEvent, AutomationResult } from '@lexion/contracts';
import {
  createDomAutomationAdapter,
  createOriginAllowlist,
  recognizeExercise,
  runAutomationPlan,
} from '@lexion/automation-engine';
import type { LabExercise } from '@lexion/test-fixtures';
import {
  Alert,
  Badge,
  Button,
  Card,
  SectionHeading,
  StatusPill,
  type StatusKind,
} from '@lexion/design-system';
import { buildDemoPlan } from '../lib/demo-plan';

export interface DemoPanelProps {
  exercise: LabExercise;
  epoch: number;
  isLast: boolean;
}

const EVENT_ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: CircleAlert,
} as const;

const EVENT_TONES = {
  info: 'text-muted',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-danger',
} as const;

export function DemoPanel({ exercise, epoch, isLast }: DemoPanelProps) {
  const allowlist = useMemo(() => createOriginAllowlist(), []);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const [includeAdvance, setIncludeAdvance] = useState(false);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<AutomationEvent[]>([]);
  const [result, setResult] = useState<AutomationResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  // Reset the demo log/result when the exercise or reset epoch changes. Adjusting
  // state during render avoids a second render pass triggered from an effect.
  const resetKey = `${exercise.id}:${epoch}`;
  const [lastResetKey, setLastResetKey] = useState(resetKey);
  if (lastResetKey !== resetKey) {
    setLastResetKey(resetKey);
    setEvents([]);
    setResult(null);
  }

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [events.length]);

  const plan = useMemo(() => buildDemoPlan(exercise, includeAdvance), [exercise, includeAdvance]);
  const allowed = allowlist.isAllowed(origin);
  const recognition = recognizeExercise(document, { isOriginAllowed: () => allowed });

  const start = async () => {
    if (running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setEvents([]);
    setResult(null);
    const adapter = createDomAutomationAdapter({
      document,
      isOriginAllowed: () => allowlist.isAllowed(origin),
    });
    const outcome = await runAutomationPlan({
      plan,
      origin,
      allowlist,
      adapter,
      signal: controller.signal,
      timeoutMs: 3000,
      maxRetries: 2,
      pollIntervalMs: 25,
      onEvent: (event) => {
        setEvents((previous) => (previous.length >= 200 ? previous : [...previous, event]));
      },
    });
    abortRef.current = null;
    setRunning(false);
    setResult(outcome);
  };

  const cancel = () => {
    abortRef.current?.abort();
  };

  const status: { kind: StatusKind; label: string } = running
    ? { kind: 'info', label: 'Running' }
    : result
      ? result.status === 'completed'
        ? { kind: 'ok', label: 'Completed' }
        : result.status === 'cancelled'
          ? { kind: 'warning', label: 'Cancelled' }
          : { kind: 'error', label: 'Failed safely' }
      : { kind: 'neutral', label: 'Idle' };

  return (
    <Card className="space-y-4" data-testid="demo-panel">
      <SectionHeading
        as="h3"
        eyebrow="Automation"
        title="Demonstration mode"
        description="Drives this exercise through the LEXION automation engine using its structured DOM contract."
        actions={<StatusPill status={status.kind}>{status.label}</StatusPill>}
      />

      <Alert tone="info" title="Automation testing — not language reasoning">
        The demonstration plan is built from this fixture’s model answer so the engine can be
        observed end-to-end. It never runs on third-party or assessment sites, and the language
        engine never reads fixture answers.
      </Alert>

      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2">
          <dt className="font-semibold uppercase tracking-wide text-muted">Recognised exercise</dt>
          <dd className="mt-0.5 font-medium text-ink">
            {recognition.detected ? recognition.exerciseId : 'None'}
            {recognition.exerciseType ? ` · ${recognition.exerciseType}` : ''}
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2">
          <dt className="font-semibold uppercase tracking-wide text-muted">Adapter state</dt>
          <dd className="mt-0.5 flex flex-wrap gap-1">
            <StatusPill status={recognition.supported ? 'ok' : 'warning'}>
              {recognition.supported ? 'Supported' : 'Unsupported'}
            </StatusPill>
            <StatusPill status={recognition.submitted ? 'info' : 'neutral'}>
              {recognition.submitted ? 'Submitted' : 'Not submitted'}
            </StatusPill>
          </dd>
        </div>
      </dl>
      {recognition.reason ? <p className="text-xs text-warning">{recognition.reason}</p> : null}

      <div className="space-y-2 rounded-lg border border-line bg-bg-tint/50 px-3 py-2.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <ShieldCheck size={14} className="text-accent" aria-hidden="true" />
          Origin allowlist: <code className="rounded bg-surface px-1">{origin || 'unknown'}</code>
          <Badge tone={allowed ? 'success' : 'danger'}>{allowed ? 'Allowed' : 'Blocked'}</Badge>
        </p>
        <label className="flex items-start gap-2 text-xs leading-relaxed text-ink-soft">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--lx-accent)]"
            checked={includeAdvance}
            disabled={running}
            onChange={(event) => setIncludeAdvance(event.target.checked)}
          />
          <span>
            After submitting, also advance to {isLast ? 'the completion view' : 'the next exercise'}{' '}
            (shows navigation recovery and recognition after the page changes).
          </span>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button icon={Play} loading={running} disabled={running} onClick={() => void start()}>
          Start demonstration
        </Button>
        <Button variant="outline" icon={Square} disabled={!running} onClick={cancel}>
          Cancel run
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted">
        Already submitted? The engine refuses duplicate submissions. Use “Reset exercise” to run the
        demonstration again.
      </p>

      {result ? (
        <div
          className={`space-y-1.5 rounded-lg border px-3 py-2.5 text-sm ${
            result.status === 'completed'
              ? 'border-success/30 bg-success-soft text-success'
              : result.status === 'cancelled'
                ? 'border-warning/30 bg-warning-soft text-warning'
                : 'border-danger/30 bg-danger-soft text-danger'
          }`}
          role="status"
          data-testid="demo-result"
          data-status={result.status}
        >
          <p className="flex items-center gap-2 font-semibold">
            {result.status === 'completed' ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : result.status === 'cancelled' ? (
              <Ban size={16} aria-hidden="true" />
            ) : (
              <XCircle size={16} aria-hidden="true" />
            )}
            {result.status === 'completed'
              ? 'Run completed'
              : result.status === 'cancelled'
                ? 'Run cancelled'
                : 'Run stopped safely'}
          </p>
          <p className="text-xs">
            {result.completedActions} of {result.totalActions} action(s) completed ·{' '}
            {result.durationMs} ms · exercise {result.exerciseId}
            {result.exerciseType ? ` (${result.exerciseType})` : ''}
          </p>
          {result.error ? (
            <p className="text-xs leading-relaxed">
              <span className="font-semibold">{result.error.code}</span>
              {result.error.step !== null ? ` at step ${result.error.step + 1}` : ''}:{' '}
              {result.error.message}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <ListChecks size={14} className="text-accent" aria-hidden="true" />
          Visible action history ({events.length})
        </p>
        <div
          ref={logRef}
          className="lx-scroll max-h-64 space-y-1 overflow-y-auto rounded-lg border border-line bg-bg-tint/60 p-2"
          data-testid="demo-log"
        >
          {events.length === 0 ? (
            <p className="px-1 py-2 text-xs text-muted">
              No run yet. Start the demonstration to watch each validated action and its
              post-condition check.
            </p>
          ) : (
            <ol className="space-y-1">
              {events.map((event) => {
                const Icon = EVENT_ICONS[event.level];
                return (
                  <li
                    key={event.sequence}
                    className="flex gap-2 rounded-lg px-1.5 py-1 text-xs leading-relaxed"
                  >
                    <Icon
                      size={13}
                      className={`mt-0.5 shrink-0 ${EVENT_TONES[event.level]}`}
                      aria-hidden="true"
                    />
                    <span className="w-14 shrink-0 tabular-nums text-muted">
                      {event.elapsedMs.toFixed(0)} ms
                    </span>
                    <span className="min-w-0 break-words text-ink-soft">{event.message}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <details className="rounded-lg border border-line bg-bg-tint/50 px-3 py-2">
        <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <MonitorPlay size={14} className="text-accent" aria-hidden="true" />
          Validated plan for “{exercise.id}” ({plan.actions.length} action
          {plan.actions.length === 1 ? '' : 's'})
        </summary>
        <pre className="lx-scroll mt-2 max-h-56 overflow-auto rounded-lg bg-elevated p-2 text-[11px] leading-relaxed text-ink-soft">
          {JSON.stringify(plan, null, 2)}
        </pre>
      </details>

      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        <RotateCcw size={12} aria-hidden="true" /> Reset session clears progress; reset an exercise
        to replay its demonstration from a clean state.
      </p>
    </Card>
  );
}
