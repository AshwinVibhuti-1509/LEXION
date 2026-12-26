import type { Page } from '@playwright/test';

export interface ThemeTokens {
  bg: string;
  bgTint: string;
  surface: string;
  surfaceStrong: string;
  elevated: string;
  ink: string;
  inkSoft: string;
  muted: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentHover: string;
  accentInk: string;
  accentSoft: string;
  accentSoftInk: string;
  peach: string;
  rose: string;
  peachSoft: string;
  peachSoftInk: string;
  focus: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  [key: string]: string;
}

const TOKEN_NAMES: Record<string, string> = {
  bg: '--lx-bg',
  bgTint: '--lx-bg-tint',
  surface: '--lx-surface',
  surfaceStrong: '--lx-surface-strong',
  elevated: '--lx-elevated',
  ink: '--lx-ink',
  inkSoft: '--lx-ink-soft',
  muted: '--lx-muted',
  line: '--lx-line',
  lineStrong: '--lx-line-strong',
  accent: '--lx-accent',
  accentHover: '--lx-accent-hover',
  accentInk: '--lx-accent-ink',
  accentSoft: '--lx-accent-soft',
  accentSoftInk: '--lx-accent-soft-ink',
  peach: '--lx-peach',
  rose: '--lx-rose',
  peachSoft: '--lx-peach-soft',
  peachSoftInk: '--lx-peach-soft-ink',
  focus: '--lx-focus',
  warning: '--lx-warning',
  warningSoft: '--lx-warning-soft',
  danger: '--lx-danger',
  dangerSoft: '--lx-danger-soft',
  success: '--lx-success',
  successSoft: '--lx-success-soft',
};

export async function readThemeTokens(page: Page): Promise<ThemeTokens> {
  return page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement);
    const result: Record<string, string> = {};
    for (const [key, variable] of Object.entries(names)) {
      result[key] = style.getPropertyValue(variable).trim().toLowerCase();
    }
    return result as ThemeTokens;
  }, TOKEN_NAMES);
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '').trim();
  const expanded =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value;
  const int = Number.parseInt(expanded, 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function channelLuminance(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastPair {
  foreground: string;
  background: string;
  ratio: number;
  passesAA: boolean;
}

export function measureContrastPairs(
  tokens: ThemeTokens,
  pairs: ReadonlyArray<[string, keyof ThemeTokens, keyof ThemeTokens]>,
): Record<string, ContrastPair> {
  const results: Record<string, ContrastPair> = {};
  for (const [name, fgKey, bgKey] of pairs) {
    const foreground = tokens[fgKey] as string;
    const background = tokens[bgKey] as string;
    const ratio = Number(contrastRatio(foreground, background).toFixed(2));
    results[name] = {
      foreground,
      background,
      ratio,
      passesAA: ratio >= 4.5,
    };
  }
  return results;
}

export interface TouchTargetSummary {
  audited: number;
  minWidth: number;
  minHeight: number;
  belowMinimum: Array<{
    tag: string;
    label: string;
    width: number;
    height: number;
    className: string;
  }>;
}

/**
 * Audits visible, enabled interactive controls inside `rootSelector`.
 * Native checkbox/radio inputs are measured through their wrapping/first label
 * because the label is the pointer target; hidden or off-screen controls
 * (including the skip link) are excluded.
 */
export async function auditTouchTargets(
  page: Page,
  rootSelector: string,
  minimum = 32,
): Promise<TouchTargetSummary> {
  return page.evaluate(
    ({ rootSelector: selector, minimum: min }) => {
      const root = document.querySelector(selector);
      if (!root) throw new Error(`Root not found: ${selector}`);
      const candidates = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button, summary, select, textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), a[href]',
        ),
      );
      const seen = new Set<HTMLElement>();
      const measured: Array<{ element: HTMLElement; rect: DOMRect }> = [];
      for (const element of candidates) {
        if (seen.has(element)) continue;
        let target: HTMLElement = element;
        const type = element.getAttribute('type');
        if (element.tagName === 'INPUT' && (type === 'checkbox' || type === 'radio')) {
          const wrapped = element.closest('label');
          if (wrapped instanceof HTMLElement) target = wrapped;
        }
        if (seen.has(target)) continue;
        if (target.classList.contains('lx-skip-link')) continue;
        const style = getComputedStyle(target);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if ((element as HTMLButtonElement).disabled) continue;
        if (element.getAttribute('aria-disabled') === 'true') continue;
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.bottom < 0 || rect.top > window.innerHeight * 4) continue;
        seen.add(target);
        measured.push({ element: target, rect });
      }
      const results = measured.map(({ element, rect }) => ({
        tag: element.tagName.toLowerCase(),
        label: (
          element.getAttribute('aria-label') ??
          element.textContent ??
          element.getAttribute('name') ??
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60),
        width: Number(rect.width.toFixed(1)),
        height: Number(rect.height.toFixed(1)),
        className: element.className.toString().slice(0, 160),
      }));
      const belowMinimum = results.filter(
        (result) => result.width < min - 0.5 || result.height < min - 0.5,
      );
      return {
        audited: results.length,
        minWidth: results.length ? Math.min(...results.map((r) => r.width)) : 0,
        minHeight: results.length ? Math.min(...results.map((r) => r.height)) : 0,
        belowMinimum,
      };
    },
    { rootSelector, minimum },
  );
}

export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

export const MANDATED_LIGHT_TOKENS = {
  bg: '#fff6f0',
  surface: '#f5e1db',
  elevated: '#fffcf9',
  accent: '#b94e62',
  peach: '#e7a38e',
  ink: '#32232d',
  muted: '#78636d',
} as const;

export const MANDATED_DARK_TOKENS = {
  bg: '#191219',
  surface: '#2d202c',
  elevated: '#42303e',
  accent: '#ffb59d',
  rose: '#e99ab6',
  ink: '#fff2eb',
  muted: '#bda7b5',
} as const;
