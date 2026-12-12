import { expect, inspect, jira, kaneo, login, mm, test } from './fixtures';

test('Kaneo overlay: SPA task routes, sheet modal, own-key exclusion, ProseMirror safety, and XSS sanitization', async ({ alice }) => {
  const jiraPage = await login(alice, jira, 'alice');
  await login(alice, mm, 'alice');

  const page = await alice.newPage();
  await page.goto(kaneo);

  await expect(page.getByTestId('worklog-connection')).toHaveText('个人预览已连接');

  // Enable board card previews: Card 1 (title contains DEMO-1) renders compact preview;
  // Card 3 (own task-key badge is DEMO-999) is skipped and NEVER queries Jira for DEMO-999.
  await page.getByRole('switch', { name: '卡片预览' }).click();
  await expect(page.locator('[data-task-id="1"] [data-worklog-overlay="card"] .jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(page.locator('[data-task-id="3"] [data-worklog-overlay="card"]')).toHaveCount(0);
  const stats = await inspect(jiraPage);
  expect(stats.requests.some(r => r.path.includes('KAN-1') || r.path.includes('DEMO-999'))).toBe(false);

  // SPA navigation to /task/1 mounts detail panel without corrupting the ProseMirror contenteditable editor.
  await page.locator('[data-task-id="1"] > a').click();
  await expect(page).toHaveURL(/\/task\/1$/);
  const detailOverlay = page.locator('[data-worklog-overlay="detail"]');
  await expect(detailOverlay).toHaveCount(1);
  await expect(detailOverlay.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(detailOverlay.locator('.safe-markdown')).toContainText('请在看板更新共享笔记');
  await expect(page.locator('.ProseMirror')).toHaveText('详见 http://jira.localhost:4180/jira/browse/DEMO-1 与讨论记录。');

  // Navigate back to board via SPA link and open Task 2 to verify XSS sanitization and truncation.
  await page.getByRole('link', { name: '← Back to board' }).click();
  await expect(page).toHaveURL(/\/board$/);
  await page.locator('[data-task-id="2"] > a').click();
  await expect(page).toHaveURL(/\/task\/2$/);
  await expect(detailOverlay.locator('.safe-markdown strong').first()).toHaveText('保留安全格式');
  await expect(detailOverlay.locator('.hint')).toContainText('内容已截断');
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await expect(detailOverlay.locator('.safe-markdown img')).toHaveCount(0);
  await expect(detailOverlay.locator('.safe-markdown a[href^="javascript:"]')).toHaveCount(0);

  // Return to board and open quick modal sheet ([role="dialog"]).
  await page.getByRole('link', { name: '← Back to board' }).click();
  await page.locator('[data-task-id="1"] button', { hasText: 'Quick sheet' }).click();
  await expect(page.locator('[role="dialog"] [data-worklog-overlay="detail"] .jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await page.getByRole('button', { name: 'Close sheet' }).click();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);
});
