# BRAND SYSTEM — LEXION · Peach & Rose Edition (M08)

> **Name:** LEXION — Peach & Rose Edition
> **Tagline:** Intelligence beyond the page.
> **Personality:** calm, precise, warm, candid. A quiet editorial study companion rather than a noisy assistant.
> **Version:** M08 Studio redesign of `1.0.0-rc.3`. M08 preserves the Peach & Rose palette and turns the eight
> extension workspaces, popup, side panel, options and Laboratory into a compact editorial workstation.

## 1. Logo and wordmark

- **BrandMark** (in `@lexion/design-system`): a compact rounded tile in the rose/peach accent family carrying a
  stylised "L" glyph, followed by the wordmark **LEXION** in Manrope ExtraBold with tight tracking and the tagline in
  DM Sans. Sizes: `sm` for the popup header, `md` for the side panel, options and Laboratory.
- Mastheads carry a 3 px rose → peach rule (`.lx-masthead::before`) and a Studio edition folio.
- Extension icons (16/32/48/128 px) are generated programmatically by `apps/extension/scripts/generate-icons.mjs`
  from the same palette and mark geometry.
- No blue, cyan, emerald or green appears in brand surfaces, icons, gradients or illustrations.

## 2. Typography

| Role               | Typeface                                              | Source          | Usage                                                |
| ------------------ | ----------------------------------------------------- | --------------- | ---------------------------------------------------- |
| Display / headings | **Manrope** Variable (`@fontsource-variable/manrope`) | Bundled locally | Wordmark, page titles, section headings, stat values |
| Body / UI          | **DM Sans** Variable (`@fontsource-variable/dm-sans`) | Bundled locally | Body copy, labels, buttons, kickers, metadata        |

- Both font packages are installed from the local npm registry cache and bundled by Vite; no Google Fonts or other
  remote font requests are made. No model or font files are downloaded at runtime.
- Headings use Manrope 700–800 with tight leading (`line-height: 1.15`, `letter-spacing: -0.025em`); body text uses
  DM Sans 400/500 at 15 px / 1.55.
- Fallback stacks: `'Manrope Variable', 'Manrope', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif` and
  `'DM Sans Variable', 'DM Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif`.
- Editorial kickers (`.lx-kicker`) use DM Sans 700, 11 px, uppercase, `0.16em` tracking, `--lx-accent-soft-ink`.
- No italics for brand emphasis; emphasis uses weight and the rose/peach accents.

## 3. Colour system — mandated Peach & Rose tokens

### 3.1 60–30–10 balance

- **60 % — warm ivory / deep plum ground:** `--lx-bg` fills most surfaces, with a subtle dotted paper texture.
- **30 % — blush / aubergine surfaces and ink:** cards (`--lx-surface`, `--lx-elevated`), borders (`--lx-line`) and
  text (`--lx-ink`, `--lx-ink-soft`, `--lx-muted`).
- **10 % — rose / peach accent:** primary buttons, active navigation, focus rings, section rules and small highlights
  (`--lx-accent`, `--lx-accent-secondary`, `--lx-rose`, `--lx-peach` and their soft variants).

### 3.2 Core tokens (exact values)

Mandate III fixes the following palette; the tokens below are the values shipped in
`packages/design-system/src/styles.css` and asserted by `tests/unit/design-system.test.ts` and the M08 browser audits.

| Mandate role           | Light token (value)                              | Dark token (value)                              |
| ---------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Background (`bg`)      | `--lx-bg` `#FFF6F0`                              | `--lx-bg` `#191219`                             |
| Surface (`surface`)    | `--lx-surface` `#F5E1DB`                         | `--lx-surface` `#2D202C`                        |
| Elevated (`elevated`)  | `--lx-elevated` `#FFFCF9`                        | `--lx-elevated` `#42303E`                       |
| Rose / accent          | `--lx-accent` / `--lx-rose` `#B94E62`            | `--lx-peach` / `--lx-accent` `#FFB59D`          |
| Peach / rose secondary | `--lx-peach` / `--lx-accent-secondary` `#E7A38E` | `--lx-rose` / `--lx-accent-secondary` `#E99AB6` |
| Ink (`ink`)            | `--lx-ink` `#32232D`                             | `--lx-ink` `#FFF2EB`                            |
| Muted (`muted`)        | `--lx-muted` `#78636D`                           | `--lx-muted` `#BDA7B5`                          |

Supporting tokens (derived tints, borders, status) remain in `styles.css`: `--lx-bg-tint`, `--lx-surface-strong`,
`--lx-ink-soft`, `--lx-line`, `--lx-line-strong`, `--lx-accent-hover`, `--lx-accent-ink`,
`--lx-accent-soft(-ink)`, `--lx-peach-soft(-ink)`, `--lx-warning`, `--lx-danger`, `--lx-success`, `--lx-focus`.
The light theme uses `--lx-focus: #B94E62`; dark uses `--lx-focus: #FFB59D`.

### 3.3 Status tones

Status is **never conveyed by colour alone**: every status pill, badge, alert and diagnostic row pairs colour with
an icon and explicit text.

| Status     | Light foreground / soft background | Dark foreground / soft background |
| ---------- | ---------------------------------- | --------------------------------- |
| Warning    | `#7a4e1b` / `#fbebd5`              | `#e3b07a` / `#3f2f26`             |
| Danger     | `#8f2d41` / `#f9dcdc`              | `#f08a98` / `#46252e`             |
| Success    | `#3f5a46` / `#e4ede2`              | `#a9c7a5` / `#2b3a2e`             |
| Focus ring | `#B94E62`                          | `#FFB59D`                         |

Success uses a desaturated sage/olive tone only as a functional status hue with icon + label; it is not used for
brand surfaces, gradients, buttons or marketing emphasis. It is the sole exception to the no-green brand rule.

### 3.4 Contrast (computed, automated audit)

Computed with the standard WCAG relative-luminance formula in `tests/unit/design-system.test.ts` and re-measured in
real Chromium by the M08 audits (`evidence/m09/m08-browser/extension-audit.json` and `laboratory-audit.json`):

| Pair (light)                          | Ratio       | Pair (dark)                           | Ratio       |
| ------------------------------------- | ----------- | ------------------------------------- | ----------- |
| `#32232D` ink on `#FFF6F0` bg         | **13.93:1** | `#FFF2EB` ink on `#191219` bg         | **16.77:1** |
| `#32232D` ink on `#FFFCF9` elevated   | **14.53:1** | `#FFF2EB` ink on `#42303E` elevated   | **11.11:1** |
| `#32232D` ink on `#F5E1DB` surface    | **11.79:1** | `#FFF2EB` ink on `#2D202C` surface    | **14.14:1** |
| `#78636D` muted on `#FFF6F0` bg       | **5.18:1**  | `#BDA7B5` muted on `#191219` bg       | **8.20:1**  |
| `#78636D` muted on `#FFFCF9` elevated | **5.40:1**  | `#BDA7B5` muted on `#42303E` elevated | **5.43:1**  |
| `#FFF6F0` on `#B94E62` accent button  | **4.55:1**  | `#191219` on `#FFB59D` accent button  | **10.81:1** |
| `#7E2E40` on `#F7D9D9` accent soft    | **6.75:1**  | `#FFD3C4` on `#4A2E3C` accent soft    | **8.80:1**  |
| `#74341F` on `#FBE2D7` peach soft     | **7.53:1**  | `#FFD9E4` on `#4B2F3B` peach soft     | **9.21:1**  |
| `#B94E62` focus ring on `#FFF6F0` bg  | **4.55:1**  | `#FFB59D` focus ring on `#191219` bg  | **10.81:1** |

Mutation rule: do not place `--lx-muted` on `--lx-surface` (`#78636D` on `#F5E1DB` is below 4.5:1); use `--lx-ink-soft`
or place muted text on `bg`/`elevated` only. Interactive focus uses a 2 px focus ring plus offset so it is visible on
both grounds. These are computed and automated-Chromium checks; no manual third-party WCAG audit certificate exists.

## 4. Editorial workstation language (M08)

- **Masthead:** `.lx-masthead` — elevated tinted band with 3 px `--lx-accent → --lx-accent-secondary → --lx-accent`
  rule, wordmark, tagline and theme switcher.
- **Studio edition folio:** `.lx-folio` tabular Manrope 800, `0.08em` tracking; extension masthead shows
  `Peach & Rose · Studio edition` and version `1.0.0-rc.3`.
- **Workspace index:** numbered editorial navigation tabs (01–08). The numbers are `aria-hidden` so accessible names
  remain exactly `Overview`, `Page Intelligence`, `Language Analysis`, `Assistant`, `Vocabulary`, `Laboratory`,
  `Activity & Diagnostics`, `Settings` (short labels in the popup: `Overview`, `Page`, `Language`, `Assistant`,
  `Vocabulary`, `Lab`, `Activity`, `Settings`).
- **SectionHeading:** eyebrow kicker + Manrope title + optional description/actions + hairline editorial rule
  (`.lx-editorial-rule`); actions wrap at 200% zoom.
- **Paper ground:** `.lx-paper-grid` and `.lx-surface-gradient` replace generic flat panels; `.lx-hero` provides a
  peach/rose wash with a 2 px accent top rule for Laboratory and overview heroes.
- **Compact cards:** `Card` is `rounded-lx-lg` with `min-w-0`, hairline border, warm shadow and optional accent
  `tone`. Cards are less rounded and denser than the M07 rounded-2xl style.
- **Square-ish controls:** controls/badges use `rounded-lg`/`rounded-md` (not pill-heavy); primary/secondary/ghost/
  danger/outline `Button` sizes have min heights 36 px (`sm`), 44 px (`md`), 48 px (`lg`); `IconButton` 36 px / 44 px.
  Touch-target audits measured every interactive control at ≥36 px tall and clear of horizontal overflow.
- **Alert:** 3 px left accent bar, icon + text, status tones paired with icon/label.
- **EmptyState:** dashed editorial rule card with icon plate.
- **SegmentedControl:** compact segmented switcher for theme and mode choices.
- **Dialogs:** native `<dialog>` overlays in Laboratory and extension; both dismiss (Escape/close) and accept flows
  are covered by the M08 browser audits.

## 5. Theming, motion and accessibility

- **Themes:** `system` (default), `light`, `dark`. Applied via `data-theme` on `<html>` with a pre-JavaScript
  `prefers-color-scheme` fallback.
- **ThemeSwitcher:** segmented control labelled "Colour theme" with System / Light / Dark options, icons and
  `aria-pressed`. Present in side panel header, options header and Laboratory header; the popup Settings workspace
  also offers it.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` collapses animations/transitions to 0.01 ms. M08
  audit measured `maxTransitionMs: 0.01` and `maxAnimationMs: 0.01` in Chromium.
- **High contrast / forced colors:** `@media (prefers-contrast: more)` promotes `--lx-line` to `--lx-line-strong` and
  removes the paper texture; `@media (forced-colors: active)` removes gradients/textures, maps backgrounds to
  `Canvas`, rules to `Highlight` and focuses to `Highlight`. Both were verified in Chromium
  (`forcedColors.bodyBackgroundImage: "none"`, `forcedColors.focus.outlineStyle: "solid"`).
- **Focus:** 2 px `:focus-visible` outline in `--lx-focus` with 2 px offset; skip links in both apps. M08 audit
  confirmed keyboard focus (`extension-popup-m08-keyboard-focus.png`).
- **Reflow and text scaling:** M08 audit swept extension popup, side panel and options across all 8 workspaces at
  480 px width and 200% text scaling with **0 px horizontal overflow** (24 combinations), and Laboratory exercise,
  Practice Studio, runner and transcript views at 480 px / 200%. Widths 320/360/390/420/480 px were exercised by
  the existing reflow tests plus the M08 audits; no horizontal overflow was reported.
- **Surface copy:** Laboratory reports **24 exercises** (the M08 hero, index and tests reflect the current 24-fixture
  Library) and **13 Practice Studio activities**; no analytics, mastery or educational-efficacy metrics are invented
  or claimed.

## 6. Voice and microcopy

- **Candid:** "Curated, high-precision rules. Every finding shows its fragment, reasoning and limits."
- **Calm:** no exclamation marks, no hype, no anthropomorphism ("the engine reports…", not "I think…").
- **Privacy-forward:** "analysed on this device", "only a compact summary is kept in history, never the text itself".
- **Honest about limits:** "This is not a guarantee that the text is error-free." / "Automation testing — not language reasoning."
- **Sentence case** for headings and buttons; British spelling in product copy ("analyse", "colour"), typographic
  quotes and dashes in prose.

## 7. Imagery and iconography

- Icons from **Lucide** (`lucide-react`), 1.75–2 px stroke, `aria-hidden` when decorative, always paired with text
  or an accessible label.
- No stock photography, no illustration libraries, no emoji in product UI.
- M08 reference screenshots (captured from real Chromium, light/dark/forced-colors/keyboard/200%):
  `evidence/m09/m08-browser/extension-*.png` and `evidence/m09/m08-browser/laboratory-*.png`.
  Machine-readable audit records: `evidence/m09/m08-browser/extension-audit.json` and
  `evidence/m09/m08-browser/laboratory-audit.json`.
- Historical M07 screenshots remain preserved under `evidence/m07/browser/` and must never be overwritten.

## 8. Do / Don't

| Do                                                                                       | Don't                                                                         |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Keep grounds warm ivory (light) or deep plum (dark)                                      | Use pure white `#fff` or pure black `#000` as page grounds                    |
| Use rose `#B94E62` / peach `#E7A38E` (light) and peach `#FFB59D` / rose `#E99AB6` (dark) | Use blue, cyan, emerald or green for brand surfaces, buttons, charts or icons |
| Pair status colour with icon + text                                                      | Rely on red/green alone to signal correct/incorrect                           |
| Bundle fonts locally                                                                     | Load fonts or scripts from a CDN                                              |
| Respect reduced motion and forced colors                                                 | Use looping attention-seeking animation                                       |
| Show limitations alongside findings                                                      | Present heuristic scores as certainty or probability                          |
| Keep editorial density with wrapping actions                                             | Introduce horizontal overflow at 320 px or 200% text scale                    |

## 9. Implementation references

- Tokens and base styles: `packages/design-system/src/styles.css`
- Primitives: `packages/design-system/src/components.tsx`
- Theme helpers: `packages/design-system/src/theme.ts`
- Icon generator: `apps/extension/scripts/generate-icons.mjs`
- Design-system token/contrast tests: `tests/unit/design-system.test.ts`
- M08 browser audits/screenshots: `tests/browser/m08-audit.ts`,
  `evidence/m09/m08-browser/extension-audit.json`, `evidence/m09/m08-browser/laboratory-audit.json`,
  `evidence/m09/m08-browser/*.png`
- Full browser run log: `evidence/m09/browser-after-m08-full.log`
