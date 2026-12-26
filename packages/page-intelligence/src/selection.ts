import { LIMITS } from '@lexion/contracts';
import { cleanText, safeSlice } from './text';
import { DomVisibility } from './visibility';

export interface CapturedSelection {
  text: string;
  truncated: boolean;
  nearestHeading: string | null;
  surroundingBlock: string | null;
}

export function emptySelection(): CapturedSelection {
  return { text: '', truncated: false, nearestHeading: null, surroundingBlock: null };
}

function isElement(node: Node | null): node is Element {
  return node !== null && node.nodeType === 1;
}

const SURROUNDING_SELECTOR = 'p, li, blockquote, td, th, figcaption, pre, h1, h2, h3, h4, h5, h6';

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

const MAX_RANGE_NODES = 4_000;
const MAX_CONTEXT_NODES = 600;
const MAX_CONTEXT_SIBLINGS = 40;

interface SelectionTextResult {
  text: string;
  truncated: boolean;
}

function collectRangeText(
  visibility: DomVisibility,
  selection: Selection,
  limit: number,
): SelectionTextResult {
  const parts: string[] = [];
  let rawLength = 0;
  let truncated = false;
  let visited = 0;

  const append = (value: string): boolean => {
    if (!value) return true;
    const room = limit - rawLength;
    if (room <= 0) {
      truncated = true;
      return false;
    }
    if (value.length > room) {
      const clipped = safeSlice(value, room);
      parts.push(clipped);
      rawLength += clipped.length;
      truncated = true;
      return false;
    }
    parts.push(value);
    rawLength += value.length;
    return rawLength < limit;
  };

  const blockOf = (element: Element | null): Element | null => {
    let cursor = element;
    for (let steps = 0; cursor && steps < 64; steps += 1) {
      if (!visibility.isInlineLike(cursor)) return cursor;
      cursor = cursor.parentElement;
    }
    return cursor;
  };

  const rangeCount = Math.min(selection.rangeCount, 8);
  for (let index = 0; index < rangeCount; index += 1) {
    if (truncated) break;
    let range: Range;
    try {
      range = selection.getRangeAt(index);
    } catch {
      continue;
    }
    if (!range || range.collapsed) continue;
    const root: Node = range.commonAncestorContainer;
    if (typeof root.isConnected === 'boolean' && !root.isConnected) continue;
    if (root.nodeType === 1) {
      const rootEl = root as Element;
      if (visibility.isExcluded(rootEl) || visibility.isAncestorExcluded(rootEl)) continue;
    } else if (root.nodeType === 3) {
      const parent = root.parentElement;
      if (!parent) continue;
      if (visibility.isExcluded(parent) || visibility.isAncestorExcluded(parent)) {
        continue;
      }
    } else if (root.nodeType !== 9 && root.nodeType !== 11) {
      continue;
    }

    let lastBlock: Element | null = null;
    const appendText = (textNode: Text): void => {
      const data = textNode.data ?? '';
      let start = 0;
      let end = data.length;
      if (textNode === range.startContainer) {
        start = Math.max(0, Math.min(range.startOffset, data.length));
      }
      if (textNode === range.endContainer) {
        end = Math.max(start, Math.min(range.endOffset, data.length));
      }
      if (end <= start) return;
      const parent = textNode.parentElement;
      // Pretty-printed whitespace between block siblings is layout noise, not
      // selected content; the block-boundary newline below covers separation.
      if (data.slice(start, end).trim() === '') {
        const prev = textNode.previousElementSibling;
        const next = textNode.nextElementSibling;
        const adjacentBlock =
          (prev !== null && !visibility.isInlineLike(prev)) ||
          (next !== null && !visibility.isInlineLike(next));
        if (adjacentBlock || (prev === null && next === null)) return;
      }
      const block = blockOf(parent);
      if (parts.length > 0 && lastBlock !== null && block !== null && block !== lastBlock) {
        if (!append('\n')) return;
      }
      lastBlock = block ?? lastBlock;
      append(data.slice(start, end));
    };

    // When the range is entirely inside a single text node, TreeWalker rooted
    // at that text node yields no nodes at all. Handle it directly (D011).
    if (root.nodeType === 3) {
      visited += 1;
      if (visited > MAX_RANGE_NODES) truncated = true;
      else appendText(root as Text);
      continue;
    }

    // Walk the range root in document order and decide inclusion from the
    // range boundary paths. This avoids jsdom's quadratic range.intersectsNode
    // path while preserving exact boundary semantics and bounded work.
    const pathFromRoot = (target: Node): number[] | null => {
      const path: number[] = [];
      let cursor: Node | null = target;
      while (cursor && cursor !== root) {
        const parent: Node | null = cursor.parentNode;
        if (!parent) return null;
        let siblingIndex = 0;
        let sibling: Node | null = parent.firstChild;
        while (sibling && sibling !== cursor) {
          sibling = sibling.nextSibling;
          siblingIndex += 1;
        }
        if (!sibling) return null;
        path.push(siblingIndex);
        cursor = parent;
      }
      return cursor === root ? path.reverse() : null;
    };

    function comparePaths(a: number[], b: number[]): number {
      const shared = Math.min(a.length, b.length);
      for (let position = 0; position < shared; position += 1) {
        const delta = a[position]! - b[position]!;
        if (delta !== 0) return delta;
      }
      return a.length - b.length;
    }

    function isPrefix(prefix: number[], value: number[]): boolean {
      if (prefix.length >= value.length) return false;
      for (let position = 0; position < prefix.length; position += 1) {
        if (prefix[position] !== value[position]) return false;
      }
      return true;
    }

    const startPath = pathFromRoot(range.startContainer);
    const endPath = pathFromRoot(range.endContainer);
    const startIsText = range.startContainer.nodeType === 3;
    const endIsText = range.endContainer.nodeType === 3;

    const intersectsRange = (path: number[]): boolean => {
      if (!startPath || !endPath) return false;
      let atOrAfterStart: boolean;
      if (startIsText) {
        atOrAfterStart = comparePaths(path, startPath) >= 0;
      } else if (isPrefix(startPath, path)) {
        atOrAfterStart = path[startPath.length]! >= range.startOffset;
      } else {
        atOrAfterStart = comparePaths(path, startPath) > 0;
      }
      if (!atOrAfterStart) return false;
      if (endIsText) {
        return comparePaths(path, endPath) <= 0;
      }
      if (isPrefix(endPath, path)) {
        return path[endPath.length]! < range.endOffset;
      }
      return comparePaths(path, endPath) < 0;
    };

    const currentPath: number[] = [];
    const walk = (container: Node, depth: number): void => {
      if (truncated) return;
      if (depth > 256) {
        truncated = true;
        return;
      }
      let child: Node | null;
      try {
        child = container.firstChild;
      } catch {
        return;
      }
      let index = 0;
      while (child && !truncated) {
        const next = child.nextSibling;
        currentPath.push(index);
        index += 1;
        try {
          if (child.nodeType === 1) {
            visited += 1;
            if (visited > MAX_RANGE_NODES) {
              truncated = true;
              break;
            }
            const el = child as Element;
            if (!(visibility.isExcluded(el) || visibility.isAncestorExcluded(el))) {
              walk(el, depth + 1);
            }
          } else if (child.nodeType === 3) {
            visited += 1;
            if (visited > MAX_RANGE_NODES) {
              truncated = true;
              break;
            }
            const textNode = child as Text;
            if (typeof textNode.isConnected === 'boolean' && !textNode.isConnected) {
              // Detached nodes must never be captured.
            } else if (intersectsRange(currentPath.slice())) {
              appendText(textNode);
            }
          }
        } catch {
          // Malformed or inaccessible nodes are skipped defensively.
        }
        currentPath.pop();
        child = next;
      }
    };
    walk(root, 0);
  }

  const cleaned = cleanText(parts.join(''), { preserveNewlines: true });
  const overLimit = cleaned.length > limit;
  const text = overLimit ? safeSlice(cleaned, limit).trimEnd() : cleaned;
  return { text, truncated: truncated || overLimit };
}

/** Finds up to `limit` heading elements under `root` without materialising the subtree. */
function findHeadings(
  doc: Document,
  visibility: DomVisibility,
  root: Element,
  limit: number,
  budget: { visited: number; max: number },
): Element[] {
  const found: Element[] = [];
  let walker: TreeWalker;
  try {
    walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node: Node): number {
        const el = node as Element;
        return visibility.isExcluded(el) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
  } catch {
    return found;
  }
  let node: Node | null = walker.nextNode();
  while (node && found.length < limit && budget.visited < budget.max) {
    budget.visited += 1;
    if (HEADING_TAGS.has((node as Element).tagName)) found.push(node as Element);
    node = walker.nextNode();
  }
  return found;
}

/**
 * Captures the user's active selection together with local page context.
 * Only reads the visible selection string, nearest preceding heading and the
 * immediate surrounding text block. Hidden, private, inert, boilerplate and
 * sensitive form-control content is excluded from the selection text and every
 * context field using the shared visibility policy. It never reads form values
 * or clipboard data.
 */
export function captureSelectionFromWindow(
  doc: Document,
  win: Window,
  maxChars: number = LIMITS.maxSelectionChars,
): CapturedSelection {
  let selection: Selection | null;
  try {
    selection = win.getSelection();
  } catch {
    return emptySelection();
  }
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return emptySelection();
  }
  const visibility = new DomVisibility(doc);

  // A selection that starts or ends inside an excluded subtree is treated as
  // private and never captured. Private regions inside an otherwise visible
  // range are filtered out by the range walker below.
  try {
    if (
      visibility.isNodeInExcludedSubtree(selection.anchorNode) ||
      visibility.isNodeInExcludedSubtree(selection.focusNode)
    ) {
      return emptySelection();
    }
    if (
      (typeof selection.anchorNode?.isConnected === 'boolean' &&
        !selection.anchorNode.isConnected) ||
      (typeof selection.focusNode?.isConnected === 'boolean' && !selection.focusNode.isConnected)
    ) {
      return emptySelection();
    }
  } catch {
    return emptySelection();
  }

  const limit = Math.max(1, Math.min(maxChars, LIMITS.maxSelectionChars));
  const collected = collectRangeText(visibility, selection, limit);
  if (!collected.text) return emptySelection();

  let anchorElement: Element | null;
  try {
    const node = selection.anchorNode;
    anchorElement = isElement(node) ? node : (node?.parentElement ?? null);
  } catch {
    anchorElement = null;
  }

  let nearestHeading: string | null = null;
  let surroundingBlock: string | null = null;
  let contextVisited = 0;

  if (anchorElement) {
    try {
      const block = anchorElement.closest(SURROUNDING_SELECTOR);
      if (
        block &&
        contextVisited < MAX_CONTEXT_NODES &&
        !visibility.isNodeInExcludedSubtree(block)
      ) {
        const collectedBlock = visibility.collectText(block, 1000, {
          maxNodes: Math.max(1, MAX_CONTEXT_NODES - contextVisited),
        });
        contextVisited += collectedBlock.visited;
        surroundingBlock = collectedBlock.text || null;
      }

      let cursor: Element | null = anchorElement;
      let levels = 0;
      while (
        cursor &&
        cursor !== doc.body &&
        cursor !== doc.documentElement &&
        !nearestHeading &&
        levels < 12 &&
        contextVisited < MAX_CONTEXT_NODES
      ) {
        levels += 1;
        let sibling: Element | null = cursor.previousElementSibling;
        let steps = 0;
        while (
          sibling &&
          steps < MAX_CONTEXT_SIBLINGS &&
          !nearestHeading &&
          contextVisited < MAX_CONTEXT_NODES
        ) {
          steps += 1;
          if (!visibility.isExcluded(sibling) && !visibility.isAncestorExcluded(sibling)) {
            const headings = findHeadings(doc, visibility, sibling, 50, {
              get visited() {
                return contextVisited;
              },
              set visited(value: number) {
                contextVisited = value;
              },
              max: MAX_CONTEXT_NODES,
            });
            if (HEADING_TAGS.has(sibling.tagName)) headings.push(sibling);
            for (let index = headings.length - 1; index >= 0 && !nearestHeading; index -= 1) {
              const heading = headings[index]!;
              if (visibility.isExcluded(heading) || visibility.isAncestorExcluded(heading)) {
                continue;
              }
              const headingResult = visibility.collectText(heading, 300, { maxNodes: 60 });
              contextVisited += headingResult.visited;
              if (headingResult.text) nearestHeading = safeSlice(headingResult.text, 300);
            }
          }
          sibling = sibling.previousElementSibling;
        }
        cursor = cursor.parentElement;
      }
    } catch {
      // Context enrichment is best-effort; the selected text remains usable.
    }
  }

  return {
    text: collected.text,
    truncated: collected.truncated,
    nearestHeading,
    surroundingBlock,
  };
}
