import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  InferenceTaskSchema,
  type InferenceMode,
  type InferenceStatusData,
  type InferenceTask,
  type InferenceRunData,
} from '@lexion/contracts';
import { Alert, Badge, Button, Card, SectionHeading, selectClass } from '@lexion/design-system';
import { createRequestId, sendLexionRequest } from '../../shared/client';

const TASK_LABELS: Record<InferenceTask, string> = {
  'grammar-explanation': 'Grammar explanation',
  'sentence-improvement': 'Sentence improvement',
  'vocabulary-context': 'Vocabulary in context',
  'reading-comprehension': 'Reading comprehension',
  'extractive-summary-enrichment': 'Summary enrichment',
  'concept-clarification': 'Concept clarification',
  'practice-hint': 'Practice hint',
  'user-question': 'Ask a question about the text',
};

const MODE_LABELS: Record<InferenceMode, string> = {
  off: 'Off',
  'deterministic-local': 'Deterministic local templates',
  'ollama-loopback': 'Optional Ollama on loopback (127.0.0.1)',
};

export interface AssistantWorkspaceProps {
  onSwitchToDeterministic?: () => Promise<string | null>;
}

export function AssistantWorkspace({ onSwitchToDeterministic }: AssistantWorkspaceProps = {}) {
  const [task, setTask] = useState<InferenceTask>('grammar-explanation');
  const [inputText, setInputText] = useState('');
  const [question, setQuestion] = useState('');
  const [context, setContext] = useState('');
  const [status, setStatus] = useState<InferenceStatusData | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [result, setResult] = useState<InferenceRunData | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const activeRunRef = useRef<string | null>(null);

  const loadStatus = useCallback(async () => {
    const response = await sendLexionRequest<InferenceStatusData>({
      type: 'lexion.inference.status',
      payload: {},
    });
    if (response.ok) {
      setStatusError(null);
      setStatus(response.data);
    } else {
      setStatusError(response.error.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void sendLexionRequest<InferenceStatusData>({
      type: 'lexion.inference.status',
      payload: {},
    }).then((response) => {
      if (!active) return;
      if (response.ok) {
        setStatusError(null);
        setStatus(response.data);
      } else {
        setStatusError(response.error.message);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(async () => {
    if (!inputText.trim()) {
      setRunError('Enter the text you want help with first.');
      return;
    }
    if (running) return;
    const runId = createRequestId();
    activeRunRef.current = runId;
    setRunning(true);
    setCancelling(false);
    setRunError(null);
    setRunNotice(null);
    setResult(null);
    const response = await sendLexionRequest<InferenceRunData>({
      type: 'lexion.inference.run',
      payload: {
        task,
        inputText,
        ...(question.trim() ? { question } : {}),
        ...(context.trim() ? { context } : {}),
        runId,
        userInitiated: true,
      },
    });
    if (activeRunRef.current !== runId) return;
    activeRunRef.current = null;
    setRunning(false);
    setCancelling(false);
    if (response.ok) {
      setResult(response.data);
    } else if (response.error.code === 'INFERENCE_CANCELLED') {
      setRunNotice(
        'Local assistance was cancelled. No response was displayed or stored, and no cloud fallback was attempted.',
      );
    } else {
      setRunError(response.error.message);
    }
  }, [task, inputText, question, context, running]);

  const cancelRun = useCallback(async () => {
    const runId = activeRunRef.current;
    if (!runId || cancelling) return;
    setCancelling(true);
    await sendLexionRequest<{ cancelled: boolean }>({
      type: 'lexion.inference.cancel',
      payload: { runId },
    });
  }, [cancelling]);

  const disabled = status?.mode === 'off';

  const switchToDeterministic = useCallback(async () => {
    if (!onSwitchToDeterministic) return;
    const failure = await onSwitchToDeterministic();
    if (failure) {
      setRunError(failure);
      return;
    }
    setRunError(null);
    setRunNotice(
      'Switched to deterministic local mode. It works offline without Ollama or a network request.',
    );
    await loadStatus();
  }, [onSwitchToDeterministic, loadStatus]);

  return (
    <div data-testid="assistant-workspace" className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="04 · Assistance"
        title="Assistant"
        description="Optional local AI-style assistance. Nothing runs until you press the button, text is privacy-filtered and bounded first, and outputs are schema-validated before display."
      />

      {statusError ? (
        <Alert tone="danger" title="Status unavailable">
          {statusError}
        </Alert>
      ) : null}

      {status ? (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Bot size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-ink">Mode: {MODE_LABELS[status.mode]}</p>
                <p className="text-xs leading-relaxed text-muted">{status.disclosure}</p>
              </div>
            </div>
            <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void loadStatus()}>
              Refresh status
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5" data-testid="assistant-status">
            <Badge tone="accent">No cloud fallback</Badge>
            <Badge tone={status.mode === 'off' ? 'neutral' : 'peach'}>
              {status.mode === 'off' ? 'Assistant off' : 'Explicit action required'}
            </Badge>
            {status.mode === 'ollama-loopback' ? (
              <Badge tone={status.ollama.available ? 'accent' : 'neutral'}>
                Loopback Ollama {status.ollama.available ? 'available' : 'unavailable'} ·{' '}
                {status.ollama.endpoint}
              </Badge>
            ) : null}
            {status.mode === 'ollama-loopback' ? (
              <>
                <Badge tone="neutral">
                  model: {status.ollama.selectedModel ?? 'none'} ·{' '}
                  {status.ollama.models.includes(status.ollama.selectedModel ?? '')
                    ? 'installed'
                    : 'not reported installed'}
                </Badge>
                <Badge tone="neutral">{status.ollama.models.length} installed model(s)</Badge>
                <Badge tone="neutral">timeout {Math.round(status.ollama.timeoutMs / 1000)}s</Badge>
              </>
            ) : null}
          </div>
          {status.mode === 'ollama-loopback' && status.ollama.detail ? (
            <p className="text-xs text-muted">{status.ollama.detail}</p>
          ) : null}
          {status.mode === 'ollama-loopback' && !status.ollama.available ? (
            <Alert tone="warning" title="Loopback Ollama is not available">
              <p>
                No cloud fallback is attempted. You can keep deterministic local templates working
                offline or check your local Ollama setup in Settings.
              </p>
              {onSwitchToDeterministic ? (
                <div className="mt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="assistant-switch-deterministic"
                    onClick={() => void switchToDeterministic()}
                  >
                    Use deterministic local mode
                  </Button>
                </div>
              ) : null}
            </Alert>
          ) : null}
        </Card>
      ) : null}

      {disabled ? (
        <Alert tone="info" title="Assistant is off">
          Enable deterministic-local or loopback-only Ollama assistance in Settings to use this
          workspace. No request has been sent.
        </Alert>
      ) : null}

      <Card className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="lx-assistant-task" className="block text-sm font-semibold text-ink">
              Assistance task
            </label>
            <select
              id="lx-assistant-task"
              className={selectClass}
              value={task}
              disabled={running || disabled}
              onChange={(event) => setTask(InferenceTaskSchema.parse(event.target.value))}
            >
              {InferenceTaskSchema.options.map((value) => (
                <option key={value} value={value}>
                  {TASK_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="lx-assistant-question" className="block text-sm font-semibold text-ink">
              Question (optional)
            </label>
            <input
              id="lx-assistant-question"
              type="text"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              maxLength={2_000}
              value={question}
              disabled={running || disabled}
              placeholder="What should the explanation focus on?"
              onChange={(event) => setQuestion(event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="lx-assistant-text" className="block text-sm font-semibold text-ink">
            Text for assistance
          </label>
          <textarea
            id="lx-assistant-text"
            className="min-h-28 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            maxLength={12_000}
            value={inputText}
            disabled={running || disabled}
            placeholder="Paste a sentence or short passage. Emails, URLs, secrets, card/phone numbers and similar patterns are redacted before processing."
            onChange={(event) => setInputText(event.target.value)}
          />
          <p className="text-[11px] text-muted">
            {inputText.length.toLocaleString()} / 12,000 characters. Redaction is pattern-based, not
            perfect—remove personal details before using a local model.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="lx-assistant-context" className="block text-sm font-semibold text-ink">
            Context (optional)
          </label>
          <textarea
            id="lx-assistant-context"
            className="min-h-16 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            maxLength={6_000}
            value={context}
            disabled={running || disabled}
            placeholder="Short surrounding context to improve the assistance."
            onChange={(event) => setContext(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Button
            icon={Sparkles}
            loading={running}
            disabled={disabled || running}
            data-testid="assistant-run"
            onClick={() => void run()}
          >
            Run local AI assistance
          </Button>
          {running ? (
            <Button
              variant="secondary"
              icon={X}
              loading={cancelling}
              data-testid="assistant-cancel"
              onClick={() => void cancelRun()}
            >
              Cancel
            </Button>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <ShieldCheck size={13} aria-hidden="true" />
            Runs only when you press this button. Results are not stored in history.
          </span>
        </div>
      </Card>

      {runNotice ? (
        <Alert tone="info" title="Local assistance">
          {runNotice}
        </Alert>
      ) : null}

      {runError ? (
        <Alert tone="danger" title="Assistance was not completed">
          <p>{runError}</p>
          {onSwitchToDeterministic && status?.mode === 'ollama-loopback' ? (
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => void switchToDeterministic()}>
                Use deterministic local mode
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}

      {result ? (
        <Card className="space-y-3" data-testid="assistant-result">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="accent">Validated output</Badge>
            <Badge tone="peach">{result.provider}</Badge>
            {result.model ? <Badge tone="neutral">{result.model}</Badge> : null}
            <Badge tone="neutral">{result.durationMs} ms</Badge>
            <Badge tone="neutral">confidence: {result.result.confidence}</Badge>
          </div>
          <h3 className="font-display text-lg font-bold text-ink">{result.result.title}</h3>
          <p className="text-sm leading-relaxed text-ink-soft">{result.result.summary}</p>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Suggestions</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-soft">
              {result.result.suggestions.map((suggestion) => (
                <li key={suggestion}>{suggestion}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Explanation</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {result.result.explanation}
            </p>
          </div>
          <div
            data-testid="assistant-privacy"
            className="rounded-lg border border-line bg-bg-tint/60 px-3 py-2 text-xs text-muted"
          >
            Privacy filter: {result.privacy.totalRedactions} redaction(s)
            {result.privacy.redactedCategories.length > 0
              ? ` (${result.privacy.redactedCategories.join(', ')})`
              : ''}
            ; {result.privacy.inputCharacters.toLocaleString()} →{' '}
            {result.privacy.boundedCharacters.toLocaleString()} chars
            {result.privacy.truncated ? ' (truncated)' : ''}; external service:{' '}
            {result.external ? 'yes (loopback only)' : 'no'}.
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Limitations</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-muted">
              {result.result.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
              <li>
                Optional local assistance is not an assessment, grade, or guarantee of correctness.
              </li>
            </ul>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
