import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';

export const focalboard = 'http://focalboard.localhost:4173';
export const kaneo = 'http://kaneo.localhost:4173';
export const untrusted = 'http://untrusted.localhost:4173';
export const jira = 'http://jira.localhost:4180/jira';
export const mm = 'http://mattermost.localhost:4181';

export const profiles = new WeakMap<BrowserContext, string>();

export const test = base.extend<{ alice: BrowserContext; bob: BrowserContext }>({
  alice: async ({}, use) => { await withProfile(use); },
  bob: async ({}, use) => { await withProfile(use); },
});

async function withProfile(use: (context: BrowserContext) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'worklog-profile-'));
  const extension = path.resolve('dist/extension-dummy');
  const context = await chromium.launchPersistentContext(directory, {
    channel: 'chromium',
    locale: 'zh-CN',
    headless: true,
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
    args: [
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
      '--host-resolver-rules=MAP focalboard.localhost 127.0.0.1, MAP kaneo.localhost 127.0.0.1, MAP jira.localhost 127.0.0.1, MAP mattermost.localhost 127.0.0.1, MAP untrusted.localhost 127.0.0.1',
    ],
  });
  profiles.set(context, directory);
  try {
    await waitForExtensionReady(context);
    await use(context);
  } finally {
    await context.close();
    await rm(directory, { recursive: true, force: true });
  }
}

export async function waitForExtensionReady(context: BrowserContext): Promise<string> {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await expect.poll(async () => {
    const scripts = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
    return scripts.length;
  }, { timeout: 10000 }).toBeGreaterThan(0);
  return new URL(worker.url()).host;
}

export async function login(context: BrowserContext, site: string, identity: 'alice' | 'bob' | 'none') {
  const page = await context.newPage();
  await page.goto(site + '/__dummy/');
  const label = identity === 'alice' ? '以 Alice 登录' : identity === 'bob' ? '以 Bob 登录' : '退出';
  await page.getByRole('button', { name: label }).click();
  await expect(page.locator('strong')).toHaveText(identity === 'none' ? '未登录' : identity);
  return page;
}

export async function fault(page: Page, value: string) {
  await page.locator('#fault').selectOption(value);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/__dummy/fault') && r.request().method() === 'POST'),
    page.getByRole('button', { name: '应用', exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.locator('#status')).toHaveText('已应用模拟响应');
}

export async function inspect(page: Page): Promise<{ requests: { method: string; path: string }[]; controls: { method: string; path: string }[] }> {
  const result = await page.evaluate(async () => {
    const r = await fetch('inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('Dummy inspection failed');
    return r.json();
  });
  expect(result.requests.length).toBeLessThan(1000);
  return result;
}

export { expect };
