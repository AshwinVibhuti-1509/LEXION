import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  DatabaseBackup,
  Eye,
  History,
  Mic,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_INFERENCE_TIMEOUT_MS,
  InferenceModeSchema,
  InferenceModelsDataSchema,
  InferenceStatusDataSchema,
  InferenceTimeoutMsSchema,
  LIMITS,
  LoopbackEndpointSchema,
  OllamaModelNameSchema,
  isLoopbackEndpointUrl,
  type ExtensionSettings,
  type ExtensionSettingsPatch,
  type InferenceMode,
  type InferenceModelsData,
  type InferenceStatusData,
} from '@lexion/contracts';
import { SPEECH_RECOGNITION_DISCLOSURE } from '@lexion/speech-engine';
import {
  Alert,
  Badge,
  Button,
  Card,
  SectionHeading,
  ThemeSwitcher,
  selectClass,
  controlClass,
} from '@lexion/design-system';
import { createRequestId, sendLexionRequest } from '../../shared/client';

export interface SettingsWorkspaceProps {
  settings: ExtensionSettings;
  surface: 'popup' | 'sidepanel' | 'options';
  onUpdate: (patch: ExtensionSettingsPatch) => Promise<string | null>;
  onResetData: () => Promise<string | null>;
  onRefresh: () => Promise<void>;
}

const HISTORY_CHOICES = [10, 25, 50, 100];
const LIMIT_CHOICES = [10_000, 25_000, 50_000, LIMITS.maxProcessingChars];
const TIMEOUT_CHOICES = [5_000, 15_000, 30_000, 60_000, 120_000];
const INFERENCE_MODE_LABELS: Record<InferenceMode, string> = {
  off: 'Off — no AI assistance surfaces',
  'deterministic-local': 'Deterministic local templates (default, no network)',
  'ollama-loopback': 'Optional Ollama on loopback (127.0.0.1 only)',
};

type PermissionState = 'unknown' | 'granted' | 'prompt' | 'unavailable';

function permissionOriginForEndpoint(endpoint: string): string | null {
  if (!isLoopbackEndpointUrl(endpoint)) return null;
  try {
    const url = new URL(endpoint);
    let host = url.hostname.toLowerCase();
    if (host === '::1' || host === '[::1]') host = '[::1]';
    return `${url.protocol}//${host}/*`;
  } catch {
    return null;
  }
}

function permissionsAvailable(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    chrome.permissions !== undefined &&
    typeof chrome.permissions.request === 'function' &&
    typeof chrome.permissions.contains === 'function'
  );
}

function permissionContains(origins: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    if (!permissionsAvailable()) {
      resolve(false);
      return;
    }
    try {
      chrome.permissions.contains({ origins }, (granted) => resolve(Boolean(granted)));
    } catch {
      resolve(false);
    }
  });
}

function permissionRequest(origins: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    if (!permissionsAvailable()) {
      resolve(false);
      return;
    }
    try {
      chrome.permissions.request({ origins }, (granted) => resolve(Boolean(granted)));
    } catch {
      resolve(false);
    }
  });
}

function permissionRemove(origins: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    if (!permissionsAvailable() || typeof chrome.permissions.remove !== 'function') {
      resolve(false);
      return;
    }
    try {
      chrome.permissions.remove({ origins }, (removed) => resolve(Boolean(removed)));
    } catch {
      resolve(false);
    }
  });
}

export function SettingsWorkspace({
  settings,
  surface,
  onUpdate,
  onResetData,
  onRefresh,
}: SettingsWorkspaceProps) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [endpointDraft, setEndpointDraft] = useState(settings.ollamaEndpoint);
  const [modelDraft, setModelDraft] = useState(settings.ollamaModel);
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);

  const [testing, setTesting] = useState<'discover' | 'test' | null>(null);
  const [testResult, setTestResult] = useState<InferenceModelsData | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const testRunRef = useRef<string | null>(null);

  const [status, setStatus] = useState<InferenceStatusData | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [permission, setPermission] = useState<PermissionState>('unknown');
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);

  // Sync drafts when the persisted endpoint/model changes (for example after a
  // reset or a save from another extension surface).
  const [draftSync, setDraftSync] = useState({
    endpoint: settings.ollamaEndpoint,
    model: settings.ollamaModel,
  });
  if (draftSync.endpoint !== settings.ollamaEndpoint || draftSync.model !== settings.ollamaModel) {
    setDraftSync({ endpoint: settings.ollamaEndpoint, model: settings.ollamaModel });
    setEndpointDraft(settings.ollamaEndpoint);
    setModelDraft(settings.ollamaModel);
    setEndpointError(null);
    setModelError(null);
  }

  const applyPatch = async (key: string, patch: ExtensionSettingsPatch, successMessage: string) => {
    setPending(key);
    setMessage(null);
    setError(null);
    const failure = await onUpdate(patch);
    setPending(null);
    if (failure) setError(failure);
    else setMessage(successMessage);
  };

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    const response = await sendLexionRequest<InferenceStatusData>({
      type: 'lexion.inference.status',
      payload: {},
    });
    setStatusLoading(false);
    if (response.ok) {
      const parsed = InferenceStatusDataSchema.safeParse(response.data);
      if (parsed.success) {
        setStatusError(null);
        setStatus(parsed.data);
      } else {
        setStatusError('The assistant status response was not in the expected format.');
      }
    } else {
      setStatusError(response.error.message);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshStatus();
    }, 0);
    // Refresh whenever the persisted assistant configuration changes.
    return () => clearTimeout(timer);
  }, [
    refreshStatus,
    settings.inferenceMode,
    settings.ollamaEndpoint,
    settings.ollamaModel,
    settings.inferenceTimeoutMs,
  ]);

  const permissionOrigin = useMemo(
    () => permissionOriginForEndpoint(endpointDraft.trim()),
    [endpointDraft],
  );

  useEffect(() => {
    let active = true;
    const checkPermission = async (): Promise<void> => {
      await Promise.resolve();
      if (!active) return;
      if (!permissionsAvailable()) {
        setPermission('unavailable');
        return;
      }
      if (!permissionOrigin) {
        setPermission('prompt');
        return;
      }
      setPermission('unknown');
      const granted = await permissionContains([permissionOrigin]);
      if (active) setPermission(granted ? 'granted' : 'prompt');
    };
    void checkPermission();
    return () => {
      active = false;
    };
  }, [permissionOrigin]);

  const saveEndpoint = async () => {
    setEndpointError(null);
    const parsed = LoopbackEndpointSchema.safeParse(endpointDraft);
    if (!parsed.success) {
      setEndpointError(parsed.error.issues[0]?.message ?? 'Enter a valid loopback endpoint.');
      return;
    }
    setEndpointDraft(parsed.data);
    await applyPatch(
      'ollamaEndpoint',
      { ollamaEndpoint: parsed.data },
      'Loopback Ollama endpoint saved.',
    );
  };

  const saveModel = async () => {
    setModelError(null);
    const parsed = OllamaModelNameSchema.safeParse(modelDraft);
    if (!parsed.success) {
      setModelError(parsed.error.issues[0]?.message ?? 'Enter an installed Ollama model name.');
      return;
    }
    setModelDraft(parsed.data);
    await applyPatch('ollamaModel', { ollamaModel: parsed.data }, 'Ollama model saved.');
  };

  const requestPermission = async () => {
    setPermissionNotice(null);
    const origin = permissionOrigin;
    if (!origin) {
      setEndpointError('Save a valid loopback endpoint before granting loopback access.');
      return;
    }
    if (!permissionsAvailable()) {
      setPermission('unavailable');
      setPermissionNotice(
        'This browser does not expose optional host permissions. Loopback requests may still work if Ollama allows them; otherwise deterministic local mode remains available.',
      );
      return;
    }
    setPermissionBusy(true);
    // Called directly from the click handler, before any await, so the browser
    // treats it as an explicit user gesture.
    const granted = await permissionRequest([origin]);
    setPermissionBusy(false);
    setPermission(granted ? 'granted' : 'prompt');
    setPermissionNotice(
      granted
        ? `Loopback access granted for ${origin}. Only this local loopback host was requested.`
        : 'Loopback access was not granted. Nothing changed; deterministic local mode remains available and you can retry later.',
    );
  };

  const removePermission = async () => {
    setPermissionNotice(null);
    const origin = permissionOrigin;
    if (!origin) return;
    setPermissionBusy(true);
    const removed = await permissionRemove([origin]);
    setPermissionBusy(false);
    if (removed || !(await permissionContains([origin]))) {
      setPermission('prompt');
      setPermissionNotice(`Loopback access removed for ${origin}.`);
    } else {
      setPermissionNotice('The browser did not remove the loopback permission.');
    }
  };

  const cancelTest = async () => {
    const runId = testRunRef.current;
    if (!runId) return;
    await sendLexionRequest<{ cancelled: boolean }>({
      type: 'lexion.inference.cancel',
      payload: { runId },
    });
  };

  const runOllamaCheck = async (kind: 'discover' | 'test') => {
    setTestError(null);
    setTestNotice(null);
    setEndpointError(null);
    setModelError(null);
    const endpointParsed = LoopbackEndpointSchema.safeParse(endpointDraft);
    if (!endpointParsed.success) {
      setEndpointError(
        endpointParsed.error.issues[0]?.message ?? 'Enter a valid loopback endpoint.',
      );
      return;
    }
    let model: string | undefined;
    if (kind === 'test' || modelDraft.trim()) {
      const modelParsed = OllamaModelNameSchema.safeParse(modelDraft);
      if (!modelParsed.success) {
        setModelError(
          modelParsed.error.issues[0]?.message ?? 'Use an installed Ollama model name.',
        );
        if (kind === 'test') return;
      } else {
        model = modelParsed.data;
      }
    }
    const runId = createRequestId();
    testRunRef.current = runId;
    setTesting(kind);
    setTestResult(null);
    const response =
      kind === 'test'
        ? await sendLexionRequest<InferenceModelsData>({
            type: 'lexion.inference.test',
            payload: {
              endpoint: endpointParsed.data,
              ...(model ? { model } : {}),
              runId,
            },
          })
        : await sendLexionRequest<InferenceModelsData>({
            type: 'lexion.inference.models',
            payload: { endpoint: endpointParsed.data, runId },
          });
    if (testRunRef.current !== runId) return;
    testRunRef.current = null;
    setTesting(null);
    if (!response.ok) {
      if (response.error.code === 'INFERENCE_CANCELLED') {
        setTestNotice(
          'Connection test cancelled. No model was downloaded and nothing was changed.',
        );
      } else {
        setTestError(response.error.message);
      }
      return;
    }
    const parsed = InferenceModelsDataSchema.safeParse(response.data);
    if (!parsed.success) {
      setTestError('The connection test returned an unexpected response.');
      return;
    }
    setTestResult(parsed.data);
    void refreshStatus();
  };

  const resetAll = async () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        'Reset all LEXION data? This clears settings, vocabulary and activity history in this browser profile.',
      )
    ) {
      return;
    }
    setPending('reset');
    setMessage(null);
    setError(null);
    const failure = await onResetData();
    setPending(null);
    if (failure) setError(failure);
    else {
      setMessage('All LEXION data was reset to defaults.');
      setTestResult(null);
      setTestError(null);
      setTestNotice(null);
    }
  };

  const discoveredModels = testResult?.models ?? status?.ollama.models ?? [];
  const modelOptions = [...new Set([settings.ollamaModel, modelDraft, ...discoveredModels])].filter(
    Boolean,
  );

  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="08 · Preferences"
        title={surface === 'options' ? 'LEXION Settings' : 'Settings'}
        description="Preferences apply immediately and are stored only in this browser profile."
      />

      {message ? <Alert tone="success">{message}</Alert> : null}
      {error ? (
        <Alert tone="danger" title="Settings were not saved">
          {error}
        </Alert>
      ) : null}

      <Card className="space-y-4">
        <SectionHeading
          as="h3"
          eyebrow="Surface"
          title="Appearance"
          description="Peach & Rose palette. Follows the operating system by default."
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink">Colour theme</p>
            <p className="text-xs text-muted">
              System, Light or Dark. Motion is reduced automatically when requested.
            </p>
          </div>
          <ThemeSwitcher
            value={settings.theme}
            size="md"
            onChange={(theme) => void applyPatch('theme', { theme }, `Theme set to ${theme}.`)}
          />
        </div>
      </Card>

      <Card className="space-y-4">
        <SectionHeading
          as="h3"
          eyebrow="Bounds"
          title="Processing & history"
          description="Limits keep every analysis bounded and responsive."
        />

        <label className="flex items-start justify-between gap-3 rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5">
          <span className="flex gap-2.5">
            <History size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold text-ink">Save activity summaries</span>
              <span className="block text-xs leading-relaxed text-muted">
                Keep a compact record of each analysis (title, sanitised URL, counts and top finding
                titles). Page text is never stored.
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-[var(--lx-accent)]"
            checked={settings.historyEnabled}
            disabled={pending !== null}
            onChange={(event) =>
              void applyPatch(
                'historyEnabled',
                { historyEnabled: event.target.checked },
                event.target.checked ? 'Activity history enabled.' : 'Activity history disabled.',
              )
            }
            aria-label="Save activity summaries"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="lx-setting-history" className="block text-sm font-semibold text-ink">
              History size
            </label>
            <select
              id="lx-setting-history"
              className={selectClass}
              value={settings.maxHistoryEntries}
              disabled={pending !== null}
              onChange={(event) =>
                void applyPatch(
                  'maxHistory',
                  { maxHistoryEntries: Number(event.target.value) },
                  'History size updated.',
                )
              }
            >
              {Array.from(new Set([...HISTORY_CHOICES, settings.maxHistoryEntries]))
                .sort((a, b) => a - b)
                .map((value) => (
                  <option key={value} value={value}>
                    {value} entries
                  </option>
                ))}
            </select>
            <p className="text-xs text-muted">
              Oldest summaries are dropped when the limit is reached.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lx-setting-limit" className="block text-sm font-semibold text-ink">
              Processing ceiling
            </label>
            <select
              id="lx-setting-limit"
              className={selectClass}
              value={settings.processingCharLimit}
              disabled={pending !== null}
              onChange={(event) =>
                void applyPatch(
                  'limit',
                  { processingCharLimit: Number(event.target.value) },
                  'Processing ceiling updated.',
                )
              }
            >
              {Array.from(new Set([...LIMIT_CHOICES, settings.processingCharLimit]))
                .sort((a, b) => a - b)
                .map((value) => (
                  <option key={value} value={value}>
                    {value.toLocaleString()} characters
                  </option>
                ))}
            </select>
            <p className="text-xs text-muted">
              Maximum characters read per page or analysis (
              {LIMITS.minProcessingChars.toLocaleString()}–
              {LIMITS.maxProcessingChars.toLocaleString()}).
            </p>
          </div>
        </div>
      </Card>

      <Card className="space-y-4">
        <SectionHeading
          as="h3"
          eyebrow="Optional services"
          title="Local AI & speech"
          description="Optional features stay off the network by default and require explicit user action."
        />
        <div className="space-y-1.5">
          <label
            htmlFor="lx-setting-inference"
            className="flex items-center gap-2 text-sm font-semibold text-ink"
          >
            <Bot size={16} className="text-accent" aria-hidden="true" />
            Assistant provider
          </label>
          <select
            id="lx-setting-inference"
            className={selectClass}
            value={settings.inferenceMode}
            disabled={pending !== null}
            onChange={(event) => {
              const mode = InferenceModeSchema.parse(event.target.value);
              void applyPatch(
                'inferenceMode',
                { inferenceMode: mode },
                `Assistant provider set to ${INFERENCE_MODE_LABELS[mode]}.`,
              );
            }}
          >
            {InferenceModeSchema.options.map((mode) => (
              <option key={mode} value={mode}>
                {INFERENCE_MODE_LABELS[mode]}
              </option>
            ))}
          </select>
          <p className="text-xs leading-relaxed text-muted">
            Deterministic local templates send nothing over the network. Ollama mode contacts only{' '}
            <code>127.0.0.1</code>/<code>localhost</code>/<code>::1</code> after you press the run
            button; there is no cloud fallback, no API keys, and inputs are privacy-filtered and
            bounded first. LEXION never downloads or pulls models. If the loopback endpoint is
            unavailable, deterministic local mode remains available via the explicit switch below.
          </p>
          {settings.inferenceMode === 'ollama-loopback' && status && !status.ollama.available ? (
            <Alert tone="warning" title="Loopback Ollama is not available">
              <p>{status.ollama.detail ?? 'The configured loopback endpoint did not respond.'}</p>
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={RefreshCw}
                  data-testid="fallback-deterministic"
                  onClick={() =>
                    void applyPatch(
                      'fallback',
                      { inferenceMode: 'deterministic-local' },
                      'Switched to deterministic local mode. No network request is used.',
                    )
                  }
                >
                  Switch to deterministic local mode
                </Button>
              </div>
            </Alert>
          ) : null}
        </div>

        <div className="space-y-3 rounded-lg border border-line bg-bg-tint/50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <PlugZap size={16} className="text-accent" aria-hidden="true" />
                Loopback Ollama setup (optional)
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Configure a local Ollama origin yourself, discover installed models and test the
                connection. No model is ever downloaded, and nothing is sent to a non-loopback host.
              </p>
            </div>
            <Badge tone="neutral">Loopback only</Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="lx-setting-ollama-endpoint"
                className="block text-sm font-semibold text-ink"
              >
                Ollama endpoint
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="lx-setting-ollama-endpoint"
                  type="url"
                  className={`${controlClass} min-w-0 flex-1`}
                  value={endpointDraft}
                  disabled={pending !== null || testing !== null}
                  placeholder="http://127.0.0.1:11434"
                  onChange={(event) => {
                    setEndpointDraft(event.target.value);
                    setEndpointError(null);
                  }}
                  aria-invalid={endpointError ? true : undefined}
                  aria-describedby={endpointError ? 'lx-ollama-endpoint-error' : undefined}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon={Save}
                  loading={pending === 'ollamaEndpoint'}
                  disabled={testing !== null}
                  onClick={() => void saveEndpoint()}
                >
                  Save endpoint
                </Button>
              </div>
              {endpointError ? (
                <p id="lx-ollama-endpoint-error" role="alert" className="text-xs text-danger">
                  {endpointError}
                </p>
              ) : (
                <p className="text-[11px] text-muted">
                  Origin only: http://127.0.0.1:11434, http://localhost:11434 or http://[::1]:11434.
                  No path, query, credentials or remote host is accepted.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lx-setting-ollama-model"
                className="block text-sm font-semibold text-ink"
              >
                Installed Ollama model
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  id="lx-setting-ollama-model"
                  className={`${selectClass} min-w-0 flex-1`}
                  value={modelDraft}
                  disabled={pending !== null || testing !== null}
                  onChange={(event) => {
                    setModelDraft(event.target.value);
                    setModelError(null);
                  }}
                >
                  {modelOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                      {discoveredModels.length > 0 && !discoveredModels.includes(name)
                        ? ' (not reported installed)'
                        : ''}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={Save}
                  loading={pending === 'ollamaModel'}
                  disabled={testing !== null}
                  onClick={() => void saveModel()}
                >
                  Save model
                </Button>
              </div>
              {modelError ? (
                <p role="alert" className="text-xs text-danger">
                  {modelError}
                </p>
              ) : (
                <p className="text-[11px] text-muted">
                  {discoveredModels.length > 0
                    ? `${discoveredModels.length} installed model(s) reported by /api/tags. Install models in Ollama yourself; LEXION never pulls them.`
                    : 'Run discovery or a connection test to list installed models. Default model: qwen3.5:9b.'}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="lx-setting-ollama-timeout"
                className="block text-sm font-semibold text-ink"
              >
                <Clock size={14} className="mr-1 inline" aria-hidden="true" />
                Local model timeout
              </label>
              <select
                id="lx-setting-ollama-timeout"
                className={selectClass}
                value={settings.inferenceTimeoutMs}
                disabled={pending !== null}
                onChange={(event) => {
                  const parsed = InferenceTimeoutMsSchema.safeParse(Number(event.target.value));
                  if (!parsed.success) return;
                  void applyPatch(
                    'timeout',
                    { inferenceTimeoutMs: parsed.data },
                    `Local model timeout set to ${(parsed.data / 1000).toFixed(0)} seconds.`,
                  );
                }}
              >
                {Array.from(
                  new Set([
                    ...TIMEOUT_CHOICES,
                    DEFAULT_INFERENCE_TIMEOUT_MS,
                    settings.inferenceTimeoutMs,
                  ]),
                )
                  .sort((a, b) => a - b)
                  .map((value) => (
                    <option key={value} value={value}>
                      {(value / 1000).toFixed(0)} seconds
                    </option>
                  ))}
              </select>
              <p className="text-[11px] text-muted">
                Applies to connection tests and local generation. You can cancel a running request
                at any time.
              </p>
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-ink">
                Optional loopback permission
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {permission === 'granted' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={X}
                    loading={permissionBusy}
                    onClick={() => void removePermission()}
                  >
                    Remove loopback access
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={ShieldCheck}
                    loading={permissionBusy}
                    disabled={!permissionOrigin || permission === 'unavailable'}
                    onClick={() => void requestPermission()}
                  >
                    Allow loopback host access
                  </Button>
                )}
                <Badge tone={permission === 'granted' ? 'accent' : 'neutral'}>
                  {permission === 'granted'
                    ? `Granted · ${permissionOrigin}`
                    : permission === 'unavailable'
                      ? 'Not available in this browser'
                      : 'Not granted'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted">
                Optional host permission is requested only when you press the button, and only for
                the loopback origin shown. Refusing it changes nothing; LEXION has no broad host
                access.
              </p>
              {permissionNotice ? (
                <p role="status" className="text-xs text-ink-soft">
                  {permissionNotice}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Button
              size="sm"
              icon={PlugZap}
              loading={testing === 'test'}
              disabled={testing !== null || pending !== null}
              data-testid="ollama-test"
              onClick={() => void runOllamaCheck('test')}
            >
              Test Ollama connection
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={RefreshCw}
              loading={testing === 'discover'}
              disabled={testing !== null || pending !== null}
              data-testid="ollama-discover"
              onClick={() => void runOllamaCheck('discover')}
            >
              Discover installed models
            </Button>
            {testing ? (
              <Button
                size="sm"
                variant="outline"
                icon={X}
                data-testid="ollama-cancel"
                onClick={() => void cancelTest()}
              >
                Cancel test
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              icon={RefreshCw}
              loading={statusLoading}
              onClick={() => void refreshStatus()}
            >
              Refresh status
            </Button>
          </div>

          {testNotice ? (
            <Alert tone="info" title="Connection test stopped">
              {testNotice}
            </Alert>
          ) : null}
          {testError ? (
            <Alert tone="danger" title="Connection test failed">
              {testError}
            </Alert>
          ) : null}
          {testResult ? (
            <div
              className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft"
              data-testid="ollama-test-result"
              role="status"
            >
              <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                {testResult.available ? (
                  <CheckCircle2 size={14} className="text-accent" aria-hidden="true" />
                ) : (
                  <X size={14} className="text-accent" aria-hidden="true" />
                )}
                {testResult.available ? 'Loopback Ollama connected' : 'Loopback Ollama unavailable'}
                <Badge tone={testResult.available ? 'accent' : 'neutral'}>
                  {testResult.endpoint}
                </Badge>
              </p>
              {testResult.detail ? (
                <p className="mt-1 leading-relaxed">{testResult.detail}</p>
              ) : null}
              <p className="mt-1 leading-relaxed">
                Selected model: <strong>{testResult.selectedModel ?? 'none'}</strong> ·{' '}
                {testResult.modelInstalled ? 'installed locally' : 'not reported as installed'} ·{' '}
                {testResult.models.length} installed model(s) reported.
              </p>
              {testResult.models.length > 0 ? (
                <p className="mt-1 break-words text-muted">
                  Installed: {testResult.models.join(', ')}
                </p>
              ) : null}
              <p className="mt-1 text-muted">
                LEXION only called GET /api/tags on the loopback endpoint; it never downloads models
                and never falls back to a cloud service.
              </p>
            </div>
          ) : null}

          {status ? (
            <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft">
              <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                Loopback status
                <Badge
                  tone={
                    status.mode !== 'ollama-loopback'
                      ? 'neutral'
                      : status.ollama.available
                        ? 'accent'
                        : 'neutral'
                  }
                >
                  {status.mode === 'ollama-loopback'
                    ? status.ollama.available
                      ? 'Available'
                      : 'Unavailable'
                    : 'Only checked in Ollama mode'}
                </Badge>
                <Badge tone="neutral">timeout {Math.round(status.ollama.timeoutMs / 1000)}s</Badge>
              </p>
              <p className="mt-1 leading-relaxed">
                Endpoint: <strong>{status.ollama.endpoint}</strong> · selected model:{' '}
                <strong>{status.ollama.selectedModel ?? 'none'}</strong> ·{' '}
                {status.ollama.models.length} installed model(s) discovered.
              </p>
              {status.ollama.detail ? <p className="mt-1">{status.ollama.detail}</p> : null}
            </div>
          ) : null}
          {statusError ? (
            <p role="alert" className="text-xs text-danger">
              Status unavailable: {statusError}
            </p>
          ) : null}
        </div>

        <label className="flex items-start justify-between gap-3 rounded-lg border border-line bg-bg-tint/60 px-3 py-2.5">
          <span className="flex gap-2.5">
            <Mic size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold text-ink">
                Enable browser speech recognition (experimental)
              </span>
              <span className="block text-xs leading-relaxed text-muted">
                {SPEECH_RECOGNITION_DISCLOSURE}
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-[var(--lx-accent)]"
            checked={settings.speechRecognitionEnabled}
            disabled={pending !== null}
            onChange={(event) =>
              void applyPatch(
                'speechRecognitionEnabled',
                { speechRecognitionEnabled: event.target.checked },
                event.target.checked
                  ? 'Speech recognition enabled; manual transcripts always remain available.'
                  : 'Speech recognition disabled (default).',
              )
            }
            aria-label="Enable browser speech recognition"
          />
        </label>
      </Card>

      <Card className="space-y-3">
        <SectionHeading as="h3" eyebrow="Permissions" title="Privacy & permissions" />
        <ul className="space-y-2 text-sm text-ink-soft">
          <li className="flex min-w-0 gap-2">
            <Eye size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <strong className="font-semibold text-ink">activeTab</strong> — temporary access to
              the current tab, only after you click the LEXION icon or use its shortcut. There is no{' '}
              <code>&lt;all_urls&gt;</code> permission.
            </span>
          </li>
          <li className="flex min-w-0 gap-2">
            <SlidersHorizontal
              size={16}
              className="mt-0.5 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">
              <strong className="font-semibold text-ink">scripting</strong> — injects LEXION’s
              packaged read-only extraction layer into the active tab on demand.
            </span>
          </li>
          <li className="flex min-w-0 gap-2">
            <DatabaseBackup size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <strong className="font-semibold text-ink">storage</strong> — local browser storage
              for settings, vocabulary and compact activity summaries.
            </span>
          </li>
          <li className="flex min-w-0 gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <strong className="font-semibold text-ink">sidePanel</strong> — lets you open the
              LEXION workspace beside the page.
            </span>
          </li>
          <li className="flex min-w-0 gap-2">
            <PlugZap size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <strong className="font-semibold text-ink">optional_host_permissions</strong> —
              narrowly scoped loopback origins only (127.0.0.1, localhost, [::1]). No host access is
              granted by default; access is requested only when you press the explicit allow button
              and can be removed again.
            </span>
          </li>
        </ul>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="accent">No cloud calls</Badge>
          <Badge tone="peach">No accounts</Badge>
          <Badge tone="neutral">No telemetry</Badge>
          <Badge tone="neutral">Form values never read</Badge>
          <Badge tone="neutral">No model downloads</Badge>
        </div>
      </Card>

      <Card className="space-y-3">
        <SectionHeading as="h3" eyebrow="Recovery" title="Reset & recovery" />
        <p className="text-sm leading-relaxed text-ink-soft">
          If stored data is ever corrupted, LEXION resets to safe defaults and records the recovery
          in Diagnostics. You can also reset everything yourself:
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={RotateCcw}
            loading={pending === 'refresh'}
            onClick={() => void onRefresh()}
          >
            Reload from storage
          </Button>
          <Button
            variant="danger"
            icon={Save}
            loading={pending === 'reset'}
            onClick={() => void resetAll()}
          >
            Reset all data
          </Button>
        </div>
      </Card>

      <p className="lx-folio text-center text-[10px] uppercase tracking-[0.14em] text-muted">
        LEXION 1.0.0-rc.3 · Peach &amp; Rose Edition · Intelligence beyond the page.
      </p>
    </div>
  );
}
