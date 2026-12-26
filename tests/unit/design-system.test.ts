import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveTheme, applyThemeToDocument, watchSystemTheme } from '@lexion/design-system';

const designRoot = resolve(process.cwd(), 'packages', 'design-system');
const stylesCss = readFileSync(resolve(designRoot, 'src', 'styles.css'), 'utf8');
const designPackage = JSON.parse(readFileSync(resolve(designRoot, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>;
};

function themeBlock(theme: 'light' | 'dark'): Record<string, string> {
  const pattern = new RegExp(`\\[data-theme='${theme}'\\][^{]*\\{([\\s\\S]*?)\\n\\}`);
  const match = stylesCss.match(pattern);
  if (!match?.[1]) throw new Error(`Missing ${theme} token block`);
  const tokens: Record<string, string> = {};
  for (const declaration of match[1].matchAll(/(--lx-[a-z-]+):\s*([^;]+);/g)) {
    tokens[declaration[1]!] = declaration[2]!.trim().toLowerCase();
  }
  return tokens;
}

function luminance(hex: string): number {
  const int = Number.parseInt(hex.replace('#', ''), 16);
  const channels = [(int >> 16) & 255, (int >> 8) & 255, int & 255];
  const linear = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const lightTokens = themeBlock('light');
const darkTokens = themeBlock('dark');

function assertTokens(tokens: Record<string, string>, expected: Record<string, string>) {
  for (const [variable, value] of Object.entries(expected)) {
    expect(tokens[variable], variable).toBe(value);
  }
}

describe('M08 Peach & Rose token contract', () => {
  it('applies every mandated light and dark palette value', () => {
    assertTokens(lightTokens, {
      '--lx-bg': '#fff6f0',
      '--lx-surface': '#f5e1db',
      '--lx-elevated': '#fffcf9',
      '--lx-accent': '#b94e62',
      '--lx-rose': '#b94e62',
      '--lx-peach': '#e7a38e',
      '--lx-accent-secondary': '#e7a38e',
      '--lx-ink': '#32232d',
      '--lx-muted': '#78636d',
    });
    assertTokens(darkTokens, {
      '--lx-bg': '#191219',
      '--lx-surface': '#2d202c',
      '--lx-elevated': '#42303e',
      '--lx-accent': '#ffb59d',
      '--lx-peach': '#ffb59d',
      '--lx-rose': '#e99ab6',
      '--lx-accent-secondary': '#e99ab6',
      '--lx-ink': '#fff2eb',
      '--lx-muted': '#bda7b5',
    });
  });

  it('keeps palette pairs at WCAG AA contrast in both themes', () => {
    const pairs: ReadonlyArray<[string, string, string]> = [
      ['ink', '--lx-ink', '--lx-bg'],
      ['ink on elevated', '--lx-ink', '--lx-elevated'],
      ['ink on surface', '--lx-ink', '--lx-surface'],
      ['muted on ground', '--lx-muted', '--lx-bg'],
      ['muted on elevated', '--lx-muted', '--lx-elevated'],
      ['accent ink on accent', '--lx-accent-ink', '--lx-accent'],
      ['accent soft ink on soft', '--lx-accent-soft-ink', '--lx-accent-soft'],
      ['peach soft ink on soft', '--lx-peach-soft-ink', '--lx-peach-soft'],
    ];
    for (const tokens of [lightTokens, darkTokens]) {
      for (const [label, foreground, background] of pairs) {
        const ratio = contrast(tokens[foreground]!, tokens[background]!);
        expect(ratio, `${label} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(tokens['--lx-focus']!, tokens['--lx-bg']!)).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses bundled local font packages only and exposes peach/rose utility tokens', () => {
    expect(designPackage.dependencies).toMatchObject({
      '@fontsource-variable/dm-sans': expect.any(String),
      '@fontsource-variable/manrope': expect.any(String),
    });
    expect(stylesCss).toContain("@import '@fontsource-variable/manrope/index.css';");
    expect(stylesCss).toContain("@import '@fontsource-variable/dm-sans/index.css';");
    expect(stylesCss).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(stylesCss).not.toMatch(/url\(\s*['"]?https?:/);
    expect(stylesCss).toContain('--color-peach: var(--lx-peach);');
    expect(stylesCss).toContain('--color-rose: var(--lx-rose);');
    expect(stylesCss).toContain('--color-accent-secondary: var(--lx-accent-secondary);');
  });

  it('ships editorial utilities plus high-contrast, forced-colors and reduced-motion fallbacks', () => {
    for (const className of [
      '.lx-masthead',
      '.lx-hero',
      '.lx-kicker',
      '.lx-folio',
      '.lx-paper-grid',
      '.lx-editorial-rule',
    ]) {
      expect(stylesCss).toContain(className);
    }
    expect(stylesCss).toContain('@media (prefers-contrast: more)');
    expect(stylesCss).toContain('@media (forced-colors: active)');
    expect(stylesCss).toContain('@media (prefers-reduced-motion: reduce)');
  });
});

function fakeDocument() {
  return {
    documentElement: { dataset: {} as Record<string, string>, style: {} as Record<string, string> },
  } as unknown as Document;
}

describe('design-system theme helpers', () => {
  it('resolves explicit and system preferences deterministically', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('applies the resolved theme to the document root for CSS token switching', () => {
    const doc = fakeDocument();
    expect(applyThemeToDocument('system', doc, true)).toBe('dark');
    expect(doc.documentElement.dataset.theme).toBe('dark');
    expect(doc.documentElement.style.colorScheme).toBe('dark');

    expect(applyThemeToDocument('light', doc, true)).toBe('light');
    expect(doc.documentElement.dataset.theme).toBe('light');
    expect(doc.documentElement.style.colorScheme).toBe('light');

    expect(applyThemeToDocument('system', doc, false)).toBe('light');
    expect(doc.documentElement.dataset.theme).toBe('light');
  });

  it('returns a safe no-op watcher outside a browser environment', () => {
    const unsubscribe = watchSystemTheme(() => undefined);
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
  });
});
