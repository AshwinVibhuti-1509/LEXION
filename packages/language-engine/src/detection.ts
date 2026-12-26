import type { Confidence } from '@lexion/contracts';
import { COMMON_ENGLISH_WORDS, STOPWORDS } from './data/wordlists';
import { LEXICON_KEYS } from './data/lexicon';
import type { Token } from './text';

export interface LanguageDetection {
  code: 'en' | 'unknown';
  confidence: Confidence;
  rationale: string;
}

const DETECTION_IRREGULARS: Readonly<Record<string, string>> = {
  went: 'go',
  gone: 'go',
  came: 'come',
  saw: 'see',
  seen: 'see',
  ate: 'eat',
  eaten: 'eat',
  ran: 'run',
  sat: 'sit',
  stood: 'stand',
  spoke: 'speak',
  spoken: 'speak',
  wrote: 'write',
  written: 'write',
  taught: 'teach',
  thought: 'think',
  knew: 'know',
  known: 'know',
  heard: 'hear',
  made: 'make',
  gave: 'give',
  given: 'give',
  took: 'take',
  taken: 'take',
  mice: 'mouse',
  children: 'child',
  better: 'good',
  best: 'good',
  worst: 'bad',
  studies: 'study',
  studied: 'study',
  studying: 'study',
  tries: 'try',
  tried: 'try',
};

function stemsFor(word: string): string[] {
  const stems = [word];
  if (DETECTION_IRREGULARS[word]) stems.push(DETECTION_IRREGULARS[word]!);
  if (word.endsWith('ies') && word.length > 4) stems.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ied') && word.length > 4) stems.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('es') && word.length > 4) stems.push(word.slice(0, -2), word.slice(0, -1));
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) stems.push(word.slice(0, -1));
  if (word.endsWith('ed') && word.length > 3) {
    const stem = word.slice(0, -2);
    stems.push(stem, `${stem}e`);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) stems.push(stem.slice(0, -1));
  }
  if (word.endsWith('ing') && word.length > 4) {
    const stem = word.slice(0, -3);
    stems.push(stem, `${stem}e`);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) stems.push(stem.slice(0, -1));
  }
  return stems;
}

function isCommonEnglishWord(lower: string): boolean {
  for (const stem of stemsFor(lower)) {
    if (COMMON_ENGLISH_WORDS.has(stem) || LEXICON_KEYS.has(stem)) return true;
  }
  return false;
}

/**
 * Conservative English detection. Unsupported or uncertain input is reported as
 * unknown so that English-specific rules do not generate misleading findings.
 */
export function detectEnglishLanguage(tokens: Token[]): LanguageDetection {
  if (tokens.length === 0) {
    return {
      code: 'unknown',
      confidence: 'high',
      rationale: 'No word tokens were found, so the language could not be identified.',
    };
  }
  let latin = 0;
  let nonLatin = 0;
  for (const token of tokens) {
    for (const char of token.text) {
      if (!/\p{L}/u.test(char)) continue;
      if (/\p{Script=Latin}/u.test(char)) latin += 1;
      else nonLatin += 1;
    }
  }
  const letters = latin + nonLatin;
  if (letters === 0 || nonLatin / Math.max(1, letters) > 0.2) {
    return {
      code: 'unknown',
      confidence: 'high',
      rationale:
        'The text is not predominantly written in Latin script, so English-only analysis was not run.',
    };
  }

  let stopHits = 0;
  let commonHits = 0;
  for (const token of tokens) {
    if (STOPWORDS.has(token.lower)) {
      stopHits += 1;
      continue;
    }
    if (isCommonEnglishWord(token.lower)) commonHits += 1;
  }
  const total = tokens.length;
  const hitRatio = (stopHits + commonHits) / total;

  if (total <= 3) {
    if (stopHits >= 1 && commonHits >= 1) {
      return {
        code: 'en',
        confidence: 'medium',
        rationale: `Short input with ${stopHits} English function word(s) and ${commonHits} high-frequency English word(s).`,
      };
    }
    if (commonHits >= 1 && total === 2 && hitRatio >= 0.5) {
      return {
        code: 'en',
        confidence: 'medium',
        rationale: 'Short input made entirely of high-frequency English words.',
      };
    }
    if (commonHits >= 2 && hitRatio >= 0.6) {
      return {
        code: 'en',
        confidence: 'medium',
        rationale: 'Short input dominated by high-frequency English words.',
      };
    }
    if (total === 1 && commonHits === 1) {
      return {
        code: 'en',
        confidence: 'low',
        rationale:
          'Single high-frequency English word; evidence is limited but sufficient for basic handling.',
      };
    }
    if (stopHits >= 2 || (total === 1 && stopHits === 1 && tokens[0]!.lower !== 'a')) {
      return {
        code: 'en',
        confidence: 'low',
        rationale:
          'Very short input with limited evidence; only an English function word was recognised.',
      };
    }
    return {
      code: 'unknown',
      confidence: 'low',
      rationale:
        'The input is too short or lacks enough English markers to identify the language reliably.',
    };
  }

  if (stopHits >= 2 && hitRatio >= 0.25) {
    return {
      code: 'en',
      confidence: stopHits >= 3 || hitRatio >= 0.4 ? 'high' : 'medium',
      rationale: `Detected ${stopHits} English function word(s); ${Math.round(hitRatio * 100)}% of tokens are recognised high-frequency English words.`,
    };
  }
  if (stopHits >= 1 && commonHits >= 1) {
    return {
      code: 'en',
      confidence: hitRatio >= 0.35 ? 'medium' : 'low',
      rationale: `Detected ${stopHits} English function word(s) and ${commonHits} common English word(s).`,
    };
  }
  if (commonHits >= 2 && hitRatio >= 0.4) {
    return {
      code: 'en',
      confidence: hitRatio >= 0.6 ? 'medium' : 'low',
      rationale: `${commonHits} tokens are high-frequency English words (${Math.round(hitRatio * 100)}% coverage).`,
    };
  }
  return {
    code: 'unknown',
    confidence: hitRatio === 0 ? 'high' : 'low',
    rationale: 'Too few English markers were found; English-only checks were not run.',
  };
}
