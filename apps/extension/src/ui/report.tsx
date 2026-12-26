import type { ReactNode } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CircleAlert,
  Info,
  Quote,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  Confidence,
  DocumentBlock,
  Finding,
  FindingCategory,
  LanguageReport,
  PageDocument,
  ReadingReport,
} from '@lexion/contracts';
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  ProgressBar,
  SectionHeading,
  StatGrid,
  StatTile,
  StatusPill,
  type BadgeTone,
  type StatusKind,
} from '@lexion/design-system';

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  grammar: 'Grammar',
  punctuation: 'Punctuation',
  capitalization: 'Capitalization',
  spelling: 'Spelling',
  'word-choice': 'Word choice',
  structure: 'Structure',
};

const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
};

const SEVERITY_STATUS: Record<Finding['severity'], { status: StatusKind; label: string }> = {
  warning: { status: 'warning', label: 'Review' },
  suggestion: { status: 'info', label: 'Suggestion' },
  info: { status: 'neutral', label: 'Note' },
};

export function FindingCard({ finding, index }: { finding: Finding; index: number }) {
  const severity = SEVERITY_STATUS[finding.severity];
  return (
    <Card className="space-y-3" data-testid="finding-card" data-rule-id={finding.ruleId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Finding {index + 1} · {CATEGORY_LABELS[finding.category]}
          </p>
          <h3 className="font-display text-base font-bold leading-snug text-ink">
            {finding.title}
          </h3>
        </div>
        <StatusPill status={severity.status}>{severity.label}</StatusPill>
      </div>

      <blockquote className="flex gap-2 rounded-lg border border-line bg-bg-tint/80 px-3 py-2 text-sm">
        <Quote size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="break-words text-ink">“{finding.fragment.text}”</p>
          <p className="text-[11px] text-muted">
            Characters {finding.fragment.start}–{finding.fragment.end}
            {finding.fragment.sentenceIndex !== undefined
              ? ` · sentence ${finding.fragment.sentenceIndex + 1}`
              : ''}
          </p>
        </div>
      </blockquote>

      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Observation
          </dt>
          <dd className="leading-relaxed text-ink">{finding.observation}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Suggestion
          </dt>
          <dd className="leading-relaxed text-ink">
            {finding.suggestion ?? 'No automatic rewrite is offered for this observation.'}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">Why</dt>
          <dd className="leading-relaxed text-ink-soft">{finding.explanation}</dd>
        </div>
      </dl>

      <div className="grid gap-2 rounded-lg bg-surface/70 p-3 text-xs text-ink-soft sm:grid-cols-2">
        <p>
          <span className="font-semibold text-ink">Rule:</span> {finding.rule}{' '}
          <code className="rounded bg-bg px-1 py-0.5 text-[11px]">{finding.ruleId}</code>
        </p>
        <p>
          <span className="font-semibold text-ink">Evidence:</span> {finding.evidence}
        </p>
        <p className="sm:col-span-2">
          <span className="font-semibold text-ink">Confidence:</span>{' '}
          {CONFIDENCE_LABELS[finding.confidence]} (qualitative)
        </p>
        {finding.limitations.length > 0 ? (
          <div className="sm:col-span-2">
            <p className="font-semibold text-ink">Limitations</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {finding.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function ReadabilityBar({ report }: { report: ReadingReport }) {
  const ease = report.readability.fleschReadingEase;
  if (ease === null) {
    return <p className="text-sm text-muted">{report.readability.interpretation}</p>;
  }
  const clamped = Math.max(0, Math.min(100, ease));
  const tone = clamped >= 60 ? 'success' : clamped >= 30 ? 'accent' : 'warning';
  return (
    <div className="space-y-2">
      <ProgressBar
        value={clamped}
        label="Flesch reading ease heuristic (0–100)"
        tone={tone}
        size="md"
      />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Badge tone="neutral">Reading ease {ease.toFixed(1)} / 100</Badge>
        {report.readability.fleschKincaidGrade !== null ? (
          <Badge tone="neutral">
            Grade level ≈ {report.readability.fleschKincaidGrade.toFixed(1)}
          </Badge>
        ) : null}
        {report.readability.avgWordsPerSentence !== null ? (
          <Badge tone="neutral">
            ≈ {report.readability.avgWordsPerSentence.toFixed(1)} words / sentence
          </Badge>
        ) : null}
      </div>
      <p className="text-sm text-ink-soft">{report.readability.interpretation}</p>
    </div>
  );
}

export function ReadingReportView({ report }: { report: ReadingReport }) {
  return (
    <div className="space-y-4">
      <SectionHeading
        as="h3"
        title="Reading intelligence"
        description="Extractive, heuristic and fully on-device. Importance scores are heuristic features, not probabilities."
      />

      {report.mainIdea ? (
        <Card tone="accent" className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide">
            Main idea (extractive)
          </p>
          <p className="text-sm leading-relaxed">{report.mainIdea.statement}</p>
        </Card>
      ) : null}

      <Card className="space-y-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
          <Sparkles size={13} aria-hidden="true" /> Extractive summary
        </p>
        <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
          {report.summary || 'Not enough connected prose was found to build a summary.'}
        </p>
        <p className="text-[11px] text-muted">{report.summaryMethod}</p>
      </Card>

      <Card className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
          Readability heuristics
        </p>
        <ReadabilityBar report={report} />
        <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
          {report.readability.limitations.map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Keywords</p>
        {report.keywords.length === 0 ? (
          <p className="text-sm text-muted">No repeated content words were detected.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {report.keywords.map((keyword) => (
              <li key={keyword.term}>
                <Badge tone="peach">
                  {keyword.term} · {keyword.frequency}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {report.evidence.length > 0 ? (
        <Card className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Evidence used for the summary
          </p>
          <ul className="space-y-2">
            {report.evidence.slice(0, 6).map((item) => (
              <li
                key={`${item.label}-${item.start}`}
                className="rounded-lg border border-line bg-bg-tint/70 px-3 py-2"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {item.label}
                </p>
                <p className="text-sm leading-relaxed text-ink">“{item.quote}”</p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

export function LanguageReportView({ report }: { report: LanguageReport }) {
  const english = report.language.code === 'en';
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {english ? (
          <StatusPill status="ok">
            English · {CONFIDENCE_LABELS[report.language.confidence]}
          </StatusPill>
        ) : (
          <StatusPill status="warning">Language not recognised as English</StatusPill>
        )}
        <Badge tone="neutral">Schema v{report.schemaVersion}</Badge>
        {report.summary.truncated ? (
          <StatusPill status="warning">Input truncated</StatusPill>
        ) : null}
      </div>
      <p className="text-xs leading-relaxed text-muted">{report.language.rationale}</p>

      {!english ? (
        <Alert tone="warning" title="Grammar and reading checks were skipped">
          LEXION’s curated rules are written for English. Rather than guess, it reports no grammar
          findings and no reading report for text it cannot recognise as English.
        </Alert>
      ) : null}

      {report.summary.truncated ? (
        <Alert tone="warning" title="Only the beginning of the text was analysed">
          The input exceeded the processing ceiling. Increase the limit in Settings if you need to
          analyse more of a long document.
        </Alert>
      ) : null}

      <StatGrid>
        <StatTile label="Words" value={report.summary.words} />
        <StatTile label="Sentences" value={report.summary.sentences} />
        <StatTile label="Paragraphs" value={report.summary.paragraphs} />
        <StatTile label="Findings" value={report.summary.findingCount} />
      </StatGrid>

      <section className="space-y-3" aria-label="Language findings">
        <SectionHeading
          as="h3"
          title={`Findings (${report.findings.length})`}
          description="Curated, high-precision rules. Every finding shows its fragment, reasoning and limits."
        />
        {report.findings.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={english ? 'No high-confidence issues found' : 'No findings reported'}
            description={
              english
                ? 'The curated rule set did not detect any issue it can explain confidently. This is not a guarantee that the text is error-free.'
                : 'Findings are skipped for text that is not recognised as English.'
            }
          />
        ) : (
          <div className="space-y-3">
            {report.findings.map((finding, index) => (
              <FindingCard key={finding.id} finding={finding} index={index} />
            ))}
          </div>
        )}
      </section>

      {report.reading ? <ReadingReportView report={report.reading} /> : null}

      <Card tone="surface" className="space-y-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
          <ShieldCheck size={13} aria-hidden="true" /> Scope and limitations
        </p>
        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-soft">
          {report.limitations.map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const BLOCK_KIND_TONES: Record<DocumentBlock['kind'], BadgeTone> = {
  heading: 'accent',
  paragraph: 'neutral',
  list: 'peach',
  table: 'peach',
  quote: 'neutral',
  form_label: 'neutral',
  selection: 'accent',
  caption: 'neutral',
};

const BLOCK_KIND_LABELS: Record<DocumentBlock['kind'], string> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  list: 'List',
  table: 'Table',
  quote: 'Quote',
  form_label: 'Form label',
  selection: 'Selection',
  caption: 'Caption',
};

export function DocumentView({ document }: { document: PageDocument }) {
  const visibleBlocks = document.blocks.slice(0, 80);
  const stats = document.stats;
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
          Normalised document
        </p>
        <h3 className="font-display text-lg font-bold leading-snug text-ink">
          {document.title || 'Untitled page'}
        </h3>
        <p className="break-all text-xs text-muted">{document.url || 'No URL recorded'}</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Badge tone="neutral">Schema v{document.schemaVersion}</Badge>
          {document.lang ? <Badge tone="neutral">lang: {document.lang}</Badge> : null}
          <Badge tone="neutral">DOM-independent</Badge>
          {stats.truncated ? <StatusPill status="warning">Truncated to limits</StatusPill> : null}
        </div>
      </div>

      <StatGrid>
        <StatTile
          label="Blocks"
          value={stats.blockCount}
          hint={`${stats.duplicateBlocksRemoved} duplicates removed`}
        />
        <StatTile label="Headings" value={stats.headingCount} />
        <StatTile label="Paragraphs" value={stats.paragraphCount} />
        <StatTile
          label="Words"
          value={stats.wordCount}
          hint={`${stats.characterCount} characters`}
        />
      </StatGrid>

      {document.selection ? (
        <Card tone="accent" className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide">Captured selection</p>
          <p className="text-sm leading-relaxed">{document.selection}</p>
          {document.selectionContext?.nearestHeading ? (
            <p className="text-xs">Nearest heading: {document.selectionContext.nearestHeading}</p>
          ) : null}
        </Card>
      ) : null}

      {document.warnings.length > 0 ? (
        <Alert tone="info" title="Extraction notes">
          <ul className="list-disc space-y-0.5 pl-4 text-xs">
            {document.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <section className="space-y-2" aria-label="Extracted blocks">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-ink">Structured content</h3>
          <p className="text-xs text-muted">
            Showing {visibleBlocks.length} of {document.blocks.length} blocks
          </p>
        </div>
        {document.blocks.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No readable content found"
            description="This page did not expose headings, paragraphs, lists, tables or labels that LEXION can read."
          />
        ) : (
          <ol className="space-y-2">
            {visibleBlocks.map((block) => (
              <li
                key={block.id}
                className={`rounded-lg border px-3 py-2 ${
                  block.inMainContent
                    ? 'border-line bg-elevated'
                    : 'border-dashed border-line bg-bg-tint/50'
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone={BLOCK_KIND_TONES[block.kind]}>
                    {BLOCK_KIND_LABELS[block.kind]}
                    {block.kind === 'heading' && block.level ? ` H${block.level}` : ''}
                  </Badge>
                  {block.formControlKind ? (
                    <Badge tone="neutral">{block.formControlKind}</Badge>
                  ) : null}
                  {!block.inMainContent ? <Badge tone="neutral">Outside main</Badge> : null}
                </div>
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-ink">
                  {block.text}
                </p>
              </li>
            ))}
          </ol>
        )}
        {document.blocks.length > visibleBlocks.length ? (
          <p className="text-xs text-muted">
            {document.blocks.length - visibleBlocks.length} further block(s) are held in the
            document model but not rendered here.
          </p>
        ) : null}
      </section>
    </div>
  );
}

export function InlineNote({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: ReactNode;
}) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'danger'
        ? CircleAlert
        : tone === 'warning'
          ? AlertTriangle
          : Info;
  const toneClass =
    tone === 'success'
      ? 'text-success'
      : tone === 'danger'
        ? 'text-danger'
        : tone === 'warning'
          ? 'text-warning'
          : 'text-muted';
  return (
    <p className={`flex items-start gap-1.5 text-xs leading-relaxed ${toneClass}`} role="status">
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
