import { defineConfig } from '@playwright/test';

// Where Playwright's own browser isn't installed, point this at a Chromium.
const executablePath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    trace: 'off',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: 'reading',
      testMatch: /reading\.spec\.ts/,
      use: { baseURL: 'http://localhost:4400' },
    },
    {
      name: 'editor',
      testMatch: /editor\.spec\.ts/,
      use: { baseURL: 'http://localhost:4401' },
    },
    {
      name: 'a11y',
      testMatch: /a11y\.spec\.ts/,
      // The posts list refreshes when posts change on disk, so axe waits until
      // the editor tests have finished writing to the same desk.
      dependencies: ['editor'],
    },
  ],
  webServer: {
    command: 'node tests/e2e/serve.ts',
    url: 'http://localhost:4401/admin/',
    timeout: 300_000,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
