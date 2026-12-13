import { expect, inspect, jira, kaneo, login, mm, test } from './fixtures';

test('Kaneo v2.52.0 overlay: card box mount, slide-over sheet (?taskId), full-page [data-task-view], own-key exclusion, ProseMirror safety', async ({ alice }) => {
  const jiraPage = await login(alice, jira, 'alice');
  await login(alice, mm, 'alice');

  const page = await alice.newPage();
  await page.goto(kaneo);

  await expect(page.getByTestId('worklog-connection')).toHaveAttribute('data-state', 'connected');
  await expect(page.locator('[data-worklog-overlay="toolbar"]')).toHaveAttribute('data-theme', 'light');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(page.locator('[data-worklog-overlay="toolbar"]')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));

  // Enable board card previews: mounts INSIDE [data-slot="context-menu-trigger"].bg-board-card;
  // Card 3's own span.font-mono.text-board-id ("DEMO-999") is skipped and NEVER queries Jira.
  await page.getByRole('switch', { name: '卡片预览' }).click();
  await expect(page.locator('[data-task-id="1"] [data-slot="context-menu-trigger"] [data-worklog-overlay="card"] .jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(page.locator('[data-task-id="3"] [data-worklog-overlay="card"]')).toHaveCount(0);
  const stats = await inspect(jiraPage);
  expect(stats.requests.some(r => r.path.includes('KAN-1') || r.path.includes('DEMO-999'))).toBe(false);

  // Clicking Card 1 opens Kaneo's slide-over sheet (?taskId=1) and mounts inside the main content column (not the sidebar).
  await page.locator('[data-task-id="1"] .text-board-title').click();
  await expect(page).toHaveURL(/\/board\?taskId=1$/);
  const sheetDetail = page.locator('[data-slot="sheet-popup"] .kaneo-detail-column [data-worklog-overlay="detail"]');
  await expect(sheetDetail).toHaveCount(1);
  await expect(sheetDetail.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(sheetDetail.locator('.safe-markdown')).toContainText('请在看板更新共享笔记');
  await expect(page.locator('.ProseMirror')).toHaveText('详见 http://jira.localhost:4180/jira/browse/DEMO-1 与讨论记录。');

  // Switch from sheet to full-page view (/task/1) via SPA route and verify detail mounts inside [data-task-view="true"].
  await page.getByRole('button', { name: 'Open full page' }).click();
  await expect(page).toHaveURL(/\/task\/1$/);
  const fullPageDetail = page.locator('[data-task-view="true"] .kaneo-detail-column [data-worklog-overlay="detail"]');
  await expect(fullPageDetail).toHaveCount(1);
  await expect(fullPageDetail.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');

  // Open Card 3 in full-page & sheet: own key DEMO-999 in header breadcrumb/sheet button must NEVER trigger Jira request.
  await page.getByRole('link', { name: '← Back to board' }).click();
  await page.locator('[data-task-id="3"] .text-board-title').click();
  await expect(page.locator('[data-slot="sheet-popup"]')).toBeVisible();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open full page' }).click();
  await expect(page.locator('[data-task-view="true"]')).toBeVisible();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);
  expect((await inspect(jiraPage)).requests.some(r => r.path.includes('DEMO-999'))).toBe(false);

  // Open Card 2 to verify XSS sanitization and truncation inside Kaneo sheet.
  await page.getByRole('link', { name: '← Back to board' }).click();
  await page.locator('[data-task-id="2"] .text-board-title').click();
  await expect(sheetDetail.locator('.safe-markdown strong').first()).toHaveText('保留安全格式');
  await expect(sheetDetail.locator('.hint')).toContainText('已截断');
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await expect(sheetDetail.locator('.safe-markdown img')).toHaveCount(0);
  await expect(sheetDetail.locator('.safe-markdown a[href^="javascript:"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close sheet' }).click();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);
});
