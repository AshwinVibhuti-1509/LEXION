import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  GraduationCap,
  MonitorPlay,
  ShieldCheck,
} from 'lucide-react';
import { DEFAULT_LABORATORY_URL } from '@lexion/contracts';
import { Badge, Button, Card, SectionHeading, StatusPill } from '@lexion/design-system';

export function LaboratoryWorkspace({ onOpenLaboratory }: { onOpenLaboratory: () => void }) {
  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="06 · Sandbox"
        title="Laboratory"
        description="An independent, local educational sandbox with ten original exercise types and a controlled automation demonstration."
        actions={
          <Button icon={ExternalLink} onClick={onOpenLaboratory}>
            Open Laboratory
          </Button>
        }
      />

      <Card tone="accent" className="space-y-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
          <FlaskConical size={13} aria-hidden="true" /> Local sandbox endpoint
        </p>
        <p className="break-all font-mono text-sm">{DEFAULT_LABORATORY_URL}</p>
        <p className="text-xs leading-relaxed">
          Start the built Laboratory with{' '}
          <code className="rounded bg-elevated/60 px-1">npm run preview:laboratory</code> (or{' '}
          <code className="rounded bg-elevated/60 px-1">npm run dev:laboratory</code> on port 5173).
          LEXION never connects to the Laboratory automatically; you open it yourself.
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-accent-soft-ink">
              <GraduationCap size={18} aria-hidden="true" />
            </span>
            <h3 className="min-w-0 break-words font-display text-base font-bold text-ink">
              Learner mode
            </h3>
          </div>
          <p className="text-sm leading-relaxed text-ink-soft">
            Work through any of the 24 original exercises across 10 types. Submit an answer to see
            deterministic grading, the expected answer, and the separate reasoning panel. Ground
            truth is never shown before you submit, and reasoning is never used to grade.
          </p>
          <ul className="space-y-1 text-xs text-muted">
            <li>· Hints reveal one at a time, on request.</li>
            <li>· Progress, attempts and best scores stay in your browser.</li>
            <li>· Reset clears progress and restores the default view.</li>
          </ul>
        </Card>

        <Card className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-accent-soft-ink">
              <MonitorPlay size={18} aria-hidden="true" />
            </span>
            <h3 className="min-w-0 break-words font-display text-base font-bold text-ink">
              Demonstration mode
            </h3>
          </div>
          <p className="text-sm leading-relaxed text-ink-soft">
            Watch the LEXION automation engine drive the sandbox through a visible, step-by-step
            plan. This is a test of the automation engine against LEXION’s own fixtures — not
            language reasoning and not an assessment product.
          </p>
          <ul className="space-y-1 text-xs text-muted">
            <li>· Plans are validated against a strict schema before anything runs.</li>
            <li>· Every action has a timeout, a bounded retry count and a visible history.</li>
            <li>
              · Duplicate submissions are refused; leaving the exercise interrupts the run safely.
            </li>
          </ul>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-display text-sm font-bold text-ink">
            <ShieldCheck size={16} aria-hidden="true" className="text-accent" /> Automation safety
            boundary
          </p>
          <StatusPill status="ok">Fail-closed allowlist</StatusPill>
        </div>
        <ul className="space-y-2 text-sm text-ink-soft">
          {[
            'Only the LEXION Laboratory origins on localhost / 127.0.0.1 (ports 4173 and 5173) are allowlisted. Any other origin is refused before the first action.',
            'The engine talks to the Laboratory through its structured data-lexion-* DOM contract, not through screenshots, coordinates or page scripts.',
            'No third-party assessment, proctoring, exam or quiz platform adapters exist or will be added.',
            'The engine runs inside the Laboratory tab after you press Start. It has no background access to other tabs.',
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="neutral">localhost:4173</Badge>
          <Badge tone="neutral">127.0.0.1:4173</Badge>
          <Badge tone="neutral">localhost:5173</Badge>
          <Badge tone="neutral">127.0.0.1:5173</Badge>
        </div>
      </Card>
    </div>
  );
}
