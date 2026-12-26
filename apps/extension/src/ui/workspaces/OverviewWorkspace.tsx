import {
  ArrowRight,
  BookOpenCheck,
  FileSearch,
  FlaskConical,
  Lock,
  PanelRightOpen,
  ScanText,
  ShieldCheck,
  Sparkles,
  TextSelect,
  X,
} from 'lucide-react';
import type { PageContext } from '@lexion/contracts';
import { Alert, Badge, Button, Card, SectionHeading, StatusPill } from '@lexion/design-system';
import type { WorkspaceId } from '../types';

export interface OverviewWorkspaceProps {
  surface: 'popup' | 'sidepanel' | 'options';
  pageContext: PageContext | null;
  busy: 'page' | 'selection' | 'text' | null;
  hasPageResult: boolean;
  hasLanguageResult: boolean;
  error: { message: string; code: string } | null;
  onAnalyzePage: (scope: 'page' | 'selection') => void;
  onCancelPage?: () => void;
  onOpenSidePanel: () => void;
  onOpenLaboratory: () => void;
  onNavigate: (workspace: WorkspaceId) => void;
}

export function OverviewWorkspace({
  surface,
  pageContext,
  busy,
  hasPageResult,
  hasLanguageResult,
  error,
  onAnalyzePage,
  onCancelPage,
  onOpenSidePanel,
  onOpenLaboratory,
  onNavigate,
}: OverviewWorkspaceProps) {
  const supported = pageContext?.supported ?? false;
  const working = busy !== null;
  return (
    <div className="space-y-5">
      <section className="lx-hero lx-paper-grid rounded-lx-lg border border-line px-4 py-5 shadow-card sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="lx-kicker">Peach &amp; Rose Edition · Studio · v1.0.0-rc.3</p>
          <span className="lx-folio text-[10px] tracking-[0.16em] text-muted">VOL. 01</span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight text-ink">
          Intelligence beyond the page.
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-soft">
          Private, on-device reading and writing support. LEXION reads the visible text you choose
          to analyse, explains what it notices, and never sends page content over the network.
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Privacy properties">
          <li>
            <Badge tone="accent" icon={Lock}>
              On-device
            </Badge>
          </li>
          <li>
            <Badge tone="peach" icon={ShieldCheck}>
              No accounts
            </Badge>
          </li>
          <li>
            <Badge tone="neutral" icon={ScanText}>
              Visible text only
            </Badge>
          </li>
        </ul>
      </section>

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          eyebrow="Access"
          title="Current page"
          description="Access is granted only when you act. LEXION never requests access to all websites."
          actions={
            pageContext ? (
              <StatusPill status={supported ? 'ok' : 'warning'}>
                {supported ? 'Can be analysed' : 'Restricted page'}
              </StatusPill>
            ) : null
          }
        />
        {pageContext ? (
          <div className="rounded-lg border border-line bg-bg-tint/70 px-3 py-2">
            <p className="break-words font-display text-sm font-bold text-ink">
              {pageContext.title || 'Untitled tab'}
            </p>
            <p className="break-all text-xs text-muted">{pageContext.url || 'No readable URL'}</p>
          </div>
        ) : (
          <p className="text-sm text-muted">
            No active tab was reported. Open a web page and try again.
          </p>
        )}

        {pageContext && !supported ? (
          <Alert tone="warning" title="This page is restricted">
            {pageContext.restriction ??
              'Browser internal pages, extension pages and web stores cannot be read by extensions.'}
          </Alert>
        ) : null}

        {error ? (
          <Alert tone="danger" title="That action could not be completed">
            {error.message} <span className="text-xs">({error.code})</span>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            icon={FileSearch}
            loading={busy === 'page'}
            disabled={working || !supported}
            onClick={() => onAnalyzePage('page')}
          >
            Analyse this page
          </Button>
          <Button
            variant="secondary"
            icon={TextSelect}
            loading={busy === 'selection'}
            disabled={working || !supported}
            onClick={() => onAnalyzePage('selection')}
          >
            Analyse selection
          </Button>
          {onCancelPage && (busy === 'page' || busy === 'selection') ? (
            <Button variant="outline" icon={X} onClick={onCancelPage} data-testid="cancel-page">
              Cancel
            </Button>
          ) : null}
          {surface === 'popup' ? (
            <Button
              variant="outline"
              icon={PanelRightOpen}
              onClick={onOpenSidePanel}
              disabled={working}
            >
              Open side panel
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted">
          For a selection, highlight text on the page first. LEXION reads only what is visible and
          never reads form values, passwords or cookies. Extraction can be cancelled while it runs.
        </p>
      </Card>

      {hasPageResult || hasLanguageResult ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {hasPageResult ? (
            <button
              type="button"
              onClick={() => onNavigate('page')}
              className="flex items-center justify-between gap-2 rounded-lg border border-line bg-elevated px-3 py-2.5 text-left text-sm font-semibold text-ink transition-colors hover:bg-surface"
            >
              <span className="flex items-center gap-2">
                <FileSearch size={16} aria-hidden="true" className="text-accent" />
                Page analysis ready
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : null}
          {hasLanguageResult ? (
            <button
              type="button"
              onClick={() => onNavigate('language')}
              className="flex items-center justify-between gap-2 rounded-lg border border-line bg-elevated px-3 py-2.5 text-left text-sm font-semibold text-ink transition-colors hover:bg-surface"
            >
              <span className="flex items-center gap-2">
                <Sparkles size={16} aria-hidden="true" className="text-accent" />
                Language analysis ready
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      <section className="space-y-3" aria-label="How LEXION works">
        <SectionHeading as="h3" eyebrow="Method" title="How LEXION works" />
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            {
              icon: ScanText,
              title: '1 · Read',
              body: 'Builds a normalised, DOM-independent document from visible text, headings, lists, tables and labels.',
            },
            {
              icon: BookOpenCheck,
              title: '2 · Reason',
              body: 'Curated English rules and reading heuristics explain each observation with evidence and limits.',
            },
            {
              icon: FlaskConical,
              title: '3 · Practise',
              body: 'The Laboratory sandbox offers ten original exercise types and a controlled automation demonstration.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-lg border border-line border-t-2 border-t-accent/70 bg-bg-tint/55 px-3 py-3"
            >
              <item.icon size={17} className="text-accent" aria-hidden="true" />
              <p className="mt-1.5 font-display text-sm font-bold text-ink">{item.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      <Card tone="surface" className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-ink">LEXION Laboratory</p>
          <p className="text-xs text-muted">
            Independent educational sandbox on localhost. Not connected to any exam or assessment
            service.
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={FlaskConical} onClick={onOpenLaboratory}>
          Open Laboratory
        </Button>
      </Card>
    </div>
  );
}
