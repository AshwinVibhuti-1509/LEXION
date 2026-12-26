import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  MANDATED_DARK_TOKENS,
  MANDATED_LIGHT_TOKENS,
  auditTouchTargets,
  contrastRatio,
  horizontalOverflow,
  measureContrastPairs,
  readThemeTokens,
} from './m08-audit';

const evidenceDir = resolve(process.cwd(), 'evidence', 'm09', 'browser');
mkdirSync(evidenceDir, { recursive: true });

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test.describe('LEXION Laboratory — production bundle in Chromium', () => {
  test('loads with branding, ten exercise types, no console errors and no external network requests', async ({
    page,
    context,
  }) => {
    const errors = collectPageErrors(page);
    const requests: string[] = [];
    context.on('request', (request) => requests.push(request.url()));

    await page.goto('/');
    await expect(page).toHaveTitle(/LEXION Laboratory/i);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Original exercises');
    await expect(page.getByText('10 exercise types · 24 original fixtures')).toBeVisible();
    await expect(
      page.getByText('LEXION Laboratory 1.0.0-rc.3 · Peach & Rose Edition'),
    ).toBeVisible();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();
    await expect(page.locator('[data-lexion-exercise]')).toHaveAttribute(
      'data-lexion-exercise-type',
      'multiple-choice-grammar',
    );
    await expect(page.locator('[data-lexion-question="mcg-01-q1"]')).toBeVisible();

    const external = requests.filter(
      (url) => !url.startsWith('http://localhost:4173/') && !url.startsWith('data:'),
    );
    expect(external, `unexpected external requests: ${external.join(', ')}`).toEqual([]);
    expect(errors).toEqual([]);

    // Brand tokens are actually applied to the document.
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-desktop-learner.png'),
      fullPage: true,
    });
  });

  test('learner flow: hints, deterministic grading, locked submission, reset and persistence', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    const exercise = page.locator('[data-lexion-exercise="mcg-01"]');
    await expect(exercise).toHaveAttribute('data-lexion-submitted', 'false');
    await expect(page.locator('[data-testid="exercise-result"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="reasoning-panel"]')).toHaveCount(0);

    // Hints are revealed one at a time before submission.
    await page.getByRole('button', { name: 'Reveal hint 1' }).click();
    await expect(page.getByText('Hints · 1 of 2 revealed')).toBeVisible();
    await page.getByRole('button', { name: 'Reveal hint 2' }).click();
    await expect(page.getByText('Hints · 2 of 2 revealed')).toBeVisible();
    await expect(page.getByRole('button', { name: /Reveal hint/ })).toHaveCount(0);

    // Choose the correct answer "has" and submit.
    await page.locator('[data-lexion-choice-id="b"] input').check();
    await page.locator('[data-lexion-submit]').click();
    await expect(exercise).toHaveAttribute('data-lexion-submitted', 'true');
    await expect(page.locator('[data-testid="exercise-result"]')).toHaveAttribute(
      'data-correct',
      'true',
    );
    await expect(page.locator('[data-testid="reasoning-panel"]')).toContainText('Ground truth:');
    await expect(page.locator('[data-testid="reasoning-panel"]')).toContainText(/b\s*[—-]\s*has/);
    await expect(page.locator('[data-lexion-submit]')).toBeDisabled();
    await expect(
      page.getByText('Submitted answers are locked. Reset the exercise to try again.'),
    ).toBeVisible();
    await expect(page.getByText('1 of 24 submitted · 1 correct')).toBeVisible();

    // Inputs are disabled after submission, so the answer cannot be altered.
    await expect(page.locator('[data-lexion-choice-id="a"] input')).toBeDisabled();
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-desktop-submitted.png'),
      fullPage: true,
    });

    // Reload: progress and submitted state persist in localStorage.
    await page.reload();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toHaveAttribute(
      'data-lexion-submitted',
      'true',
    );
    await expect(page.locator('[data-testid="exercise-result"]')).toHaveAttribute(
      'data-correct',
      'true',
    );

    // Reset the exercise and verify a wrong answer is graded incorrect with feedback.
    await page.getByRole('button', { name: 'Reset exercise' }).click();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toHaveAttribute(
      'data-lexion-submitted',
      'false',
    );
    await page.locator('[data-lexion-choice-id="a"] input').check();
    await page.locator('[data-lexion-submit]').click();
    await expect(page.locator('[data-testid="exercise-result"]')).toHaveAttribute(
      'data-correct',
      'false',
    );
    await expect(page.locator('[data-testid="grade-detail"]')).toContainText('has');
    expect(errors).toEqual([]);
  });

  test('advances through exercises, navigates via the exercise navigator and reaches the completion view', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    await page.locator('[data-lexion-advance="next"]').click();
    await expect(page.locator('[data-lexion-exercise="mcg-02"]')).toBeVisible();
    await expect(page.getByText('Exercise 2 of 24 · mcg-02')).toBeVisible();
    await page.locator('[data-lexion-advance="previous"]').click();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();

    // Open the navigator and jump to the last exercise.
    await page.locator('[data-testid="exercise-navigator"] summary').click();
    await page.locator('[data-testid="exercise-navigator"] button[aria-label]').last().click();
    await expect(page.locator('[data-lexion-exercise="te-02"]')).toBeVisible();
    await expect(page.locator('[data-lexion-advance="next"]')).toHaveText(/Finish & review/);
    await page.locator('[data-lexion-advance="next"]').click();
    await expect(page.locator('[data-lexion-complete="true"]')).toBeVisible();
    await expect(page.locator('[data-lexion-exercise]')).toHaveCount(0);
    await expect(page.getByTestId('completion-view')).toContainText('Review');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-desktop-completion.png'),
      fullPage: true,
    });

    // Review an exercise from the completion view, then finish again.
    await page.locator('[data-testid="completion-view"] button').first().click();
    await expect(page.locator('[data-lexion-exercise]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demonstration mode drives the automation engine through the structured DOM contract', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    await page.getByRole('button', { name: 'Demonstration mode' }).click();
    const panel = page.locator('[data-testid="demo-panel"]');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Automation testing — not language reasoning');
    await expect(panel).toContainText('Recognised exercise');
    await expect(panel).toContainText('mcg-01 · multiple-choice-grammar');
    await expect(panel).toContainText('localhost:4173');
    await expect(panel.getByText('Allowed', { exact: true })).toBeVisible();

    await panel.getByRole('button', { name: 'Start demonstration' }).click();
    const result = page.locator('[data-testid="demo-result"]');
    await expect(result).toHaveAttribute('data-status', 'completed', { timeout: 15_000 });
    await expect(result).toContainText('Run completed');
    await expect(result).toContainText('exercise mcg-01 (multiple-choice-grammar)');
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toHaveAttribute(
      'data-lexion-submitted',
      'true',
    );
    await expect(page.locator('[data-testid="exercise-result"]')).toHaveAttribute(
      'data-correct',
      'true',
    );
    const log = page.locator('[data-testid="demo-log"]');
    await expect(log).toContainText('Step 1:');
    await expect(log).toContainText('action(s) succeeded');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-desktop-demo.png'),
      fullPage: true,
    });

    // Duplicate submission is refused by the engine (visible error code, no second submit).
    await panel.getByRole('button', { name: 'Start demonstration' }).click();
    await expect(result).toHaveAttribute('data-status', 'failed', { timeout: 15_000 });
    await expect(result).toContainText('ALREADY_SUBMITTED');
    await expect(page.locator('[data-lexion-submit]')).toBeDisabled();

    // Reset, enable "advance" and run again: the engine navigates and re-recognises the next exercise.
    await page.getByRole('button', { name: 'Reset exercise' }).click();
    await panel.getByLabel(/After submitting, also advance/).check();
    await panel.getByRole('button', { name: 'Start demonstration' }).click();
    await expect(result).toHaveAttribute('data-status', 'completed', { timeout: 15_000 });
    await expect(page.locator('[data-lexion-exercise="mcg-02"]')).toBeVisible();
    await expect(page.locator('[data-testid="demo-panel"]')).toContainText(
      'mcg-02 · multiple-choice-grammar',
    );
    expect(errors).toEqual([]);
  });

  test('theme switching, reduced-motion preference and mobile layout remain usable and accessible', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe('rgb(25, 18, 25)');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-desktop-dark.png'),
      fullPage: true,
    });

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(
      await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    ).toBe(true);

    // Keyboard: skip link is the first focusable element and moves focus to the main landmark.
    await page.keyboard.press('Tab');
    await expect(page.locator('a.lx-skip-link')).toBeFocused();

    // Mobile viewport: no horizontal overflow, core controls reachable, navigation wraps.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();
    await expect(page.locator('[data-lexion-submit]')).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-mobile-light.png'),
      fullPage: true,
    });

    // Mobile demonstration mode keeps the panel in a single column and the run button visible.
    await page.getByRole('button', { name: 'Demonstration mode' }).click();
    await expect(page.locator('[data-testid="demo-panel"]')).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(mobileOverflow).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-mobile-demo.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });

  test('covers all ten original exercise types and Practice Studio widths at 320-480 px', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    const expectedTypes = [
      'multiple-choice-grammar',
      'vocabulary-selection',
      'fill-in-the-blank',
      'sentence-correction',
      'dropdown-selection',
      'reading-comprehension',
      'word-arrangement',
      'matching',
      'multi-select',
      'text-entry',
    ];
    const seenTypes = new Set<string>();
    for (let index = 0; index < 24; index += 1) {
      const exercise = page.locator('[data-lexion-exercise]');
      await expect(exercise).toBeVisible();
      seenTypes.add((await exercise.getAttribute('data-lexion-exercise-type')) ?? '');
      await expect(page.locator('[data-lexion-submit]')).toBeEnabled();
      if (index < 23) {
        await page.locator('[data-lexion-advance="next"]').click();
      }
    }
    expect([...seenTypes].sort()).toEqual([...expectedTypes].sort());

    // Return to the first exercise through the navigator.
    await page.locator('[data-testid="exercise-navigator"] summary').click();
    await page.locator('[data-testid="exercise-navigator"] button[aria-label]').first().click();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();

    for (const width of [320, 360, 390, 420, 480]) {
      await page.setViewportSize({ width, height: 860 });
      const exerciseOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(exerciseOverflow, `exercise view at ${width}px`).toBeLessThanOrEqual(1);

      await page.getByTestId('laboratory-view-studio').click();
      await expect(page.getByTestId('practice-studio')).toBeVisible();
      await page.getByTestId('studio-activity-studio-transcript-01').click();
      await expect(page.getByTestId('studio-runner')).toBeVisible();
      const studioOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(studioOverflow, `studio transcript view at ${width}px`).toBeLessThanOrEqual(1);
      if (width === 320) {
        await page.screenshot({
          path: resolve(evidenceDir, 'laboratory-studio-transcript-320.png'),
          fullPage: true,
        });
      }
      if (width === 480) {
        await page.screenshot({
          path: resolve(evidenceDir, 'laboratory-studio-transcript-480.png'),
          fullPage: true,
        });
      }
      await page.getByTestId('laboratory-view-exercises').click();
      await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('Practice Studio records hints, topics, vocabulary history, export, deletion and import locally', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();

    const studio = page.getByTestId('practice-studio');
    await expect(studio).toBeVisible();
    await expect(studio).toContainText('13 original studio activities');
    await expect(page.getByTestId('studio-progress')).toContainText(
      '0 attempt(s) · 0% accuracy · 0 vocabulary review(s)',
    );
    const recommendation = page.getByTestId('studio-recommendation');
    await expect(recommendation).toContainText('Deterministic adaptive recommendation');
    await expect(recommendation).toContainText('cold-start');
    await expect(recommendation).toContainText('adaptive-score-v1');

    // Grammar reasoning item: progressive hints, validation, wrong then correct attempts.
    await page.getByTestId('studio-activity-studio-grammar-01').click();
    const runner = page.getByTestId('studio-runner');
    await expect(runner).toHaveAttribute('data-studio-activity', 'studio-grammar-01');
    await expect(runner).toContainText('Each of the students');
    await expect(runner).toContainText('Each of the students have a printed schedule.');

    await page.getByTestId('studio-hint').click();
    await expect(page.getByTestId('studio-hints')).toContainText('Hints · 1 of 2 revealed');
    await expect(page.getByTestId('studio-hints')).toContainText(
      'Find the subject before looking at the verb.',
    );
    await page.getByTestId('studio-hint').click();
    await expect(page.getByTestId('studio-hints')).toContainText('Hints · 2 of 2 revealed');
    await expect(page.getByTestId('studio-hint')).toHaveText('All hints shown');

    await page.getByTestId('studio-submit').click();
    await expect(page.getByText('Choose an answer before submitting.')).toBeVisible();

    await page.locator('[data-testid="studio-runner"] input[type="radio"]').nth(1).check();
    await page.getByTestId('studio-submit').click();
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'false');
    await expect(page.getByTestId('studio-result')).toContainText('Review this one');
    await expect(page.getByTestId('studio-result')).toContainText(
      'Each of the students has a printed schedule.',
    );
    await expect(page.getByTestId('studio-result')).toContainText('Hints used: 2');

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('studio-result')).toHaveCount(0);
    await page.locator('[data-testid="studio-runner"] input[type="radio"]').nth(0).check();
    await page.getByTestId('studio-submit').click();
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'true');
    await expect(page.getByTestId('studio-result')).toContainText(
      'The subject is “Each”, which is singular.',
    );
    await expect(page.getByTestId('studio-progress')).toContainText(
      '2 attempt(s) · 50% accuracy · 0 vocabulary review(s)',
    );
    const analytics = page.getByTestId('studio-analytics');
    await expect(analytics.locator('tbody')).toContainText('agreement');
    await expect(analytics.locator('tbody')).toContainText('2 (1 correct)');
    await expect(analytics.locator('tbody')).toContainText('50%');
    await expect(analytics.locator('tbody')).toContainText('agreement: 1');
    await expect(recommendation).toContainText('under-practiced-topic');

    // Vocabulary revision records review history separately from attempts.
    await page.getByTestId('studio-activity-studio-vocab-01').click();
    await expect(page.getByTestId('studio-runner')).toHaveAttribute(
      'data-studio-activity',
      'studio-vocab-01',
    );
    await page.locator('[data-testid="studio-runner"] input[type="radio"]').nth(0).check();
    await page.getByTestId('studio-submit').click();
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'true');
    await expect(page.getByTestId('studio-progress')).toContainText(
      '3 attempt(s) · 67% accuracy · 1 vocabulary review(s)',
    );
    await expect(analytics).toContainText('meticulous');
    await expect(analytics).toContainText('1 review(s)');
    await expect(analytics).toContainText('last: known');

    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('lexion.learning.analytics.v1');
      return raw
        ? (JSON.parse(raw) as {
            schemaVersion: number;
            attempts: unknown[];
            vocabularyReviews: unknown[];
            sessions: unknown[];
          })
        : null;
    });
    expect(stored).not.toBeNull();
    expect(stored?.schemaVersion).toBe(1);
    expect(stored?.attempts).toHaveLength(3);
    expect(stored?.vocabularyReviews).toHaveLength(1);
    expect(stored?.sessions.length ?? 0).toBeGreaterThanOrEqual(1);

    // Export contains a versioned payload; invalid import is rejected visibly.
    await page.getByRole('button', { name: 'Create export' }).click();
    const exportArea = page.getByTestId('studio-export-json');
    await expect(exportArea).not.toHaveValue('');
    const exported = await exportArea.inputValue();
    const parsedExport = JSON.parse(exported) as {
      format: string;
      exportVersion: number;
      state: { schemaVersion: number; attempts: unknown[]; vocabularyReviews: unknown[] };
    };
    expect(parsedExport.format).toBe('lexion-learning-export');
    expect(parsedExport.exportVersion).toBe(1);
    expect(parsedExport.state.schemaVersion).toBe(1);
    expect(parsedExport.state.attempts).toHaveLength(3);
    expect(parsedExport.state.vocabularyReviews).toHaveLength(1);

    await page.getByTestId('studio-import-json').fill('{not valid json');
    await page.getByRole('button', { name: 'Import JSON' }).click();
    await expect(page.getByText('Analytics action failed')).toBeVisible();

    // Delete all with confirmation, then import the exported payload back.
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Delete all analytics' }).click();
    await expect(
      page.getByText('All Practice Studio analytics were deleted from this browser.'),
    ).toBeVisible();
    await expect(page.getByTestId('studio-progress')).toContainText('0 attempt(s)');

    await page.getByTestId('studio-import-json').fill(exported);
    await page.getByRole('button', { name: 'Import JSON' }).click();
    await expect(
      page.getByText('Import complete: 3 attempt(s) and 1 vocabulary review(s) stored'),
    ).toBeVisible();
    await expect(page.getByTestId('studio-progress')).toContainText('3 attempt(s)');
    await page.getByRole('button', { name: 'Import JSON' }).click();
    await expect(page.getByText('(3 duplicate attempt id(s) skipped)')).toBeVisible();

    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();
    await expect(page.getByTestId('studio-progress')).toContainText('3 attempt(s)');
    await expect(page.getByTestId('studio-progress')).toContainText('1 vocabulary review(s)');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-studio-desktop.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });

  test('Practice Studio supports listening fallback, manual transcripts, optional recording states and recovery', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();

    // Listening comprehension: playback controls, hidden-by-default transcript fallback and graded answer.
    await page.getByTestId('studio-activity-studio-listening-01').click();
    const runner = page.getByTestId('studio-runner');
    await expect(runner).toHaveAttribute('data-studio-activity', 'studio-listening-01');
    await expect(page.getByTestId('studio-passage')).toHaveCount(0);
    await page.getByTestId('toggle-passage').click();
    await expect(page.getByTestId('studio-passage')).toContainText(
      'The campus library opens at eight on weekdays and at ten on weekends.',
    );
    await page.getByTestId('toggle-passage').click();
    await expect(page.getByTestId('studio-passage')).toHaveCount(0);
    await expect(page.getByTestId('listening-controls')).toContainText(
      'not a pronunciation assessment',
    );
    await page.getByTestId('listening-play').click();
    const playbackText = (await page.getByTestId('listening-status').textContent()) ?? '';
    expect(playbackText).toMatch(/Playback: (speaking|ended|error|unsupported)/);
    if (/speaking|paused/.test(playbackText)) {
      await page.getByTestId('listening-stop').click();
      await expect(page.getByTestId('listening-status')).toContainText('Playback: idle');
    }
    await runner.locator('input[type="radio"]').nth(2).check();
    await page.getByTestId('studio-submit').click();
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'true');

    // Transcript item: recognition disabled by default, manual transcript comparison works.
    await page.getByTestId('studio-activity-studio-transcript-01').click();
    const transcriptRunner = page.getByTestId('studio-runner');
    await expect(transcriptRunner).toHaveAttribute('data-studio-activity', 'studio-transcript-01');
    await expect(page.getByTestId('studio-passage')).toHaveCount(0);
    await expect(
      page.getByText(/Recording starts only when you press Start recording\./),
    ).toBeVisible();
    await expect(
      page.getByText(/not a pronunciation assessment|not pronunciation/i).first(),
    ).toBeVisible();
    await expect(page.getByTestId('recognition-status')).toContainText(
      'Recognition: disabled (default)',
    );
    await expect(
      page.getByLabel('Enable experimental browser speech recognition'),
    ).not.toBeChecked();
    await expect(page.getByText(/manual transcript entry/i).first()).toBeVisible();
    await expect(page.getByText(/Matching checks words only, not pronunciation/i)).toBeVisible();

    // Recording is user initiated; in headless Chromium the environment may deny or provide capture.
    await page.getByTestId('recorder-start').click();
    await expect
      .poll(async () => (await page.getByTestId('recorder-status').textContent()) ?? '', {
        timeout: 10_000,
      })
      .toMatch(/Recorder: (recording|stopped|error)/);
    const recorderText = (await page.getByTestId('recorder-status').textContent()) ?? '';
    writeFileSync(
      resolve(evidenceDir, 'studio-recorder-browser-state.json'),
      `${JSON.stringify({ observedState: recorderText, headless: true, timestamp: new Date().toISOString() }, null, 2)}\n`,
    );
    if (/Recorder: recording/.test(recorderText)) {
      await expect(page.getByTestId('recorder-stop')).toBeEnabled();
      await page.getByTestId('recorder-stop').click();
      await expect
        .poll(async () => (await page.getByTestId('recorder-status').textContent()) ?? '')
        .toMatch(/Recorder: stopped/);
    } else {
      await expect(page.getByTestId('recorder-status')).toContainText(/no recording stored/);
    }

    const transcript = page.getByTestId('transcript-input');
    await transcript.fill(
      'The quiet garden closes at sunset, so please return the tools before the bell rings.',
    );
    await page.getByTestId('studio-compare').click();
    const match = page.getByTestId('studio-transcript-match');
    await expect(match).toContainText('100% word overlap');
    await expect(match).toContainText('not an acoustic or phoneme-level pronunciation assessment');
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'true');
    await expect(page.getByTestId('studio-passage')).toContainText(
      'The quiet garden closes at sunset',
    );
    await expect(page.getByTestId('studio-progress')).toContainText('2 attempt(s)');

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('studio-result')).toHaveCount(0);
    await page.getByTestId('transcript-input').fill('The quiet garden closes at sunrise.');
    await page.getByTestId('studio-compare').click();
    await expect(page.getByTestId('studio-result')).toHaveAttribute('data-correct', 'false');
    await expect(page.getByTestId('studio-transcript-match')).toContainText('reference words');
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-studio-transcript-result.png'),
      fullPage: true,
    });

    // Corrupt storage recovers into a clean store with visible metadata.
    await page.evaluate(() =>
      window.localStorage.setItem('lexion.learning.analytics.v1', '{broken json'),
    );
    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();
    await expect(page.getByTestId('studio-recovery')).toContainText('Stored JSON was corrupt.');
    await expect(page.getByTestId('studio-recovery')).toContainText('recovery count 1');
    await expect(page.getByTestId('studio-progress')).toContainText('0 attempt(s)');

    // Future-version storage is read-only and left byte-for-byte untouched.
    const futurePayload = JSON.stringify({ schemaVersion: 2, attempts: [] });
    await page.evaluate(
      (payload) => window.localStorage.setItem('lexion.learning.analytics.v1', payload),
      futurePayload,
    );
    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();
    await expect(page.getByText('Local analytics are read-only')).toBeVisible();
    await expect(page.getByText(/Newer-version data was left untouched/)).toBeVisible();
    expect(
      await page.evaluate(() => window.localStorage.getItem('lexion.learning.analytics.v1')),
    ).toBe(futurePayload);
    expect(errors).toEqual([]);
  });

  test('Practice Studio has accessible names, labelled controls, visible keyboard focus and reduced motion', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.getByTestId('laboratory-view-studio').click();
    await page.getByTestId('studio-activity-studio-transcript-01').click();
    await expect(page.getByTestId('studio-runner')).toBeVisible();

    expect(
      await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    ).toBe(true);

    const unnamedButtons = await page
      .getByTestId('practice-studio')
      .locator('button')
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const label = button.getAttribute('aria-label')?.trim();
            const text = (button.textContent ?? '').trim();
            const title = button.getAttribute('title')?.trim();
            const labelledBy = button.getAttribute('aria-labelledby');
            return !(label || text || title || labelledBy);
          })
          .map((button) => button.outerHTML.slice(0, 120)),
      );
    expect(unnamedButtons).toEqual([]);

    const unlabeledControls = await page
      .getByTestId('practice-studio')
      .locator('input:not([type="hidden"]), select, textarea')
      .evaluateAll((elements) =>
        elements
          .filter((element) => {
            const id = element.getAttribute('id');
            const ariaLabel = element.getAttribute('aria-label')?.trim();
            const ariaLabelledBy = element.getAttribute('aria-labelledby');
            const hasForLabel =
              id !== null && document.querySelector(`label[for="${CSS.escape(id)}"]`) !== null;
            const wrapped = element.closest('label') !== null;
            return !(ariaLabel || ariaLabelledBy || hasForLabel || wrapped);
          })
          .map((element) => element.outerHTML.slice(0, 120)),
      );
    expect(unlabeledControls).toEqual([]);

    // Keyboard: skip link receives first focus, then Tab moves to a visibly outlined control.
    await page.locator('a.lx-skip-link').focus();
    await page.keyboard.press('Tab');
    const focusState = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        tag: element.tagName,
        text: (element.textContent ?? '').trim().slice(0, 60),
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
      };
    });
    expect(focusState).not.toBeNull();
    expect(focusState?.outlineStyle).not.toBe('none');
    expect(focusState?.outlineWidth ?? 0).toBeGreaterThan(0);
    await page.screenshot({
      path: resolve(evidenceDir, 'laboratory-studio-keyboard-focus.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
  });

  test('M08 Studio audit: palette, contrast, forced colors, text scaling, touch targets, motion and dialogs', async ({
    page,
  }) => {
    const m08Dir = resolve(process.cwd(), 'evidence', 'm09', 'm08-browser');
    mkdirSync(m08Dir, { recursive: true });
    const errors = collectPageErrors(page);
    await page.emulateMedia({
      reducedMotion: 'no-preference',
      colorScheme: 'light',
      forcedColors: 'none',
      contrast: 'no-preference',
    });
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    // Mandated light palette values are applied verbatim on the document root.
    const light = await readThemeTokens(page);
    for (const [key, value] of Object.entries(MANDATED_LIGHT_TOKENS)) {
      expect(light[key], `light ${key}`).toBe(value);
    }
    const pairs: ReadonlyArray<[string, string, string]> = [
      ['inkOnBg', 'ink', 'bg'],
      ['inkOnElevated', 'ink', 'elevated'],
      ['inkOnSurface', 'ink', 'surface'],
      ['mutedOnBg', 'muted', 'bg'],
      ['mutedOnElevated', 'muted', 'elevated'],
      ['accentInkOnAccent', 'accentInk', 'accent'],
      ['accentSoftInkOnSoft', 'accentSoftInk', 'accentSoft'],
      ['peachSoftInkOnSoft', 'peachSoftInk', 'peachSoft'],
    ];
    const lightPairs = measureContrastPairs(light, pairs);
    for (const [name, pair] of Object.entries(lightPairs)) {
      expect(pair.passesAA, `light ${name} = ${pair.ratio}:1`).toBe(true);
    }
    const lightFocusContrast = Number(contrastRatio(light.focus, light.bg).toFixed(2));
    expect(lightFocusContrast).toBeGreaterThanOrEqual(3);
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-light-learner.png'),
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = await readThemeTokens(page);
    for (const [key, value] of Object.entries(MANDATED_DARK_TOKENS)) {
      expect(dark[key], `dark ${key}`).toBe(value);
    }
    const darkPairs = measureContrastPairs(dark, pairs);
    for (const [name, pair] of Object.entries(darkPairs)) {
      expect(pair.passesAA, `dark ${name} = ${pair.ratio}:1`).toBe(true);
    }
    const darkFocusContrast = Number(contrastRatio(dark.focus, dark.bg).toFixed(2));
    expect(darkFocusContrast).toBeGreaterThanOrEqual(3);
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-dark-learner.png'),
      fullPage: true,
    });
    await page.getByTestId('laboratory-view-studio').click();
    await expect(page.getByTestId('practice-studio')).toBeVisible();
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-dark-studio.png'),
      fullPage: true,
    });
    await page.getByTestId('laboratory-view-exercises').click();
    await page.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // High contrast / forced colours: custom backgrounds and shadows are removed and focus stays visible.
    await page.emulateMedia({ forcedColors: 'active', contrast: 'more' });
    await expect
      .poll(() =>
        page.evaluate(() => ({
          forced: window.matchMedia('(forced-colors: active)').matches,
          contrast: window.matchMedia('(prefers-contrast: more)').matches,
        })),
      )
      .toEqual({ forced: true, contrast: true });
    await page.reload();
    const forcedStyles = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      const masthead = document.querySelector('.lx-masthead');
      const root = getComputedStyle(document.documentElement);
      return {
        bodyBackgroundImage: body.backgroundImage,
        mastheadBackgroundImage: masthead ? getComputedStyle(masthead).backgroundImage : '',
        line: root.getPropertyValue('--lx-line').trim().toLowerCase(),
        lineStrong: root.getPropertyValue('--lx-line-strong').trim().toLowerCase(),
        submitShadow: getComputedStyle(document.querySelector('[data-lexion-submit]')!).boxShadow,
      };
    });
    expect(forcedStyles.bodyBackgroundImage).toBe('none');
    expect(forcedStyles.mastheadBackgroundImage).toBe('none');
    expect(forcedStyles.line).toBe(forcedStyles.lineStrong);
    expect(forcedStyles.submitShadow).toBe('none');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Tab');
    const forcedFocus = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        isSkipLink: element.classList.contains('lx-skip-link'),
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
      };
    });
    expect(forcedFocus?.isSkipLink).toBe(true);
    expect(forcedFocus?.outlineStyle).not.toBe('none');
    expect(forcedFocus?.outlineWidth ?? 0).toBeGreaterThanOrEqual(2);
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-forced-colors.png'),
      fullPage: true,
    });
    await page.emulateMedia({ forcedColors: 'none', contrast: 'no-preference' });

    // Reduced motion zeroes out transition and animation durations.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    expect(
      await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    ).toBe(true);
    const motionDurations = await page.evaluate(() => {
      const durationsToMs = (value: string) =>
        value
          .split(',')
          .map((part) => part.trim())
          .map((part) =>
            part.endsWith('ms') ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
          );
      const targets = [
        document.querySelector('[data-testid="laboratory-view-studio"]'),
        document.querySelector('[data-lexion-submit]'),
      ].filter((node): node is Element => node !== null);
      const transitions = targets.flatMap((target) =>
        durationsToMs(getComputedStyle(target).transitionDuration),
      );
      const animations = targets.flatMap((target) =>
        durationsToMs(getComputedStyle(target).animationDuration),
      );
      return { maxTransitionMs: Math.max(...transitions), maxAnimationMs: Math.max(...animations) };
    });
    expect(motionDurations.maxTransitionMs).toBeLessThanOrEqual(0.05);
    expect(motionDurations.maxAnimationMs).toBeLessThanOrEqual(0.05);

    // 200% text scaling at the widest narrow target (480 px): no horizontal loss of content.
    await page.setViewportSize({ width: 480, height: 900 });
    const textScaling: Array<{ view: string; width: number; fontSize: string; overflow: number }> =
      [];
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const scaledExerciseOverflow = await horizontalOverflow(page);
    expect(scaledExerciseOverflow, 'exercise view at 480px / 200% text').toBeLessThanOrEqual(1);
    textScaling.push({
      view: 'exercise',
      width: 480,
      fontSize: '200%',
      overflow: scaledExerciseOverflow,
    });
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-text-200-exercise.png'),
      fullPage: true,
    });
    await page.getByTestId('laboratory-view-studio').click();
    await expect(page.getByTestId('practice-studio')).toBeVisible();
    const scaledStudioOverflow = await horizontalOverflow(page);
    expect(scaledStudioOverflow, 'studio view at 480px / 200% text').toBeLessThanOrEqual(1);
    textScaling.push({
      view: 'studio',
      width: 480,
      fontSize: '200%',
      overflow: scaledStudioOverflow,
    });
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-text-200-studio.png'),
      fullPage: true,
    });
    await page.getByTestId('studio-activity-studio-transcript-01').click();
    await expect(page.getByTestId('studio-runner')).toBeVisible();
    const scaledRunnerOverflow = await horizontalOverflow(page);
    expect(scaledRunnerOverflow, 'studio runner at 480px / 200% text').toBeLessThanOrEqual(1);
    textScaling.push({
      view: 'studio-runner',
      width: 480,
      fontSize: '200%',
      overflow: scaledRunnerOverflow,
    });
    await page.screenshot({
      path: resolve(m08Dir, 'laboratory-m08-text-200-transcript.png'),
      fullPage: true,
    });
    await page.reload();
    await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();

    // Touch-target audit at the narrowest and widest target widths.
    const touchTargets: Record<string, Awaited<ReturnType<typeof auditTouchTargets>>> = {};
    for (const width of [320, 480]) {
      await page.setViewportSize({ width, height: 900 });
      const exerciseAudit = await auditTouchTargets(page, '#lab-main');
      expect(exerciseAudit.audited).toBeGreaterThan(4);
      expect(
        exerciseAudit.belowMinimum,
        `exercise controls below 32px at ${width}px: ${JSON.stringify(exerciseAudit.belowMinimum)}`,
      ).toEqual([]);
      touchTargets[`exercise-${width}`] = exerciseAudit;

      await page.getByTestId('laboratory-view-studio').click();
      await page.getByTestId('studio-activity-studio-transcript-01').click();
      await expect(page.getByTestId('studio-runner')).toBeVisible();
      const studioAudit = await auditTouchTargets(page, '#lab-main');
      expect(studioAudit.audited).toBeGreaterThan(4);
      expect(
        studioAudit.belowMinimum,
        `studio controls below 32px at ${width}px: ${JSON.stringify(studioAudit.belowMinimum)}`,
      ).toEqual([]);
      touchTargets[`studio-${width}`] = studioAudit;

      await page.getByTestId('laboratory-view-exercises').click();
      await expect(page.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();
    }

    // Native confirmation dialog is dismissible and cancelling leaves analytics untouched.
    await page.setViewportSize({ width: 480, height: 900 });
    await page.getByTestId('laboratory-view-studio').click();
    let dialogSeen = false;
    page.once('dialog', (dialog) => {
      dialogSeen = true;
      void dialog.dismiss();
    });
    await page.getByRole('button', { name: 'Delete all analytics' }).click();
    expect(dialogSeen).toBe(true);
    await expect(
      page.getByText('All Practice Studio analytics were deleted from this browser.'),
    ).toHaveCount(0);

    const evidence = {
      generatedAt: new Date().toISOString(),
      userAgent: await page.evaluate(() => navigator.userAgent),
      palette: {
        light: Object.fromEntries(
          Object.keys(MANDATED_LIGHT_TOKENS).map((key) => [key, light[key]]),
        ),
        dark: Object.fromEntries(Object.keys(MANDATED_DARK_TOKENS).map((key) => [key, dark[key]])),
      },
      contrast: {
        light: lightPairs,
        dark: darkPairs,
        lightFocusOnBg: lightFocusContrast,
        darkFocusOnBg: darkFocusContrast,
      },
      forcedColors: { ...forcedStyles, focus: forcedFocus },
      motion: motionDurations,
      textScaling,
      touchTargets,
      dialog: { seen: dialogSeen, dismissed: true },
      screenshots: [
        'laboratory-m08-light-learner.png',
        'laboratory-m08-dark-learner.png',
        'laboratory-m08-dark-studio.png',
        'laboratory-m08-forced-colors.png',
        'laboratory-m08-text-200-exercise.png',
        'laboratory-m08-text-200-studio.png',
        'laboratory-m08-text-200-transcript.png',
      ],
    };
    writeFileSync(
      resolve(m08Dir, 'laboratory-audit.json'),
      `${JSON.stringify(evidence, null, 2)}\n`,
      'utf8',
    );
    expect(errors).toEqual([]);
  });
});
