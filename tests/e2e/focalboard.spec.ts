import { expect, focalboard, inspect, jira, login, mm, test } from './fixtures';

test('Focalboard v7.11.4 overlay: single deduplicated detail panel across dual .CardDetail sections, opt-in board cards, hover popover', async ({ alice }) => {
  const jiraPage = await login(alice, jira, 'alice');
  await login(alice, mm, 'alice');

  const page = await alice.newPage();
  await page.goto(focalboard);

  await expect(page.getByTestId('worklog-connection')).toHaveAttribute('data-state', 'connected');
  await expect(page.getByTestId('worklog-connection')).toHaveAttribute('aria-label', '已连接');
  const toggle = page.getByRole('switch', { name: '卡片预览' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-worklog-overlay="card"]')).toHaveCount(0);

  // Focalboard cardDialog has TWO sibling .CardDetail divs; extension must mount ONE panel inside .CardDetail.content-blocks.
  await page.locator('[data-card-id="fb-card-1"]').click();
  await expect(page.locator('.cardDialog .CardDetail')).toHaveCount(2);
  const detailOverlay = page.locator('.CardDetail.content-blocks [data-worklog-overlay="detail"]');
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(1);
  await expect(detailOverlay).toHaveCount(1);
  await expect(detailOverlay.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(detailOverlay.locator('.jira-comment')).toContainText('ALICE_ONLY_MARKER：最新的受限模拟评论');
  await expect(detailOverlay.locator('.safe-markdown')).toContainText('请在看板更新共享笔记');
  await expect(detailOverlay.locator('img.avatar')).toBeVisible();

  // Collapse & expand detail preview panel.
  await detailOverlay.getByRole('button', { name: '收起' }).click();
  await expect(detailOverlay.locator('.preview-list')).toHaveCount(0);
  await detailOverlay.getByRole('button', { name: '展开' }).click();
  await expect(detailOverlay.locator('.preview-list')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);

  // Card 2 reads URL from an <input type="url"> in the first .CardDetail without mutating it.
  await page.locator('[data-card-id="fb-card-2"]').click();
  await expect(detailOverlay.locator('[data-resource-id="DEMO-3"] .jira-summary')).toHaveText('没有评论和担当者的模拟票据');
  await expect(page.locator('#fb-extra-url')).toHaveValue('http://jira.localhost:4180/jira/browse/DEMO-3');
  await page.getByRole('button', { name: 'Close' }).click();

  // Card 3 has no links and an unconfigured prefix OTHER-99: mounts nothing and sends no Jira request for OTHER-99.
  await page.locator('[data-card-id="fb-card-3"]').click();
  await expect(page.locator('.cardDialog')).toBeVisible();
  await expect(page.locator('[data-worklog-overlay="detail"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  const stats = await inspect(jiraPage);
  expect(stats.requests.some(r => r.path.includes('OTHER-99'))).toBe(false);

  // Turn ON opt-in card previews: compact preview appears on Card 1 only, and clicking refresh does not open card modal.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const cardOverlay = page.locator('[data-card-id="fb-card-1"] [data-worklog-overlay="card"]');
  await expect(cardOverlay).toHaveCount(1);
  await expect(cardOverlay.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await expect(page.locator('[data-card-id="fb-card-3"] [data-worklog-overlay="card"]')).toHaveCount(0);
  await cardOverlay.getByRole('button', { name: '刷新个人预览' }).click();
  await expect(page.locator('.cardDialog')).toHaveCount(0);

  // Hovering the Jira link opens the floating Shadow DOM popover and Escape closes it.
  await page.locator('[data-card-id="fb-card-1"] .octo-propertyvalue a').hover();
  const popover = page.locator('[data-worklog-overlay="popover"]');
  await expect(popover).toHaveCount(1);
  await expect(popover.locator('.jira-summary')).toHaveText('验证个人预览与共享工作记录');
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
});
