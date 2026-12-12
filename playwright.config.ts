import { defineConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const reports = process.env.WORKLOG_TEST_REPORTS;
if (reports) mkdirSync(reports, { recursive: true });

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30000,
  use: {
    locale: 'zh-CN',
    trace: reports ? 'retain-on-failure' : 'off',
    screenshot: reports ? 'only-on-failure' : 'off',
    video: 'off',
  },
  reporter: reports ? [['list'], ['junit', { outputFile: join(reports, 'e2e.xml') }]] : 'list',
  outputDir: reports ? join(reports, 'playwright') : '.tmp/playwright-results',
  webServer: {
    command: 'python -m tools.dev',
    url: 'http://127.0.0.1:4173/health',
    reuseExistingServer: false,
    timeout: 20000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 8000 },
  },
});
