import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import {
  MANDATED_DARK_TOKENS,
  MANDATED_LIGHT_TOKENS,
  auditTouchTargets,
  contrastRatio,
  measureContrastPairs,
  readThemeTokens,
} from './m08-audit';

const evidenceDir = resolve(process.cwd(), 'evidence', 'm09', 'browser');
mkdirSync(evidenceDir, { recursive: true });
const extensionPath = resolve(process.cwd(), 'apps', 'extension', 'dist');

let context: BrowserContext;
let serviceWorker: Worker;
let extensionId: string;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function sendFromExtensionPage<T = unknown>(
  page: Page,
  type: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  return page.evaluate(
    async ({ type, payload }) => {
      const id = `req-e2e-${Math.random().toString(36).slice(2, 10)}`;
      return (await chrome.runtime.sendMessage({
        protocolVersion: 1,
        id,
        type,
        payload,
      })) as unknown;
    },
    { type, payload },
  ) as Promise<T>;
}

type MockOllamaMode = 'normal' | 'fail-tags' | 'hang-tags' | 'hang-chat';

/**
 * Replaces globalThis.fetch inside the real extension service worker with a
 * deterministic loopback-only fake Ollama origin. This lets the built
 * extension's real router, provider, streaming and cancellation paths run in
 * Chromium without a locally installed Ollama. It never contacts any network.
 */
async function setMockOllama(mode: MockOllamaMode): Promise<void> {
  await serviceWorker.evaluate((nextMode) => {
    interface MockState {
      mode: string;
      calls: string[];
    }
    const scope = globalThis as unknown as {
      fetch: typeof fetch;
      __lxMockOllama?: MockState;
      __lxOriginalFetch?: typeof fetch;
    };
    if (!scope.__lxMockOllama) {
      scope.__lxOriginalFetch = scope.fetch.bind(globalThis);
      scope.__lxMockOllama = { mode: nextMode, calls: [] };
      scope.fetch = ((input: unknown, init?: RequestInit) => {
        const mock = scope.__lxMockOllama as MockState;
        const request = input instanceof Request ? input : new Request(String(input), init);
        const url = request.url;
        mock.calls.push(`${request.method} ${url}`);
        const path = new URL(url).pathname;
        if (path === '/api/tags' && mock.mode === 'fail-tags') {
          return Promise.resolve(new Response('unavailable', { status: 503 }));
        }
        const shouldHang =
          (path === '/api/tags' && mock.mode === 'hang-tags') ||
          (path === '/api/chat' && mock.mode === 'hang-chat');
        if (shouldHang) {
          return new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            const abort = () => reject(new DOMException('Aborted', 'AbortError'));
            if (signal?.aborted) {
              abort();
              return;
            }
            signal?.addEventListener('abort', abort, { once: true });
          });
        }
        if (path === '/api/tags') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                models: [
                  { name: 'mock-qwen:1b' },
                  { name: 'mock-llama:2b' },
                  { name: 'mock-qwen:1b' },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        if (path === '/api/chat') {
          const content = {
            title: 'Mock loopback title',
            summary: 'Mock summary',
            suggestions: ['Mock suggestion'],
            explanation: 'Mock explanation',
            confidence: 'medium',
            limitations: ['Mock limitation'],
          };
          return Promise.resolve(
            new Response(JSON.stringify({ message: { content: JSON.stringify(content) } }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(new Response('not found', { status: 404 }));
      }) as typeof fetch;
    }
    scope.__lxMockOllama.mode = nextMode;
  }, mode);
}

async function readMockOllamaCalls(): Promise<string[]> {
  return serviceWorker.evaluate(() => {
    const scope = globalThis as unknown as { __lxMockOllama?: { calls: string[] } };
    return [...(scope.__lxMockOllama?.calls ?? [])];
  });
}

async function restoreMockOllama(): Promise<void> {
  await serviceWorker.evaluate(() => {
    const scope = globalThis as unknown as {
      fetch: typeof fetch;
      __lxMockOllama?: unknown;
      __lxOriginalFetch?: typeof fetch;
    };
    if (scope.__lxOriginalFetch) scope.fetch = scope.__lxOriginalFetch;
    delete scope.__lxOriginalFetch;
    delete scope.__lxMockOllama;
  });
}

test.describe.configure({ mode: 'serial' });

test.describe('LEXION MV3 extension — unpacked build in Chromium', () => {
  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20_000 });
    serviceWorker = worker;
    extensionId = new URL(serviceWorker.url()).host;
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('manifest is least-privilege MV3 and the service worker boots', async () => {
    expect(extensionId).toMatch(/^[a-p]{32}$/);
    const manifest = await serviceWorker.evaluate(() => chrome.runtime.getManifest());
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('LEXION — Peach & Rose Edition');
    expect(manifest.version).toBe('1.0.0.1');
    expect(manifest.version_name).toBe('1.0.0-rc.3');
    expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage', 'sidePanel']);
    expect(manifest.host_permissions ?? []).toEqual([]);
    expect(manifest.optional_host_permissions).toEqual([
      'http://127.0.0.1/*',
      'http://localhost/*',
      'http://[::1]/*',
      'https://127.0.0.1/*',
      'https://localhost/*',
      'https://[::1]/*',
    ]);
    expect(manifest.content_scripts ?? []).toEqual([]);
    expect(manifest.background).toMatchObject({ service_worker: 'background.js', type: 'module' });
    expect(manifest.action?.default_popup).toBe('popup.html');
    expect(manifest.side_panel?.default_path).toBe('sidepanel.html');
    expect(manifest.options_ui).toMatchObject({ page: 'options.html', open_in_tab: true });
    const actionCommand = manifest.commands?._execute_action;
    const suggestedKey = actionCommand?.suggested_key;
    const defaultKey = typeof suggestedKey === 'string' ? suggestedKey : suggestedKey?.default;
    expect(defaultKey).toBe('Alt+Shift+L');
    expect(manifest.minimum_chrome_version).toBe('116');

    const runtimeInfo = await serviceWorker.evaluate(async () => {
      const patternResults: Record<string, boolean | string> = {};
      for (const pattern of [
        'http://127.0.0.1/*',
        'http://localhost/*',
        'http://[::1]/*',
        'https://127.0.0.1/*',
        'https://localhost/*',
        'https://[::1]/*',
      ]) {
        try {
          patternResults[pattern] = await chrome.permissions.contains({ origins: [pattern] });
        } catch (error) {
          patternResults[pattern] = error instanceof Error ? error.message : String(error);
        }
      }
      return {
        id: chrome.runtime.id,
        hasTabsPermission: chrome.permissions !== undefined,
        storageArea: typeof chrome.storage?.local?.get === 'function',
        patternResults,
      };
    });
    expect(runtimeInfo.id).toBe(extensionId);
    expect(runtimeInfo.storageArea).toBe(true);
    for (const [pattern, result] of Object.entries(runtimeInfo.patternResults)) {
      expect(result, `${pattern} must be a valid optional origin pattern`).toBe(false);
    }
  });

  test('popup renders all eight workspaces and runs on-device language analysis', async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 380, height: 600 });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
    await expect(page.getByText('Intelligence beyond the page.').first()).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
    const expected: Array<[string, string]> = [
      ['Overview', 'Current page'],
      ['Page', 'Page Intelligence'],
      ['Language', 'Language Analysis'],
      ['Assistant', 'Optional local AI-style assistance'],
      ['Vocabulary', 'Vocabulary'],
      ['Lab', 'Laboratory'],
      ['Activity', 'Activity & Diagnostics'],
      ['Settings', 'Appearance'],
    ];
    await expect(nav.getByRole('button')).toHaveCount(8);
    for (const [label, heading] of expected) {
      await nav.getByRole('button', { name: label, exact: true }).click();
      await expect(nav.getByRole('button', { name: label, exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.getByText(heading, { exact: false }).first()).toBeVisible();
    }
    // On Settings the workspace itself exposes the single theme switcher; the popup header adds none.
    await expect(page.getByRole('group', { name: 'Colour theme' })).toHaveCount(1);
    await page.screenshot({ path: resolve(evidenceDir, 'extension-popup-settings.png') });

    await nav.getByRole('button', { name: 'Language', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Colour theme' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Use sample text' }).click();
    await expect(page.getByLabel('Text to analyse')).not.toHaveValue('');
    await page.getByRole('button', { name: 'Analyse text' }).click();
    await expect(page.getByText('Analysis report')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Findings (', { exact: false }).first()).toBeVisible();
    const findingCards = page.locator('[data-testid="finding-card"]');
    expect(await findingCards.count()).toBeGreaterThan(0);
    await expect(findingCards.first()).toContainText('Rule:');
    expect(await findingCards.first().getAttribute('data-rule-id')).toBeTruthy();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: resolve(evidenceDir, 'extension-popup-language.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
    await page.close();
  });

  test('assistant workspace runs explicit privacy-filtered deterministic assistance and respects settings', async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await sendFromExtensionPage(page, 'lexion.data.reset');
    await page.reload();

    const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
    await nav.getByRole('button', { name: 'Assistant', exact: true }).click();
    const workspace = page.getByTestId('assistant-workspace');
    await expect(workspace).toBeVisible();
    await expect(workspace).toContainText('Mode: Deterministic local templates');
    await expect(page.getByTestId('assistant-status')).toContainText('No cloud fallback');
    await expect(page.getByTestId('assistant-result')).toHaveCount(0);
    await expect(workspace).toContainText(
      'Runs only when you press this button. Results are not stored in history.',
    );

    // Empty input is refused before any background call.
    await page.getByTestId('assistant-run').click();
    await expect(workspace).toContainText('Enter the text you want help with first.');

    await page
      .getByLabel('Text for assistance')
      .fill('Contact ada@example.test. Each of the students have a notebook.');
    await page.getByLabel('Question (optional)').fill('Why is the verb wrong?');
    await page.getByTestId('assistant-run').click();
    const result = page.getByTestId('assistant-result');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(result).toContainText('Validated output');
    await expect(result).toContainText('deterministic-local');
    await expect(result).toContainText('Limitations');
    await expect(page.getByTestId('assistant-privacy')).toContainText('1 redaction(s)');
    await expect(page.getByTestId('assistant-privacy')).toContainText('email');
    expect(await result.textContent()).not.toContain('ada@example.test');
    await page.screenshot({
      path: resolve(evidenceDir, 'extension-popup-assistant.png'),
      fullPage: true,
    });

    // Settings: speech recognition is off and disclosed; switching provider off disables the assistant.
    await nav.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByLabel('Assistant provider')).toHaveValue('deterministic-local');
    const speech = page.getByLabel('Enable browser speech recognition');
    await expect(speech).not.toBeChecked();
    await expect(page.getByText(/Browser speech recognition is off by default/i)).toBeVisible();
    await expect(page.getByText(/online speech service/i).first()).toBeVisible();
    await speech.click();
    await expect(speech).toBeChecked();
    await expect(
      page.getByText('Speech recognition enabled; manual transcripts always remain available.'),
    ).toBeVisible();
    await speech.click();
    await expect(speech).not.toBeChecked();
    await expect(page.getByText('Speech recognition disabled (default).')).toBeVisible();

    await page.getByLabel('Assistant provider').selectOption('off');
    await expect(page.getByText(/Assistant provider set to Off/)).toBeVisible();
    const persistedOff = await sendFromExtensionPage<{
      ok: boolean;
      data: { settings: { inferenceMode: string; speechRecognitionEnabled: boolean } };
    }>(page, 'lexion.settings.get');
    expect(persistedOff.ok).toBe(true);
    expect(persistedOff.data.settings).toMatchObject({
      inferenceMode: 'off',
      speechRecognitionEnabled: false,
    });

    await nav.getByRole('button', { name: 'Assistant', exact: true }).click();
    await expect(page.getByText('Assistant is off')).toBeVisible();
    await expect(page.getByTestId('assistant-run')).toBeDisabled();

    // Restore deterministic-local defaults for later serial tests.
    await sendFromExtensionPage(page, 'lexion.settings.update', {
      patch: { inferenceMode: 'deterministic-local', speechRecognitionEnabled: false },
    });
    const external = requests.filter(
      (url) =>
        !url.startsWith(`chrome-extension://${extensionId}/`) &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:'),
    );
    expect(external, `unexpected external requests: ${external.join(', ')}`).toEqual([]);
    expect(errors).toEqual([]);
    await page.close();
  });

  test('Part A: optional Ollama loopback setup, discovery, consent copy, cancellation and fallback', async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await sendFromExtensionPage(page, 'lexion.data.reset');
    await page.reload();
    const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
    await nav.getByRole('button', { name: 'Settings', exact: true }).click();

    // Default provider is deterministic-local; optional loopback setup stays
    // off the network and no host permission is granted by default.
    await expect(page.getByLabel('Assistant provider')).toHaveValue('deterministic-local');
    await expect(page.getByText('Loopback Ollama setup (optional)')).toBeVisible();
    await expect(page.getByText('Loopback only', { exact: true })).toBeVisible();
    await expect(page.getByText('No model downloads')).toBeVisible();
    const endpointInput = page.getByLabel('Ollama endpoint');
    await expect(endpointInput).toHaveValue('http://127.0.0.1:11434');
    await expect(
      page.getByText(/Optional host permission is requested only when you press the button/),
    ).toBeVisible();
    await expect(page.getByText(/LEXION never downloads or pulls models/)).toBeVisible();
    const allowButton = page.getByRole('button', { name: 'Allow loopback host access' });
    if ((await allowButton.count()) > 0) {
      // The permission is requested only by this explicit button; the automated
      // run does not press it because the browser prompt is a native surface.
      await expect(allowButton).toBeEnabled();
    } else {
      await expect(page.getByText('Not available in this browser')).toBeVisible();
    }

    // Non-loopback endpoints are rejected before any persistence or fetch.
    await endpointInput.fill('https://api.example.com:11434');
    await page.getByRole('button', { name: 'Save endpoint' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /loopback endpoint/i })).toBeVisible();
    await page.getByTestId('ollama-discover').click();
    await expect(page.getByRole('alert').filter({ hasText: /loopback endpoint/i })).toBeVisible();

    await endpointInput.fill('http://127.0.0.1:11434');
    await page.getByRole('button', { name: 'Save endpoint' }).click();
    await expect(page.getByText('Loopback Ollama endpoint saved.')).toBeVisible();

    await setMockOllama('normal');
    try {
      // Discover installed models via the real service worker -> provider path.
      await page.getByTestId('ollama-discover').click();
      const result = page.getByTestId('ollama-test-result');
      await expect(result).toBeVisible({ timeout: 15_000 });
      await expect(result).toContainText('Loopback Ollama connected');
      await expect(result).toContainText('mock-llama:2b, mock-qwen:1b');
      await expect(result).toContainText('Selected model: qwen3.5:9b · not reported as installed');
      await expect(result).toContainText('LEXION only called GET /api/tags');

      // Choose a discovered installed model and save it.
      await page.getByLabel('Installed Ollama model').selectOption('mock-qwen:1b');
      await page.getByRole('button', { name: 'Save model' }).click();
      await expect(page.getByText('Ollama model saved.')).toBeVisible();
      await page.getByTestId('ollama-test').click();
      await expect(result).toContainText('Selected model: mock-qwen:1b · installed locally');
      await expect(result).toContainText('2 installed model(s) reported.');

      // Switch provider to loopback mode; status uses the selected model.
      await page.getByLabel('Assistant provider').selectOption('ollama-loopback');
      await expect(
        page.getByText(/Assistant provider set to Optional Ollama on loopback/),
      ).toBeVisible();
      await expect(page.getByText('Loopback status')).toBeVisible();
      await expect(page.getByText(/selected model:\s*mock-qwen:1b/)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText(/2 installed model\(s\) discovered/)).toBeVisible();

      // A hanging connection test can be cancelled from the UI and reports it.
      await setMockOllama('hang-tags');
      await page.getByTestId('ollama-test').click();
      await expect(page.getByTestId('ollama-cancel')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('ollama-cancel').click();
      await expect(page.getByText('Connection test stopped')).toBeVisible();
      await expect(
        page.getByText(
          'Connection test cancelled. No model was downloaded and nothing was changed.',
        ),
      ).toBeVisible();
      await expect(page.getByTestId('ollama-cancel')).toHaveCount(0);
      await expect(page.getByTestId('ollama-test-result')).toHaveCount(0);

      // Unavailable loopback mode offers an explicit deterministic fallback.
      await setMockOllama('fail-tags');
      await page.getByRole('button', { name: 'Refresh status' }).click();
      await expect(page.getByText('Loopback Ollama is not available')).toBeVisible({
        timeout: 10_000,
      });
      await page.getByTestId('fallback-deterministic').click();
      await expect(
        page.getByText('Switched to deterministic local mode. No network request is used.'),
      ).toBeVisible();
      await expect(page.getByLabel('Assistant provider')).toHaveValue('deterministic-local');
      const persisted = await sendFromExtensionPage<{
        ok: boolean;
        data: { settings: { inferenceMode: string; ollamaModel: string } };
      }>(page, 'lexion.settings.get');
      expect(persisted.data.settings).toMatchObject({
        inferenceMode: 'deterministic-local',
        ollamaModel: 'mock-qwen:1b',
      });

      const calls = await readMockOllamaCalls();
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((call) => call.includes('http://127.0.0.1:11434/'))).toBe(true);
      expect(calls.some((call) => /\/api\/(pull|download|blobs)/.test(call))).toBe(false);
      expect(calls.every((call) => /^(GET|POST) /.test(call))).toBe(true);
    } finally {
      await restoreMockOllama();
      await sendFromExtensionPage(page, 'lexion.data.reset');
    }
    expect(errors).toEqual([]);
    await page.close();
  });

  test('Part A: assistant cancellation and deterministic fallback are user-visible in the popup', async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await sendFromExtensionPage(page, 'lexion.data.reset');
    await setMockOllama('normal');
    try {
      const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
      await nav.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByLabel('Assistant provider').selectOption('ollama-loopback');
      await expect(
        page.getByText(/Assistant provider set to Optional Ollama on loopback/),
      ).toBeVisible();

      // A hanging loopback response can be cancelled by the user; no result is shown.
      await setMockOllama('hang-chat');
      await nav.getByRole('button', { name: 'Assistant', exact: true }).click();
      const workspace = page.getByTestId('assistant-workspace');
      await expect(workspace).toContainText('Optional Ollama on loopback (127.0.0.1)');
      await page
        .getByLabel('Text for assistance')
        .fill('The laboratory report explains the method clearly.');
      await page.getByTestId('assistant-run').click();
      await expect(page.getByTestId('assistant-cancel')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('assistant-cancel').click();
      await expect(
        page.getByText(
          'Local assistance was cancelled. No response was displayed or stored, and no cloud fallback was attempted.',
        ),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('assistant-result')).toHaveCount(0);
      await expect(page.getByTestId('assistant-run')).toBeEnabled();

      // When loopback is unavailable the Assistant offers the explicit deterministic switch.
      await setMockOllama('fail-tags');
      await page.getByRole('button', { name: 'Refresh status' }).click();
      await expect(page.getByText('Loopback Ollama is not available').first()).toBeVisible({
        timeout: 10_000,
      });
      await page.getByTestId('assistant-switch-deterministic').click();
      await expect(
        page.getByText(
          'Switched to deterministic local mode. It works offline without Ollama or a network request.',
        ),
      ).toBeVisible();
      await expect(page.getByTestId('assistant-status')).toContainText('Explicit action required');
      const persisted = await sendFromExtensionPage<{
        ok: boolean;
        data: { settings: { inferenceMode: string } };
      }>(page, 'lexion.settings.get');
      expect(persisted.data.settings.inferenceMode).toBe('deterministic-local');

      // The explicit mock chat call happened and was aborted; no pull/download occurred.
      const calls = await readMockOllamaCalls();
      expect(calls.some((call) => call.endsWith('POST http://127.0.0.1:11434/api/chat'))).toBe(
        true,
      );
      expect(calls.some((call) => /\/api\/(pull|download|blobs)/.test(call))).toBe(false);
    } finally {
      await restoreMockOllama();
      await sendFromExtensionPage(page, 'lexion.data.reset');
    }
    expect(errors).toEqual([]);
    await page.close();
  });

  test('extension surfaces render without horizontal overflow at 320–480 px widths', async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await sendFromExtensionPage(page, 'lexion.data.reset');
    for (const width of [320, 360, 390, 420, 480]) {
      await page.setViewportSize({ width, height: 800 });
      for (const surface of ['popup', 'sidepanel', 'options']) {
        await page.goto(`chrome-extension://${extensionId}/${surface}.html`);
        const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
        await expect(nav).toBeVisible();
        await expect(page.getByRole('main')).toBeVisible();
        await expect(page.getByRole('heading').first()).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${surface}.html at ${width}px should not overflow`).toBeLessThanOrEqual(
          1,
        );
      }
    }
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: resolve(evidenceDir, 'extension-popup-320.png'),
      fullPage: true,
    });

    // Every workspace renders within the viewport at the narrowest and widest target sizes.
    for (const width of [320, 480]) {
      await page.setViewportSize({ width, height: 800 });
      for (const surface of ['popup', 'sidepanel', 'options']) {
        await page.goto(`chrome-extension://${extensionId}/${surface}.html`);
        const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
        const buttons = nav.getByRole('button');
        await expect(buttons).toHaveCount(8);
        for (let index = 0; index < 8; index += 1) {
          const name = (await buttons.nth(index).textContent())?.trim() ?? `workspace ${index}`;
          await buttons.nth(index).click();
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(
            overflow,
            `${surface}.html ${name} at ${width}px should not overflow`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }

    await page.setViewportSize({ width: 480, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByText('Local AI & speech')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: resolve(evidenceDir, 'extension-sidepanel-480-settings.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);
    await page.close();
  });

  test('service worker message protocol works end-to-end: ping, settings, vocabulary, history and reset', async () => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    const ping = await sendFromExtensionPage<{
      ok: boolean;
      data: { product: string; protocolVersion: number; extensionVersion: string };
    }>(page, 'lexion.ping');
    expect(ping).toMatchObject({
      ok: true,
      data: { product: 'LEXION', protocolVersion: 1, extensionVersion: '1.0.0-rc.3' },
    });

    const reset = await sendFromExtensionPage<{ ok: boolean }>(page, 'lexion.data.reset');
    expect(reset.ok).toBe(true);

    const update = await sendFromExtensionPage<{
      ok: boolean;
      data: { settings: { theme: string; maxHistoryEntries: number } };
    }>(page, 'lexion.settings.update', { patch: { theme: 'dark', maxHistoryEntries: 12 } });
    expect(update).toMatchObject({
      ok: true,
      data: { settings: { theme: 'dark', maxHistoryEntries: 12 } },
    });
    // A raw protocol update persists immediately; the page reflects it after reloading settings from storage.
    const persisted = await sendFromExtensionPage<{
      ok: boolean;
      data: { settings: { theme: string; maxHistoryEntries: number } };
    }>(page, 'lexion.settings.get');
    expect(persisted).toMatchObject({
      ok: true,
      data: { settings: { theme: 'dark', maxHistoryEntries: 12 } },
    });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const analyzed = await sendFromExtensionPage<{
      ok: boolean;
      data: { language: { findings: Array<{ ruleId: string }> }; historyEntryId: string | null };
    }>(page, 'lexion.language.analyze', {
      text: 'She go to the library every morning. Their is a new notice on the board.',
      title: 'Worker test',
      sourceUrl: 'https://example.test/worker?secret=1',
    });
    expect(analyzed.ok).toBe(true);
    expect(analyzed.data.language.findings.map((finding) => finding.ruleId)).toContain(
      'grammar.subject-verb.pronoun-base',
    );
    expect(analyzed.data.historyEntryId).not.toBeNull();

    const history = await sendFromExtensionPage<{
      ok: boolean;
      data: { entries: Array<{ id: string; url: string; title: string }>; total: number };
    }>(page, 'lexion.history.list', { limit: 10 });
    expect(history.ok).toBe(true);
    expect(history.data.total).toBeGreaterThanOrEqual(1);
    expect(history.data.entries[0]).toMatchObject({
      title: 'Worker test',
      url: 'https://example.test/worker',
    });

    const lookup = await sendFromExtensionPage<{
      ok: boolean;
      data: { lookup: { status: string; partOfSpeechHint: string | null } };
    }>(page, 'lexion.vocabulary.lookup', {
      word: 'careful',
      context: 'The summary is careful and clear.',
    });
    expect(lookup).toMatchObject({
      ok: true,
      data: { lookup: { status: 'found', partOfSpeechHint: 'likely-adjective' } },
    });

    const added = await sendFromExtensionPage<{
      ok: boolean;
      data: { added: boolean; item: { word: string } };
    }>(page, 'lexion.vocabulary.add', { word: 'Careful', note: 'e2e' });
    expect(added).toMatchObject({ ok: true, data: { added: true, item: { word: 'careful' } } });

    const diagnostics = await sendFromExtensionPage<{
      ok: boolean;
      data: { storage: { schemaVersion: number; historyCount: number; vocabularyCount: number } };
    }>(page, 'lexion.diagnostics.get');
    expect(diagnostics.ok).toBe(true);
    expect(diagnostics.data.storage.schemaVersion).toBe(1);
    expect(diagnostics.data.storage.historyCount).toBeGreaterThanOrEqual(1);
    expect(diagnostics.data.storage.vocabularyCount).toBe(1);

    const invalid = await sendFromExtensionPage<{ ok: boolean; error: { code: string } }>(
      page,
      'lexion.vocabulary.add',
      { word: '123' },
    );
    expect(invalid).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });

    const cleanReset = await sendFromExtensionPage<{
      ok: boolean;
      data: { settings: { theme: string } };
    }>(page, 'lexion.data.reset');
    expect(cleanReset).toMatchObject({ ok: true, data: { settings: { theme: 'system' } } });
    await page.close();
  });

  test('options and side panel surfaces render, switch theme and persist settings', async () => {
    const options = await context.newPage();
    const errors = collectErrors(options);
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(options.getByText('Appearance', { exact: true })).toBeVisible();
    const header = options.locator('header');
    await expect(header.getByRole('group', { name: 'Colour theme' })).toBeVisible();
    await expect(options.getByText('Privacy & permissions')).toBeVisible();
    await expect(options.getByText('activeTab', { exact: false }).first()).toBeVisible();
    await header.getByRole('button', { name: 'Dark' }).click();
    await expect(options.locator('html')).toHaveAttribute('data-theme', 'dark');
    await options.reload();
    await expect(options.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(options.locator('header').getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await options.screenshot({
      path: resolve(evidenceDir, 'extension-options-dark.png'),
      fullPage: true,
    });
    expect(errors).toEqual([]);

    const sidepanel = await context.newPage();
    const sideErrors = collectErrors(sidepanel);
    await sidepanel.setViewportSize({ width: 420, height: 800 });
    await sidepanel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const nav = sidepanel.getByRole('navigation', { name: 'LEXION workspaces' });
    await expect(nav.getByRole('button')).toHaveCount(8);
    await expect(
      nav.getByRole('button', { name: 'Activity & Diagnostics', exact: true }),
    ).toBeVisible();
    await nav.getByRole('button', { name: 'Activity & Diagnostics', exact: true }).click();
    await expect(sidepanel.getByText('Diagnostics', { exact: true })).toBeVisible();
    await expect(sidepanel.getByText('Worker responding')).toBeVisible({ timeout: 15_000 });
    const overflow = await sidepanel.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await sidepanel.screenshot({
      path: resolve(evidenceDir, 'extension-sidepanel-activity.png'),
      fullPage: true,
    });
    expect(sideErrors).toEqual([]);

    // Restore the default theme for subsequent tests.
    await options.locator('header').getByRole('button', { name: 'System' }).click();
    await expect(options.locator('html')).toHaveAttribute('data-theme', 'light');
    await options.close();
    await sidepanel.close();
  });

  test('least privilege: without an activeTab user gesture, scripting and page analysis fail closed', async () => {
    const lab = await context.newPage();
    await lab.goto('http://localhost:4173/');
    await expect(lab.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();
    await lab.bringToFront();

    const activeTabResult = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const tab = tabs[0];
      if (!tab || tab.id === undefined) return { tabFound: false };
      let scriptingError: string | null = null;
      let injected = false;
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
        injected = true;
      } catch (error) {
        scriptingError = error instanceof Error ? error.message : String(error);
      }
      return {
        tabFound: true,
        tabId: tab.id,
        urlVisibleWithoutPermission: typeof tab.url === 'string' ? tab.url : null,
        titleVisibleWithoutPermission: typeof tab.title === 'string' ? tab.title : null,
        injected,
        scriptingError,
      };
    });
    expect(activeTabResult.tabFound).toBe(true);
    expect(activeTabResult.injected).toBe(false);
    expect(activeTabResult.scriptingError).toMatch(/permission|Cannot access|activeTab/i);
    expect(activeTabResult.urlVisibleWithoutPermission ?? '').toBe('');

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    // Focus the Laboratory tab again so the worker's active-tab query targets it,
    // even though the message is sent from the still-open popup document.
    await lab.bringToFront();
    await lab.waitForTimeout(250);
    const pageContext = await sendFromExtensionPage<{
      ok: boolean;
      data?: { supported: boolean; url: string; tabId: number };
      error?: { code: string };
    }>(popup, 'lexion.page.context');
    const pageAnalyze = await sendFromExtensionPage<{
      ok: boolean;
      error?: { code: string; message: string };
    }>(popup, 'lexion.page.analyze', {
      scope: 'page',
    });
    expect(pageAnalyze.ok).toBe(false);
    expect(pageAnalyze.error?.code).toBeTruthy();
    expect(pageAnalyze.error?.message).toBeTruthy();
    writeFileSync(
      resolve(evidenceDir, 'extension-activetab-without-gesture.json'),
      `${JSON.stringify({ generatedAt: new Date().toISOString(), activeTabResult, pageContext, pageAnalyze }, null, 2)}\n`,
      'utf8',
    );
    await popup.close();
    await lab.close();
  });

  test('content interaction layer extracts the real Laboratory DOM in Chromium via the content protocol', async () => {
    const lab = await context.newPage();
    const errors = collectErrors(lab);
    await lab.goto('http://localhost:4173/');
    await expect(lab.locator('[data-lexion-exercise="mcg-01"]')).toBeVisible();

    // The content layer is normally injected by the background worker under activeTab.
    // Here we execute the exact built content.js in the page with a minimal chrome.runtime
    // message shim so the extraction path can be verified in a real browser without a toolbar gesture.
    await lab.evaluate(() => {
      const scope = window as unknown as {
        chrome?: { runtime?: unknown };
        __lexionListener?: (
          message: unknown,
          sender: unknown,
          sendResponse: (response: unknown) => void,
        ) => boolean;
      };
      scope.chrome = scope.chrome ?? {};
      scope.chrome.runtime = {
        onMessage: {
          addListener: (
            listener: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean,
          ) => {
            scope.__lexionListener = listener;
          },
        },
      };
    });
    await lab.addScriptTag({ path: resolve(extensionPath, 'content.js') });
    const pageRequest = {
      protocolVersion: 1,
      id: 'req-content-0001',
      type: 'lexion.content.extract',
      payload: {
        options: {
          scope: 'page',
          maxCharacters: 50_000,
          maxBlocks: 600,
          maxListItems: 100,
          maxTableRows: 80,
          maxTableColumns: 12,
        },
      },
    };
    const response = await lab.evaluate(
      (request) =>
        new Promise<Record<string, unknown>>((resolveResponse) => {
          const scope = window as unknown as {
            __lexionListener?: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean;
          };
          scope.__lexionListener?.(request, {}, (response: unknown) =>
            resolveResponse(response as Record<string, unknown>),
          );
        }),
      pageRequest,
    );
    expect(response.ok).toBe(true);
    const data = response.data as {
      title: string;
      url: string;
      blocks: Array<{ kind: string; text: string }>;
      stats: { characterCount: number; blockCount: number };
      warnings: string[];
    };
    expect(data.url).toBe('http://localhost:4173/');
    expect(data.title).toMatch(/LEXION Laboratory/i);
    expect(data.blocks.length).toBeGreaterThan(3);
    const text = data.blocks.map((block) => block.text).join('\n');
    expect(text).toContain('Original exercises. Transparent grading. Observable automation.');
    expect(text).toContain('Notebooks for everyone');
    expect(data.stats.characterCount).toBeLessThanOrEqual(50_000);

    // Selection scope with no selection returns the explicit NO_SELECTION error.
    const selectionRequest = {
      ...pageRequest,
      id: 'req-content-0002',
      payload: { options: { ...pageRequest.payload.options, scope: 'selection' } },
    };
    const noSelection = await lab.evaluate(
      (request) =>
        new Promise<Record<string, unknown>>((resolveResponse) => {
          const scope = window as unknown as {
            __lexionListener?: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean;
          };
          scope.__lexionListener?.(request, {}, (response: unknown) =>
            resolveResponse(response as Record<string, unknown>),
          );
        }),
      selectionRequest,
    );
    expect(noSelection).toMatchObject({ ok: false, error: { code: 'NO_SELECTION' } });

    // With a real DOM selection, only the selected text is returned.
    await lab.evaluate(() => {
      const target = document.querySelector('[data-lexion-exercise="mcg-01"] header p');
      if (!target) throw new Error('target paragraph missing');
      const range = document.createRange();
      range.selectNodeContents(target);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    const withSelection = await lab.evaluate(
      (request) =>
        new Promise<Record<string, unknown>>((resolveResponse) => {
          const scope = window as unknown as {
            __lexionListener?: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean;
          };
          scope.__lexionListener?.(request, {}, (response: unknown) =>
            resolveResponse(response as Record<string, unknown>),
          );
        }),
      { ...selectionRequest, id: 'req-content-0003' },
    );
    expect(withSelection.ok).toBe(true);
    const selectionData = withSelection.data as {
      selection: string | null;
      blocks: Array<{ kind: string; text: string }>;
    };
    expect(selectionData.blocks).toHaveLength(1);
    expect(selectionData.blocks[0]?.kind).toBe('selection');
    expect(selectionData.selection).toContain('Choose the verb form');

    // LEX-D011: a partial selection contained in a single text node has that text
    // node as Range.commonAncestorContainer, which the baseline omitted.
    const partialRange = await lab.evaluate(() => {
      const target = document.querySelector('[data-lexion-exercise="mcg-01"] header p');
      if (!target) throw new Error('target paragraph missing');
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
      let node: Node | null = null;
      for (let current = walker.nextNode(); current; current = walker.nextNode()) {
        if ((current.textContent ?? '').includes('Choose the verb form')) {
          node = current;
          break;
        }
      }
      if (!node) throw new Error('text node missing');
      const text = node.textContent ?? '';
      const start = text.indexOf('Choose the verb form');
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + 'Choose the verb form'.length);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return {
        commonAncestorIsText: range.commonAncestorContainer.nodeType === Node.TEXT_NODE,
        selected: selection?.toString() ?? '',
      };
    });
    expect(partialRange.commonAncestorIsText).toBe(true);
    expect(partialRange.selected).toBe('Choose the verb form');
    const partialSelection = await lab.evaluate(
      (request) =>
        new Promise<Record<string, unknown>>((resolveResponse) => {
          const scope = window as unknown as {
            __lexionListener?: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean;
          };
          scope.__lexionListener?.(request, {}, (response: unknown) =>
            resolveResponse(response as Record<string, unknown>),
          );
        }),
      { ...selectionRequest, id: 'req-content-0004' },
    );
    expect(partialSelection.ok).toBe(true);
    const partialData = partialSelection.data as {
      selection: string | null;
      blocks: Array<{ kind: string; text: string }>;
    };
    expect(partialData.selection).toBe('Choose the verb form');
    expect(partialData.blocks[0]?.kind).toBe('selection');
    expect(partialData.blocks[0]?.text).toContain('Choose the verb form');

    // Malformed content requests are ignored (no response) rather than throwing.
    const malformed = await lab.evaluate(
      () =>
        new Promise<string>((resolveResponse) => {
          const scope = window as unknown as {
            __lexionListener?: (
              message: unknown,
              sender: unknown,
              sendResponse: (response: unknown) => void,
            ) => boolean;
          };
          let responded = false;
          const result = scope.__lexionListener?.({ nonsense: true }, {}, () => {
            responded = true;
          });
          resolveResponse(JSON.stringify({ responded, result }));
        }),
    );
    expect(JSON.parse(malformed)).toEqual({ responded: false, result: false });
    expect(errors).toEqual([]);
    await lab.screenshot({ path: resolve(evidenceDir, 'extension-content-extraction-page.png') });
    await lab.close();
  });

  test('M08 Studio audit: extension palette, contrast, scaling, touch targets, keyboard and dialogs', async () => {
    const m08Dir = resolve(process.cwd(), 'evidence', 'm09', 'm08-browser');
    mkdirSync(m08Dir, { recursive: true });
    const page = await context.newPage();
    const errors = collectErrors(page);
    const url = (surface: 'popup' | 'sidepanel' | 'options') =>
      `chrome-extension://${extensionId}/${surface}.html`;
    const expectedThemes = {
      light: MANDATED_LIGHT_TOKENS,
      dark: MANDATED_DARK_TOKENS,
    } as const;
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

    await page.emulateMedia({
      reducedMotion: 'no-preference',
      colorScheme: 'light',
      forcedColors: 'none',
      contrast: 'no-preference',
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url('options'));
    await sendFromExtensionPage(page, 'lexion.data.reset');
    await page.reload();
    await expect(page.getByText('Appearance', { exact: true })).toBeVisible();
    await page.locator('header').getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const palette: Record<string, Record<string, string>> = {};
    const contrast: Record<
      string,
      Record<string, { foreground: string; background: string; ratio: number; passesAA: boolean }>
    > = {};
    for (const theme of ['light', 'dark'] as const) {
      if (theme === 'dark') {
        await page.locator('header').getByRole('button', { name: 'Dark' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      }
      const tokens = await readThemeTokens(page);
      for (const [key, value] of Object.entries(expectedThemes[theme])) {
        expect(tokens[key], `${theme} ${key}`).toBe(value);
      }
      const measured = measureContrastPairs(tokens, pairs);
      for (const [name, pair] of Object.entries(measured)) {
        expect(pair.passesAA, `${theme} ${name} = ${pair.ratio}:1`).toBe(true);
      }
      const focusContrast = Number(contrastRatio(tokens.focus, tokens.bg).toFixed(2));
      expect(focusContrast, `${theme} focus on ground`).toBeGreaterThanOrEqual(3);
      palette[theme] = Object.fromEntries(
        Object.keys(expectedThemes[theme]).map((key) => [key, tokens[key]]),
      );
      contrast[theme] = {
        ...measured,
        focusOnBg: {
          foreground: tokens.focus,
          background: tokens.bg,
          ratio: focusContrast,
          passesAA: true,
        },
      };
      await page.screenshot({
        path: resolve(m08Dir, `extension-options-m08-${theme}.png`),
        fullPage: true,
      });

      for (const [surface, width, height] of [
        ['popup', 380, 760],
        ['sidepanel', 420, 900],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto(url(surface));
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
        const surfaceTokens = await readThemeTokens(page);
        for (const [key, value] of Object.entries(expectedThemes[theme])) {
          expect(surfaceTokens[key], `${surface} ${theme} ${key}`).toBe(value);
        }
        await page.screenshot({
          path: resolve(m08Dir, `extension-${surface}-m08-${theme}.png`),
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(url('options'));
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    }

    // Text scaling: every workspace on every surface reflows at 480 px with 200% root text.
    const scaling: Array<{
      surface: string;
      workspace: string;
      width: number;
      fontSize: string;
      overflow: number;
    }> = [];
    await page.locator('header').getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    for (const surface of ['popup', 'sidepanel', 'options'] as const) {
      await page.setViewportSize({ width: 480, height: 900 });
      await page.goto(url(surface));
      await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const buttons = page
        .getByRole('navigation', { name: 'LEXION workspaces' })
        .getByRole('button');
      await expect(buttons).toHaveCount(8);
      for (let index = 0; index < 8; index += 1) {
        const buttonsNow = page
          .getByRole('navigation', { name: 'LEXION workspaces' })
          .getByRole('button');
        const name =
          (await buttonsNow.nth(index).textContent())?.replace(/\s+/g, ' ').trim() ??
          `workspace ${index + 1}`;
        await buttonsNow.nth(index).click();
        const overflow = await page.evaluate(() => {
          const main = document.querySelector('#lx-main');
          return Math.max(
            document.documentElement.scrollWidth - window.innerWidth,
            main ? main.scrollWidth - main.clientWidth : 0,
          );
        });
        scaling.push({
          surface,
          workspace: name,
          width: 480,
          fontSize: '200%',
          overflow,
        });
        expect(
          overflow,
          `${surface} ${name} at 480px / 200% text should not overflow`,
        ).toBeLessThanOrEqual(1);
      }
      if (surface === 'popup') {
        await page
          .getByRole('navigation', { name: 'LEXION workspaces' })
          .getByRole('button', { name: 'Overview', exact: true })
          .click();
        await page.screenshot({
          path: resolve(m08Dir, 'extension-popup-m08-text-200.png'),
          fullPage: true,
        });
      }
    }

    // Touch-target audit across all workspaces at normal text size on each surface.
    const touchTargets: Record<string, Awaited<ReturnType<typeof auditTouchTargets>>> = {};
    for (const surface of ['popup', 'sidepanel', 'options'] as const) {
      await page.setViewportSize({ width: 480, height: 900 });
      await page.goto(url(surface));
      await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
      for (let index = 0; index < 8; index += 1) {
        const nav = page.getByRole('navigation', { name: 'LEXION workspaces' });
        const button = nav.getByRole('button').nth(index);
        const label = (await button.textContent())?.replace(/\s+/g, ' ').trim() ?? String(index);
        await button.click();
        const audit = await auditTouchTargets(page, '#lx-main', 32);
        const failures = audit.belowMinimum;
        expect(
          failures,
          `${surface} ${label} controls below 32px: ${JSON.stringify(failures)}`,
        ).toEqual([]);
        touchTargets[`${surface}:${label}`] = audit;
      }
    }

    // Keyboard: skip link is first, moves focus to main, and focus rings remain visible.
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(url('popup'));
    await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('a.lx-skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#lx-main')).toBeFocused();
    await page.keyboard.press('Tab');
    const keyboardFocus = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        tag: element.tagName.toLowerCase(),
        label: (element.textContent ?? element.getAttribute('aria-label') ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60),
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
      };
    });
    expect(keyboardFocus?.tag).toBeTruthy();
    expect(keyboardFocus?.outlineStyle).not.toBe('none');
    expect(keyboardFocus?.outlineWidth ?? 0).toBeGreaterThanOrEqual(2);
    await page.screenshot({
      path: resolve(m08Dir, 'extension-popup-m08-keyboard-focus.png'),
      fullPage: true,
    });

    // High contrast / forced colours remove custom backgrounds and preserve focus indicators.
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
    await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
    const forcedStyles = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      const masthead = document.querySelector('.lx-masthead');
      const root = getComputedStyle(document.documentElement);
      const current = document.querySelector('[aria-current="page"]');
      return {
        bodyBackgroundImage: body.backgroundImage,
        mastheadBackgroundImage: masthead ? getComputedStyle(masthead).backgroundImage : '',
        line: root.getPropertyValue('--lx-line').trim().toLowerCase(),
        lineStrong: root.getPropertyValue('--lx-line-strong').trim().toLowerCase(),
        currentShadow: current ? getComputedStyle(current).boxShadow : '',
      };
    });
    expect(forcedStyles.bodyBackgroundImage).toBe('none');
    expect(forcedStyles.mastheadBackgroundImage).toBe('none');
    expect(forcedStyles.line).toBe(forcedStyles.lineStrong);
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
      path: resolve(m08Dir, 'extension-popup-m08-forced-colors.png'),
      fullPage: true,
    });
    await page.emulateMedia({ forcedColors: 'none', contrast: 'no-preference' });

    // Reduced motion zeroes out transitions and animations on controls.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'LEXION workspaces' })).toBeVisible();
    const motion = await page.evaluate(() => {
      const durationsToMs = (value: string) =>
        value
          .split(',')
          .map((part) => part.trim())
          .map((part) =>
            part.endsWith('ms') ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
          );
      const targets = [
        document.querySelector('nav [aria-current="page"]'),
        document.querySelector('#lx-main button'),
      ].filter((node): node is Element => node !== null);
      const transitions = targets.flatMap((target) =>
        durationsToMs(getComputedStyle(target).transitionDuration),
      );
      const animations = targets.flatMap((target) =>
        durationsToMs(getComputedStyle(target).animationDuration),
      );
      return { maxTransitionMs: Math.max(...transitions), maxAnimationMs: Math.max(...animations) };
    });
    expect(motion.maxTransitionMs).toBeLessThanOrEqual(0.05);
    expect(motion.maxAnimationMs).toBeLessThanOrEqual(0.05);

    // Native confirmation dialog: dismissing keeps data; accepting resets it.
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url('options'));
    await expect(page.getByText('Reset & recovery')).toBeVisible();
    let dismissSeen = false;
    page.once('dialog', (dialog) => {
      dismissSeen = true;
      void dialog.dismiss();
    });
    await page.getByRole('button', { name: 'Reset all data' }).click();
    expect(dismissSeen).toBe(true);
    await expect(page.getByText('All LEXION data was reset to defaults.')).toHaveCount(0);
    let acceptSeen = false;
    page.once('dialog', (dialog) => {
      acceptSeen = true;
      void dialog.accept();
    });
    await page.getByRole('button', { name: 'Reset all data' }).click();
    expect(acceptSeen).toBe(true);
    await expect(page.getByText('All LEXION data was reset to defaults.')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const screenshots = [
      'extension-options-m08-light.png',
      'extension-options-m08-dark.png',
      'extension-popup-m08-light.png',
      'extension-popup-m08-dark.png',
      'extension-sidepanel-m08-light.png',
      'extension-sidepanel-m08-dark.png',
      'extension-popup-m08-text-200.png',
      'extension-popup-m08-keyboard-focus.png',
      'extension-popup-m08-forced-colors.png',
    ];
    const evidence = {
      generatedAt: new Date().toISOString(),
      userAgent: await page.evaluate(() => navigator.userAgent),
      palette,
      contrast,
      scaling,
      touchTargets,
      keyboardFocus,
      forcedColors: { ...forcedStyles, focus: forcedFocus },
      motion,
      dialogs: { dismissed: dismissSeen, accepted: acceptSeen },
      screenshots,
    };
    writeFileSync(
      resolve(m08Dir, 'extension-audit.json'),
      `${JSON.stringify(evidence, null, 2)}\n`,
      'utf8',
    );
    expect(errors).toEqual([]);
    await page.close();
  });
});
