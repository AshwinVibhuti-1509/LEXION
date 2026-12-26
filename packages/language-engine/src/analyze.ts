import {
  LANGUAGE_SCHEMA_VERSION,
  LIMITS,
  LanguageReportSchema,
  type LanguageReport,
  type LanguageSummary,
} from '@lexion/contracts';
import { detectEnglishLanguage } from './detection';
import { runGrammarRules } from './grammar-rules';
import { buildReadingReport } from './reading';
import { DEFAULT_MAX_ANALYSIS_CHARS, normalizeAnalysisInput, parseText, safeSlice } from './text';

export interface AnalyzeTextOptions {
  /** Maximum characters analysed; clamped to [1000, LIMITS.maxLanguageInput]. */
  maxChars?: number;
  /** Maximum findings returned; clamped to [1, LIMITS.maxFindings]. */
  maxFindings?: number;
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function truncateAtBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = safeSlice(text, maxChars);
  const lastBreak = Math.max(
    slice.lastIndexOf('\n\n'),
    slice.lastIndexOf(' '),
    slice.lastIndexOf('\n'),
  );
  if (lastBreak > maxChars * 0.75) return slice.slice(0, lastBreak).trimEnd();
  return slice.trimEnd();
}

/**
 * Deterministic, dependency-free English language analysis.
 * Runs identically in the extension, the laboratory and Node.js tests.
 */
export function analyzeText(input: string, options: AnalyzeTextOptions = {}): LanguageReport {
  const maxChars = clampInteger(
    options.maxChars ?? DEFAULT_MAX_ANALYSIS_CHARS,
    1_000,
    LIMITS.maxLanguageInput,
  );
  const maxFindings = clampInteger(
    options.maxFindings ?? LIMITS.maxFindings,
    1,
    LIMITS.maxFindings,
  );
  const normalized = normalizeAnalysisInput(typeof input === 'string' ? input : '');
  let truncated = false;
  let text = normalized;
  if (text.length > maxChars) {
    text = truncateAtBoundary(text, maxChars);
    truncated = true;
  }

  if (!text) {
    return LanguageReportSchema.parse({
      schemaVersion: LANGUAGE_SCHEMA_VERSION,
      language: {
        code: 'unknown',
        confidence: 'high',
        rationale: 'No analyzable text was provided.',
      },
      summary: {
        findingCount: 0,
        sentences: 0,
        words: 0,
        characters: 0,
        paragraphs: 0,
        truncated: false,
        findingsByCategory: {},
      },
      findings: [],
      reading: null,
      limitations: ['No analyzable text was provided.'],
    });
  }

  const parsed = parseText(text);
  const detection = detectEnglishLanguage(parsed.tokens);

  if (detection.code === 'unknown') {
    const summary: LanguageSummary = {
      findingCount: 0,
      sentences: parsed.sentences.length,
      words: parsed.tokens.length,
      characters: text.length,
      paragraphs: parsed.paragraphs.length,
      truncated,
      findingsByCategory: {},
    };
    const limitations = [
      'English-only analysis: grammar and reading checks were not run because the text could not be identified as English with sufficient evidence.',
      detection.rationale,
      'Confidence labels are qualitative, not calibrated probabilities.',
    ];
    if (truncated) {
      limitations.unshift(
        `Input exceeded the ${maxChars.toLocaleString('en-US')}-character analysis limit; later text was omitted.`,
      );
    }
    return LanguageReportSchema.parse({
      schemaVersion: LANGUAGE_SCHEMA_VERSION,
      language: detection,
      summary,
      findings: [],
      reading: null,
      limitations: limitations.slice(0, 12),
    });
  }

  const grammar = runGrammarRules(parsed, maxFindings);
  const reading = buildReadingReport(parsed);
  const findingsByCategory: Record<string, number> = {};
  for (const finding of grammar.findings) {
    findingsByCategory[finding.category] = (findingsByCategory[finding.category] ?? 0) + 1;
  }
  const limitations: string[] = [
    'Deterministic heuristic engine: findings are candidates for review, not a complete grammar or style check.',
    'Standard written English is assumed; dialect, quoted speech, poetry and code are not distinguished.',
    'Confidence labels (high/medium/low) describe rule strength and are not calibrated probabilities.',
  ];
  if (truncated) {
    limitations.unshift(
      `Input exceeded the ${maxChars.toLocaleString('en-US')}-character analysis limit; later text was omitted.`,
    );
  }
  if (grammar.omitted > 0) {
    limitations.push(
      `Only the first ${maxFindings} findings are shown; ${grammar.omitted} additional candidate(s) were omitted by the reporting limit.`,
    );
  }
  if (detection.confidence === 'low') {
    limitations.push(`Language identification was low-confidence: ${detection.rationale}`);
  }

  const report: LanguageReport = {
    schemaVersion: LANGUAGE_SCHEMA_VERSION,
    language: detection,
    summary: {
      findingCount: grammar.findings.length,
      sentences: parsed.sentences.length,
      words: parsed.tokens.length,
      characters: text.length,
      paragraphs: parsed.paragraphs.length,
      truncated,
      findingsByCategory,
    },
    findings: grammar.findings,
    reading,
    limitations: limitations.slice(0, 12),
  };
  return LanguageReportSchema.parse(report);
}

export { DEFAULT_MAX_ANALYSIS_CHARS };
