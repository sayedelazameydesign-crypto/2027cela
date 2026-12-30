import { defineConfig } from '@playwright/test';

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;

/**
 * Browser tests run against the production build served by `vite preview`
 * (the same bytes Cloudflare Pages publishes), not the dev server.
 * Browsers are installed with `pnpm exec playwright install chromium`
 * (CI does this with --with-deps; locally it downloads once into the
 * Playwright cache). See docs/web-launch.md, Phase 4.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'on-first-retry',
    // Containers/CI often run as root, where Chromium refuses to start
    // without --no-sandbox.
    launchOptions: process.env.CI ? { args: ['--no-sandbox'] } : {},
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'pnpm --filter @repo/web build && pnpm --filter @repo/web preview',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
