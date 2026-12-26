/**
 * Privacy filtering for optional local AI assistance (M05).
 *
 * Text is bounded and common personal/credential patterns are replaced before
 * any provider sees it. This is defence in depth, not a guarantee that free
 * text contains no sensitive information: the UI discloses the selected
 * provider and only sends on an explicit user action.
 */

export const INFERENCE_INPUT_LIMITS = {
  inputText: 12_000,
  context: 6_000,
  question: 2_000,
} as const;

interface RedactionRule {
  category: string;
  pattern: RegExp;
  replacement: string;
}

const RULES: RedactionRule[] = [
  {
    category: 'url',
    pattern: /https?:\/\/[^\s<>"'`]+/gi,
    replacement: '[REDACTED_URL]',
  },
  {
    category: 'email',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    category: 'authorization',
    pattern: /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
    replacement: '[REDACTED_AUTHORIZATION]',
  },
  {
    category: 'secret-assignment',
    pattern:
      /\b(?:password|passwd|pwd|secret|token|api[_-]?key|authorization|otp|pin)\s*[:=]\s*["']?[^\s"',;]{2,}/gi,
    replacement: '[REDACTED_SECRET]',
  },
  {
    category: 'api-token',
    pattern: /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}\b/gi,
    replacement: '[REDACTED_TOKEN]',
  },
  {
    category: 'ip-address',
    pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
    replacement: '[REDACTED_IP]',
  },
  {
    category: 'payment-number',
    pattern: /\b(?:\d[ -]?){13,19}\b/g,
    replacement: '[REDACTED_NUMBER]',
  },
  {
    category: 'phone-number',
    pattern: /(?<!\w)\+?\d[\d ()-]{7,}\d(?!\w)/g,
    replacement: '[REDACTED_PHONE]',
  },
  {
    category: 'opaque-token',
    pattern: /\b[A-Za-z0-9_-]{32,}\b/g,
    replacement: '[REDACTED_OPAQUE]',
  },
];

export interface RedactionResult {
  text: string;
  categories: string[];
  totalRedactions: number;
}

export function redactSensitiveText(input: string): RedactionResult {
  let text = input;
  const categoryCounts = new Map<string, number>();
  for (const rule of RULES) {
    let count = 0;
    text = text.replace(rule.pattern, () => {
      count += 1;
      return rule.replacement;
    });
    if (count > 0) {
      categoryCounts.set(rule.category, (categoryCounts.get(rule.category) ?? 0) + count);
    }
  }
  return {
    text,
    categories: [...categoryCounts.keys()].sort(),
    totalRedactions: [...categoryCounts.values()].reduce((sum, count) => sum + count, 0),
  };
}

export interface FilteredInferenceFields {
  inputText: string;
  context?: string;
  question?: string;
}

export interface InferenceFilterResult {
  fields: FilteredInferenceFields;
  privacy: {
    totalRedactions: number;
    redactedCategories: string[];
    truncated: boolean;
    inputCharacters: number;
    boundedCharacters: number;
  };
}

function cleanControlCharacters(value: string): string {
  // Remove C0/C1 controls except newline and tab, then normalise line endings.
  let out = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (char === '\n' || char === '\t') out += char;
    else if (char === '\r') out += '\n';
    else if (code < 32 || (code >= 127 && code <= 159)) continue;
    else out += char;
  }
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function filterField(
  value: string | undefined,
  maxChars: number,
): {
  text: string | undefined;
  categories: string[];
  totalRedactions: number;
  truncated: boolean;
  inputCharacters: number;
} {
  if (value === undefined) {
    return {
      text: undefined,
      categories: [],
      totalRedactions: 0,
      truncated: false,
      inputCharacters: 0,
    };
  }
  const cleaned = cleanControlCharacters(value);
  const redacted = redactSensitiveText(cleaned);
  let text = redacted.text;
  let truncated = false;
  if (text.length > maxChars) {
    text = text.slice(0, maxChars).trimEnd();
    truncated = true;
  }
  return {
    text,
    categories: redacted.categories,
    totalRedactions: redacted.totalRedactions,
    truncated,
    inputCharacters: cleaned.length,
  };
}

export function filterInferenceInput(fields: {
  inputText: string;
  context?: string;
  question?: string;
}): InferenceFilterResult {
  const input = filterField(fields.inputText, INFERENCE_INPUT_LIMITS.inputText);
  const context = filterField(fields.context, INFERENCE_INPUT_LIMITS.context);
  const question = filterField(fields.question, INFERENCE_INPUT_LIMITS.question);
  const categories = new Set([...input.categories, ...context.categories, ...question.categories]);
  const truncated = input.truncated || context.truncated || question.truncated;
  const filtered: FilteredInferenceFields = {
    inputText: input.text ?? '',
  };
  if (context.text !== undefined) filtered.context = context.text;
  if (question.text !== undefined) filtered.question = question.text;
  const boundedCharacters =
    (input.text?.length ?? 0) + (context.text?.length ?? 0) + (question.text?.length ?? 0);
  return {
    fields: filtered,
    privacy: {
      totalRedactions: input.totalRedactions + context.totalRedactions + question.totalRedactions,
      redactedCategories: [...categories].sort(),
      truncated,
      inputCharacters: input.inputCharacters + context.inputCharacters + question.inputCharacters,
      boundedCharacters,
    },
  };
}
