import { LIMITS } from '@lexion/contracts';

export const DEFAULT_MAX_ANALYSIS_CHARS = 60_000;
export const MAX_ANALYSIS_SENTENCES = LIMITS.maxSentences;

const DISALLOWED_CONTROLS =
  // eslint-disable-next-line no-control-regex -- deliberately strips ASCII control characters from untrusted input
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

/** Normalises newlines and strips control/bidi characters while keeping paragraph breaks. */
export function normalizeAnalysisInput(input: string): string {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(DISALLOWED_CONTROLS, '')
    .replace(/[^\S\n]+/g, ' ')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface Token {
  /** Original surface form. */
  text: string;
  /** Lowercase form with curly apostrophes normalised to ASCII. */
  lower: string;
  /** Absolute UTF-16 offset in the analysed text. */
  start: number;
  /** Absolute UTF-16 end offset (exclusive). */
  end: number;
}

export interface ParagraphSpan {
  index: number;
  start: number;
  end: number;
  text: string;
  sentences: SentenceSpan[];
}

export interface SentenceSpan {
  index: number;
  paragraphIndex: number;
  start: number;
  end: number;
  text: string;
  tokens: Token[];
}

export interface ParsedText {
  text: string;
  paragraphs: ParagraphSpan[];
  sentences: SentenceSpan[];
  tokens: Token[];
}

const WORD_REGEX = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

export function tokenizeWithOffsets(text: string, offset = 0): Token[] {
  const tokens: Token[] = [];
  WORD_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WORD_REGEX.exec(text)) !== null) {
    const surface = match[0];
    tokens.push({
      text: surface,
      lower: surface.toLowerCase().replace(/’/g, "'"),
      start: offset + match.index,
      end: offset + match.index + surface.length,
    });
  }
  return tokens;
}

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'eg',
  'ie',
  'no',
  'fig',
  'vol',
  'approx',
  'dept',
  'est',
  'inc',
  'ltd',
  'co',
  'corp',
  'a.m',
  'p.m',
  'am',
  'pm',
  'u.s',
  'u.k',
  'ph.d',
  'mt',
]);

function isAbbreviationBefore(text: string, periodIndex: number): boolean {
  const before = text.slice(Math.max(0, periodIndex - 12), periodIndex);
  const match = /([A-Za-z](?:[A-Za-z.]*[A-Za-z])?)$/.exec(before);
  if (!match) return false;
  const token = match[1]!;
  const lower = token.toLowerCase();
  if (ABBREVIATIONS.has(lower)) return true;
  // Initials such as "J. K. Rowling" and dotted acronyms such as "U.S."
  if (/^[A-Z]$/.test(token)) return true;
  if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(token)) return true;
  return false;
}

function isClosingWrapper(char: string): boolean {
  return (
    char === '"' || char === "'" || char === '”' || char === '’' || char === ')' || char === ']'
  );
}

function splitParagraphSentences(paragraphText: string, paragraphOffset: number): SentenceSpan[] {
  const spans: Array<{ start: number; end: number }> = [];
  const length = paragraphText.length;
  let sentenceStart = 0;
  let i = 0;

  const pushSpan = (start: number, end: number) => {
    let s = start;
    let e = end;
    while (s < e && /\s/.test(paragraphText[s]!)) s += 1;
    while (e > s && /\s/.test(paragraphText[e - 1]!)) e -= 1;
    if (e > s && /[\p{L}\p{N}]/u.test(paragraphText.slice(s, e))) {
      spans.push({ start: s, end: e });
    }
  };

  while (i < length) {
    const char = paragraphText[i]!;
    if (char === '\n') {
      pushSpan(sentenceStart, i);
      sentenceStart = i + 1;
      i += 1;
      continue;
    }
    if (char === '.' || char === '!' || char === '?' || char === '…') {
      let terminatorEnd = i + 1;
      if (char === '.') {
        while (terminatorEnd < length && paragraphText[terminatorEnd] === '.') terminatorEnd += 1;
      }
      let after = terminatorEnd;
      while (after < length && isClosingWrapper(paragraphText[after]!)) after += 1;
      // A terminator followed directly by a word character (domain, decimal) is not a boundary.
      const nextChar = after < length ? paragraphText[after]! : '';
      if (nextChar !== '' && !/\s/.test(nextChar)) {
        i += 1;
        continue;
      }
      if (char === '.') {
        if (isAbbreviationBefore(paragraphText, i)) {
          i += 1;
          continue;
        }
        if (terminatorEnd - i > 1) {
          // Ellipsis: boundary only when followed by whitespace and an uppercase/end.
          const nextNonSpace = paragraphText.slice(after).match(/\S/)?.[0] ?? '';
          if (nextNonSpace && /[a-z]/.test(nextNonSpace)) {
            i += 1;
            continue;
          }
        }
      }
      const rest = paragraphText.slice(after);
      const nextNonWhitespace = rest.match(/\S/);
      if (!nextNonWhitespace) {
        pushSpan(sentenceStart, terminatorEnd);
        sentenceStart = length;
        break;
      }
      if (nextNonWhitespace[0] === '\n') {
        const newlineIndex = after + rest.indexOf('\n');
        pushSpan(sentenceStart, terminatorEnd);
        sentenceStart = newlineIndex + 1;
        i = newlineIndex + 1;
        continue;
      }
      // Require a plausible sentence start; lowercase continuation after "." usually means abbreviation/ellipsis.
      if (char === '.' && /^[a-z]/.test(nextNonWhitespace[0]!)) {
        i += 1;
        continue;
      }
      pushSpan(sentenceStart, terminatorEnd);
      sentenceStart = after;
      i = after;
      continue;
    }
    i += 1;
  }
  pushSpan(sentenceStart, length);
  return spans.map((span, index) => {
    const text = paragraphText.slice(span.start, span.end);
    return {
      index,
      paragraphIndex: 0,
      start: paragraphOffset + span.start,
      end: paragraphOffset + span.end,
      text,
      tokens: tokenizeWithOffsets(text, paragraphOffset + span.start),
    };
  });
}

/** Splits normalised text into paragraphs, sentences and word tokens with exact offsets. */
export function parseText(text: string): ParsedText {
  const paragraphs: ParagraphSpan[] = [];
  const sentences: SentenceSpan[] = [];
  const allTokens: Token[] = [];
  const paragraphRegex = /[^\n]+(?:\n(?!\n)[^\n]*)*/g;
  let match: RegExpExecArray | null;
  let paragraphIndex = 0;
  paragraphRegex.lastIndex = 0;
  while (paragraphs.length < LIMITS.maxParagraphs && (match = paragraphRegex.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const trimmedLeading = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed || !/[\p{L}\p{N}]/u.test(trimmed)) continue;
    const paragraphOffset = start + trimmedLeading;
    const rawSentences = splitParagraphSentences(trimmed, paragraphOffset);
    const paragraph: ParagraphSpan = {
      index: paragraphIndex,
      start: paragraphOffset,
      end: paragraphOffset + trimmed.length,
      text: trimmed,
      sentences: [],
    };
    for (const sentence of rawSentences) {
      if (sentences.length >= MAX_ANALYSIS_SENTENCES) break;
      sentence.index = sentences.length;
      sentence.paragraphIndex = paragraphIndex;
      sentences.push(sentence);
      paragraph.sentences.push(sentence);
      allTokens.push(...sentence.tokens);
    }
    if (paragraph.sentences.length > 0) {
      paragraphs.push(paragraph);
      paragraphIndex += 1;
    }
  }
  return { text, paragraphs, sentences, tokens: allTokens };
}

/** Counts sentences in bounded text (used for reports even when language is unknown). */
export function countSentencesQuick(text: string): number {
  return parseText(text).sentences.length;
}

/** UTF-16 safe slice that never splits a surrogate pair. */
export function safeSlice(text: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (text.length <= maxLength) return text;
  let end = maxLength;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return text.slice(0, end);
}

export function hasOnlyWhitespaceBetween(text: string, end: number, nextStart: number): boolean {
  if (nextStart < end) return false;
  return /^\s+$/.test(text.slice(end, nextStart));
}
