import {
  DOCUMENT_SCHEMA_VERSION,
  LIMITS,
  type DocumentBlock,
  type DocumentBlockKind,
  type DocumentLimits,
  type DocumentStats,
  type ExtractionOptions,
  type FormControlKind,
  type PageDocument,
} from '@lexion/contracts';
import type { CapturedSelection } from './selection';
import { cleanText, countWords, safeSlice, sanitizeUrlForRecord } from './text';
import { BLOCK_TAGS, DomVisibility, isSensitiveControlElement } from './visibility';

const INLINE_TEXT_CAP = 4_000;

export interface ExtractionResourceBudget {
  /** Maximum DOM elements visited across preliminary analysis, traversal and inline collection. */
  maxVisitedNodes: number;
  /** Maximum nesting depth for block traversal. */
  maxDepth: number;
  /** Maximum element nodes inspected while collecting one inline or preformatted block. */
  maxInlineNodes: number;
  /** Maximum cumulative raw characters accepted into intermediate buffers. */
  maxIntermediateChars: number;
  /** Maximum wall-clock duration for one extraction; later content is omitted. */
  maxDurationMs: number;
}

export const DEFAULT_EXTRACTION_BUDGET: ExtractionResourceBudget = {
  maxVisitedNodes: 12_000,
  maxDepth: 64,
  maxInlineNodes: 3_000,
  maxIntermediateChars: 300_000,
  maxDurationMs: 2_500,
};

export interface ExtractionCancellationSignal {
  readonly aborted: boolean;
  readonly reason?: unknown;
}

export interface ExtractionRuntimeOptions {
  budget?: Partial<ExtractionResourceBudget>;
  signal?: ExtractionCancellationSignal;
  /** Async extraction yields to the event loop after this many traversal steps. */
  yieldEveryNodes?: number;
  /** Async extraction also yields when a time slice exceeds this many milliseconds. */
  timeSliceMs?: number;
}

export interface ExtractionReport {
  budget: ExtractionResourceBudget;
  visitedNodes: number;
  inlineNodesVisited: number;
  maxDepthReached: number;
  intermediateChars: number;
  outputChars: number;
  blocks: number;
  checkpoints: number;
  yields: number;
  elapsedMs: number;
  cancelled: boolean;
  stoppedBy: string | null;
  limitsHit: string[];
}

export interface ExtractionDetails {
  document: PageDocument;
  report: ExtractionReport;
}

export class ExtractionCancelledError extends Error {
  readonly code = 'EXTRACTION_CANCELLED' as const;
  /** Snapshot of the cooperative extraction report at cancellation time. */
  report?: ExtractionReport;

  constructor(message = 'Page extraction was cancelled before completion.') {
    super(message);
    this.name = 'ExtractionCancelledError';
  }
}

function clampOption(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.max(min, Math.min(max, fallback));
  }
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function normalizeBudget(
  partial: Partial<ExtractionResourceBudget> = {},
): ExtractionResourceBudget {
  const defaults = DEFAULT_EXTRACTION_BUDGET;
  return {
    maxVisitedNodes: clampOption(
      partial.maxVisitedNodes ?? defaults.maxVisitedNodes,
      100,
      200_000,
      defaults.maxVisitedNodes,
    ),
    maxDepth: clampOption(partial.maxDepth ?? defaults.maxDepth, 4, 512, defaults.maxDepth),
    maxInlineNodes: clampOption(
      partial.maxInlineNodes ?? defaults.maxInlineNodes,
      50,
      10_000,
      defaults.maxInlineNodes,
    ),
    maxIntermediateChars: clampOption(
      partial.maxIntermediateChars ?? defaults.maxIntermediateChars,
      1_000,
      5_000_000,
      defaults.maxIntermediateChars,
    ),
    maxDurationMs: clampOption(
      partial.maxDurationMs ?? defaults.maxDurationMs,
      1,
      60_000,
      defaults.maxDurationMs,
    ),
  };
}

export function createDefaultExtractionOptions(
  overrides: Partial<ExtractionOptions> = {},
): ExtractionOptions {
  return {
    scope: 'page',
    maxCharacters: LIMITS.defaultProcessingChars,
    maxBlocks: LIMITS.maxDocumentBlocks,
    maxListItems: LIMITS.maxListItems,
    maxTableRows: LIMITS.maxTableRows,
    maxTableColumns: LIMITS.maxTableColumns,
    ...overrides,
  };
}

interface BlockMeta {
  level?: number;
  listItems?: string[];
  tableRows?: string[][];
  formControlKind?: FormControlKind;
  preserveNewlines?: boolean;
}

function clampOptions(options: ExtractionOptions): ExtractionOptions {
  const defaults = createDefaultExtractionOptions();
  return {
    scope: options.scope === 'selection' ? 'selection' : 'page',
    maxCharacters: clampOption(
      options.maxCharacters,
      1_000,
      LIMITS.maxProcessingChars,
      defaults.maxCharacters,
    ),
    maxBlocks: clampOption(options.maxBlocks, 10, LIMITS.maxDocumentBlocks, defaults.maxBlocks),
    maxListItems: clampOption(options.maxListItems, 1, LIMITS.maxListItems, defaults.maxListItems),
    maxTableRows: clampOption(options.maxTableRows, 1, LIMITS.maxTableRows, defaults.maxTableRows),
    maxTableColumns: clampOption(
      options.maxTableColumns,
      1,
      LIMITS.maxTableColumns,
      defaults.maxTableColumns,
    ),
  };
}

class DomExtractor {
  private readonly blocks: DocumentBlock[] = [];
  private readonly seenKeys = new Set<string>();
  private readonly warningSet = new Set<string>();
  private readonly visibility: DomVisibility;
  private readonly options: ExtractionOptions;
  private readonly budget: ExtractionResourceBudget;
  readonly report: ExtractionReport;
  private totalChars = 0;
  private duplicateBlocksRemoved = 0;
  private truncated = false;
  private stopped = false;
  private visited = 0;
  private mainRoot: Element | null = null;

  constructor(
    private readonly doc: Document,
    options: ExtractionOptions,
    budget: ExtractionResourceBudget,
  ) {
    this.options = clampOptions(options);
    this.budget = budget;
    this.visibility = new DomVisibility(doc);
    this.report = {
      budget,
      visitedNodes: 0,
      inlineNodesVisited: 0,
      maxDepthReached: 0,
      intermediateChars: 0,
      outputChars: 0,
      blocks: 0,
      checkpoints: 0,
      yields: 0,
      elapsedMs: 0,
      cancelled: false,
      stoppedBy: null,
      limitsHit: [],
    };
  }

  *run(selection: CapturedSelection | null): Generator<number, PageDocument> {
    if (this.options.scope === 'selection') {
      return this.buildSelectionDocument(selection);
    }
    this.mainRoot = yield* this.pickMainRoot();
    const root = this.doc.body ?? this.doc.documentElement;
    if (root) {
      yield* this.walkContainer(root, 0);
    } else {
      this.warn('The page did not expose a readable document body.');
    }
    return this.buildDocument(null, null);
  }

  finish(elapsedMs: number, yields: number): void {
    this.report.elapsedMs = Math.max(0, Math.round(elapsedMs));
    this.report.yields = yields;
    this.report.visitedNodes = this.visited;
  }

  markCancelled(elapsedMs: number, yields: number): void {
    this.report.cancelled = true;
    this.report.stoppedBy = 'cancelled';
    this.report.elapsedMs = Math.max(0, Math.round(elapsedMs));
    this.report.yields = yields;
  }

  private markLimit(category: string, warning: string): void {
    this.truncated = true;
    if (!this.report.limitsHit.includes(category)) this.report.limitsHit.push(category);
    if (!this.report.stoppedBy) this.report.stoppedBy = category;
    this.warn(warning);
  }

  private stopForBudget(category: string, warning: string): void {
    this.markLimit(category, warning);
    this.stopped = true;
  }

  onTimeBudgetExceeded(): void {
    if (this.stopped) return;
    this.stopForBudget('duration', 'Extraction time budget reached; later content was omitted.');
  }

  visibilityChanged(): void {
    this.visibility.clearStyleCache();
  }

  private buildSelectionDocument(selection: CapturedSelection | null): PageDocument {
    const text = selection?.text ?? '';
    if (!text) return this.buildDocument(null, null);
    const maxChars = Math.min(this.options.maxCharacters, LIMITS.maxSelectionChars);
    const limited = text.length > maxChars;
    const finalText = (limited ? safeSlice(text, maxChars) : text).trim();
    if (limited) {
      this.truncated = true;
      this.markLimit('selectionChars', 'Selection was truncated to the configured analysis limit.');
    }
    if (finalText) {
      this.blocks.push({
        id: 'b1',
        kind: 'selection',
        text: finalText,
        inMainContent: true,
      });
      this.totalChars = finalText.length;
    }
    const selectionContext = selection
      ? {
          nearestHeading: selection.nearestHeading
            ? safeSlice(cleanText(selection.nearestHeading), 300) || null
            : null,
          surroundingBlock: selection.surroundingBlock
            ? safeSlice(cleanText(selection.surroundingBlock), 1000) || null
            : null,
        }
      : null;
    return this.buildDocument(selection?.text ? finalText : null, selectionContext);
  }

  private buildDocument(
    selectionText: string | null,
    selectionContext: PageDocument['selectionContext'],
  ): PageDocument {
    const limits: DocumentLimits = {
      maxCharacters: this.options.maxCharacters,
      maxBlocks: this.options.maxBlocks,
      maxListItems: this.options.maxListItems,
      maxTableRows: this.options.maxTableRows,
      maxTableColumns: this.options.maxTableColumns,
    };
    const stats: DocumentStats = {
      blockCount: this.blocks.length,
      headingCount: this.blocks.filter((b) => b.kind === 'heading').length,
      paragraphCount: this.blocks.filter((b) => b.kind === 'paragraph').length,
      listCount: this.blocks.filter((b) => b.kind === 'list').length,
      tableCount: this.blocks.filter((b) => b.kind === 'table').length,
      formLabelCount: this.blocks.filter((b) => b.kind === 'form_label').length,
      characterCount: this.totalChars,
      wordCount: this.blocks.reduce((sum, block) => sum + countWords(block.text), 0),
      duplicateBlocksRemoved: this.duplicateBlocksRemoved,
      truncated: this.truncated,
    };
    const title =
      safeSlice(cleanText(this.doc.title || ''), LIMITS.maxTitleChars) ||
      this.blocks.find((b) => b.kind === 'heading')?.text.slice(0, LIMITS.maxTitleChars) ||
      'Untitled page';
    this.report.outputChars = this.totalChars;
    this.report.blocks = this.blocks.length;
    return {
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      url: sanitizeUrlForRecord(this.doc.URL || '', LIMITS.maxUrlChars),
      title,
      lang: this.detectLanguage(),
      selection: selectionText,
      selectionContext,
      blocks: this.blocks,
      stats,
      limits,
      warnings: Array.from(this.warningSet),
    };
  }

  private detectLanguage(): string | null {
    try {
      const raw = this.doc.documentElement?.getAttribute('lang');
      if (!raw) return null;
      const cleaned = cleanText(raw).toLowerCase();
      return cleaned ? safeSlice(cleaned, 35) : null;
    } catch {
      return null;
    }
  }

  private warn(message: string): void {
    if (this.warningSet.size < 20) this.warningSet.add(message);
  }

  private spendElementVisit(depth: number): boolean {
    if (this.stopped) return false;
    this.visited += 1;
    this.report.visitedNodes = this.visited;
    if (depth > this.report.maxDepthReached) this.report.maxDepthReached = depth;
    if (depth > this.budget.maxDepth) {
      this.stopForBudget('depth', 'Nesting depth limit reached; deeper content was omitted.');
      return false;
    }
    if (this.visited > this.budget.maxVisitedNodes) {
      this.stopForBudget('visitedNodes', 'DOM traversal limit reached; later content was omitted.');
      return false;
    }
    return true;
  }

  /**
   * Estimates visible text length with a bounded TreeWalker that skips excluded
   * subtrees. It never calls `textContent` on an unbounded subtree and counts
   * inspected elements against the shared extraction budget.
   */
  private visibleTextLength(el: Element, cap = 250_001, maxNodes = 1_200): number {
    if (this.stopped) return 0;
    try {
      if (this.visibility.isExcluded(el)) return 0;
    } catch {
      return 0;
    }
    if (!this.noteVisitedNode()) return 0;
    let walker: TreeWalker;
    try {
      walker = this.doc.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (node: Node) => {
          if (node.nodeType === 1) {
            return this.visibility.isExcluded(node as Element)
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
    } catch {
      return 0;
    }
    let total = 0;
    let nodes = 0;
    let node: Node | null = walker.nextNode();
    while (node && nodes < maxNodes && !this.stopped) {
      if (node.nodeType === 1) {
        nodes += 1;
        if (!this.noteVisitedNode()) break;
      } else if (node.nodeType === 3) {
        const data = (node as Text).data;
        if (data) {
          total += data.length;
          if (total >= cap) return cap;
        }
      }
      node = walker.nextNode();
    }
    return Math.min(total, cap);
  }

  /** Counts one preliminary-analysis element and enforces the visited budget. */
  private noteVisitedNode(): boolean {
    if (this.stopped) return false;
    this.visited += 1;
    this.report.visitedNodes = this.visited;
    if (this.visited > this.budget.maxVisitedNodes) {
      this.stopForBudget('visitedNodes', 'DOM traversal limit reached; later content was omitted.');
      return false;
    }
    return true;
  }

  private isMainContent(el: Element): boolean {
    if (this.mainRoot) {
      try {
        return this.mainRoot === el || this.mainRoot.contains(el);
      } catch {
        return false;
      }
    }
    try {
      return (
        el.closest(
          'nav, aside, footer, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"]',
        ) === null
      );
    } catch {
      return true;
    }
  }

  /**
   * Bounded preliminary analysis for main-content selection. A single TreeWalker
   * pass returns immediately on a usable main/role=main candidate, records the
   * first usable article (within the first eight) and gathers at most 400
   * section/div candidates for heuristic scoring. No arrays of all matching
   * descendants are materialised.
   */
  private *pickMainRoot(): Generator<number, Element | null> {
    const root = this.doc.body ?? this.doc.documentElement;
    if (!root) return null;
    if (this.visibility.isExcluded(root)) return null;
    const scanCap = Math.min(4_000, this.budget.maxVisitedNodes);
    let walker: TreeWalker;
    try {
      walker = this.doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
        acceptNode: (node: Node) => {
          const el = node as Element;
          return this.visibility.isExcluded(el)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        },
      });
    } catch {
      return null;
    }

    let node: Node | null = walker.nextNode();
    let scanned = 0;
    let mainSeen = 0;
    let articleSeen = 0;
    let usableArticle: Element | null = null;
    const generic: Element[] = [];

    while (node && scanned < scanCap && !this.stopped) {
      scanned += 1;
      if (!this.spendElementVisit(1)) break;
      yield 1;
      const el = node as Element;
      const tag = el.tagName;
      if (tag === 'MAIN' || el.getAttribute('role') === 'main') {
        if (mainSeen < 5) {
          mainSeen += 1;
          if (this.visibleTextLength(el, 250_001, 1_200) >= 20) return el;
        }
      } else if (tag === 'ARTICLE') {
        if (articleSeen < 8) {
          articleSeen += 1;
          if (!usableArticle && this.visibleTextLength(el, 250_001, 1_200) >= 80) {
            usableArticle = el;
          }
        }
      } else if ((tag === 'SECTION' || tag === 'DIV') && generic.length < 400) {
        generic.push(el);
      }
      node = walker.nextNode();
    }

    if (usableArticle) return usableArticle;
    if (this.stopped) return null;

    let best: Element | null = null;
    let bestScore = 0;
    for (const candidate of generic) {
      if (this.stopped) break;
      const score = yield* this.scoreMainCandidate(candidate);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return bestScore >= 120 ? best : null;
  }

  private *scoreMainCandidate(el: Element): Generator<number, number> {
    try {
      if (
        el.closest(
          'nav, aside, footer, [role="navigation"], [role="contentinfo"], [role="complementary"], form',
        )
      ) {
        return 0;
      }
      const textLength = this.visibleTextLength(el, 250_001, 1_600);
      if (textLength < 160 || textLength > 250_000) return 0;
      const scored: Array<{ length: number; isHeading: boolean; inLink: boolean }> = [];
      let walker: TreeWalker;
      try {
        walker = this.doc.createTreeWalker(el, NodeFilter.SHOW_ELEMENT, {
          acceptNode: (node: Node) => {
            const child = node as Element;
            return this.visibility.isExcluded(child)
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_ACCEPT;
          },
        });
      } catch {
        return 0;
      }
      let node: Node | null = walker.nextNode();
      let scannedNodes = 0;
      while (node && scored.length < 160 && scannedNodes < 1_200 && !this.stopped) {
        scannedNodes += 1;
        if (!this.spendElementVisit(1)) break;
        yield 1;
        const child = node as Element;
        const tag = child.tagName;
        if (
          tag === 'P' ||
          tag === 'LI' ||
          tag === 'BLOCKQUOTE' ||
          tag === 'PRE' ||
          /^H[1-6]$/.test(tag)
        ) {
          const length = Math.min(this.visibleTextLength(child, 4_000, 600), 4_000);
          const inLink = child.closest('a') !== null;
          scored.push({ length, isHeading: /^H[1-6]$/.test(tag), inLink });
        }
        node = walker.nextNode();
      }
      if (scored.length === 0) return 0;
      let textScore = 0;
      let linkScore = 0;
      for (const piece of scored) {
        if (piece.inLink) linkScore += piece.length;
        if (piece.isHeading) textScore += Math.min(piece.length, 160) + 40;
        else textScore += piece.length;
      }
      return textScore - linkScore * 0.8;
    } catch {
      return 0;
    }
  }

  private *walkContainer(container: Element, depth: number): Generator<number, void> {
    let buffer = '';
    const append = (text: string): void => {
      if (!text) return;
      if (buffer.length > 20_000) return;
      buffer = buffer ? `${buffer} ${text}` : text;
    };
    const flush = (): void => {
      if (buffer.trim()) this.addBlock('paragraph', buffer, {}, container);
      buffer = '';
    };
    let child: Node | null;
    try {
      child = container.firstChild;
    } catch {
      return;
    }
    while (child && !this.stopped) {
      const next = child.nextSibling;
      // Re-check live visibility/attributes so dynamic hiding mid-extraction
      // stops further text from this container (M03 D008 hardening).
      if (this.visibility.isNodeInExcludedSubtree(container)) {
        buffer = '';
        return;
      }
      if (child.nodeType === 3) {
        const data = (child as Text).data;
        if (data && data.trim()) {
          const remaining = this.budget.maxIntermediateChars - this.report.intermediateChars;
          if (remaining <= 0) {
            this.stopForBudget(
              'intermediateChars',
              'Intermediate text budget reached; later content was omitted.',
            );
          } else {
            const accepted = data.length > remaining ? safeSlice(data, remaining) : data;
            append(accepted);
            this.report.intermediateChars += accepted.length;
            if (accepted.length < data.length) {
              this.stopForBudget(
                'intermediateChars',
                'Intermediate text budget reached; later content was omitted.',
              );
            }
          }
        }
        child = next;
        continue;
      }
      if (child.nodeType === 1) {
        const el = child as Element;
        this.report.checkpoints += 1;
        yield 1;
        if (this.stopped) break;
        if (!this.spendElementVisit(depth + 1)) break;
        if (!this.visibility.isExcluded(el)) {
          if (this.visibility.isInlineLike(el)) {
            const text = yield* this.collectInlineText(el, INLINE_TEXT_CAP);
            if (text) append(text);
          } else {
            flush();
            yield* this.handleElement(el, depth + 1);
          }
        }
      }
      child = next;
    }
    flush();
  }

  private *collectInlineText(
    root: Element,
    cap: number,
    options: { preserveNewlines?: boolean } = {},
  ): Generator<number, string> {
    const preserve = options.preserveNewlines === true;
    const limit = Math.max(0, Math.floor(cap));
    const maxNodes = this.budget.maxInlineNodes;
    const visibility = this.visibility;
    const report = this.report;
    const budget = this.budget;
    const isStopped = (): boolean => this.stopped;
    const stopForBudget = (category: string, warning: string): void =>
      this.stopForBudget(category, warning);
    const markLimit = (category: string, warning: string): void =>
      this.markLimit(category, warning);
    let out = '';
    let visited = 0;

    const append = (value: string): void => {
      if (!value || isStopped()) return;
      const room = limit - out.length;
      if (room <= 0) return;
      const budgetRoom = budget.maxIntermediateChars - report.intermediateChars;
      if (budgetRoom <= 0) {
        stopForBudget(
          'intermediateChars',
          'Intermediate text budget reached; later content was omitted.',
        );
        return;
      }
      const allowed = Math.min(room, budgetRoom);
      const piece = value.length > allowed ? safeSlice(value, allowed) : value;
      out += piece;
      report.intermediateChars += piece.length;
      if (piece.length < value.length && allowed === budgetRoom) {
        stopForBudget(
          'intermediateChars',
          'Intermediate text budget reached; later content was omitted.',
        );
      }
    };

    function* visit(node: Node, depth: number): Generator<number, void> {
      if (out.length >= limit || isStopped()) return;
      if (depth > 40) {
        markLimit(
          'inlineDepth',
          'Inline nesting limit reached; deeper inline content was omitted.',
        );
        return;
      }
      if (visited >= maxNodes) {
        markLimit(
          'inlineNodes',
          'Inline element budget reached; later inline content was omitted.',
        );
        return;
      }
      if (node.nodeType === 3) {
        if (visibility.isNodeInExcludedSubtree(node.parentElement)) return;
        const data = (node as Text).data;
        if (data) append(data);
        yield 1;
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      visited += 1;
      report.inlineNodesVisited += 1;
      report.checkpoints += 1;
      yield 1;
      if (visibility.isExcluded(el) || visibility.isAncestorExcluded(el)) return;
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
      if (tag === 'TABLE') {
        // Nested tables are handled separately (or omitted inside a table cell)
        // so outer table cells never absorb nested-table rows.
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
      while (child && !isStopped() && out.length < limit) {
        const next = child.nextSibling;
        yield* visit(child, depth + 1);
        child = next;
      }
      if (!isStopped() && !preserve && BLOCK_TAGS.has(tag)) append(' ');
    }

    yield* visit(root, 0);
    const cleaned = cleanText(out, { preserveNewlines: preserve });
    return safeSlice(cleaned, limit);
  }

  private *handleElement(el: Element, depth: number): Generator<number, void> {
    const tag = el.tagName;
    if (tag === 'LABEL') {
      yield* this.handleLabel(el);
      return;
    }
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      yield* this.handleControlLabel(el);
      return;
    }
    if (tag === 'BUTTON' || tag === 'OUTPUT') return;

    if (
      tag === 'H1' ||
      tag === 'H2' ||
      tag === 'H3' ||
      tag === 'H4' ||
      tag === 'H5' ||
      tag === 'H6'
    ) {
      const text = yield* this.collectInlineText(el, 2_000);
      if (text) this.addBlock('heading', text, { level: Number(tag.slice(1)) }, el);
      return;
    }
    if (tag === 'P') {
      const text = yield* this.collectInlineText(el, 20_000);
      this.addBlock('paragraph', text, {}, el);
      return;
    }
    if (tag === 'BLOCKQUOTE') {
      const text = yield* this.collectInlineText(el, 12_000);
      this.addBlock('quote', text, {}, el);
      return;
    }
    if (tag === 'PRE') {
      const raw = yield* this.collectInlineText(el, 20_000, { preserveNewlines: true });
      this.addBlock('paragraph', raw, { preserveNewlines: true }, el);
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      yield* this.handleList(el);
      return;
    }
    if (tag === 'DL') {
      yield* this.handleDefinitionList(el);
      return;
    }
    if (tag === 'TABLE') {
      yield* this.handleTable(el);
      return;
    }
    if (tag === 'FIGCAPTION' || tag === 'CAPTION') {
      const text = yield* this.collectInlineText(el, 2_000);
      this.addBlock('caption', text, {}, el);
      return;
    }
    if (tag === 'SUMMARY') {
      const text = yield* this.collectInlineText(el, 2_000);
      this.addBlock('paragraph', text, {}, el);
      return;
    }
    if (tag === 'DETAILS') {
      if (!el.hasAttribute('open')) {
        let summary: Element | null = null;
        let child = el.firstElementChild;
        while (child) {
          if (child.tagName === 'SUMMARY') {
            summary = child;
            break;
          }
          child = child.nextElementSibling;
        }
        if (summary && !this.visibility.isExcluded(summary)) {
          const text = yield* this.collectInlineText(summary, 2_000);
          this.addBlock('paragraph', text, {}, summary);
        }
        return;
      }
      yield* this.walkContainer(el, depth);
      return;
    }
    if (tag === 'HR') return;
    yield* this.walkContainer(el, depth);
  }

  private controlKindOf(el: Element | null): FormControlKind {
    if (!el) return 'other';
    if (el.tagName === 'INPUT') return 'input';
    if (el.tagName === 'SELECT') return 'select';
    if (el.tagName === 'TEXTAREA') return 'textarea';
    if (el.tagName === 'BUTTON') return 'button';
    return 'other';
  }

  private *handleLabel(label: Element): Generator<number, void> {
    try {
      if (isSensitiveControlElement(label)) return;
      let associated: Element | null = null;
      try {
        associated = (label as HTMLLabelElement).control ?? null;
      } catch {
        associated = null;
      }
      if (!associated) {
        let child = label.firstElementChild;
        while (child) {
          if (
            child.tagName === 'INPUT' ||
            child.tagName === 'SELECT' ||
            child.tagName === 'TEXTAREA'
          ) {
            associated = child;
            break;
          }
          child = child.nextElementSibling;
        }
      }
      if (associated && isSensitiveControlElement(associated)) return;
      const text = yield* this.collectInlineText(label, 300);
      if (!text) return;
      this.addBlock('form_label', text, { formControlKind: this.controlKindOf(associated) }, label);
    } catch {
      // Label extraction is optional awareness; never fail the whole page for one label.
    }
  }

  private *handleControlLabel(el: Element): Generator<number, void> {
    if (isSensitiveControlElement(el)) return;
    let labelText = '';
    try {
      const ariaLabel = cleanText(el.getAttribute('aria-label') ?? '');
      if (ariaLabel) labelText = ariaLabel;
      if (!labelText) {
        const labelledBy = cleanText(el.getAttribute('aria-labelledby') ?? '');
        if (labelledBy) {
          const ids = labelledBy.split(/\s+/).slice(0, 4);
          const parts: string[] = [];
          for (const id of ids) {
            const target = this.doc.getElementById(id);
            if (!target) continue;
            if (this.visibility.isNodeInExcludedSubtree(target)) continue;
            const part = yield* this.collectInlineText(target, 300);
            if (part) parts.push(part);
          }
          labelText = parts.join(' ');
        }
      }
    } catch {
      labelText = '';
    }
    labelText = safeSlice(labelText, 300);
    if (labelText) {
      this.addBlock('form_label', labelText, { formControlKind: this.controlKindOf(el) }, el);
    }
  }

  private *handleList(el: Element): Generator<number, void> {
    const texts: string[] = [];
    let itemCount = 0;
    let omitted = false;
    let item: Element | null;
    try {
      item = el.firstElementChild;
    } catch {
      return;
    }
    while (item && !this.stopped) {
      const next = item.nextElementSibling;
      if (item.tagName === 'LI') {
        itemCount += 1;
        if (itemCount > this.options.maxListItems) {
          omitted = true;
          break;
        }
        if (!this.visibility.isExcluded(item) && !this.visibility.isAncestorExcluded(item, el)) {
          const raw = yield* this.collectInlineText(item, 2_000);
          const text = safeSlice(raw, 2_000);
          if (text) texts.push(text);
        }
      }
      item = next;
    }
    if (omitted) {
      this.markLimit('listItems', 'List item limit reached; some list items were omitted.');
    }
    if (texts.length > 0) {
      this.addBlock('list', texts.join(' • '), { listItems: texts }, el);
    }
  }

  private *handleDefinitionList(el: Element): Generator<number, void> {
    const items: string[] = [];
    try {
      let currentTerm = '';
      let count = 0;
      let child: Element | null = el.firstElementChild;
      while (child && !this.stopped) {
        const next = child.nextElementSibling;
        if (!this.visibility.isExcluded(child) && !this.visibility.isAncestorExcluded(child, el)) {
          if (child.tagName === 'DT') {
            currentTerm = yield* this.collectInlineText(child, 500);
          } else if (child.tagName === 'DD') {
            const definition = yield* this.collectInlineText(child, 1_500);
            const combined = [currentTerm, definition].filter(Boolean).join(' — ');
            if (combined) items.push(combined);
            currentTerm = '';
            count += 1;
            if (count >= this.options.maxListItems) {
              this.markLimit(
                'listItems',
                'List item limit reached; some definition items were omitted.',
              );
              break;
            }
          }
        }
        child = next;
      }
    } catch {
      // Ignore malformed definition lists.
    }
    if (items.length > 0) {
      this.addBlock('list', items.join(' • '), { listItems: items }, el);
    }
  }

  private *handleTable(el: Element): Generator<number, void> {
    // A table caption is visible content in its own right; collect the first
    // direct caption only, bounded, and skip excluded captions.
    try {
      let captionCandidate: Element | null = el.firstElementChild;
      let captionSteps = 0;
      while (captionCandidate && captionSteps < 8 && !this.stopped) {
        captionSteps += 1;
        const nextCaption = captionCandidate.nextElementSibling;
        if (
          captionCandidate.tagName === 'CAPTION' &&
          !this.visibility.isExcluded(captionCandidate) &&
          !this.visibility.isAncestorExcluded(captionCandidate, el)
        ) {
          const captionText = yield* this.collectInlineText(captionCandidate, 2_000);
          if (captionText) this.addBlock('caption', captionText, {}, captionCandidate);
          break;
        }
        captionCandidate = nextCaption;
      }
    } catch {
      // Caption extraction is optional; table rows remain available.
    }

    const rowEls: Element[] = [];
    let limited = false;
    let scannedRows = 0;
    const visibility = this.visibility;
    const report = this.report;
    const isStopped = (): boolean => this.stopped;
    const maxRows = this.options.maxTableRows;

    function* collectRows(container: Element, depth: number): Generator<number, void> {
      if (depth > 32 || isStopped() || limited) return;
      let child: Element | null;
      try {
        child = container.firstElementChild;
      } catch {
        return;
      }
      while (child && !isStopped() && !limited) {
        const next = child.nextElementSibling;
        report.checkpoints += 1;
        yield 1;
        if (visibility.isNodeInExcludedSubtree(container)) return;
        if (!visibility.isExcluded(child) && !visibility.isAncestorExcluded(child, container)) {
          if (child.tagName === 'TR') {
            scannedRows += 1;
            if (scannedRows > maxRows) {
              limited = true;
              return;
            }
            rowEls.push(child);
          } else if (child.tagName === 'TABLE') {
            // Nested tables do not contribute rows to the outer table block.
          } else {
            yield* collectRows(child, depth + 1);
          }
        }
        child = next;
      }
    }

    yield* collectRows(el, 0);
    if (limited) {
      this.markLimit('tableRows', 'Table row limit reached; later rows were omitted.');
    }

    const rows: string[][] = [];
    for (const row of rowEls) {
      if (this.stopped) break;
      if (this.visibility.isNodeInExcludedSubtree(row)) continue;
      const cells: Element[] = [];
      let cellOmitted = false;
      let cellEl: Element | null;
      try {
        cellEl = row.firstElementChild;
      } catch {
        cellEl = null;
      }
      while (cellEl && !this.stopped) {
        const nextCell = cellEl.nextElementSibling;
        if (cellEl.tagName === 'TH' || cellEl.tagName === 'TD') {
          if (cells.length >= this.options.maxTableColumns) {
            cellOmitted = true;
            break;
          }
          cells.push(cellEl);
        }
        cellEl = nextCell;
      }
      if (cellOmitted) {
        limited = true;
        this.warn('Table column limit reached; later columns were omitted.');
      }
      const rowTexts: string[] = [];
      for (const cell of cells) {
        if (this.visibility.isNodeInExcludedSubtree(cell)) {
          rowTexts.push('');
          continue;
        }
        const raw = yield* this.collectInlineText(cell, 1_000);
        rowTexts.push(safeSlice(raw, 1_000));
      }
      if (rowTexts.some((cell) => cell.length > 0)) rows.push(rowTexts);
    }
    if (rows.length > 0) {
      const text = rows.map((row) => row.join(' | ')).join('\n');
      this.addBlock('table', text, { tableRows: rows, preserveNewlines: true }, el);
    }
    if (limited) {
      this.truncated = true;
      if (!this.report.limitsHit.includes('tableRows'))
        this.markLimit('tableColumns', 'Table column limit reached; later columns were omitted.');
    }
  }

  private addBlock(
    kind: DocumentBlockKind,
    rawText: string,
    meta: BlockMeta,
    origin: Element | null,
  ): void {
    if (this.stopped) return;
    const emptyRemaining = this.options.maxCharacters - this.totalChars;
    if (this.blocks.length >= this.options.maxBlocks) {
      this.markLimit('blocks', 'Block limit reached; later content was omitted.');
      this.stopped = true;
      return;
    }
    if (emptyRemaining <= 0) {
      this.markLimit('outputChars', 'Character limit reached; later content was omitted.');
      this.stopped = true;
      return;
    }

    let candidateText = cleanText(rawText, { preserveNewlines: meta.preserveNewlines === true });
    let listItems = meta.listItems;
    let tableRows = meta.tableRows;

    if (kind === 'list' && listItems) {
      listItems = listItems
        .map((item) => safeSlice(cleanText(item), 2_000))
        .filter((item) => item.length > 0);
      if (listItems.length === 0) return;
      candidateText = listItems.join(' • ');
    }
    if (kind === 'table' && tableRows) {
      tableRows = tableRows
        .map((row) => row.map((cell) => safeSlice(cleanText(cell), 1_000)))
        .filter((row) => row.some((cell) => cell.length > 0));
      if (tableRows.length === 0) return;
      candidateText = tableRows.map((row) => row.join(' | ')).join('\n');
    }
    if (!candidateText) return;

    if (kind !== 'heading' && kind !== 'selection') {
      const key = `${kind}:${kind === 'form_label' ? `${meta.formControlKind ?? 'other'}:` : ''}${candidateText.toLowerCase()}`;
      if (this.seenKeys.has(key)) {
        this.duplicateBlocksRemoved += 1;
        return;
      }
      this.seenKeys.add(key);
    }

    let finalText = candidateText;
    let partial = false;
    if (kind === 'list' && listItems) {
      const fitted = fitListItems(listItems, emptyRemaining);
      listItems = fitted.items;
      finalText = fitted.text;
      partial = fitted.partial;
    } else if (kind === 'table' && tableRows) {
      const fitted = fitTableRows(tableRows, emptyRemaining);
      tableRows = fitted.rows;
      finalText = fitted.text;
      partial = fitted.partial;
    } else if (finalText.length > emptyRemaining) {
      finalText = safeSlice(finalText, emptyRemaining).trimEnd();
      partial = true;
    }
    if (!finalText) {
      this.markLimit('outputChars', 'Character limit reached; later content was omitted.');
      this.stopped = true;
      return;
    }

    const block: DocumentBlock = {
      id: `b${this.blocks.length + 1}`,
      kind,
      text: finalText,
      inMainContent: origin ? this.isMainContent(origin) : true,
    };
    if (kind === 'heading' && meta.level && meta.level >= 1 && meta.level <= 6) {
      block.level = meta.level;
    }
    if (kind === 'list' && listItems && listItems.length > 0) block.listItems = listItems;
    if (kind === 'table' && tableRows && tableRows.length > 0) block.tableRows = tableRows;
    if (kind === 'form_label') block.formControlKind = meta.formControlKind ?? 'other';
    this.blocks.push(block);
    this.totalChars += finalText.length;

    if (partial) {
      this.markLimit(
        'outputChars',
        kind === 'list'
          ? 'List content was truncated at the character limit.'
          : kind === 'table'
            ? 'Table content was truncated at the character limit.'
            : 'Character limit reached; later content was omitted.',
      );
      this.stopForBudget(
        'outputChars',
        kind === 'list'
          ? 'List content was truncated at the character limit.'
          : kind === 'table'
            ? 'Table content was truncated at the character limit.'
            : 'Character limit reached; later content was omitted.',
      );
    }
  }
}

function fitListItems(
  items: string[],
  remaining: number,
): { items: string[]; text: string; partial: boolean } {
  const out: string[] = [];
  let used = 0;
  let partial = false;
  for (const item of items) {
    const separator = out.length === 0 ? 0 : 3; // " • "
    if (used + separator + item.length <= remaining) {
      out.push(item);
      used += separator + item.length;
    } else {
      const room = remaining - used - separator;
      if (room > 0) {
        const clipped = safeSlice(item, room).trimEnd();
        if (clipped) out.push(clipped);
      }
      partial = true;
      break;
    }
  }
  return { items: out, text: out.join(' • '), partial };
}

function fitTableRows(
  rows: string[][],
  remaining: number,
): { rows: string[][]; text: string; partial: boolean } {
  const out: string[][] = [];
  let used = 0;
  let partial = false;
  for (const row of rows) {
    const rowText = row.join(' | ');
    const separator = out.length === 0 ? 0 : 1; // newline
    if (used + separator + rowText.length <= remaining) {
      out.push([...row]);
      used += separator + rowText.length;
    } else {
      const room = remaining - used - separator;
      if (room > 0) {
        const clippedRow = safeSlice(rowText, room).trimEnd();
        const clippedCells = clippedRow.split(' | ').map((cell) => cell.trim());
        if (clippedCells.some(Boolean)) out.push(clippedCells);
      }
      partial = true;
      break;
    }
  }
  return { rows: out, text: out.map((row) => row.join(' | ')).join('\n'), partial };
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function yieldToMainThread(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler && typeof scheduler.yield === 'function') {
    try {
      return Promise.resolve(scheduler.yield());
    } catch {
      // Fall through to the timer-based yield.
    }
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Synchronous extraction with a bounded workload and checkpointed cooperative
 * cancellation signal. Because it runs to completion on the calling thread,
 * cancellation/time budgets are observed between traversal steps rather than
 * pre-empting a running synchronous step; use the async variant for chunked
 * processing that yields to the event loop.
 */
export function extractPageDocumentDetailed(
  doc: Document,
  options: ExtractionOptions = createDefaultExtractionOptions(),
  selection: CapturedSelection | null = null,
  runtime: ExtractionRuntimeOptions = {},
): ExtractionDetails {
  const budget = normalizeBudget(runtime.budget);
  const extractor = new DomExtractor(doc, options, budget);
  const generator = extractor.run(selection);
  const startedAt = nowMs();
  let steps = 0;
  try {
    for (;;) {
      if (runtime.signal?.aborted) throw new ExtractionCancelledError();
      const next = generator.next();
      if (next.done) {
        extractor.finish(nowMs() - startedAt, 0);
        return { document: next.value, report: extractor.report };
      }
      steps += typeof next.value === 'number' ? next.value : 1;
      if ((steps & 31) === 0 && nowMs() - startedAt > budget.maxDurationMs) {
        extractor.onTimeBudgetExceeded();
      }
    }
  } catch (error) {
    if (error instanceof ExtractionCancelledError) {
      extractor.markCancelled(nowMs() - startedAt, 0);
      error.report = extractor.report;
    }
    throw error;
  }
}

export function extractPageDocument(
  doc: Document,
  options: ExtractionOptions = createDefaultExtractionOptions(),
  selection: CapturedSelection | null = null,
  runtime: ExtractionRuntimeOptions = {},
): PageDocument {
  return extractPageDocumentDetailed(doc, options, selection, runtime).document;
}

/**
 * Chunked asynchronous extraction. The same traversal generator is stepped in
 * bounded time slices, yielding to the event loop between slices. Cancellation
 * is observed at every checkpoint, and the wall-clock budget stops further work
 * with the same truncation warnings as the synchronous path. Static documents
 * produce byte-identical output to the synchronous API.
 */
export async function extractPageDocumentAsyncDetailed(
  doc: Document,
  options: ExtractionOptions = createDefaultExtractionOptions(),
  selection: CapturedSelection | null = null,
  runtime: ExtractionRuntimeOptions = {},
): Promise<ExtractionDetails> {
  const budget = normalizeBudget(runtime.budget);
  const extractor = new DomExtractor(doc, options, budget);
  const generator = extractor.run(selection);
  const startedAt = nowMs();
  const yieldEvery = clampOption(runtime.yieldEveryNodes ?? 250, 1, 10_000, 250);
  const sliceMs = clampOption(runtime.timeSliceMs ?? 8, 1, 100, 8);
  let sinceYield = 0;
  let yields = 0;
  let sliceStart = startedAt;
  try {
    for (;;) {
      if (runtime.signal?.aborted) throw new ExtractionCancelledError();
      const next = generator.next();
      if (next.done) {
        extractor.finish(nowMs() - startedAt, yields);
        return { document: next.value, report: extractor.report };
      }
      sinceYield += 1;
      const now = nowMs();
      if (now - startedAt > budget.maxDurationMs) extractor.onTimeBudgetExceeded();
      if (sinceYield >= yieldEvery || now - sliceStart >= sliceMs) {
        await yieldToMainThread();
        extractor.visibilityChanged();
        yields += 1;
        sinceYield = 0;
        sliceStart = nowMs();
        if (runtime.signal?.aborted) throw new ExtractionCancelledError();
      }
    }
  } catch (error) {
    if (error instanceof ExtractionCancelledError) {
      extractor.markCancelled(nowMs() - startedAt, yields);
      error.report = extractor.report;
    }
    throw error;
  }
}

export async function extractPageDocumentAsync(
  doc: Document,
  options: ExtractionOptions = createDefaultExtractionOptions(),
  selection: CapturedSelection | null = null,
  runtime: ExtractionRuntimeOptions = {},
): Promise<PageDocument> {
  const result = await extractPageDocumentAsyncDetailed(doc, options, selection, runtime);
  return result.document;
}

export type AnalysisTextMode = 'main' | 'all';

/** Builds bounded plain text for language analysis from a normalised document. */
export function documentToAnalysisText(
  doc: PageDocument,
  mode: AnalysisTextMode = 'main',
): { text: string; blockCount: number; usedMainContent: boolean } {
  const contentKinds = new Set([
    'heading',
    'paragraph',
    'list',
    'table',
    'quote',
    'caption',
    'selection',
  ]);
  const allContent = doc.blocks.filter((block) => contentKinds.has(block.kind));
  if (allContent.length === 0) return { text: '', blockCount: 0, usedMainContent: false };
  const mainContent = allContent.filter((block) => block.inMainContent);
  const useMain = mode === 'main' && mainContent.length > 0;
  const chosen = useMain ? mainContent : allContent;
  const separator = '\n\n';
  let text = '';
  let blockCount = 0;
  const cap = doc.limits.maxCharacters;
  for (const block of chosen) {
    const piece = block.text;
    const needed = (text ? separator.length : 0) + piece.length;
    if (text.length + needed > cap) {
      const room = cap - text.length - (text ? separator.length : 0);
      if (room > 0) {
        const clipped = safeSlice(piece, room).trimEnd();
        if (clipped) {
          text += (text ? separator : '') + clipped;
          blockCount += 1;
        }
      }
      break;
    }
    text += (text ? separator : '') + piece;
    blockCount += 1;
  }
  return { text, blockCount, usedMainContent: useMain };
}
