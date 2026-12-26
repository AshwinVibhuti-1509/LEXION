import type {
  LexiconEntry,
  PartOfSpeech,
  PartOfSpeechHint,
  VocabularyLookup,
} from '@lexion/contracts';
import { LEXICON, LEXICON_KEYS } from './data/lexicon';
import { tokenizeWithOffsets } from './text';

const IRREGULAR_LEMMAS: Readonly<Record<string, string>> = {
  went: 'go',
  gone: 'go',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  children: 'child',
  mice: 'mouse',
  analyses: 'analysis',
};

const KNOWN_LEXICON_INFLECTIONS: Readonly<Record<string, string>> = {
  analyzed: 'analyze',
  analyzes: 'analyze',
  analyzing: 'analyze',
  abilities: 'ability',
  achieved: 'achieve',
  achieves: 'achieve',
  achieving: 'achieve',
  adapted: 'adapt',
  adapting: 'adapt',
  approached: 'approach',
  assessed: 'assess',
  assesses: 'assess',
  assessing: 'assess',
  assumed: 'assume',
  assumes: 'assume',
  assuming: 'assume',
  benefited: 'benefit',
  benefiting: 'benefit',
  challenged: 'challenge',
  challenges: 'challenge',
  challenging: 'challenge',
  clarified: 'clarify',
  clarifies: 'clarify',
  comparing: 'compare',
  compared: 'compare',
  compares: 'compare',
  concluded: 'conclude',
  concludes: 'conclude',
  concluding: 'conclude',
  considered: 'consider',
  considers: 'consider',
  considering: 'consider',
  contributed: 'contribute',
  contributes: 'contribute',
  contributing: 'contribute',
  decided: 'decide',
  decides: 'decide',
  deciding: 'decide',
  defined: 'define',
  defines: 'define',
  defining: 'define',
  described: 'describe',
  describes: 'describe',
  describing: 'describe',
  determined: 'determine',
  determines: 'determine',
  developed: 'develop',
  develops: 'develop',
  developing: 'develop',
  discovered: 'discover',
  discovers: 'discover',
  emphasized: 'emphasize',
  emphasizes: 'emphasize',
  encouraged: 'encourage',
  encourages: 'encourage',
  evaluated: 'evaluate',
  evaluates: 'evaluate',
  evaluating: 'evaluate',
  expanded: 'expand',
  expands: 'expand',
  explained: 'explain',
  explains: 'explain',
  explaining: 'explain',
  explored: 'explore',
  explores: 'explore',
  exploring: 'explore',
  expressed: 'express',
  expresses: 'express',
  focused: 'focus',
  focuses: 'focus',
  focusing: 'focus',
  generated: 'generate',
  generates: 'generate',
  identified: 'identify',
  identifies: 'identify',
  identifying: 'identify',
  illustrated: 'illustrate',
  illustrates: 'illustrate',
  implied: 'imply',
  implies: 'imply',
  improved: 'improve',
  improves: 'improve',
  improving: 'improve',
  indicated: 'indicate',
  indicates: 'indicate',
  influenced: 'influence',
  influences: 'influence',
  interpreted: 'interpret',
  interprets: 'interpret',
  involved: 'involve',
  involves: 'involve',
  listening: 'listen',
  listened: 'listen',
  maintained: 'maintain',
  maintains: 'maintain',
  modified: 'modify',
  modifies: 'modify',
  occurred: 'occur',
  occurring: 'occur',
  occurs: 'occur',
  perceived: 'perceive',
  perceives: 'perceive',
  persuaded: 'persuade',
  persuades: 'persuade',
  predicted: 'predict',
  predicts: 'predict',
  prioritized: 'priority',
  proposed: 'propose',
  proposes: 'propose',
  questioned: 'question',
  questions: 'question',
  reasoned: 'reason',
  reasons: 'reason',
  reflected: 'reflect',
  reflects: 'reflect',
  required: 'require',
  requires: 'require',
  resolved: 'resolve',
  resolves: 'resolve',
  responded: 'respond',
  responds: 'respond',
  revealed: 'reveal',
  reveals: 'reveal',
  suggested: 'suggest',
  suggests: 'suggest',
  summarized: 'summarize',
  summarizes: 'summarize',
  supported: 'support',
  supports: 'support',
  surveys: 'survey',
  tended: 'tend',
  tends: 'tend',
  theories: 'theory',
  understood: 'understand',
  understands: 'understand',
  valued: 'value',
  values: 'value',
  varied: 'vary',
  varies: 'vary',
  verified: 'verify',
  verifies: 'verify',
  wondered: 'wonder',
  wonders: 'wonder',
};

export function normalizeWordForLookup(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^a-z]+|[^a-z']+$/g, '')
    .replace(/'s$/, '');
  return cleaned.slice(0, 64);
}

/** Returns candidate dictionary forms, most specific first. */
export function lemmaCandidates(word: string): string[] {
  const w = normalizeWordForLookup(word);
  const candidates: string[] = [];
  const push = (candidate: string) => {
    if (candidate && candidate.length >= 2 && !candidates.includes(candidate))
      candidates.push(candidate);
  };
  push(w);
  if (KNOWN_LEXICON_INFLECTIONS[w]) push(KNOWN_LEXICON_INFLECTIONS[w]!);
  if (IRREGULAR_LEMMAS[w]) push(IRREGULAR_LEMMAS[w]!);
  if (w.endsWith('ies') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('ied') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('es') && /(?:s|x|z|ch|sh)es$/.test(w)) push(w.slice(0, -2));
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) push(w.slice(0, -1));
  if (w.endsWith('ed') && w.length > 3) {
    const stem = w.slice(0, -2);
    push(stem);
    push(`${stem}e`);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  if (w.endsWith('ing') && w.length > 4) {
    const stem = w.slice(0, -3);
    push(stem);
    push(`${stem}e`);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  if (w.endsWith('er') && w.length > 4) {
    const stem = w.slice(0, -2);
    push(stem);
    push(`${stem}e`);
  }
  if (w.endsWith('est') && w.length > 5) {
    const stem = w.slice(0, -3);
    push(stem);
    push(`${stem}e`);
  }
  if (w.endsWith('ly') && w.length > 4) push(w.slice(0, -2));
  return candidates;
}

const DETERMINERS = new Set([
  'the',
  'a',
  'an',
  'this',
  'that',
  'these',
  'those',
  'my',
  'your',
  'his',
  'her',
  'its',
  'our',
  'their',
  'some',
  'any',
  'each',
  'every',
  'no',
  'another',
  'either',
  'neither',
]);
const MODALS = new Set([
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
  'to',
  'do',
  'does',
  'did',
  "don't",
  "doesn't",
  "didn't",
]);
const DEGREE_WORDS = new Set([
  'very',
  'so',
  'too',
  'quite',
  'rather',
  'more',
  'most',
  'extremely',
  'really',
]);
const ADJECTIVE_SUFFIXES = [
  'ous',
  'ful',
  'ive',
  'able',
  'ible',
  'al',
  'ic',
  'less',
  'ish',
  'ary',
  'ory',
];
const NOUN_SUFFIXES = [
  'tion',
  'sion',
  'ment',
  'ness',
  'ity',
  'ance',
  'ence',
  'ship',
  'hood',
  'ism',
  'ist',
];
const NOT_ADVERBS = new Set([
  'friendly',
  'likely',
  'lovely',
  'lonely',
  'lively',
  'timely',
  'costly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'early',
  'only',
]);

function morphologicalHint(word: string): PartOfSpeechHint {
  if (word.endsWith('ly') && word.length > 4 && !NOT_ADVERBS.has(word)) return 'likely-adverb';
  if (NOUN_SUFFIXES.some((suffix) => word.endsWith(suffix) && word.length > suffix.length + 2))
    return 'likely-noun';
  if (ADJECTIVE_SUFFIXES.some((suffix) => word.endsWith(suffix) && word.length > suffix.length + 2))
    return 'likely-adjective';
  return 'ambiguous';
}

function hintFromContext(
  normalized: string,
  context: string | undefined,
): { hint: PartOfSpeechHint; note: string | null } {
  const morph = morphologicalHint(normalized);
  if (!context || !context.trim()) {
    return {
      hint: morph,
      note:
        morph === 'ambiguous'
          ? null
          : `No context was supplied; the hint is based only on the word ending.`,
    };
  }
  const tokens = tokenizeWithOffsets(context.slice(0, 2000));
  let index = -1;
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    if (lemmaCandidates(tokens[i]!.lower).includes(normalized) || tokens[i]!.lower === normalized) {
      index = i;
      break;
    }
  }
  if (index === -1) {
    return {
      hint: morph,
      note: 'The target word was not found in the supplied context; the hint is based only on the word ending.',
    };
  }
  const previous = index > 0 ? tokens[index - 1]!.lower : '';
  if (DETERMINERS.has(previous)) {
    return {
      hint: 'likely-noun',
      note: `In this context, the word follows “${previous}”, which often introduces a noun phrase.`,
    };
  }
  if (MODALS.has(previous)) {
    return {
      hint: 'likely-verb',
      note: `In this context, the word follows “${previous}”, which is often followed by a base verb.`,
    };
  }
  if (DEGREE_WORDS.has(previous)) {
    if (morph === 'likely-adverb')
      return {
        hint: 'likely-adverb',
        note: `The word follows “${previous}” and has an adverb ending.`,
      };
    if (morph === 'likely-adjective')
      return {
        hint: 'likely-adjective',
        note: `The word follows “${previous}” and has an adjective ending.`,
      };
    return {
      hint: 'likely-adjective',
      note: `In this context, the word follows the degree word “${previous}”, which often modifies an adjective or adverb.`,
    };
  }
  if (morph !== 'ambiguous') {
    return {
      hint: morph,
      note: 'No strong contextual signal was found; the hint is based on the word ending.',
    };
  }
  return {
    hint: 'ambiguous',
    note: 'The surrounding words do not give a reliable part-of-speech signal.',
  };
}

function templateExamplesFor(word: string, partOfSpeech: PartOfSpeech): string[] {
  switch (partOfSpeech) {
    case 'noun':
      return [
        `The lesson introduced the concept of ${word}.`,
        `The teacher asked the class to discuss ${word}.`,
      ];
    case 'verb':
      return [
        `In this lesson, we ${word} the main idea carefully.`,
        `Students can ${word} their notes before the test.`,
      ];
    case 'adjective':
      return [
        `The teacher described the example as ${word}.`,
        `Her response was ${word} and clear.`,
      ];
    case 'adverb':
      return [`She explained the idea ${word}.`, `He completed the task ${word}.`];
    default:
      return [`The passage uses the word “${word}” in a clear context.`];
  }
}

export interface VocabularyLookupOptions {
  context?: string;
}

/**
 * Looks up a word in the built-in original lexicon. Unknown words are reported
 * explicitly; LEXION never fabricates a definition.
 */
export function lookupVocabulary(
  rawWord: string,
  options: VocabularyLookupOptions = {},
): VocabularyLookup {
  const displayWord = rawWord.trim().slice(0, 80) || rawWord.slice(0, 80);
  const normalized = normalizeWordForLookup(rawWord);
  const candidates = lemmaCandidates(normalized || rawWord);
  const matchedKey = candidates.find((candidate) => LEXICON_KEYS.has(candidate));
  const { hint, note } = hintFromContext(normalized, options.context);
  const contextNote = note && note.length > 500 ? note.slice(0, 500) : note;

  if (!matchedKey) {
    return {
      word: displayWord,
      normalized: normalized || rawWord.toLowerCase().slice(0, 64),
      status: 'unknown',
      entries: [],
      templateExamples: [],
      partOfSpeechHint: hint === 'ambiguous' ? null : hint,
      contextNote,
      limitations: [
        'This word is not in the built-in LEXION learner lexicon (original entries only), so no definition is provided.',
        'A larger licensed dictionary or optional local model can be added as a future provider.',
      ],
    };
  }

  const entries: LexiconEntry[] = (LEXICON[matchedKey] ?? []).map((entry) => ({ ...entry }));
  const matchingEntry = entries.find((entry) => {
    if (hint === 'likely-noun') return entry.partOfSpeech === 'noun';
    if (hint === 'likely-verb') return entry.partOfSpeech === 'verb';
    if (hint === 'likely-adjective') return entry.partOfSpeech === 'adjective';
    if (hint === 'likely-adverb') return entry.partOfSpeech === 'adverb';
    return false;
  });
  const limitations = [
    'Definitions and examples come from the small project-authored LEXION learner lexicon, not a complete dictionary.',
    'Example sentences are project-authored entries or part-of-speech templates; they are not corpus-derived usage evidence.',
  ];
  if (matchingEntry && hint !== 'ambiguous' && entries.length > 1) {
    limitations.push(
      `The ${hint.replace('likely-', '')} entry is placed first to match the contextual hint.`,
    );
  }
  const orderedEntries = matchingEntry
    ? [matchingEntry, ...entries.filter((entry) => entry !== matchingEntry)]
    : entries;
  const templateExamples = matchingEntry
    ? templateExamplesFor(matchedKey, matchingEntry.partOfSpeech)
    : entries[0]
      ? templateExamplesFor(matchedKey, entries[0].partOfSpeech)
      : [];

  return {
    word: displayWord,
    normalized: matchedKey,
    status: 'found',
    entries: orderedEntries,
    templateExamples,
    partOfSpeechHint: hint === 'ambiguous' ? null : hint,
    contextNote,
    limitations,
  };
}
