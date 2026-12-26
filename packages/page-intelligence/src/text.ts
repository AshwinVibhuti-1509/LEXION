/** Text normalisation and URL sanitisation shared by extraction and language analysis. */

const CONTROL_AND_BIDI =
  // eslint-disable-next-line no-control-regex -- deliberately strips ASCII control characters from untrusted input
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;
// A range or truncation may cut a surrogate pair in half; drop lone surrogates
// so extracted text is always well-formed Unicode.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function cleanText(input: string, options: { preserveNewlines?: boolean } = {}): string {
  const text = input
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_AND_BIDI, '')
    .replace(LONE_SURROGATE, '');
  if (options.preserveNewlines) {
    return text
      .split('\n')
      .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

/** UTF-16 safe slice that never leaves half of a surrogate pair behind. */
export function safeSlice(text: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (text.length <= maxLength) return text;
  let end = maxLength;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return text.slice(0, end);
}

export function truncateText(
  text: string,
  maxLength: number,
  mode: 'word' | 'hard' = 'word',
): { text: string; truncated: boolean } {
  if (text.length <= maxLength) return { text, truncated: false };
  if (maxLength <= 0) return { text: '', truncated: true };
  if (mode === 'hard') return { text: safeSlice(text, maxLength), truncated: true };
  const slice = safeSlice(text, maxLength);
  const lastWhitespace = slice.lastIndexOf(' ');
  const cut = lastWhitespace > maxLength * 0.7 ? slice.slice(0, lastWhitespace) : slice;
  return { text: cut.trimEnd() || safeSlice(text, maxLength), truncated: true };
}

/**
 * Removes credentials, query strings and fragments. Query parameters often carry
 * search terms or tokens, so history records only origin + path.
 */
export function sanitizeUrlForRecord(rawUrl: string, maxLength = 2048): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return safeSlice(`${url.origin}${url.pathname}`, maxLength);
    }
    if (url.protocol === 'file:') return 'file://';
    return safeSlice(`${url.protocol}//${url.host}`, maxLength);
  } catch {
    return safeSlice(trimmed.replace(/[?#].*$/, ''), maxLength);
  }
}

export interface PageAccessAssessment {
  supported: boolean;
  restriction: string | null;
  reasonCode: 'OK' | 'UNSUPPORTED_SCHEME' | 'BROWSER_STORE' | 'PDF_DOCUMENT' | 'INVALID_URL';
}

/** Conservative, user-facing classification of pages the extension can inspect. */
export function assessPageAccessibility(rawUrl: string): PageAccessAssessment {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      supported: false,
      reasonCode: 'INVALID_URL',
      restriction: 'This page does not have a valid web address that LEXION can inspect.',
    };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      supported: false,
      reasonCode: 'UNSUPPORTED_SCHEME',
      restriction:
        'Browser-internal pages, extension pages and local files cannot be inspected. Open a regular http(s) webpage.',
    };
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if (
    host === 'chromewebstore.google.com' ||
    (host === 'chrome.google.com' && path.startsWith('/webstore')) ||
    (host === 'microsoftedge.microsoft.com' && path.startsWith('/addons'))
  ) {
    return {
      supported: false,
      reasonCode: 'BROWSER_STORE',
      restriction: 'Browser extension stores block page inspection by design.',
    };
  }
  if (path.endsWith('.pdf')) {
    return {
      supported: false,
      reasonCode: 'PDF_DOCUMENT',
      restriction: 'PDF documents are not supported by webpage analysis in this milestone.',
    };
  }
  return { supported: true, reasonCode: 'OK', restriction: null };
}
