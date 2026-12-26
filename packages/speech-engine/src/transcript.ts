/**
 * Transcript matching (M06).
 *
 * Compares normalised word sequences from a reference transcript and a
 * transcript supplied by manual typing or browser speech recognition. It
 * measures word overlap only. It must never be presented as phoneme-level
 * pronunciation assessment, accent evaluation or acoustic validation.
 */

export interface TranscriptMatchResult {
  referenceWordCount: number;
  transcriptWordCount: number;
  matchedWords: number;
  tokenAccuracy: number;
  exactWordSequence: boolean;
  method: 'token-lcs-v1';
  limitations: string[];
}

const LIMITATIONS = [
  'Word-sequence comparison only; not an acoustic or phoneme-level pronunciation assessment.',
  'Speech-recognition text may contain errors from the browser or its online service.',
  'Manual transcripts and punctuation/capitalisation differences do not measure speaking ability.',
];

export function normalizeTranscript(value: string): string[] {
  return value
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .toLowerCase()
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function longestCommonSubsequenceLength(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const previous = new Array<number>(b.length + 1).fill(0);
  const current = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1]
          ? (previous[j - 1] ?? 0) + 1
          : Math.max(previous[j] ?? 0, current[j - 1] ?? 0);
    }
    for (let j = 0; j <= b.length; j += 1) previous[j] = current[j] ?? 0;
  }
  return previous[b.length] ?? 0;
}

export function matchTranscript(reference: string, transcript: string): TranscriptMatchResult {
  const ref = normalizeTranscript(reference);
  const got = normalizeTranscript(transcript);
  const matchedWords = longestCommonSubsequenceLength(ref, got);
  const tokenAccuracy = ref.length === 0 ? 0 : Math.min(1, matchedWords / ref.length);
  const exactWordSequence =
    ref.length > 0 && ref.length === got.length && matchedWords === ref.length;
  return {
    referenceWordCount: ref.length,
    transcriptWordCount: got.length,
    matchedWords,
    tokenAccuracy: Math.round(tokenAccuracy * 1000) / 1000,
    exactWordSequence,
    method: 'token-lcs-v1',
    limitations: [...LIMITATIONS],
  };
}
