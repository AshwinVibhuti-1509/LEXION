import type {
  Readability,
  ReadingEvidence,
  ReadingKeyword,
  ReadingParagraph,
  ReadingReport,
  ReadingSentence,
} from '@lexion/contracts';
import { STOPWORDS } from './data/wordlists';
import { safeSlice, type ParsedText, type SentenceSpan, type Token } from './text';

const GENERIC_CONTENT_WORDS = new Set([
  'also',
  'would',
  'could',
  'should',
  'said',
  'says',
  'make',
  'made',
  'take',
  'took',
  'come',
  'came',
  'know',
  'think',
  'want',
  'like',
  'just',
  'even',
  'much',
  'many',
  'some',
  'thing',
  'things',
  'people',
  'one',
  'two',
  'first',
  'second',
  'third',
  'use',
  'used',
  'using',
  'way',
  'ways',
  'example',
  'examples',
  'however',
  'therefore',
  'thus',
  'may',
  'might',
  'must',
  'every',
  'each',
  'another',
  'such',
  'being',
  'been',
  'having',
  'does',
  'did',
  'doing',
  'will',
  'shall',
  'can',
  'get',
  'got',
  'see',
  'seen',
  'saw',
  'let',
  'put',
  'say',
  'tell',
  'told',
  'give',
  'gave',
]);

const STRONG_CUES = [
  'in conclusion',
  'in summary',
  'to sum up',
  'overall',
  'therefore',
  'thus',
  'the main',
  'main idea',
  'most important',
  'key point',
  'in short',
  'ultimately',
  'as a result',
  'shows that',
  'suggests that',
  'demonstrates that',
  'the central',
  'the purpose',
];
const MODERATE_CUES = [
  'first',
  'second',
  'finally',
  'for example',
  'for instance',
  'however',
  'in contrast',
  'moreover',
  'furthermore',
  'because',
  'since',
  'also',
  'another',
  'in addition',
];

export function lightStem(word: string): string {
  const w = word.toLowerCase();
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(?:s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function isContentToken(token: Token): boolean {
  if (!/^[a-z][a-z'-]*$/.test(token.lower)) return false;
  if (token.lower.length < 3) return false;
  if (STOPWORDS.has(token.lower) || GENERIC_CONTENT_WORDS.has(token.lower)) return false;
  return true;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function countSyllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

function extractKeywords(tokens: Token[]): ReadingKeyword[] {
  const counts = new Map<string, { frequency: number; surface: string }>();
  for (const token of tokens) {
    if (!isContentToken(token)) continue;
    const term = lightStem(token.lower);
    const existing = counts.get(term);
    if (existing) existing.frequency += 1;
    else counts.set(term, { frequency: 1, surface: token.lower });
  }
  if (counts.size === 0) return [];
  const weighted = Array.from(counts.entries()).map(([term, info]) => ({
    term,
    frequency: info.frequency,
    weight: info.frequency * (1 + Math.min(term.length, 12) / 24),
  }));
  const maxWeight = Math.max(...weighted.map((item) => item.weight));
  return weighted
    .map((item) => ({
      term: item.term,
      frequency: item.frequency,
      score: Math.max(0.05, round(item.weight / maxWeight, 3)),
    }))
    .sort((a, b) => b.score - a.score || b.frequency - a.frequency || a.term.localeCompare(b.term))
    .slice(0, 12);
}

function cueScoreFor(sentenceLower: string): { score: number; cue: string | null } {
  for (const cue of STRONG_CUES) {
    if (sentenceLower.includes(cue)) return { score: 1, cue };
  }
  for (const cue of MODERATE_CUES) {
    const pattern = new RegExp(`\\b${cue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pattern.test(sentenceLower)) return { score: 0.55, cue };
  }
  return { score: 0, cue: null };
}

interface ScoredSentence {
  sentence: SentenceSpan;
  score: number;
  importance: 'high' | 'medium' | 'low';
  reasons: string[];
  matchedKeywords: string[];
}

function scoreSentences(
  sentences: SentenceSpan[],
  keywords: ReadingKeyword[],
  firstIndexByParagraph: Map<number, number>,
): ScoredSentence[] {
  const keywordScores = new Map(keywords.map((keyword) => [keyword.term, keyword.score]));
  const denomTerms = keywords.slice(0, 4).map((keyword) => keyword.term);
  const denom = Math.max(
    1,
    denomTerms.reduce((sum, term) => sum + (keywordScores.get(term) ?? 0), 0),
  );
  return sentences.map((sentence) => {
    const reasons: string[] = [];
    let positionScore = 0.08;
    if (sentence.index === 0) {
      positionScore = 1;
      reasons.push('Opens the text.');
    } else if (firstIndexByParagraph.get(sentence.paragraphIndex) === sentence.index) {
      positionScore = 0.6;
      reasons.push('Opens a paragraph.');
    }
    const seen = new Set<string>();
    const matched: string[] = [];
    for (const token of sentence.tokens) {
      const term = lightStem(token.lower);
      if (keywordScores.has(term) && !seen.has(term)) {
        seen.add(term);
        matched.push(term);
      }
    }
    const matchedScore = matched.reduce((sum, term) => sum + (keywordScores.get(term) ?? 0), 0);
    const keywordCoverage = Math.min(1, matchedScore / denom);
    if (matched.length > 0) {
      reasons.push(`Contains high-ranked keywords: ${matched.slice(0, 3).join(', ')}.`);
    }
    const { score: cueScore, cue } = cueScoreFor(sentence.text.toLowerCase());
    if (cue) reasons.push(`Includes the cue phrase “${cue}”.`);
    const wordCount = sentence.tokens.length;
    let lengthScore = 0.2;
    if (wordCount >= 12 && wordCount <= 28) lengthScore = 1;
    else if (wordCount >= 6 && wordCount <= 40) lengthScore = 0.6;
    reasons.push(
      lengthScore === 1
        ? 'Moderate sentence length.'
        : lengthScore === 0.6
          ? 'Acceptable sentence length.'
          : wordCount < 6
            ? 'Very short sentence.'
            : 'Very long sentence.',
    );
    const score = Math.max(
      0,
      Math.min(
        1,
        0.25 * positionScore + 0.45 * keywordCoverage + 0.2 * cueScore + 0.1 * lengthScore,
      ),
    );
    const rounded = round(score, 3);
    const importance = rounded >= 0.62 ? 'high' : rounded >= 0.42 ? 'medium' : 'low';
    if (reasons.length === 0) reasons.push('No strong structural or keyword signal.');
    return {
      sentence,
      score: rounded,
      importance,
      reasons: reasons.slice(0, 5),
      matchedKeywords: matched,
    };
  });
}

function computeReadability(sentences: SentenceSpan[]): Readability {
  const words: string[] = [];
  for (const sentence of sentences) {
    for (const token of sentence.tokens) {
      const cleaned = token.lower.replace(/[^a-z]/g, '');
      if (cleaned) words.push(cleaned);
    }
  }
  const limitations = [
    'Syllable counts use a spelling heuristic and may be off for proper nouns, loanwords and irregular words.',
    'Flesch and Flesch–Kincaid formulas were designed for English prose; scores are approximate and less stable on very short texts or lists.',
  ];
  if (words.length === 0 || sentences.length === 0) {
    return {
      fleschReadingEase: null,
      fleschKincaidGrade: null,
      avgWordsPerSentence: null,
      avgSyllablesPerWord: null,
      interpretation: 'Not enough English prose to estimate readability.',
      limitations,
    };
  }
  const syllables = words.reduce((sum, word) => sum + countSyllables(word), 0);
  const avgWordsPerSentence = words.length / sentences.length;
  const avgSyllablesPerWord = syllables / words.length;
  const rawFlesch = 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
  const rawGrade = 0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59;
  const flesch = round(Math.max(0, Math.min(100, rawFlesch)), 1);
  const grade = round(Math.max(0, rawGrade), 1);
  const interpretation =
    flesch >= 80
      ? 'Very easy to read (approximate).'
      : flesch >= 70
        ? 'Easy to read (approximate).'
        : flesch >= 60
          ? 'Plain English (approximate).'
          : flesch >= 50
            ? 'Fairly difficult (approximate).'
            : flesch >= 30
              ? 'Difficult (approximate).'
              : 'Very difficult (approximate).';
  return {
    fleschReadingEase: flesch,
    fleschKincaidGrade: grade,
    avgWordsPerSentence: round(avgWordsPerSentence, 2),
    avgSyllablesPerWord: round(avgSyllablesPerWord, 2),
    interpretation,
    limitations,
  };
}

/** Builds the reading-assistance portion of a language report from parsed text. */
export function buildReadingReport(parsed: ParsedText): ReadingReport | null {
  const sentences = parsed.sentences;
  if (sentences.length === 0) return null;

  const paragraphs: ReadingParagraph[] = parsed.paragraphs.map((paragraph) => ({
    index: paragraph.index,
    text: safeSlice(paragraph.text, 1500),
    sentenceCount: paragraph.sentences.length,
    wordCount: paragraph.sentences.reduce((sum, sentence) => sum + sentence.tokens.length, 0),
    characterCount: paragraph.text.length,
  }));

  const firstIndexByParagraph = new Map<number, number>();
  for (const sentence of sentences) {
    if (!firstIndexByParagraph.has(sentence.paragraphIndex)) {
      firstIndexByParagraph.set(sentence.paragraphIndex, sentence.index);
    }
  }

  const keywords = extractKeywords(parsed.tokens);
  const scored = scoreSentences(sentences, keywords, firstIndexByParagraph);
  const sentencesOut: ReadingSentence[] = scored.map((item) => ({
    index: item.sentence.index,
    paragraphIndex: item.sentence.paragraphIndex,
    text: safeSlice(item.sentence.text.trim(), 1200),
    importance: item.importance,
    importanceScore: item.score,
    reasons: item.reasons,
  }));

  const n = sentences.length;
  let summary: string;
  let summaryIndices: number[];
  let summaryMethod: string;
  if (n <= 2) {
    summaryIndices = sentences.map((sentence) => sentence.index);
    summary = safeSlice(sentences.map((sentence) => sentence.text.trim()).join(' '), 6000);
    summaryMethod =
      'Short text: every sentence is included because there are two or fewer sentences.';
  } else {
    const targetCount = Math.min(4, Math.max(1, Math.round(n * 0.25)));
    const ranked = [...scored].sort(
      (a, b) => b.score - a.score || a.sentence.index - b.sentence.index,
    );
    const chosen = ranked.slice(0, targetCount).sort((a, b) => a.sentence.index - b.sentence.index);
    summaryIndices = chosen.map((item) => item.sentence.index);
    const pieces: string[] = [];
    let used = 0;
    for (const item of chosen) {
      const piece = item.sentence.text.trim();
      const separator = pieces.length === 0 ? 0 : 1;
      if (used + separator + piece.length > 6000) {
        const room = 6000 - used - separator;
        if (room > 20) pieces.push(safeSlice(piece, room).trimEnd());
        break;
      }
      pieces.push(piece);
      used += separator + piece.length;
    }
    summary = pieces.join(' ');
    summaryMethod = `Extractive heuristic summary: the top ${chosen.length} of ${n} sentences by positional, keyword-overlap and cue-phrase signals, kept in original order.`;
  }

  const topSentence = scored.reduce((best, item) => {
    if (!best) return item;
    if (item.score > best.score) return item;
    return best;
  }, scored[0]!);
  const supporting = [...scored]
    .filter((item) => item.sentence.index !== topSentence.sentence.index)
    .sort((a, b) => b.score - a.score || a.sentence.index - b.sentence.index)
    .slice(0, 2)
    .map((item) => item.sentence.index)
    .sort((a, b) => a - b);
  const mainIdea = {
    statement: safeSlice(topSentence.sentence.text.trim(), 1200),
    supportingSentenceIndices: supporting,
  };

  const evidenceMap = new Map<number, string[]>();
  const addEvidenceLabel = (index: number, label: string) => {
    const labels = evidenceMap.get(index) ?? [];
    if (!labels.includes(label)) labels.push(label);
    evidenceMap.set(index, labels);
  };
  addEvidenceLabel(topSentence.sentence.index, 'Likely main idea');
  for (const index of summaryIndices) addEvidenceLabel(index, 'Extractive summary');
  if (keywords[0]) {
    const topKeyword = keywords[0].term;
    const keywordSentence = sentences.find((sentence) =>
      sentence.tokens.some((token) => lightStem(token.lower) === topKeyword),
    );
    if (keywordSentence) addEvidenceLabel(keywordSentence.index, `Top keyword: ${topKeyword}`);
  }
  const evidence: ReadingEvidence[] = Array.from(evidenceMap.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(0, 12)
    .flatMap(([index, labels]) => {
      const sentence = sentences.find((item) => item.index === index);
      if (!sentence) return [];
      const quote = safeSlice(sentence.text.trim(), 500);
      if (!quote) return [];
      return [
        {
          label: labels.join(' · ').slice(0, 80),
          quote,
          start: sentence.start,
          end: sentence.start + quote.length,
        },
      ];
    });

  return {
    paragraphs,
    keywords,
    sentences: sentencesOut,
    summary,
    summarySentenceIndices: summaryIndices,
    summaryMethod,
    readability: computeReadability(sentences),
    mainIdea,
    evidence,
  };
}
