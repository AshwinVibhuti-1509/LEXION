import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, Trash2 } from 'lucide-react';
import type { DiagnosticsData, HistoryEntry, HistoryListData } from '@lexion/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  SectionHeading,
  StatusPill,
} from '@lexion/design-system';
import { sendLexionRequest } from '../../shared/client';

const SOURCE_LABELS: Record<HistoryEntry['source'], string> = {
  page: 'Page',
  selection: 'Selection',
  text: 'Pasted text',
};

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function ActivityWorkspace() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [historyEnabled, setHistoryEnabled] = useState(true);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    const [historyResponse, diagnosticsResponse] = await Promise.all([
      sendLexionRequest<HistoryListData>({ type: 'lexion.history.list', payload: {} }),
      sendLexionRequest<DiagnosticsData>({ type: 'lexion.diagnostics.get', payload: {} }),
    ]);
    setBusy(false);
    if (historyResponse.ok) {
      setEntries(historyResponse.data.entries);
      setTotal(historyResponse.data.total);
      setHistoryEnabled(historyResponse.data.historyEnabled);
    }
    if (diagnosticsResponse.ok) {
      setDiagnostics(diagnosticsResponse.data);
    }
    if (!historyResponse.ok || !diagnosticsResponse.ok) {
      setError(
        !historyResponse.ok
          ? historyResponse.error.message
          : !diagnosticsResponse.ok
            ? diagnosticsResponse.error.message
            : null,
      );
    } else {
      setError(null);
    }
  }, []);

  useEffect(() => {
    // Deferred to a macrotask so the initial fetch runs after paint and never
    // updates state synchronously while the effect is committing.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const deleteEntry = async (id: string) => {
    const response = await sendLexionRequest<{ deleted: boolean }>({
      type: 'lexion.history.delete',
      payload: { id },
    });
    if (response.ok) {
      setNotice(response.data.deleted ? 'Activity entry deleted.' : 'That entry was already gone.');
      await load();
    } else {
      setError(response.error.message);
    }
  };

  const clearHistory = async () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Clear all saved activity summaries? This cannot be undone.')
    ) {
      return;
    }
    const response = await sendLexionRequest<{ cleared: number }>({
      type: 'lexion.history.clear',
      payload: {},
    });
    if (response.ok) {
      setNotice(
        `Cleared ${response.data.cleared} activity ${response.data.cleared === 1 ? 'entry' : 'entries'}.`,
      );
      await load();
    } else {
      setError(response.error.message);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="07 · Local record"
        title="Activity & Diagnostics"
        description="Compact summaries of past analyses and local health information. Full page text is never stored."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={busy}
            onClick={() => void load()}
          >
            Refresh
          </Button>
        }
      />

      {error ? (
        <Alert tone="danger" title="Could not load activity data">
          {error}
        </Alert>
      ) : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          eyebrow="History"
          title={`Activity history (${entries.length}${total > entries.length ? ` of ${total}` : ''})`}
          description="Stores title, sanitised URL (no query string or fragment), counts and up to four finding titles."
          actions={
            entries.length > 0 ? (
              <Button variant="outline" size="sm" icon={Trash2} onClick={() => void clearHistory()}>
                Clear history
              </Button>
            ) : null
          }
        />
        {!historyEnabled ? (
          <Alert tone="warning" title="History is turned off">
            New analyses will not be recorded. Existing entries remain until you delete them or turn
            history back on.
          </Alert>
        ) : null}
        {entries.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No recorded analyses"
            description="When history is enabled, each page, selection or pasted-text analysis adds a compact summary here."
          />
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <li key={entry.id} className="rounded-lg border border-line bg-elevated px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={entry.source === 'page' ? 'accent' : 'peach'}>
                        {SOURCE_LABELS[entry.source]}
                      </Badge>
                      <Badge tone="neutral">
                        {entry.languageCode === 'en' ? 'English' : 'Language unknown'}
                      </Badge>
                      <span className="text-[11px] text-muted">
                        {formatTimestamp(entry.analyzedAt)}
                      </span>
                    </div>
                    <p className="break-words font-display text-sm font-bold text-ink">
                      {entry.title}
                    </p>
                    {entry.url ? (
                      <p className="break-all text-[11px] text-muted">{entry.url}</p>
                    ) : null}
                    <p className="text-xs text-muted">
                      {entry.wordCount.toLocaleString()} words ·{' '}
                      {entry.characterCount.toLocaleString()} characters · {entry.findingCount}{' '}
                      {entry.findingCount === 1 ? 'finding' : 'findings'}
                    </p>
                    {entry.topFindings.length > 0 ? (
                      <ul className="flex flex-wrap gap-1 pt-0.5">
                        {entry.topFindings.map((finding) => (
                          <li key={finding.title}>
                            <Badge tone="neutral">{finding.title}</Badge>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  <IconButton
                    label={`Delete activity entry ${entry.title}`}
                    icon={Trash2}
                    variant="ghost"
                    size="sm"
                    onClick={() => void deleteEntry(entry.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          eyebrow="Runtime"
          title="Diagnostics"
          description="Local runtime facts only. Nothing here leaves your browser."
        />
        {diagnostics ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              <StatusPill status="ok">Worker responding</StatusPill>
              <Badge tone="neutral">Extension v{diagnostics.extensionVersion}</Badge>
              <Badge tone="neutral">Protocol v{diagnostics.protocolVersion}</Badge>
              <Badge tone={diagnostics.storage.recoveryCount > 0 ? 'warning' : 'neutral'}>
                {diagnostics.storage.recoveryCount > 0
                  ? `Storage recovered ${diagnostics.storage.recoveryCount}×`
                  : 'Storage healthy'}
              </Badge>
            </div>
            <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
              {[
                ['Initialised', formatTimestamp(diagnostics.initializedAt)],
                ['Storage schema', `v${diagnostics.storage.schemaVersion}`],
                ['Last recovery', formatTimestamp(diagnostics.storage.lastRecoveryAt)],
                ['History entries', String(diagnostics.storage.historyCount)],
                ['Vocabulary entries', String(diagnostics.storage.vocabularyCount)],
                ['Messages handled', String(diagnostics.messageCount)],
                ['Last page operation', diagnostics.page.lastOperation ?? 'None yet'],
                ['Last page success', formatTimestamp(diagnostics.page.lastSuccessAt)],
                ['Last page error', diagnostics.page.lastErrorCode ?? 'None'],
                [
                  'Side panel API',
                  diagnostics.browser.sidePanelSupported ? 'Available' : 'Unavailable',
                ],
                [
                  'Scripting API',
                  diagnostics.browser.scriptingSupported ? 'Available' : 'Unavailable',
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-3 border-b border-line/70 pb-1.5"
                >
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="break-all text-[11px] text-muted">
              User agent: {diagnostics.userAgent || 'Unavailable'}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">Diagnostics have not loaded yet.</p>
        )}
      </Card>
    </div>
  );
}
