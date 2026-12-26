import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const evidenceDir = resolve(process.cwd(), 'evidence', 'm09', 'browser');
mkdirSync(evidenceDir, { recursive: true });

/**
 * Browser verification runs against real Chromium builds only:
 *  - laboratory-chromium serves the production Laboratory bundle on http://localhost:4173
 *  - extension-chromium loads the unpacked MV3 extension from apps/extension/dist
 *    into a persistent Chromium profile.
 */
export default defineConfig({
  testDir: './tests/browser',
  outputDir: resolve(evidenceDir, 'artifacts'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['json', { outputFile: resolve(evidenceDir, 'playwright-results.json') }],
    ['html', { outputFolder: resolve(evidenceDir, 'html-report'), open: 'never' }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'laboratory-chromium',
      testMatch: /laboratory\.spec\.ts/,
      use: {
        browserName: 'chromium',
        baseURL: 'http://localhost:4173',
        viewport: { width: 1366, height: 900 },
      },
    },
    {
      name: 'extension-chromium',
      testMatch: /extension\.spec\.ts/,
      use: {
        browserName: 'chromium',
      },
    },
  ],
  webServer: {
    command: 'npm run preview:laboratory',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
