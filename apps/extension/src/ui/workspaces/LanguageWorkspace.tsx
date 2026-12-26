import { useState } from 'react';
import { Eraser, Sparkles } from 'lucide-react';
import { LIMITS, type LanguageAnalysisData } from '@lexion/contracts';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  SectionHeading,
  helperClass,
  labelClass,
  textareaClass,
} from '@lexion/design-system';
import { LanguageReportView } from '../report';

const SAMPLE_TEXT = [
  'The workshop was attended by fourteen students who each recieved a workbook. Their is a short review exercise at the end of every chapter, and the exercises is designed to be completed in pairs.',
  '',
  'Each of the participants have a different reason for joining the course. The tutor explained that the final project had to be submitted before Friday, and she suggested that students should of started earlier. The session was very interesting and the group was very happy with the very useful materials that they recieved.',
].join('\n');

export interface LanguageWorkspaceProps {
  result: LanguageAnalysisData | null;
  busy: boolean;
  error: { message: string; code: string } | null;
  onAnalyze: (text: string) => Promise<string | null>;
  onClear: () => void;
}

export function LanguageWorkspace({
  result,
  busy,
  error,
  onAnalyze,
  onClear,
}: LanguageWorkspaceProps) {
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const overLimit = text.length > LIMITS.maxLanguageInput;

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setLocalError('Paste or type some text to analyse.');
      return;
    }
    if (overLimit) {
      setLocalError(
        `Text is longer than the ${LIMITS.maxLanguageInput.toLocaleString()} character ceiling.`,
      );
      return;
    }
    setLocalError(null);
    const failure = await onAnalyze(trimmed);
    if (failure) setLocalError(failure);
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="03 · Language"
        title="Language Analysis"
        description="Curated English grammar, punctuation, word-choice and reading heuristics. Deterministic local rules; no network calls."
      />

      <Card className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="lx-language-input" className={labelClass}>
            Text to analyse
          </label>
          <textarea
            id="lx-language-input"
            className={textareaClass}
            rows={7}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste a paragraph or short document here…"
            spellCheck={false}
            aria-describedby="lx-language-help"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="lx-language-help" className={helperClass}>
              {text.length.toLocaleString()} characters · analysed on this device · only a compact
              summary is kept in history, never the text itself.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={Sparkles}
                onClick={() => {
                  setText(SAMPLE_TEXT);
                  setLocalError(null);
                }}
                disabled={busy}
              >
                Use sample text
              </Button>
              <Button icon={Sparkles} loading={busy} onClick={() => void submit()}>
                Analyse text
              </Button>
            </div>
          </div>
        </div>
        {localError ? (
          <Alert tone="danger" title="Could not analyse this text">
            {localError}
          </Alert>
        ) : null}
        {error ? (
          <Alert tone="danger" title="Analysis failed">
            {error.message} <span className="text-xs">({error.code})</span>
          </Alert>
        ) : null}
      </Card>

      {result ? (
        <div className="space-y-3">
          <SectionHeading
            as="h3"
            eyebrow="Report"
            title="Analysis report"
            description="Findings show the fragment, observation, suggestion, explanation, rule, evidence, qualitative confidence and limitations."
            actions={
              <Button variant="ghost" size="sm" icon={Eraser} onClick={onClear}>
                Clear report
              </Button>
            }
          />
          <LanguageReportView report={result.language} />
        </div>
      ) : (
        <EmptyState
          icon={Sparkles}
          title="No language report yet"
          description="Paste some text or use the sample, then choose “Analyse text”. LEXION reports only what its curated rules can explain."
        />
      )}
    </div>
  );
}
