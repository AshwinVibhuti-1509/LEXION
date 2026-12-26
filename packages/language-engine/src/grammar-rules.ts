import type { Confidence, Finding, FindingCategory, FindingSeverity } from '@lexion/contracts';
import { STOPWORDS } from './data/wordlists';
import {
  hasOnlyWhitespaceBetween,
  type ParagraphSpan,
  type ParsedText,
  type SentenceSpan,
  type Token,
} from './text';

/* -------------------------------------------------------------------------- */
/* Word lists and maps                                                        */
/* -------------------------------------------------------------------------- */

const BASE_VERBS = [
  'accept',
  'achieve',
  'add',
  'agree',
  'allow',
  'answer',
  'appear',
  'apply',
  'ask',
  'become',
  'begin',
  'believe',
  'bring',
  'build',
  'buy',
  'call',
  'carry',
  'change',
  'choose',
  'clean',
  'climb',
  'close',
  'come',
  'compare',
  'complete',
  'consider',
  'continue',
  'cook',
  'create',
  'decide',
  'describe',
  'develop',
  'discuss',
  'do',
  'draw',
  'drink',
  'drive',
  'eat',
  'enjoy',
  'explain',
  'fall',
  'feel',
  'find',
  'finish',
  'follow',
  'forget',
  'get',
  'give',
  'go',
  'grow',
  'happen',
  'have',
  'hear',
  'help',
  'hope',
  'identify',
  'improve',
  'include',
  'keep',
  'know',
  'lack',
  'learn',
  'leave',
  'like',
  'listen',
  'live',
  'look',
  'love',
  'make',
  'mean',
  'meet',
  'move',
  'need',
  'open',
  'pay',
  'play',
  'prefer',
  'prepare',
  'produce',
  'provide',
  'run',
  'say',
  'see',
  'seem',
  'sell',
  'send',
  'show',
  'sing',
  'sit',
  'sleep',
  'speak',
  'spend',
  'stand',
  'start',
  'stay',
  'stop',
  'study',
  'suggest',
  'take',
  'talk',
  'teach',
  'tell',
  'think',
  'travel',
  'try',
  'turn',
  'understand',
  'use',
  'visit',
  'wait',
  'walk',
  'want',
  'watch',
  'wear',
  'work',
  'write',
  'dare',
] as const;

const baseVerbSet: ReadonlySet<string> = new Set(BASE_VERBS);

function thirdPerson(base: string): string {
  const irregular: Record<string, string> = { be: 'is', have: 'has', do: 'does', go: 'goes' };
  if (irregular[base]) return irregular[base]!;
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh|o)$/.test(base)) return `${base}es`;
  return `${base}s`;
}

const THIRD_PERSON_TO_BASE = new Map<string, string>();
for (const base of BASE_VERBS) {
  THIRD_PERSON_TO_BASE.set(thirdPerson(base), base);
}
THIRD_PERSON_TO_BASE.set('is', 'be');

const PAST_TO_BASE: Readonly<Record<string, string>> = {
  went: 'go',
  saw: 'see',
  ate: 'eat',
  came: 'come',
  took: 'take',
  gave: 'give',
  wrote: 'write',
  spoke: 'speak',
  broke: 'break',
  chose: 'choose',
  drove: 'drive',
  ran: 'run',
  sang: 'sing',
  swam: 'swim',
  threw: 'throw',
  wore: 'wear',
  knew: 'know',
  grew: 'grow',
  drew: 'draw',
  flew: 'fly',
  fell: 'fall',
  rose: 'rise',
  did: 'do',
  had: 'have',
  was: 'be',
  were: 'be',
  became: 'become',
  began: 'begin',
  drank: 'drink',
  rang: 'ring',
  rode: 'ride',
  hid: 'hide',
  bit: 'bite',
  shook: 'shake',
  stole: 'steal',
  woke: 'wake',
  froze: 'freeze',
  tore: 'tear',
  swore: 'swear',
  bore: 'bear',
  blew: 'blow',
  forgave: 'forgive',
  forgot: 'forget',
  made: 'make',
  said: 'say',
  paid: 'pay',
  told: 'tell',
  sold: 'sell',
  sent: 'send',
  spent: 'spend',
  built: 'build',
  felt: 'feel',
  kept: 'keep',
  heard: 'hear',
  held: 'hold',
  brought: 'bring',
  bought: 'buy',
  caught: 'catch',
  taught: 'teach',
  thought: 'think',
  fought: 'fight',
  understood: 'understand',
  won: 'win',
  lost: 'lose',
  met: 'meet',
  sat: 'sit',
  stood: 'stand',
  slept: 'sleep',
  got: 'get',
};

const PAST_TO_PARTICIPLE: Readonly<Record<string, string>> = {
  went: 'gone',
  saw: 'seen',
  ate: 'eaten',
  came: 'come',
  took: 'taken',
  gave: 'given',
  wrote: 'written',
  spoke: 'spoken',
  broke: 'broken',
  chose: 'chosen',
  drove: 'driven',
  ran: 'run',
  sang: 'sung',
  swam: 'swum',
  threw: 'thrown',
  wore: 'worn',
  knew: 'known',
  grew: 'grown',
  drew: 'drawn',
  flew: 'flown',
  fell: 'fallen',
  rose: 'risen',
  did: 'done',
  began: 'begun',
  drank: 'drunk',
  rang: 'rung',
  rode: 'ridden',
  hid: 'hidden',
  bit: 'bitten',
  shook: 'shaken',
  stole: 'stolen',
  woke: 'woken',
  froze: 'frozen',
  tore: 'torn',
  swore: 'sworn',
  bore: 'borne',
  blew: 'blown',
  forgave: 'forgiven',
  forgot: 'forgotten',
  became: 'become',
};

const FINITE_VERBS = new Set<string>([
  ...BASE_VERBS,
  ...THIRD_PERSON_TO_BASE.keys(),
  'am',
  'is',
  'are',
  'was',
  'were',
  'been',
  'being',
  'has',
  'have',
  'had',
  'does',
  'do',
  'did',
  ...Object.keys(PAST_TO_BASE),
  'said',
  'made',
  'known',
  'seen',
  'gone',
  'done',
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  "don't",
  "doesn't",
  "didn't",
  "can't",
  "won't",
  "wouldn't",
  "shouldn't",
  "couldn't",
]);

const PRONOUNS_HE_SHE_IT = new Set(['he', 'she', 'it']);
const PRONOUNS_I_YOU_WE_THEY = new Set(['i', 'you', 'we', 'they']);
const AUX_BEFORE_SUBJECT = new Set([
  'do',
  'does',
  'did',
  "don't",
  "doesn't",
  "didn't",
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
  'let',
  'make',
  'makes',
  'made',
  'help',
  'helps',
  'helped',
  'watch',
  'watches',
  'watched',
  'hear',
  'hears',
  'heard',
  'see',
  'sees',
  'saw',
]);
const SUBJUNCTIVE_TRIGGERS = new Set([
  'if',
  'that',
  'lest',
  'whether',
  'though',
  'unless',
  'until',
  'til',
  'should',
  'may',
  'might',
  'must',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'wish',
  'request',
  'requested',
  'insist',
  'insisted',
  'suggest',
  'suggested',
  'recommend',
  'recommended',
  'demand',
  'demanded',
]);
const MODALS_OF = new Set(['could', 'would', 'should', 'must', 'might']);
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
]);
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
]);
const DO_AUX = new Set(['do', 'does', 'did', "don't", "doesn't", "didn't"]);
const INDEFINITE_PRONOUNS = new Set([
  'everyone',
  'everybody',
  'someone',
  'somebody',
  'anyone',
  'anybody',
  'nobody',
]);
const INDEFINITE_FIX: Readonly<Record<string, string>> = {
  are: 'is',
  were: 'was',
  have: 'has',
  do: 'does',
  "don't": "doesn't",
};
const THERE_PLURAL_QUANTIFIERS = new Set([
  'many',
  'several',
  'few',
  'both',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'numerous',
  'multiple',
]);

const MISSING_APOSTROPHE: Readonly<Record<string, string>> = {
  dont: "don't",
  doesnt: "doesn't",
  didnt: "didn't",
  isnt: "isn't",
  arent: "aren't",
  wasnt: "wasn't",
  werent: "weren't",
  hasnt: "hasn't",
  havent: "haven't",
  couldnt: "couldn't",
  wouldnt: "wouldn't",
  shouldnt: "shouldn't",
  mustnt: "mustn't",
};

const COMMON_MISSPELLINGS: Readonly<Record<string, string>> = {
  alot: 'a lot',
  definately: 'definitely',
  recieve: 'receive',
  seperate: 'separate',
  occured: 'occurred',
  untill: 'until',
  becuase: 'because',
  beleive: 'believe',
  wich: 'which',
  adress: 'address',
  neccessary: 'necessary',
  accomodate: 'accommodate',
  arguement: 'argument',
  calender: 'calendar',
  enviroment: 'environment',
  goverment: 'government',
  independant: 'independent',
  publically: 'publicly',
  tommorow: 'tomorrow',
  wierd: 'weird',
  thier: 'their',
  freind: 'friend',
  truely: 'truly',
  writting: 'writing',
  begining: 'beginning',
  occassion: 'occasion',
  priviledge: 'privilege',
  sucessful: 'successful',
  concensus: 'consensus',
  millenium: 'millennium',
};

const COMPARATIVES: ReadonlySet<string> = new Set([
  'better',
  'worse',
  'easier',
  'faster',
  'slower',
  'bigger',
  'smaller',
  'happier',
  'larger',
  'higher',
  'lower',
  'older',
  'younger',
  'simpler',
  'clearer',
  'harder',
  'stronger',
  'weaker',
  'greater',
  'closer',
  'safer',
  'cheaper',
  'longer',
  'shorter',
  'earlier',
  'later',
  'busier',
  'quieter',
  'louder',
  'warmer',
  'colder',
  'cleaner',
  'brighter',
  'darker',
]);

const THEN_COMPARATIVES: ReadonlySet<string> = new Set([
  'more',
  'less',
  'fewer',
  'rather',
  'other',
  'greater',
  'better',
  'worse',
  'larger',
  'smaller',
  'higher',
  'lower',
  'faster',
  'slower',
  'older',
  'younger',
  'bigger',
  'easier',
  'harder',
  'sooner',
  'cheaper',
  'safer',
  'stronger',
]);

const SINGULAR_POSSESSIVE_NOUNS: ReadonlySet<string> = new Set([
  'own',
  'book',
  'car',
  'house',
  'name',
  'friend',
  'idea',
  'dog',
  'cat',
  'phone',
  'computer',
  'job',
  'problem',
  'question',
  'answer',
  'teacher',
  'parent',
  'child',
  'office',
  'team',
  'company',
  'country',
  'city',
  'world',
  'life',
  'plan',
  'goal',
  'reason',
  'result',
]);
const YOUR_YOURE_FOLLOWERS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'not',
  'always',
  'never',
  'so',
  'too',
  'really',
  'probably',
  'definitely',
  'already',
  'also',
]);
const ITS_CONTRACTIONS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'not',
  'always',
  'never',
  'probably',
  'definitely',
  'really',
  'been',
  'going',
]);
const ITS_CONTRACTION_PHRASES: Readonly<Record<string, ReadonlySet<string>>> = {
  time: new Set(['to']),
  important: new Set(['to', 'that']),
  clear: new Set(['that']),
  possible: new Set(['to', 'that']),
  likely: new Set(['to', 'that']),
  necessary: new Set(['to', 'that']),
  true: new Set(['that']),
  obvious: new Set(['that']),
  better: new Set(['to']),
  best: new Set(['to']),
};
const ITS_POSSESSIVE_NOUNS: ReadonlySet<string> = new Set([
  'color',
  'colour',
  'name',
  'size',
  'shape',
  'purpose',
  'role',
  'value',
  'price',
  'origin',
  'meaning',
  'history',
  'function',
  'job',
  'goal',
]);
const TOO_DETERMINERS: ReadonlySet<string> = new Set([
  'the',
  'a',
  'an',
  'my',
  'your',
  'his',
  'her',
  'our',
  'their',
  'this',
  'that',
  'these',
  'those',
]);
const TO_MUCH_PRECEDERS: ReadonlySet<string> = new Set([
  'is',
  'are',
  'was',
  'were',
  'seems',
  'seem',
  'feels',
  'feel',
  'looks',
  'look',
  'costs',
  'cost',
]);
const LOOSE_PRECEDERS: ReadonlySet<string> = new Set([
  'to',
  'will',
  'would',
  'can',
  'could',
  'may',
  'might',
  'must',
  'should',
  'not',
  "don't",
  "doesn't",
  "didn't",
  "won't",
  "can't",
]);
const LOWERCASE_STYLE_WORDS = new Set([
  'iphone',
  'ipad',
  'ipod',
  'imac',
  'ios',
  'macos',
  'ebay',
  'npm',
  'npx',
  'wifi',
  'javascript',
  'typescript',
  'github',
]);
const AN_LETTERS = new Set(['a', 'e', 'f', 'h', 'i', 'l', 'm', 'n', 'o', 'r', 's', 'x']);
const CONSONANT_SOUND_VOWEL_START =
  /^(?:uni|use|usu|usa|uti|eur|eu|one|once|ewe|ouija|ukr|uran|ubiq)/;
const SILENT_H_START = /^(?:hour|honest|honor|honour|heir)/;

const INTERROGATIVE_OPENERS = new Set(['how', 'what', 'why', 'when', 'where', 'who', 'which']);
const STRUCTURAL_SUBJECTS = new Set([
  'i',
  'you',
  'he',
  'she',
  'it',
  'we',
  'they',
  'there',
  'this',
  'that',
  'these',
  'those',
]);
const END_MARKER_BLOCKERS = new Set([
  'i',
  'you',
  'he',
  'she',
  'it',
  'we',
  'they',
  'that',
  'which',
  'who',
  'whom',
  'whose',
  'where',
  'when',
  'while',
  'after',
  'before',
  'since',
  'because',
  'but',
  'and',
  'or',
  'so',
  'if',
  'although',
  'though',
  'unless',
  'until',
  'as',
  'was',
  'were',
  'is',
  'are',
  'am',
  'be',
  'been',
  'being',
  'had',
  'has',
  'have',
  'do',
  'does',
  'did',
  'will',
  'would',
  'can',
  'could',
  'should',
  'may',
  'might',
  'must',
  'wrote',
  'written',
  'started',
  'began',
  'begun',
  'bought',
  'made',
  'saw',
  'seen',
  'met',
  'visited',
  'lived',
  'worked',
  'left',
  'arrived',
  'came',
  'come',
  'went',
  'gone',
  'built',
  'created',
  'opened',
  'closed',
  'published',
  'released',
  'invented',
  'discovered',
]);

/* -------------------------------------------------------------------------- */
/* Collector and helpers                                                      */
/* -------------------------------------------------------------------------- */

interface FindingSpec {
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  start: number;
  end: number;
  sentenceIndex?: number;
  observation: string;
  suggestion: string | null;
  explanation: string;
  rule: string;
  evidence: string;
  confidence: Confidence;
  limitations: string[];
}

class FindingCollector {
  private readonly items: Finding[] = [];
  private readonly seen = new Set<string>();

  constructor(private readonly text: string) {}

  add(spec: FindingSpec): void {
    const safeStart = Math.max(0, Math.min(spec.start, this.text.length));
    const safeEnd = Math.max(safeStart, Math.min(spec.end, this.text.length));
    if (safeEnd <= safeStart) return;
    const key = `${spec.ruleId}:${safeStart}:${safeEnd}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const rawFragment = this.text.slice(safeStart, safeEnd);
    const fragmentText = rawFragment.slice(0, 1900);
    const item: Finding = {
      id: '',
      ruleId: spec.ruleId.slice(0, 80),
      category: spec.category,
      severity: spec.severity,
      title: spec.title.slice(0, 160),
      fragment: {
        text: fragmentText,
        start: safeStart,
        end: safeStart + fragmentText.length,
        ...(spec.sentenceIndex !== undefined ? { sentenceIndex: spec.sentenceIndex } : {}),
      },
      observation: spec.observation.slice(0, 500),
      suggestion: spec.suggestion === null ? null : spec.suggestion.slice(0, 1000),
      explanation: spec.explanation.slice(0, 1500),
      rule: spec.rule.slice(0, 200),
      evidence: spec.evidence.slice(0, 500),
      confidence: spec.confidence,
      limitations: spec.limitations.slice(0, 8).map((item) => item.slice(0, 300)),
    };
    this.items.push(item);
  }

  finalize(maxFindings: number): { findings: Finding[]; omitted: number } {
    const sorted = [...this.items].sort(
      (a, b) =>
        a.fragment.start - b.fragment.start ||
        a.fragment.end - b.fragment.end ||
        a.ruleId.localeCompare(b.ruleId),
    );
    const limited = sorted
      .slice(0, maxFindings)
      .map((item, index) => ({ ...item, id: `f${index + 1}` }));
    return { findings: limited, omitted: Math.max(0, sorted.length - limited.length) };
  }
}

function adjacent(text: string, a: Token, b: Token): boolean {
  return b.start > a.end && hasOnlyWhitespaceBetween(text, a.end, b.start);
}

function matchCase(original: string, replacement: string): string {
  if (original.length === 0) return replacement;
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase();
  if (original[0] === original[0]!.toUpperCase() && original[0] !== original[0]!.toLowerCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function replaceFirstChar(original: string, replacement: string): string {
  return original[0]! + replacement.slice(1);
}

function capitalizeFirst(text: string): string {
  return text.length > 0 ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/* -------------------------------------------------------------------------- */
/* Capitalisation and punctuation                                             */
/* -------------------------------------------------------------------------- */

function ruleSentenceCapitalization(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const first = s.tokens[0];
    if (!first) continue;
    if (!/^[a-z]/.test(first.text)) continue;
    // camelCase / brand styling such as eBay or iPhone is left untouched.
    if (/[A-Z]/.test(first.text.slice(1))) continue;
    if (LOWERCASE_STYLE_WORDS.has(first.lower)) continue;
    const replacement = capitalizeFirst(first.text);
    c.add({
      ruleId: 'capitalization.sentence-start',
      category: 'capitalization',
      severity: 'warning',
      title: 'Sentence begins with a lowercase word',
      start: first.start,
      end: first.end,
      sentenceIndex: s.index,
      observation: `The sentence begins with the lowercase word “${first.text}”.`,
      suggestion: replacement,
      explanation: 'Standard English sentences normally begin with a capital letter.',
      rule: 'Capitalise the first word of a declarative sentence.',
      evidence: `First token of sentence: “${first.text}”.`,
      confidence: 'medium',
      limitations: [
        'Intentionally lowercase brand names, usernames and code fragments outside the exception list may be flagged.',
        'Quoted sentence fragments and stylised poetry are not distinguished.',
      ],
    });
  }
}

function rulePronounI(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length; i += 1) {
      const token = s.tokens[i]!;
      if (i === 0) continue; // Sentence-start capitalisation handles this position.
      if (!/^i(?:$|'|’)/.test(token.text)) continue;
      if (token.lower !== 'i' && !/^i'(?:m|ve|ll|d)$/.test(token.lower)) continue;
      if (token.text[0] !== 'i') continue;
      if (ctx.text[token.end] === '.') continue; // i.e.
      const replacement = replaceFirstChar(token.text, 'I');
      c.add({
        ruleId: 'capitalization.pronoun-i',
        category: 'capitalization',
        severity: 'warning',
        title: 'The pronoun “I” should be capitalised',
        start: token.start,
        end: token.end,
        sentenceIndex: s.index,
        observation: `The pronoun “${token.text}” is written with a lowercase “i”.`,
        suggestion: replacement,
        explanation:
          'In standard English, the first-person pronoun “I” and its contractions are always capitalised.',
        rule: 'Write “I”, “I’m”, “I’ve”, “I’ll” and “I’d” with a capital I.',
        evidence: `Lowercase pronoun token “${token.text}” appears after the start of the sentence.`,
        confidence: 'high',
        limitations: [
          'Lowercase “i” used as a variable name or inside code/quoted text is not distinguished.',
        ],
      });
    }
  }
}

function ruleSpacing(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    const spaceBefore = /[ \t]+([,.;:!?])/g;
    let match: RegExpExecArray | null;
    while ((match = spaceBefore.exec(s.text)) !== null) {
      const punctuation = match[1]!;
      const start = s.start + match.index;
      const end = start + match[0].length;
      c.add({
        ruleId: 'punctuation.space-before',
        category: 'punctuation',
        severity: 'warning',
        title: 'Space before punctuation',
        start,
        end,
        sentenceIndex: s.index,
        observation: `A space appears before “${punctuation}”.`,
        suggestion: punctuation,
        explanation:
          'In standard English prose, commas, full stops, semicolons, colons, question marks and exclamation marks attach directly to the preceding word.',
        rule: 'Remove whitespace before punctuation marks.',
        evidence: `Matched whitespace followed by “${punctuation}”.`,
        confidence: 'high',
        limitations: [
          'Spacing inside code blocks, tables or deliberately styled text is not distinguished.',
        ],
      });
    }
    const commaSpacing = /(?<=[A-Za-z]),([A-Za-z])/g;
    while ((match = commaSpacing.exec(s.text)) !== null) {
      const letter = match[1]!;
      const start = s.start + match.index;
      const end = start + 2;
      c.add({
        ruleId: 'punctuation.comma-spacing',
        category: 'punctuation',
        severity: 'warning',
        title: 'Missing space after comma',
        start,
        end,
        sentenceIndex: s.index,
        observation: `A comma is directly followed by the letter “${letter}”.`,
        suggestion: `, ${letter}`,
        explanation: 'A comma separating words or clauses is normally followed by one space.',
        rule: 'Insert a space after a comma that is followed by a word.',
        evidence: `Matched “,${letter}”.`,
        confidence: 'high',
        limitations: ['Comma-separated identifiers or code-like strings may be flagged.'],
      });
    }
    const repeatedComma = /,(?:\s*,)+/g;
    while ((match = repeatedComma.exec(s.text)) !== null) {
      const start = s.start + match.index;
      c.add({
        ruleId: 'punctuation.repeated-comma',
        category: 'punctuation',
        severity: 'warning',
        title: 'Repeated comma',
        start,
        end: start + match[0].length,
        sentenceIndex: s.index,
        observation: 'More than one comma appears in the same position.',
        suggestion: ',',
        explanation: 'Only one comma is needed in this position.',
        rule: 'Replace repeated commas with a single comma.',
        evidence: `Matched ${JSON.stringify(match[0])}.`,
        confidence: 'high',
        limitations: [],
      });
    }
  }
  for (const s of ctx.sentences) {
    const stack: number[] = [];
    let problemIndex = -1;
    for (let i = 0; i < s.text.length; i += 1) {
      const ch = s.text[i];
      if (ch === '(') stack.push(i);
      else if (ch === ')') {
        if (stack.length === 0) {
          problemIndex = i;
          break;
        }
        stack.pop();
      }
    }
    if (problemIndex === -1 && stack.length > 0) problemIndex = stack[stack.length - 1]!;
    if (problemIndex === -1) continue;
    const fragStart = Math.max(0, problemIndex - 20);
    const fragEnd = Math.min(s.text.length, problemIndex + 21);
    c.add({
      ruleId: 'punctuation.unbalanced-parentheses',
      category: 'punctuation',
      severity: 'warning',
      title: 'Unbalanced parentheses',
      start: s.start + fragStart,
      end: s.start + fragEnd,
      sentenceIndex: s.index,
      observation: 'The parentheses in this sentence do not open and close in matching pairs.',
      suggestion: null,
      explanation: 'Each opening parenthesis should have a matching closing parenthesis.',
      rule: 'Balance every “(” with a corresponding “)”.',
      evidence: 'A parenthesis was found without a partner in the same sentence.',
      confidence: 'high',
      limitations: [
        'Parenthetical asides that intentionally span multiple sentences are not evaluated across sentence boundaries.',
      ],
    });
  }
}

function ruleMissingTerminalPunctuation(
  ctx: { text: string; paragraphs: ParagraphSpan[]; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    if (s.tokens.length < 6) continue;
    const trimmed = s.text.trimEnd();
    const core = trimmed.replace(/["'”’)\]]+$/, '').trimEnd();
    if (core.length === 0) continue;
    const lastChar = core[core.length - 1]!;
    if (/[.!?…]/.test(lastChar)) continue;
    if (/[,:;–—-]/.test(lastChar)) continue;
    const paragraph = ctx.paragraphs[s.paragraphIndex];
    const first = s.tokens[0]!;
    if (INTERROGATIVE_OPENERS.has(first.lower)) continue;
    // Title-case headings are common in extracted page content and should not be flagged.
    const titleCandidates = s.tokens
      .slice(1)
      .filter((t) => t.text.length > 3 && !STOPWORDS.has(t.lower));
    const titleCapitalised = titleCandidates.filter((t) => /^[A-Z]/.test(t.text)).length;
    if (titleCandidates.length >= 3 && titleCapitalised / titleCandidates.length >= 0.6) continue;
    let hasStructuralSubject = s.tokens.slice(0, 6).some((t) => STRUCTURAL_SUBJECTS.has(t.lower));
    // A subject pronoun directly followed by a finite verb ("… and then they went home")
    // is also a clear sentence signal, even when the pronoun appears late in a long sentence.
    if (!hasStructuralSubject) {
      for (let i = 0; i < s.tokens.length - 1; i += 1) {
        const subject = s.tokens[i]!;
        const following = s.tokens[i + 1]!;
        if (STRUCTURAL_SUBJECTS.has(subject.lower) && FINITE_VERBS.has(following.lower)) {
          hasStructuralSubject = true;
          break;
        }
      }
    }
    const multiSentenceParagraph = (paragraph?.sentences.length ?? 1) > 1;
    if (!hasStructuralSubject && !multiSentenceParagraph) continue;
    const hasFiniteVerb = s.tokens.some((t) => FINITE_VERBS.has(t.lower));
    if (!hasFiniteVerb) continue;
    const lastToken = s.tokens[s.tokens.length - 1]!;
    c.add({
      ruleId: 'punctuation.missing-terminal',
      category: 'punctuation',
      severity: 'suggestion',
      title: 'Sentence may be missing terminal punctuation',
      start: lastToken.start,
      end: lastToken.end,
      sentenceIndex: s.index,
      observation:
        'This sentence does not end with a full stop, question mark or exclamation mark.',
      suggestion: `Add terminal punctuation after “${lastToken.text}”.`,
      explanation:
        'Complete declarative sentences normally end with a full stop; direct questions end with a question mark.',
      rule: 'End complete sentences with terminal punctuation.',
      evidence: `Sentence contains ${s.tokens.length} words and a finite verb, and its final word “${lastToken.text}” is not followed by terminal punctuation.`,
      confidence: 'medium',
      limitations: [
        'Headings, titles, bullet fragments and informal notes without terminal punctuation are intentionally skipped unless clear sentence signals are present.',
        'Questions without a question mark that begin with an interrogative word are not flagged.',
      ],
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Spelling and word choice                                                   */
/* -------------------------------------------------------------------------- */

function ruleSpelling(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (const token of s.tokens) {
      if (MISSING_APOSTROPHE[token.lower]) {
        const replacement = matchCase(token.text, MISSING_APOSTROPHE[token.lower]!);
        c.add({
          ruleId: 'spelling.missing-apostrophe',
          category: 'spelling',
          severity: 'warning',
          title: 'Common contraction is missing an apostrophe',
          start: token.start,
          end: token.end,
          sentenceIndex: s.index,
          observation: `“${token.text}” is a common contraction written without an apostrophe.`,
          suggestion: replacement,
          explanation:
            'Contractions such as “don’t” and “isn’t” require an apostrophe in place of the omitted letters.',
          rule: 'Write common negative and auxiliary contractions with an apostrophe.',
          evidence: `Matched the curated contraction list entry “${token.lower}”.`,
          confidence: 'high',
          limitations: ['Only a fixed list of common contractions is checked.'],
        });
        continue;
      }
      const correction = COMMON_MISSPELLINGS[token.lower];
      if (correction) {
        c.add({
          ruleId: 'spelling.common-misspelling',
          category: 'spelling',
          severity: 'warning',
          title: 'Commonly misspelled word',
          start: token.start,
          end: token.end,
          sentenceIndex: s.index,
          observation: `“${token.text}” matches a commonly misspelled form of “${correction}”.`,
          suggestion: matchCase(token.text, correction),
          explanation:
            'This spelling is a frequent error in learner writing. Check that the suggested standard spelling is the word you intended.',
          rule: 'Use the standard spelling from the curated high-confidence misspelling list.',
          evidence: `Curated mapping: “${token.lower}” → “${correction}”.`,
          confidence: 'high',
          limitations: [
            'This is not a dictionary or full spell-checker; only curated common misspellings are covered.',
          ],
        });
      }
    }
  }
}

/** Adjacent identical words that are often legitimate and are therefore never flagged. */
const INTENTIONAL_REPEATS: ReadonlySet<string> = new Set([
  'had',
  'that',
  'very',
  'no',
  'so',
  'ha',
  'bye',
  'knock',
  'tut',
  'blah',
  'do',
]);

function ruleRepeatedWords(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const first = s.tokens[i]!;
      const second = s.tokens[i + 1]!;
      if (first.lower !== second.lower) continue;
      if (first.lower.length < 2) continue;
      if (!/^[a-z][a-z'-]*$/.test(first.lower)) continue;
      if (INTENTIONAL_REPEATS.has(first.lower)) continue;
      if (!adjacent(ctx.text, first, second)) continue;
      c.add({
        ruleId: 'grammar.repeated-word',
        category: 'grammar',
        severity: 'warning',
        title: 'Word repeated twice in a row',
        start: first.start,
        end: second.end,
        sentenceIndex: s.index,
        observation: `The word “${first.text}” appears twice in a row.`,
        suggestion: first.text,
        explanation:
          'Accidental word repetition usually happens while editing. Keep one copy unless the repetition is intentional for emphasis.',
        rule: 'Remove an accidentally repeated adjacent word.',
        evidence: `Adjacent tokens “${first.text}” and “${second.text}” with only whitespace between them.`,
        confidence: 'high',
        limitations: [
          'Intentional repetition is not flagged for a small allowlist (for example “had had”, “that that”, “very very”).',
          'Repetition separated by punctuation or a line break is not checked.',
        ],
      });
      i += 1;
    }
  }
}

function ruleModalOf(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const modal = s.tokens[i]!;
      const of = s.tokens[i + 1]!;
      if (!MODALS_OF.has(modal.lower) || of.lower !== 'of' || !adjacent(ctx.text, modal, of))
        continue;
      c.add({
        ruleId: 'word-choice.modal-of',
        category: 'word-choice',
        severity: 'warning',
        title: 'Use “have” after a modal verb',
        start: modal.start,
        end: of.end,
        sentenceIndex: s.index,
        observation: `“${modal.text} of” uses the preposition “of” after a modal verb.`,
        suggestion: `${modal.text} have`,
        explanation:
          'In standard written English, modal verbs such as “could” and “should” are followed by “have”, not “of”, when forming the perfect aspect. The pronunciation of “of” is often confused with the contraction “’ve”.',
        rule: 'Replace “of” with “have” after could, would, should, must or might.',
        evidence: `Matched “${modal.text} of” with only whitespace between the words.`,
        confidence: 'high',
        limitations: ['Quoted dialogue representing nonstandard speech is not distinguished.'],
      });
    }
  }
}

function ruleThereTheirTheyre(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  const beForms = new Set(['is', 'are', 'was', 'were']);
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const a = s.tokens[i]!;
      const b = s.tokens[i + 1]!;
      if (!adjacent(ctx.text, a, b)) continue;
      if (a.lower === 'their' && beForms.has(b.lower)) {
        c.add({
          ruleId: 'word-choice.their-there',
          category: 'word-choice',
          severity: 'warning',
          title: '“Their” cannot be followed by a form of “be” here',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text} ${b.text}” combines the possessive determiner “their” with “${b.text}”.`,
          suggestion: `${matchCase(a.text, 'there')} ${b.text}`,
          explanation:
            '“There” is used to introduce existence or location (“there is”, “there are”). “Their” is possessive and must modify a noun.',
          rule: 'Use “there” before is, are, was or were.',
          evidence: 'Possessive “their” directly followed by a finite form of “be”.',
          confidence: 'high',
          limitations: [],
        });
      }
      if (a.lower === 'there' && b.lower === 'own') {
        c.add({
          ruleId: 'word-choice.there-their',
          category: 'word-choice',
          severity: 'warning',
          title: 'Use “their own” for possession',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text} own” uses “there” where possession is meant.`,
          suggestion: `${matchCase(a.text, 'their')} own`,
          explanation:
            '“Their own” shows possession; “there” refers to a place or introduces existence.',
          rule: 'Write “their own”, not “there own”.',
          evidence: '“there” directly followed by “own”.',
          confidence: 'high',
          limitations: [],
        });
      }
      if (a.lower === "they're" && SINGULAR_POSSESSIVE_NOUNS.has(b.lower)) {
        c.add({
          ruleId: 'word-choice.theyre-their',
          category: 'word-choice',
          severity: 'warning',
          title: 'Possessive “their” may be intended',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text}” is followed by the singular noun “${b.text}”.`,
          suggestion: `their ${b.text}`,
          explanation:
            '“They’re” means “they are”. If the sentence is talking about something belonging to them, use the possessive determiner “their”.',
          rule: 'Use “their” before a noun that is possessed; use “they’re” only for “they are”.',
          evidence: `“they’re” directly followed by singular noun “${b.text}”.`,
          confidence: 'medium',
          limitations: [
            'Singular nouns can be predicates in special contexts; check the sentence meaning.',
          ],
        });
      }
    }
  }
}

function ruleYourYoure(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const a = s.tokens[i]!;
      const b = s.tokens[i + 1]!;
      if (!adjacent(ctx.text, a, b)) continue;
      if (a.lower === 'your' && YOUR_YOURE_FOLLOWERS.has(b.lower)) {
        const afterB = ctx.text[b.end] ?? '';
        if ((b.lower === 'so' || b.lower === 'too') && afterB === '-') continue;
        const high = ['a', 'an', 'the', 'not'].includes(b.lower);
        c.add({
          ruleId: 'word-choice.your-youre',
          category: 'word-choice',
          severity: 'warning',
          title: '“You’re” may be intended instead of “your”',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text}” is followed by “${b.text}”, where a subject and verb (“you are”) are usually needed.`,
          suggestion: `${matchCase(a.text, "you're")} ${b.text}`,
          explanation:
            '“Your” is a possessive determiner. “You’re” is the contraction of “you are”.',
          rule: 'Use “you’re” when you mean “you are”; use “your” before a noun you possess.',
          evidence: `“your” directly followed by “${b.text}”.`,
          confidence: high ? 'high' : 'medium',
          limitations: [
            'Only high-signal following words are checked; other “your/you’re” confusions may be missed.',
          ],
        });
      }
      if (
        a.lower === 'your' &&
        (b.lower === 'welcome' || b.lower === 'going' || b.lower === 'coming') &&
        s.tokens[i + 2]?.lower === 'to' &&
        adjacent(ctx.text, b, s.tokens[i + 2]!)
      ) {
        const third = s.tokens[i + 2]!;
        c.add({
          ruleId: 'word-choice.your-youre-phrase',
          category: 'word-choice',
          severity: 'warning',
          title: '“You’re” may be intended in this phrase',
          start: a.start,
          end: third.end,
          sentenceIndex: s.index,
          observation: `“${a.text} ${b.text} to” appears to mean “you are ${b.text} to”.`,
          suggestion: `${matchCase(a.text, "you're")} ${b.text} to`,
          explanation:
            '“You’re welcome” and “you’re going to” contain the contraction of “you are”, not the possessive “your”.',
          rule: 'Use “you’re” for “you are” in “you’re welcome to” and “you’re going/coming to”.',
          evidence: `Matched “your ${b.lower} to”.`,
          confidence: 'medium',
          limitations: [
            'Rare noun phrases such as “your welcome speech” are not matched unless followed by “to”.',
          ],
        });
      }
      if (a.lower === "you're" && SINGULAR_POSSESSIVE_NOUNS.has(b.lower)) {
        c.add({
          ruleId: 'word-choice.youre-your',
          category: 'word-choice',
          severity: 'warning',
          title: 'Possessive “your” may be intended',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text}” is followed by the singular noun “${b.text}”.`,
          suggestion: `your ${b.text}`,
          explanation: '“You’re” expands to “you are”. Before a possessed noun, use “your”.',
          rule: 'Use “your” before a possessed noun.',
          evidence: `“you’re” directly followed by “${b.text}”.`,
          confidence: 'medium',
          limitations: ['Only a short list of singular nouns is checked.'],
        });
      }
    }
  }
}

function ruleItsIts(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const a = s.tokens[i]!;
      const b = s.tokens[i + 1]!;
      if (!adjacent(ctx.text, a, b)) continue;
      if (a.lower === 'its' && ITS_CONTRACTIONS.has(b.lower)) {
        c.add({
          ruleId: 'word-choice.its-its',
          category: 'word-choice',
          severity: 'warning',
          title: '“It’s” may be intended instead of “its”',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text}” is directly followed by “${b.text}”, which cannot be possessed by “its” in this pattern.`,
          suggestion: `${matchCase(a.text, "it's")} ${b.text}`,
          explanation:
            '“It’s” means “it is” or “it has”. “Its” is the possessive form and must be followed by a noun (for example, “its colour”).',
          rule: 'Use “it’s” for “it is/has”; use “its” only as a possessive determiner.',
          evidence: `Possessive “its” directly followed by “${b.text}”.`,
          confidence: 'high',
          limitations: [
            'Only unambiguous following words are checked; other “its/it’s” errors may be missed.',
          ],
        });
      }
      if (a.lower === 'its') {
        const allowedThird = ITS_CONTRACTION_PHRASES[b.lower];
        const third = s.tokens[i + 2];
        if (
          allowedThird &&
          third &&
          allowedThird.has(third.lower) &&
          adjacent(ctx.text, b, third)
        ) {
          c.add({
            ruleId: 'word-choice.its-its-phrase',
            category: 'word-choice',
            severity: 'warning',
            title: '“It’s” may be intended in this phrase',
            start: a.start,
            end: third.end,
            sentenceIndex: s.index,
            observation: `“${a.text} ${b.text} ${third.text}” needs “it is” rather than the possessive “its”.`,
            suggestion: `${matchCase(a.text, "it's")} ${b.text} ${third.text}`,
            explanation:
              'The pattern “it’s + adjective + to/that” uses the contraction “it’s” (it is).',
            rule: 'Use “it’s” in “it’s time to”, “it’s important that” and similar patterns.',
            evidence: `Matched “its ${b.lower} ${third.lower}”.`,
            confidence: 'high',
            limitations: ['Only the curated adjective + to/that patterns are checked.'],
          });
        }
      }
      if (a.lower === "it's" && (b.lower === 'own' || ITS_POSSESSIVE_NOUNS.has(b.lower))) {
        c.add({
          ruleId: 'word-choice.its-its-possessive',
          category: 'word-choice',
          severity: 'warning',
          title: 'Possessive “its” may be intended',
          start: a.start,
          end: b.end,
          sentenceIndex: s.index,
          observation: `“${a.text}” is followed by the noun “${b.text}”, suggesting possession rather than “it is”.`,
          suggestion: `its ${b.text}`,
          explanation:
            '“Its” (without an apostrophe) is the possessive form. “It’s” means “it is” or “it has”.',
          rule: 'Use “its” before a possessed noun.',
          evidence: `“it’s” directly followed by “${b.text}”.`,
          confidence: b.lower === 'own' ? 'high' : 'medium',
          limitations: ['Only a short list of nouns is checked.'],
        });
      }
    }
  }
}

function ruleToToo(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length; i += 1) {
      const token = s.tokens[i]!;
      const next = s.tokens[i + 1];
      if (
        token.lower === 'too' &&
        next &&
        TOO_DETERMINERS.has(next.lower) &&
        adjacent(ctx.text, token, next)
      ) {
        c.add({
          ruleId: 'word-choice.too-to',
          category: 'word-choice',
          severity: 'warning',
          title: 'Use “to” before a determiner',
          start: token.start,
          end: next.end,
          sentenceIndex: s.index,
          observation: `“${token.text} ${next.text}” uses “too”, which cannot modify “${next.text}”.`,
          suggestion: `${matchCase(token.text, 'to')} ${next.text}`,
          explanation:
            '“Too” means “also” or “excessively”. The preposition or infinitive marker is “to”.',
          rule: 'Replace “too” with “to” before articles and possessive determiners.',
          evidence: `“too” directly followed by determiner “${next.lower}”.`,
          confidence: 'high',
          limitations: [],
        });
      }
      if (
        token.lower === 'to' &&
        next?.lower === 'much' &&
        i > 0 &&
        TO_MUCH_PRECEDERS.has(s.tokens[i - 1]!.lower) &&
        adjacent(ctx.text, token, next)
      ) {
        c.add({
          ruleId: 'word-choice.to-too-much',
          category: 'word-choice',
          severity: 'warning',
          title: 'Use “too much” for excess',
          start: token.start,
          end: next.end,
          sentenceIndex: s.index,
          observation: `“${s.tokens[i - 1]!.text} ${token.text} much” needs “too much” to express excess.`,
          suggestion: 'too much',
          explanation:
            '“Too much” means an excessive amount. “To” marks direction or an infinitive.',
          rule: 'Use “too much” after linking verbs when expressing excess.',
          evidence: `Matched “${s.tokens[i - 1]!.lower} to much”.`,
          confidence: 'high',
          limitations: ['Only linking and cost verbs immediately before “to much” are checked.'],
        });
      }
    }
  }
}

function ruleThenThan(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const a = s.tokens[i]!;
      const b = s.tokens[i + 1]!;
      if (!THEN_COMPARATIVES.has(a.lower) || b.lower !== 'then' || !adjacent(ctx.text, a, b))
        continue;
      c.add({
        ruleId: 'word-choice.then-than',
        category: 'word-choice',
        severity: 'warning',
        title: 'Use “than” in a comparison',
        start: a.start,
        end: b.end,
        sentenceIndex: s.index,
        observation: `“${a.text} ${b.text}” compares two things, so the conjunction “than” is needed.`,
        suggestion: `${a.text} than`,
        explanation:
          '“Than” introduces the second part of a comparison. “Then” refers to time or sequence.',
        rule: 'Use “than” after a comparative word.',
        evidence: `Comparative “${a.lower}” directly followed by “then”.`,
        confidence: 'high',
        limitations: [
          '“Then” used as a sequencing adverb outside comparative patterns is not flagged.',
        ],
      });
    }
  }
}

function ruleLoseLoose(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    for (let i = 1; i < s.tokens.length; i += 1) {
      const prev = s.tokens[i - 1]!;
      const token = s.tokens[i]!;
      if (
        !LOOSE_PRECEDERS.has(prev.lower) ||
        token.lower !== 'loose' ||
        !adjacent(ctx.text, prev, token)
      )
        continue;
      c.add({
        ruleId: 'word-choice.lose-loose',
        category: 'word-choice',
        severity: 'warning',
        title: 'Use the verb “lose”',
        start: token.start,
        end: token.end,
        sentenceIndex: s.index,
        observation: `“${prev.text} ${token.text}” needs the verb “lose”, not the adjective “loose”.`,
        suggestion: matchCase(token.text, 'lose'),
        explanation:
          '“Lose” is a verb meaning to no longer have something. “Loose” is usually an adjective meaning not tight.',
        rule: 'Use “lose” after modal verbs, “to” and negated auxiliaries.',
        evidence: `“loose” directly preceded by “${prev.lower}”.`,
        confidence: 'medium',
        limitations: ['The rare literary verb “loose” (release) is not distinguished.'],
      });
    }
  }
}

function ruleDoubleComparative(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const a = s.tokens[i]!;
      const b = s.tokens[i + 1]!;
      if (
        !['more', 'most'].includes(a.lower) ||
        !COMPARATIVES.has(b.lower) ||
        !adjacent(ctx.text, a, b)
      )
        continue;
      c.add({
        ruleId: 'word-choice.double-comparative',
        category: 'word-choice',
        severity: 'warning',
        title: 'Double comparative',
        start: a.start,
        end: b.end,
        sentenceIndex: s.index,
        observation: `“${a.text} ${b.text}” marks the comparative or superlative twice.`,
        suggestion: matchCase(b.text, b.lower),
        explanation:
          '“Better”, “easier” and similar words already express comparison, so they do not take “more” or “most”.',
        rule: 'Do not combine “more/most” with an -er comparative or irregular comparative.',
        evidence: `Matched “${a.lower} ${b.lower}”.`,
        confidence: 'high',
        limitations: ['Only the built-in list of common comparative forms is checked.'],
      });
    }
  }
}

function ruleBetweenYouAndI(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const t = s.tokens;
    for (let i = 0; i + 3 < t.length; i += 1) {
      if (
        t[i]!.lower === 'between' &&
        t[i + 1]!.lower === 'you' &&
        t[i + 2]!.lower === 'and' &&
        t[i + 3]!.lower === 'i' &&
        adjacent(ctx.text, t[i]!, t[i + 1]!) &&
        adjacent(ctx.text, t[i + 1]!, t[i + 2]!) &&
        adjacent(ctx.text, t[i + 2]!, t[i + 3]!)
      ) {
        c.add({
          ruleId: 'grammar.between-you-and-i',
          category: 'grammar',
          severity: 'suggestion',
          title: 'Use the object pronoun “me” after “between”',
          start: t[i]!.start,
          end: t[i + 3]!.end,
          sentenceIndex: s.index,
          observation:
            '“Between” is a preposition, so the pronoun following it takes the object form.',
          suggestion: `${t[i]!.text} you and me`,
          explanation:
            'Prepositions such as “between” take object pronouns: “between you and me”. “I” is a subject pronoun.',
          rule: 'Use object pronouns after prepositions.',
          evidence: 'Matched the fixed sequence “between you and I”.',
          confidence: 'high',
          limitations: ['Formal prescriptive rule; some informal speech uses “between you and I”.'],
        });
      }
    }
  }
}

function expectedArticle(nextLower: string): 'a' | 'an' {
  if (nextLower.length === 1) return AN_LETTERS.has(nextLower) ? 'an' : 'a';
  if (CONSONANT_SOUND_VOWEL_START.test(nextLower)) return 'a';
  if (/^[aeiou]/.test(nextLower)) return 'an';
  if (SILENT_H_START.test(nextLower)) return 'an';
  return 'a';
}

function ruleArticles(ctx: { text: string; sentences: SentenceSpan[] }, c: FindingCollector): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const article = s.tokens[i]!;
      const next = s.tokens[i + 1]!;
      if (!['a', 'an'].includes(article.lower)) continue;
      if (!['a', 'an', 'A', 'An'].includes(article.text)) continue;
      if (!adjacent(ctx.text, article, next)) continue;
      // Proper nouns, acronyms and numbers have pronunciation-dependent articles; skip them.
      if (!/^[a-z]+$/.test(next.text)) continue;
      const expected = expectedArticle(next.text);
      if (expected === article.lower) continue;
      const formatted = matchCase(article.text, expected);
      c.add({
        ruleId: 'grammar.article-a-an',
        category: 'grammar',
        severity: 'warning',
        title: `Use “${expected}” before “${next.text}”`,
        start: article.start,
        end: next.end,
        sentenceIndex: s.index,
        observation: `“${article.text} ${next.text}” uses the wrong indefinite article for the usual pronunciation of “${next.text}”.`,
        suggestion: `${formatted} ${next.text}`,
        explanation:
          'Choose “a” before a consonant sound and “an” before a vowel sound. Spelling alone can mislead: “a university” and “an hour” follow the spoken sound.',
        rule: 'Match the indefinite article to the initial sound of the following word.',
        evidence: `Article “${article.lower}” directly precedes “${next.text}”, whose expected article is “${expected}”.`,
        confidence: 'medium',
        limitations: [
          'Capitalised words, acronyms and numbers are skipped because their pronunciation varies.',
          'Unlisted loanwords and disputed cases such as “an historic” are intentionally skipped.',
        ],
      });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Grammar                                                                    */
/* -------------------------------------------------------------------------- */

function addThirdPersonSuggestion(base: string): string {
  return thirdPerson(base);
}

function rulePronounBaseVerb(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const pronoun = tokens[i]!;
      const verb = tokens[i + 1]!;
      if (!PRONOUNS_HE_SHE_IT.has(pronoun.lower) || !baseVerbSet.has(verb.lower)) continue;
      if (!adjacent(ctx.text, pronoun, verb)) continue;
      if (verb.lower === 'be') continue;
      if (verb.lower === 'need' || verb.lower === 'dare') {
        if (tokens[i + 2]?.lower === 'not' && adjacent(ctx.text, verb, tokens[i + 2]!)) continue;
      }
      const previous = i > 0 ? tokens[i - 1]!.lower : '';
      if (AUX_BEFORE_SUBJECT.has(previous)) continue;
      if ((verb.lower === 'have' || verb.lower === 'do') && SUBJUNCTIVE_TRIGGERS.has(previous))
        continue;
      const suggestionVerb = addThirdPersonSuggestion(verb.lower);
      const replacement = `${pronoun.text} ${matchCase(verb.text, suggestionVerb)}`;
      c.add({
        ruleId: 'grammar.subject-verb.pronoun-base',
        category: 'grammar',
        severity: 'warning',
        title: 'Subject and verb do not agree',
        start: pronoun.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `The third-person singular pronoun “${pronoun.text}” is followed by the base verb “${verb.text}”.`,
        suggestion: replacement,
        explanation: `In the present simple, he, she and it take the third-person singular form “${suggestionVerb}”.`,
        rule: 'Third-person singular subjects take a third-person singular verb in the present simple.',
        evidence: `Pronoun “${pronoun.lower}” directly followed by base verb “${verb.lower}”.`,
        confidence: 'high',
        limitations: [
          'Only common base verbs in the built-in list are checked; singular noun subjects are not analysed.',
          'Subjunctive and modal uses of “be” are excluded, and “need/dare not” are skipped.',
        ],
      });
    }
  }
}

function rulePronounThirdPerson(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const pronoun = tokens[i]!;
      const verb = tokens[i + 1]!;
      if (!PRONOUNS_I_YOU_WE_THEY.has(pronoun.lower)) continue;
      if (!adjacent(ctx.text, pronoun, verb)) continue;
      let replacement: string | null = null;
      const lower = verb.lower;
      if (pronoun.lower === 'i') {
        if (['is', 'are', 'am'].includes(lower)) replacement = lower === 'am' ? null : 'am';
        else if (lower === 'has') replacement = 'have';
        else if (lower === 'does') replacement = 'do';
        else if (lower === 'goes') replacement = 'go';
        else if (THIRD_PERSON_TO_BASE.has(lower)) replacement = THIRD_PERSON_TO_BASE.get(lower)!;
        else if (lower === 'was') replacement = null;
      } else {
        if (['is', 'am'].includes(lower)) replacement = 'are';
        else if (lower === 'was') replacement = 'were';
        else if (lower === 'has') replacement = 'have';
        else if (lower === 'does') replacement = 'do';
        else if (lower === 'goes') replacement = 'go';
        else if (THIRD_PERSON_TO_BASE.has(lower)) {
          const base = THIRD_PERSON_TO_BASE.get(lower)!;
          if (base !== 'be') replacement = base;
          if (lower === 'is') replacement = 'are';
        }
      }
      if (!replacement) continue;
      c.add({
        ruleId: 'grammar.subject-verb.pronoun-third-person',
        category: 'grammar',
        severity: 'warning',
        title: 'Subject and verb do not agree',
        start: pronoun.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `The subject pronoun “${pronoun.text}” is followed by the third-person singular verb form “${verb.text}”.`,
        suggestion: `${pronoun.text} ${matchCase(verb.text, replacement)}`,
        explanation: `With “${pronoun.lower}”, the present-tense verb should be the base form “${replacement}” (or the appropriate form of “be”).`,
        rule: 'Plural subjects and I/you take the base verb form; I takes “am”, and you/we/they take “are” or “were”.',
        evidence: `Pronoun “${pronoun.lower}” directly followed by “${verb.lower}”.`,
        confidence: 'high',
        limitations: [
          'Only common verbs in the built-in map are checked; noun subjects are not analysed.',
          'Nonstandard dialect forms such as “you was” are flagged against standard written English.',
          'Past-tense “was” is not flagged after “I”, and subjunctive “I were” is not evaluated.',
        ],
      });
    }
  }
}

function ruleIndefinitePronouns(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const pronoun = tokens[i]!;
      const verb = tokens[i + 1]!;
      if (!INDEFINITE_PRONOUNS.has(pronoun.lower) || !adjacent(ctx.text, pronoun, verb)) continue;
      const fix = INDEFINITE_FIX[verb.lower];
      if (!fix) continue;
      c.add({
        ruleId: 'grammar.subject-verb.indefinite-pronoun',
        category: 'grammar',
        severity: 'warning',
        title: 'Indefinite pronoun takes a singular verb',
        start: pronoun.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `The indefinite pronoun “${pronoun.text}” is followed by the plural verb form “${verb.text}”.`,
        suggestion: `${pronoun.text} ${matchCase(verb.text, fix)}`,
        explanation:
          'In standard English, indefinite pronouns such as “everyone”, “someone” and “nobody” are grammatically singular.',
        rule: 'Use a singular verb after everyone, everybody, someone, somebody, anyone, anybody and nobody.',
        evidence: `Indefinite pronoun “${pronoun.lower}” directly followed by “${verb.lower}”.`,
        confidence: 'high',
        limitations: [
          'Only present/past forms of be, have and do are handled; “no one” written as two words is not analysed.',
        ],
      });
    }
  }
}

function ruleThereIsPlural(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 0; i < tokens.length - 2; i += 1) {
      const there = tokens[i]!;
      const be = tokens[i + 1]!;
      const quantifier = tokens[i + 2]!;
      if (there.lower !== 'there' || !['is', 'was'].includes(be.lower)) continue;
      if (!THERE_PLURAL_QUANTIFIERS.has(quantifier.lower)) continue;
      if (!adjacent(ctx.text, there, be) || !adjacent(ctx.text, be, quantifier)) continue;
      const replacement = be.lower === 'is' ? 'are' : 'were';
      c.add({
        ruleId: 'grammar.subject-verb.there-is-plural',
        category: 'grammar',
        severity: 'warning',
        title: '“There is/was” with a plural quantity',
        start: there.start,
        end: quantifier.end,
        sentenceIndex: s.index,
        observation: `“${there.text} ${be.text}” is followed by the quantity expression “${quantifier.text}”, which takes a plural verb.`,
        suggestion: `${there.text} ${matchCase(be.text, replacement)} ${quantifier.text}`,
        explanation:
          'In “there is/are” constructions, the verb agrees with the noun phrase that follows it. Quantity expressions such as “many” and “several” are plural.',
        rule: 'Use “there are/were” before many, several, few, both and plural numbers.',
        evidence: `Matched “there ${be.lower} ${quantifier.lower}”.`,
        confidence: 'high',
        limitations: [
          'Only a fixed set of quantity words is checked; “a lot of” and noun phrases are not evaluated.',
        ],
      });
    }
  }
}

function ruleModalBase(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 1; i < tokens.length - 1; i += 1) {
      const modal = tokens[i]!;
      const verb = tokens[i + 1]!;
      const prev = tokens[i - 1]!;
      if (!MODALS.has(modal.lower)) continue;
      if (!adjacent(ctx.text, modal, verb)) continue;
      if (DETERMINERS.has(prev.lower)) continue;
      const base = PAST_TO_BASE[verb.lower] ?? THIRD_PERSON_TO_BASE.get(verb.lower) ?? null;
      if (!base) continue;
      if (modal.lower === 'must' && verb.lower === 'needs') continue;
      c.add({
        ruleId: 'grammar.modal-base-form',
        category: 'grammar',
        severity: 'warning',
        title: 'Modal verb should be followed by a base verb',
        start: modal.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `The modal verb “${modal.text}” is followed by the finite form “${verb.text}”.`,
        suggestion: `${modal.text} ${matchCase(verb.text, base)}`,
        explanation:
          'Modal verbs (can, could, will, would, shall, should, may, might, must) are followed by the base form of the verb without -s or past-tense inflection.',
        rule: 'Use a base verb after a modal auxiliary.',
        evidence: `Modal “${modal.lower}” directly followed by “${verb.lower}”.`,
        confidence: 'medium',
        limitations: [
          'Only common irregular past forms and third-person forms in the built-in maps are checked.',
          'The noun uses of “will” and “can” are excluded only when preceded by a determiner.',
        ],
      });
    }
  }
}

function ruleDoSupport(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const tokens = s.tokens;
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const aux = tokens[i]!;
      if (!DO_AUX.has(aux.lower)) continue;
      const next = tokens[i + 1]!;
      if (!adjacent(ctx.text, aux, next)) continue;

      // Direct: "didn't went", "did went"
      if (PAST_TO_BASE[next.lower]) {
        const base = PAST_TO_BASE[next.lower]!;
        c.add({
          ruleId: 'grammar.do-support-base-form',
          category: 'grammar',
          severity: 'warning',
          title: 'Use the base verb after do/does/did',
          start: aux.start,
          end: next.end,
          sentenceIndex: s.index,
          observation: `“${aux.text}” is followed directly by the past form “${next.text}”.`,
          suggestion: `${aux.text} ${matchCase(next.text, base)}`,
          explanation:
            'When “do”, “does” or “did” carries the tense, the main verb stays in its base form.',
          rule: 'Use the base form of the main verb after do-support auxiliaries.',
          evidence: `Auxiliary “${aux.lower}” directly followed by past form “${next.lower}”.`,
          confidence: 'high',
          limitations: [
            'Only common irregular past forms in the built-in map are checked for the direct pattern.',
          ],
        });
        continue;
      }

      // Direct third-person form after do/does: "She doesn't likes it", "They don't runs".
      if (aux.lower !== 'did' && aux.lower !== "didn't" && next.lower !== 'is') {
        const base = THIRD_PERSON_TO_BASE.get(next.lower);
        if (base) {
          c.add({
            ruleId: 'grammar.do-support-base-form',
            category: 'grammar',
            severity: 'warning',
            title: 'Use the base verb after do/does/did',
            start: aux.start,
            end: next.end,
            sentenceIndex: s.index,
            observation: `“${aux.text}” is followed directly by the inflected form “${next.text}”.`,
            suggestion: `${aux.text} ${matchCase(next.text, base)}`,
            explanation:
              'When “do” or “does” carries the tense and agreement, the main verb stays in its base form.',
            rule: 'Use the base form of the main verb after do-support auxiliaries.',
            evidence: `Auxiliary “${aux.lower}” directly followed by third-person form “${next.lower}”.`,
            confidence: 'high',
            limitations: [
              'Only common verbs in the built-in map are checked for the direct third-person pattern.',
            ],
          });
          continue;
        }
      }

      const pronoun = next;
      const verb = tokens[i + 2];
      if (!verb || !['i', 'you', 'he', 'she', 'it', 'we', 'they'].includes(pronoun.lower)) continue;
      if (!adjacent(ctx.text, pronoun, verb) || !adjacent(ctx.text, aux, pronoun)) continue;
      let base: string | null;
      if (aux.lower === 'did' || aux.lower === "didn't") {
        base = PAST_TO_BASE[verb.lower] ?? null;
      } else {
        base = THIRD_PERSON_TO_BASE.get(verb.lower) ?? null;
        if (['is', 'am', 'are', 'was', 'were'].includes(verb.lower)) base = 'be';
        if (verb.lower === 'has') base = 'have';
      }
      if (!base) continue;
      c.add({
        ruleId: 'grammar.do-support-base-form',
        category: 'grammar',
        severity: 'warning',
        title: 'Use the base verb after do/does/did',
        start: aux.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `In “${aux.text} ${pronoun.text} ${verb.text}”, the main verb is inflected even though “${aux.text}” already carries tense and agreement.`,
        suggestion: `${aux.text} ${pronoun.text} ${matchCase(verb.text, base)}`,
        explanation:
          'After “do”, “does” or “did” plus a subject, the main verb appears in its base form: “Did she go?”, “She doesn’t like it.”',
        rule: 'Use the base form of the main verb after do-support auxiliaries.',
        evidence: `Auxiliary “${aux.lower}” + subject “${pronoun.lower}” + inflected verb “${verb.lower}”.`,
        confidence: 'high',
        limitations: ['Only pronoun subjects and common verbs in the built-in maps are checked.'],
      });
    }
  }
}

function rulePerfectParticiple(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    for (let i = 0; i < s.tokens.length - 1; i += 1) {
      const aux = s.tokens[i]!;
      const verb = s.tokens[i + 1]!;
      if (!['have', 'has', 'had'].includes(aux.lower) || !adjacent(ctx.text, aux, verb)) continue;
      const participle = PAST_TO_PARTICIPLE[verb.lower];
      if (!participle) continue;
      c.add({
        ruleId: 'grammar.perfect-participle',
        category: 'grammar',
        severity: 'warning',
        title: 'Use the past participle after have/has/had',
        start: aux.start,
        end: verb.end,
        sentenceIndex: s.index,
        observation: `“${aux.text}” is followed by the past-tense form “${verb.text}” instead of a past participle.`,
        suggestion: `${aux.text} ${matchCase(verb.text, participle)}`,
        explanation:
          'Perfect tenses are formed with have/has/had + past participle: “have gone”, not “have went”.',
        rule: 'Use the past participle after have, has and had.',
        evidence: `Auxiliary “${aux.lower}” directly followed by past form “${verb.lower}”.`,
        confidence: 'high',
        limitations: [
          'Only common irregular verbs in the built-in map are checked; “have got” is intentionally excluded.',
        ],
      });
    }
  }
}

const PARTICIPLE_PATTERN =
  '(?:\\w+ed|been|gone|done|seen|eaten|written|taken|given|known|spoken|broken|chosen|driven|fallen|forgotten|gotten|begun|drunk|run|sung|swum|rung|shown|grown|thrown|drawn|become|come|made|found|left|kept|heard|felt|told|sold|sent|spent|built|lost|met|paid|said|brought|bought|caught|taught|thought|fought|understood|won|sat|stood|slept|fed|led|read|put|set|cut|let)';
const TIME_MARKER_PATTERN =
  '(?:yesterday|last\\s+(?:night|week|month|year|summer|winter|spring|autumn|fall)|(?:a|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)\\s+(?:days?|weeks?|months?|years?)\\s+ago)';

function rulePresentPerfectWithFinishedTime(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  const startWithComma = new RegExp(
    `^${TIME_MARKER_PATTERN}(?!['’]s)\\s*,\\s*(?:[A-Za-z]+\\s+){1,3}?(?:have|has)\\s+${PARTICIPLE_PATTERN}\\b`,
    'i',
  );
  const startWithoutComma = new RegExp(
    `^${TIME_MARKER_PATTERN}(?!['’]s)\\s+(?:i|you|he|she|it|we|they|the\\s+\\w+|my\\s+\\w+|our\\s+\\w+|his\\s+\\w+|her\\s+\\w+|their\\s+\\w+|this\\s+\\w+)\\s+(?:have|has)\\s+${PARTICIPLE_PATTERN}\\b`,
    'i',
  );
  const endPattern = new RegExp(
    `\\b(have|has)\\s+${PARTICIPLE_PATTERN}\\b((?:\\s+[A-Za-z]+){0,4}?)\\s+${TIME_MARKER_PATTERN}\\s*[.!?]?\\s*$`,
    'i',
  );

  for (const s of ctx.sentences) {
    let startMatch = startWithComma.exec(s.text) ?? startWithoutComma.exec(s.text);
    let matchedText = startMatch?.[0] ?? '';
    if (!startMatch) {
      const endMatch = endPattern.exec(s.text);
      if (endMatch) {
        const between = endMatch[2] ?? '';
        const betweenTokens = between.match(/[A-Za-z]+/g) ?? [];
        if (betweenTokens.some((word) => END_MARKER_BLOCKERS.has(word.toLowerCase()))) continue;
        startMatch = endMatch;
        matchedText = endMatch[0];
      }
    }
    if (!startMatch) continue;
    c.add({
      ruleId: 'grammar.tense.present-perfect-finished-time',
      category: 'grammar',
      severity: 'warning',
      title: 'Present perfect with a finished past time',
      start: s.start + startMatch.index,
      end: s.start + startMatch.index + matchedText.trimEnd().length,
      sentenceIndex: s.index,
      observation:
        'A present-perfect verb (have/has + past participle) is used with an expression that names a finished past time.',
      suggestion: 'Use the simple past with a finished past time expression.',
      explanation:
        'In standard English, the present perfect connects a past action to the present and is not normally used with a definite finished-time expression such as “yesterday” or “last week”. Use the simple past for a completed action at a finished time.',
      rule: 'Do not combine present perfect with yesterday, last week/month/year, or an ago phrase in the same simple clause.',
      evidence: `Matched the finished-time expression together with have/has + past participle in one clause.`,
      confidence: 'medium',
      limitations: [
        'Only single-sentence clauses with explicit time markers at the start or end are checked.',
        'Past time implied by surrounding sentences is not detected; relative clauses after the object are skipped.',
      ],
    });
  }
}

function ruleLongSentence(
  ctx: { text: string; sentences: SentenceSpan[] },
  c: FindingCollector,
): void {
  for (const s of ctx.sentences) {
    const count = s.tokens.length;
    if (count <= 40) continue;
    c.add({
      ruleId: 'structure.long-sentence',
      category: 'structure',
      severity: 'info',
      title: 'Long sentence may be hard to follow',
      start: s.start,
      end: s.end,
      sentenceIndex: s.index,
      observation: `This sentence contains ${count} words.`,
      suggestion:
        'Consider splitting the sentence into shorter sentences, one main idea at a time.',
      explanation:
        'Long sentences are not automatically incorrect, but they place more demands on working memory and can hide unclear connections between ideas.',
      rule: 'Readability observation: sentences over 40 words are flagged for review.',
      evidence: `${count} word tokens exceed the 40-word review threshold.`,
      confidence: 'high',
      limitations: [
        'This is an optional style observation, not a grammar error; the 40-word threshold is a heuristic.',
      ],
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Public entry point                                                         */
/* -------------------------------------------------------------------------- */

export interface GrammarRunResult {
  findings: Finding[];
  omitted: number;
}

export function runGrammarRules(parsed: ParsedText, maxFindings: number): GrammarRunResult {
  const collector = new FindingCollector(parsed.text);
  const ctx = {
    text: parsed.text,
    sentences: parsed.sentences,
    paragraphs: parsed.paragraphs,
  };
  ruleSentenceCapitalization(ctx, collector);
  rulePronounI(ctx, collector);
  ruleSpacing(ctx, collector);
  ruleMissingTerminalPunctuation(ctx, collector);
  ruleSpelling(ctx, collector);
  ruleRepeatedWords(ctx, collector);
  ruleArticles(ctx, collector);
  ruleModalOf(ctx, collector);
  ruleThereTheirTheyre(ctx, collector);
  ruleYourYoure(ctx, collector);
  ruleItsIts(ctx, collector);
  ruleToToo(ctx, collector);
  ruleThenThan(ctx, collector);
  ruleLoseLoose(ctx, collector);
  ruleDoubleComparative(ctx, collector);
  ruleBetweenYouAndI(ctx, collector);
  rulePronounBaseVerb(ctx, collector);
  rulePronounThirdPerson(ctx, collector);
  ruleIndefinitePronouns(ctx, collector);
  ruleThereIsPlural(ctx, collector);
  ruleModalBase(ctx, collector);
  ruleDoSupport(ctx, collector);
  rulePerfectParticiple(ctx, collector);
  rulePresentPerfectWithFinishedTime(ctx, collector);
  ruleLongSentence(ctx, collector);
  return collector.finalize(maxFindings);
}
