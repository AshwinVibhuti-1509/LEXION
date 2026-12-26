import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  FileSearch,
  FlaskConical,
  LayoutDashboard,
  Lock,
  PanelRightOpen,
  Settings2,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  DEFAULT_LABORATORY_URL,
  type ExtensionError,
  type ExtensionSettings,
  type ExtensionSettingsPatch,
  type LanguageAnalysisData,
  type PageAnalysisData,
  type PageContext,
} from '@lexion/contracts';
import {
  BrandMark,
  ErrorState,
  IconButton,
  Spinner,
  ThemeSwitcher,
  applyThemeToDocument,
  cn,
  watchSystemTheme,
} from '@lexion/design-system';
import {
  createRequestId,
  openExternalTab,
  openSidePanel,
  sendLexionRequest,
} from '../shared/client';
import type { Surface, WorkspaceId } from './types';
import { OverviewWorkspace } from './workspaces/OverviewWorkspace';
import { PageIntelligenceWorkspace } from './workspaces/PageIntelligenceWorkspace';
import { LanguageWorkspace } from './workspaces/LanguageWorkspace';
import { AssistantWorkspace } from './workspaces/AssistantWorkspace';
import { VocabularyWorkspace } from './workspaces/VocabularyWorkspace';
import { LaboratoryWorkspace } from './workspaces/LaboratoryWorkspace';
import { ActivityWorkspace } from './workspaces/ActivityWorkspace';
import { SettingsWorkspace } from './workspaces/SettingsWorkspace';

interface NavItem {
  id: WorkspaceId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'page', label: 'Page Intelligence', shortLabel: 'Page', icon: FileSearch },
  { id: 'language', label: 'Language Analysis', shortLabel: 'Language', icon: Sparkles },
  { id: 'assistant', label: 'Assistant', shortLabel: 'Assistant', icon: Bot },
  { id: 'vocabulary', label: 'Vocabulary', shortLabel: 'Vocabulary', icon: BookOpen },
  { id: 'laboratory', label: 'Laboratory', shortLabel: 'Lab', icon: FlaskConical },
  { id: 'activity', label: 'Activity & Diagnostics', shortLabel: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings2 },
];

export interface AppProps {
  surface: Surface;
  initialWorkspace?: WorkspaceId;
}

export function App({ surface, initialWorkspace }: AppProps) {
  const [active, setActive] = useState<WorkspaceId>(
    initialWorkspace ?? (surface === 'options' ? 'settings' : 'overview'),
  );
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootNonce, setBootNonce] = useState(0);
  const [pageContext, setPageContext] = useState<PageContext | null>(null);
  const [pageResult, setPageResult] = useState<PageAnalysisData | null>(null);
  const [languageResult, setLanguageResult] = useState<LanguageAnalysisData | null>(null);
  const [busy, setBusy] = useState<'page' | 'selection' | 'text' | null>(null);
  const [actionError, setActionError] = useState<ExtensionError | null>(null);
  const [languageError, setLanguageError] = useState<ExtensionError | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const theme = settings?.theme;

  useEffect(() => {
    if (!theme) return;
    const apply = () => {
      applyThemeToDocument(theme);
    };
    apply();
    if (theme !== 'system') return;
    return watchSystemTheme(apply);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [settingsResponse, contextResponse] = await Promise.all([
        sendLexionRequest<{ settings: ExtensionSettings }>({
          type: 'lexion.settings.get',
          payload: {},
        }),
        sendLexionRequest<PageContext>({ type: 'lexion.page.context', payload: {} }),
      ]);
      if (cancelled) return;
      if (settingsResponse.ok) setSettings(settingsResponse.data.settings);
      else setBootError(settingsResponse.error.message);
      if (contextResponse.ok) setPageContext(contextResponse.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [bootNonce]);

  useEffect(() => {
    const refreshContext = () => {
      void sendLexionRequest<PageContext>({ type: 'lexion.page.context', payload: {} }).then(
        (response) => {
          if (response.ok) setPageContext(response.data);
        },
      );
    };
    window.addEventListener('focus', refreshContext);
    return () => window.removeEventListener('focus', refreshContext);
  }, []);

  const updateSettings = useCallback(
    async (patch: ExtensionSettingsPatch): Promise<string | null> => {
      const response = await sendLexionRequest<{ settings: ExtensionSettings }>({
        type: 'lexion.settings.update',
        payload: { patch },
      });
      if (response.ok) {
        setSettings(response.data.settings);
        return null;
      }
      return response.error.message;
    },
    [],
  );

  const resetData = useCallback(async (): Promise<string | null> => {
    const response = await sendLexionRequest<{ reset: boolean; settings: ExtensionSettings }>({
      type: 'lexion.data.reset',
      payload: {},
    });
    if (response.ok) {
      setSettings(response.data.settings);
      setPageResult(null);
      setLanguageResult(null);
      setActionError(null);
      setLanguageError(null);
      return null;
    }
    return response.error.message;
  }, []);

  const refreshSettings = useCallback(async (): Promise<void> => {
    const response = await sendLexionRequest<{ settings: ExtensionSettings }>({
      type: 'lexion.settings.get',
      payload: {},
    });
    if (response.ok) setSettings(response.data.settings);
  }, []);

  const pageRunRef = useRef<string | null>(null);

  const runPageAnalysis = useCallback(async (scope: 'page' | 'selection') => {
    const runId = createRequestId();
    pageRunRef.current = runId;
    setBusy(scope);
    setActionError(null);
    setBanner(null);
    const response = await sendLexionRequest<PageAnalysisData>({
      type: 'lexion.page.analyze',
      payload: { scope, runId },
    });
    if (pageRunRef.current !== runId) return;
    pageRunRef.current = null;
    setBusy(null);
    if (!response.ok) {
      if (response.error.code === 'EXTRACTION_CANCELLED') {
        setActionError(null);
        setBanner('Page analysis was cancelled. Nothing was analysed or saved to history.');
        return;
      }
      setActionError(response.error);
      return;
    }
    if (scope === 'page') {
      setPageResult(response.data);
      setActionError(null);
      setActive('page');
      return;
    }
    if (response.data.language) {
      setLanguageResult({
        language: response.data.language,
        historyEntryId: response.data.historyEntryId,
      });
      setLanguageError(null);
      setActive('language');
    } else {
      setActionError({
        code: 'EXTRACTION_FAILED',
        message:
          'The selected text could not be analysed. Select a complete sentence or paragraph and try again.',
        details: null,
      });
    }
  }, []);

  const cancelPageAnalysis = useCallback(() => {
    const runId = pageRunRef.current;
    if (!runId) return;
    void sendLexionRequest<{ cancelled: boolean }>({
      type: 'lexion.page.cancel',
      payload: { runId },
    });
  }, []);

  const analyzeText = useCallback(async (text: string): Promise<string | null> => {
    setBusy('text');
    setLanguageError(null);
    const response = await sendLexionRequest<LanguageAnalysisData>({
      type: 'lexion.language.analyze',
      payload: { text, title: 'Pasted text' },
    });
    setBusy(null);
    if (response.ok) {
      setLanguageResult(response.data);
      return null;
    }
    setLanguageError(response.error);
    return null;
  }, []);

  const handleOpenSidePanel = useCallback(async () => {
    setBanner(null);
    const opened = await openSidePanel();
    if (!opened) {
      setBanner(
        'The side panel is not available here. Open LEXION from the browser’s side panel picker instead.',
      );
    }
  }, []);

  const handleOpenLaboratory = useCallback(async () => {
    setBanner(null);
    const opened = await openExternalTab(DEFAULT_LABORATORY_URL);
    if (!opened)
      setBanner(
        `Could not open a tab automatically. Visit ${DEFAULT_LABORATORY_URL} in your browser.`,
      );
  }, []);

  if (!settings && bootError) {
    return (
      <div className={cn('mx-auto w-full p-4', surface === 'popup' && 'w-[380px]')}>
        <ErrorState
          title="LEXION could not start"
          message={bootError}
          onRetry={() => {
            setBootError(null);
            setBootNonce((value) => value + 1);
          }}
        />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex min-h-64 items-center justify-center p-6">
        <Spinner label="Starting LEXION…" />
      </div>
    );
  }

  const maxWidth =
    surface === 'popup' ? 'max-w-[380px]' : surface === 'options' ? 'max-w-4xl' : 'max-w-3xl';

  return (
    <div
      className={cn(
        'flex min-h-screen flex-col bg-bg text-ink',
        surface === 'popup' && 'min-h-0 w-full max-w-[380px]',
      )}
    >
      <a href="#lx-main" className="lx-skip-link">
        Skip to workspace
      </a>
      <header className="lx-masthead sticky top-0 z-20">
        <div
          className={cn(
            'mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-3 pt-3 sm:px-4',
            maxWidth,
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={surface === 'popup' ? 'sm' : 'md'} />
            {surface !== 'popup' ? (
              <span className="hidden h-8 w-px bg-line sm:inline-block" aria-hidden="true" />
            ) : null}
            {surface !== 'popup' ? (
              <span className="hidden min-w-0 flex-col leading-tight sm:flex">
                <span className="lx-kicker">Studio edition</span>
                <span className="text-[11px] font-medium text-muted">
                  Reading &amp; writing workstation
                </span>
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {surface !== 'popup' ? (
              <ThemeSwitcher
                value={settings.theme}
                onChange={(next) => void updateSettings({ theme: next })}
              />
            ) : null}
            {surface === 'popup' ? (
              <IconButton
                label="Open workspace in side panel"
                icon={PanelRightOpen}
                variant="outline"
                size="sm"
                onClick={() => void handleOpenSidePanel()}
              />
            ) : null}
          </div>
        </div>
        <nav
          aria-label="LEXION workspaces"
          className={cn('mx-auto w-full px-3 pb-3 pt-2.5 sm:px-4', maxWidth)}
        >
          <div className="flex items-baseline justify-between gap-2 pb-1.5">
            <span className="lx-kicker">Workspace index</span>
            <span className="lx-folio text-[10px] tracking-[0.16em] text-muted">№ 01—08</span>
          </div>
          <ul className="flex flex-wrap gap-1 border-t border-line pt-2">
            {NAV_ITEMS.map((item, index) => {
              const Icon = item.icon;
              const current = item.id === active;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setActive(item.id)}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                      current
                        ? 'border-accent bg-accent text-accent-ink shadow-sm'
                        : 'border-line bg-elevated/70 text-ink-soft hover:border-line-strong hover:bg-surface hover:text-ink',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'lx-folio text-[10px] leading-none',
                        current ? 'text-accent-ink/80' : 'text-muted',
                      )}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <Icon size={14} aria-hidden="true" />
                    <span>{surface === 'popup' ? item.shortLabel : item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      <main
        id="lx-main"
        tabIndex={-1}
        className={cn(
          'lx-scroll relative mx-auto w-full flex-1 px-3 py-4 outline-none sm:px-4',
          maxWidth,
          surface === 'popup' && 'max-h-[560px] overflow-y-auto',
        )}
      >
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="lx-kicker min-w-0">
            Workspace{' '}
            {String(NAV_ITEMS.findIndex((item) => item.id === active) + 1).padStart(2, '0')} / 08
          </span>
          <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-line" />
          <span className="lx-kicker min-w-0 text-muted">
            {NAV_ITEMS.find((item) => item.id === active)?.label}
          </span>
        </div>
        {banner ? (
          <div
            role="status"
            className="mb-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning"
          >
            {banner}
          </div>
        ) : null}

        {active === 'overview' ? (
          <OverviewWorkspace
            surface={surface}
            pageContext={pageContext}
            busy={busy}
            hasPageResult={pageResult !== null}
            hasLanguageResult={languageResult !== null}
            error={actionError}
            onAnalyzePage={(scope) => void runPageAnalysis(scope)}
            onCancelPage={cancelPageAnalysis}
            onOpenSidePanel={() => void handleOpenSidePanel()}
            onOpenLaboratory={() => void handleOpenLaboratory()}
            onNavigate={setActive}
          />
        ) : null}

        {active === 'page' ? (
          <PageIntelligenceWorkspace
            result={pageResult}
            busy={busy}
            error={actionError}
            onAnalyzePage={(scope) => void runPageAnalysis(scope)}
            onCancelPage={cancelPageAnalysis}
          />
        ) : null}

        {active === 'language' ? (
          <LanguageWorkspace
            result={languageResult}
            busy={busy === 'text'}
            error={languageError}
            onAnalyze={analyzeText}
            onClear={() => {
              setLanguageResult(null);
              setLanguageError(null);
            }}
          />
        ) : null}

        {active === 'assistant' ? (
          <AssistantWorkspace
            onSwitchToDeterministic={() => updateSettings({ inferenceMode: 'deterministic-local' })}
          />
        ) : null}

        {active === 'vocabulary' ? <VocabularyWorkspace /> : null}

        {active === 'laboratory' ? (
          <LaboratoryWorkspace onOpenLaboratory={() => void handleOpenLaboratory()} />
        ) : null}

        {active === 'activity' ? <ActivityWorkspace /> : null}

        {active === 'settings' ? (
          <SettingsWorkspace
            settings={settings}
            surface={surface}
            onUpdate={updateSettings}
            onResetData={resetData}
            onRefresh={refreshSettings}
          />
        ) : null}
      </main>

      <footer className="border-t border-line bg-bg-tint/55">
        <div
          className={cn(
            'mx-auto flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 text-[11px] text-muted sm:px-4',
            maxWidth,
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock size={12} aria-hidden="true" /> Local-first · no cloud services · loopback AI is
            opt-in
          </span>
          <span className="lx-folio text-[10px] uppercase tracking-[0.14em]">
            LEXION 1.0.0-rc.3 · Intelligence beyond the page.
          </span>
        </div>
      </footer>
    </div>
  );
}
