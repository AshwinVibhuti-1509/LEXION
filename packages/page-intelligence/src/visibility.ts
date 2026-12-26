import { cleanText, safeSlice } from './text';

/**
 * Shared visibility and exclusion policy for every extraction and context path.
 *
 * Private, hidden, inert, scripting and boilerplate subtrees are excluded at the
 * element level so descendants never leak into blocks, selection context, form
 * labels, lists, tables, preformatted text or analysis representations.
 */

export const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
  'BASE',
  'IFRAME',
  'FRAME',
  'OBJECT',
  'EMBED',
  'CANVAS',
  'AUDIO',
  'VIDEO',
  'SOURCE',
  'TRACK',
  'MAP',
  'AREA',
  'SVG',
  'DATALIST',
]);

export const INLINE_TAGS = new Set([
  'A',
  'ABBR',
  'B',
  'BDI',
  'BDO',
  'BR',
  'CITE',
  'CODE',
  'DATA',
  'DEL',
  'DFN',
  'EM',
  'I',
  'IMG',
  'INS',
  'KBD',
  'MARK',
  'Q',
  'RP',
  'RT',
  'RUBY',
  'S',
  'SAMP',
  'SMALL',
  'SPAN',
  'STRONG',
  'SUB',
  'SUP',
  'TIME',
  'U',
  'VAR',
  'WBR',
]);

export const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'CAPTION',
  'DD',
  'DETAILS',
  'DIALOG',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HGROUP',
  'HR',
  'LABEL',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'UL',
]);

export const HANDLED_OR_BLOCK_TAGS = new Set([
  ...BLOCK_TAGS,
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'BUTTON',
  'OUTPUT',
]);

export const BLOCK_FORMING_SELECTOR =
  'p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, section, article, blockquote, pre, dl, figure, form';

/**
 * Whole-token boilerplate markers (class or id). Matches names such as
 * “skip-link”, “cookie-banner” or “cookie_notice”, including prefixed or
 * suffixed variants like “site-cookie-banner”.
 */
export const BOILERPLATE_TOKEN =
  /(?:^|[\s_-])(?:skip-link|skip-to-content|skip-nav|cookie-banner|cookie-consent|cookie-notice|consent-banner|gdpr-banner)(?:$|[\s_-])/i;

export const SENSITIVE_AUTOCOMPLETE =
  /(^|\s)(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp|cc-name|cc-type)(\s|$)/i;

export function isSensitiveControlElement(el: Element): boolean {
  try {
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'hidden' || type === 'password') return true;
    }
    const autocomplete = el.getAttribute('autocomplete') ?? '';
    if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
    const name = `${el.getAttribute('name') ?? ''} ${el.getAttribute('id') ?? ''}`.toLowerCase();
    return /\b(password|passwd|passcode|otp|one-time-code|cc-number|cvv|cvc|credit-card)\b/.test(
      name,
    );
  } catch {
    return true;
  }
}

export interface CollectTextOptions {
  /** Preserve line breaks (used for preformatted blocks and selection text). */
  preserveNewlines?: boolean;
  /** Maximum element nodes inspected while collecting text. */
  maxNodes?: number;
}

export interface CollectedText {
  text: string;
  truncated: boolean;
  visited: number;
}

/**
 * Per-document visibility helper with a computed-style cache. All document
 * reads go through this class so hidden/private rules stay consistent.
 */
export class DomVisibility {
  private readonly win: Window | null;
  private readonly doc: Document;
  private hasStyleSheets: boolean;
  private styleCache = new WeakMap<
    Element,
    { style: CSSStyleDeclaration | null; signature: string }
  >();

  constructor(doc: Document) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.hasStyleSheets = this.detectStyleSheets();
  }

  private detectStyleSheets(): boolean {
    try {
      if (this.doc.querySelector('style, link[rel~="stylesheet" i]') !== null) return true;
      const adopted = (this.doc as Document & { adoptedStyleSheets?: unknown[] })
        .adoptedStyleSheets;
      return Array.isArray(adopted) && adopted.length > 0;
    } catch {
      // If inspection fails, fall back to computed styles.
      return true;
    }
  }

  /** Drops cached computed styles so later checks observe DOM/style mutations. */
  clearStyleCache(): void {
    this.styleCache = new WeakMap();
    this.hasStyleSheets = this.detectStyleSheets();
  }

  private styleSignature(el: Element): string {
    try {
      const attributes = el.attributes;
      if (!attributes || attributes.length === 0) return '';
      const parts: string[] = [];
      const count = Math.min(attributes.length, 48);
      for (let index = 0; index < count; index += 1) {
        const attribute = attributes.item(index);
        if (!attribute) continue;
        const value =
          attribute.value.length > 160 ? attribute.value.slice(0, 160) : attribute.value;
        parts.push(`${attribute.name}=${value}`);
      }
      parts.sort();
      return parts.join('\u0001');
    } catch {
      return `unreadable-${Date.now()}`;
    }
  }

  styleOf(el: Element): CSSStyleDeclaration | null {
    const cached = this.styleCache.get(el);
    const signature = this.styleSignature(el);
    if (cached && cached.signature === signature) return cached.style;
    let style: CSSStyleDeclaration | null;
    try {
      if (!this.hasStyleSheets) {
        // No document stylesheets exist, so computed hiding rules can only come
        // from inline styles (attribute-level hidden/inert checks happen before
        // this call). This avoids jsdom's expensive getComputedStyle path for
        // plain elements while remaining exact for stylesheet-free documents.
        const inline = (el as HTMLElement).style as CSSStyleDeclaration | undefined;
        style = inline ?? null;
      } else {
        style = this.win ? this.win.getComputedStyle(el) : null;
      }
    } catch {
      style = null;
    }
    this.styleCache.set(el, { style, signature });
    return style;
  }

  displayOf(el: Element): string {
    const style = this.styleOf(el);
    return style?.display ?? '';
  }

  /**
   * Returns true when this element itself is hidden, inert, private, boilerplate
   * or otherwise excluded. Ancestors are checked separately by walkers or via
   * `isNodeInExcludedSubtree`.
   */
  isExcluded(el: Element): boolean {
    // HTML elements report upper-case tag names, while SVG/MathML elements report
    // lower-case names, so normalise before consulting the skip list.
    const tag = el.tagName.toUpperCase();
    if (SKIP_TAGS.has(tag)) return true;
    if (
      el.hasAttribute('hidden') ||
      el.hasAttribute('inert') ||
      el.hasAttribute('data-lexion-ignore') ||
      el.hasAttribute('data-lexion-private') ||
      (el.getAttribute('aria-hidden') ?? '').trim().toLowerCase() === 'true'
    ) {
      return true;
    }
    // Conservative boilerplate reduction: skip links and cookie/consent banners
    // are navigation chrome, never page content. Only explicit, whole-token
    // class/id names are matched so ordinary content is not hidden by accident.
    const classAndId = `${el.getAttribute('class') ?? ''} ${el.getAttribute('id') ?? ''}`;
    if (classAndId.trim() && BOILERPLATE_TOKEN.test(classAndId)) return true;
    if (tag === 'DIALOG' && !el.hasAttribute('open')) return true;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'hidden') return true;
    }
    const style = this.styleOf(el);
    if (!style) return false;
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      style.contentVisibility === 'hidden'
    ) {
      return true;
    }
    const opacity = style.opacity;
    if (opacity !== '' && opacity !== undefined && Number(opacity) === 0) return true;
    return false;
  }

  /** Checks ancestors strictly above `el`, optionally stopping before `stopAt`. */
  isAncestorExcluded(el: Element, stopAt?: Element | null): boolean {
    let cursor: Element | null = el.parentElement;
    while (cursor) {
      if (this.isExcluded(cursor)) return true;
      if (cursor === stopAt) break;
      cursor = cursor.parentElement;
    }
    return false;
  }

  /** Checks a node or any of its ancestors. */
  isNodeInExcludedSubtree(node: Node | null): boolean {
    if (!node) return false;
    if (node.nodeType === 1) {
      const el = node as Element;
      return this.isExcluded(el) || this.isAncestorExcluded(el);
    }
    const parent = node.parentElement;
    if (parent) return this.isExcluded(parent) || this.isAncestorExcluded(parent);
    return false;
  }

  isInlineLike(el: Element): boolean {
    const tag = el.tagName;
    if (HANDLED_OR_BLOCK_TAGS.has(tag)) return false;
    const display = this.displayOf(el);
    if (INLINE_TAGS.has(tag)) {
      return display === '' || display.startsWith('inline') || display === 'contents';
    }
    // Inline-level boxes (including inline-block/inline-flex) are collected as
    // bounded inline text. Avoid scanning their descendants with querySelector,
    // which would be unbounded on adversarial subtrees.
    if (display === 'inline' || display.startsWith('inline')) return true;
    return false;
  }

  /**
   * Collects bounded visible text from a node, skipping every excluded subtree.
   * Never reads descendants of hidden/private/inert elements and never touches
   * form control values.
   */
  collectText(root: Node, limit: number, options: CollectTextOptions = {}): CollectedText {
    const maxLength = Math.max(0, Math.floor(limit));
    const maxNodes = Math.max(1, Math.floor(options.maxNodes ?? 3_000));
    const preserve = options.preserveNewlines === true;
    let raw = '';
    let visited = 0;
    let truncated = false;
    let stopped = false;

    const append = (value: string): void => {
      if (!value || stopped) return;
      const room = maxLength - raw.length;
      if (room <= 0) {
        truncated = true;
        stopped = true;
        return;
      }
      if (value.length > room) {
        raw += safeSlice(value, room);
        truncated = true;
        stopped = true;
      } else {
        raw += value;
      }
    };

    const visit = (node: Node, depth: number): void => {
      if (stopped) return;
      if (node.nodeType === 3) {
        if (this.isNodeInExcludedSubtree(node.parentElement)) return;
        append((node as Text).data ?? '');
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      if (this.isExcluded(el)) return;
      visited += 1;
      if (visited > maxNodes) {
        truncated = true;
        stopped = true;
        return;
      }
      if (depth > 64) {
        truncated = true;
        return;
      }
      const tag = el.tagName;
      if (tag === 'BR') {
        append(preserve ? '\n' : ' ');
        return;
      }
      if (tag === 'IMG') {
        const alt = el.getAttribute('alt');
        if (alt && alt.trim()) append(` ${safeSlice(alt.trim(), 300)} `);
        return;
      }
      if (
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        tag === 'BUTTON' ||
        tag === 'OUTPUT'
      ) {
        return;
      }
      let child: Node | null;
      try {
        child = el.firstChild;
      } catch {
        return;
      }
      while (child && !stopped) {
        const next = child.nextSibling;
        visit(child, depth + 1);
        child = next;
      }
      if (!stopped && !preserve && BLOCK_TAGS.has(tag)) append(' ');
    };

    try {
      visit(root, 0);
    } catch {
      // Return whatever bounded text was collected.
    }
    const cleaned = cleanText(raw, { preserveNewlines: preserve });
    const text = safeSlice(cleaned, maxLength);
    return { text, truncated: truncated || cleaned.length > maxLength, visited };
  }
}
