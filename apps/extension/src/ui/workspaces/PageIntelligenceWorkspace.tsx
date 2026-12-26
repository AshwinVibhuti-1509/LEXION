import { FileSearch, ScanText, TextSelect, X } from 'lucide-react';
import type { PageAnalysisData } from '@lexion/contracts';
import { Alert, Button, Card, EmptyState, SectionHeading } from '@lexion/design-system';
import { DocumentView, LanguageReportView } from '../report';

export interface PageIntelligenceWorkspaceProps {
  result: PageAnalysisData | null;
  busy: 'page' | 'selection' | 'text' | null;
  error: { message: string; code: string } | null;
  onAnalyzePage: (scope: 'page' | 'selection') => void;
  onCancelPage?: () => void;
}

export function PageIntelligenceWorkspace({
  result,
  busy,
  error,
  onAnalyzePage,
  onCancelPage,
}: PageIntelligenceWorkspaceProps) {
  const working = busy !== null;
  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="02 · Reading"
        title="Page Intelligence"
        description="A normalised, DOM-independent model of what is visible on the page — extracted on demand under activeTab."
        actions={
          <>
            <Button
              size="sm"
              icon={FileSearch}
              loading={busy === 'page'}
              disabled={working}
              onClick={() => onAnalyzePage('page')}
            >
              Analyse page
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={TextSelect}
              loading={busy === 'selection'}
              disabled={working}
              onClick={() => onAnalyzePage('selection')}
            >
              Analyse selection
            </Button>
            {onCancelPage && (busy === 'page' || busy === 'selection') ? (
              <Button
                size="sm"
                variant="outline"
                icon={X}
                data-testid="cancel-page"
                onClick={onCancelPage}
              >
                Cancel
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <Alert tone="danger" title="Page analysis failed">
          {error.message} <span className="text-xs">({error.code})</span>
        </Alert>
      ) : null}

      {!result ? (
        <EmptyState
          icon={ScanText}
          title="No page analysis yet"
          description="Choose “Analyse page” to read the visible document, or highlight text on the page and choose “Analyse selection”. Nothing is extracted until you ask."
        />
      ) : (
        <>
          <Card>
            <DocumentView document={result.document} />
          </Card>
          <Card className="space-y-4">
            <SectionHeading
              as="h3"
              eyebrow="Snapshot"
              title="Language snapshot"
              description="The normalised main-content text was passed through the same on-device language engine as the Language Analysis workspace."
            />
            {result.language ? (
              <LanguageReportView report={result.language} />
            ) : (
              <Alert tone="info" title="No language report">
                The extracted text was empty or could not be analysed.
              </Alert>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
