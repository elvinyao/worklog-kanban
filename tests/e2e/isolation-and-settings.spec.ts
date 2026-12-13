import { expect, fault, focalboard, inspect, jira, kaneo, login, mm, test, untrusted, waitForExtensionReady } from './fixtures';

test('Alice and Bob see strictly their own permissions; logout and faults clear or degrade previews safely', async ({ alice, bob }) => {
  const aliceJira = await login(alice, jira, 'alice');
  await login(alice, mm, 'alice');
  await login(bob, jira, 'bob');
  await login(bob, mm, 'bob');

  const alicePage = await alice.newPage();
  await alicePage.goto(focalboard);
  await alicePage.locator('[data-card-id="fb-card-2"]').click();
  const aliceDetail = alicePage.locator('[data-worklog-overlay="detail"]');
  await expect(aliceDetail.locator('[data-resource-id="DEMO-2"] .jira-summary')).toContainText('ALICE_ONLY_MARKER');
  await expect(aliceDetail.locator('.safe-markdown')).toContainText('ALICE_ONLY_MARKER：模拟受限频道消息');

  const bobPage = await bob.newPage();
  await bobPage.goto(focalboard);
  await bobPage.locator('[data-card-id="fb-card-2"]').click();
  const bobDetail = bobPage.locator('[data-worklog-overlay="detail"]');
  await expect(bobDetail.locator('[data-resource-id="DEMO-2"] .error-text')).toHaveText('无权访问或不可用');
  await expect(bobDetail.locator('[data-resource-kind="mattermost"] .error-text')).toHaveText('无权访问或不可用');
  await expect(bobDetail).not.toContainText('ALICE_ONLY_MARKER');

  // Rate limit preserves stale preview and blocks immediate refresh; logout wipes preview body.
  await fault(aliceJira, 'rate-limit');
  await aliceDetail.locator('[data-resource-id="DEMO-2"]').getByRole('button', { name: '刷新个人预览' }).click();
  await expect(aliceDetail.locator('[data-resource-id="DEMO-2"] .error-text')).toContainText('请求受限');
  await expect(aliceDetail.locator('[data-resource-id="DEMO-2"] .old-label')).toHaveText('旧内容');
  await expect(aliceDetail.locator('[data-resource-id="DEMO-2"] .jira-summary')).toContainText('ALICE_ONLY_MARKER');

  await fault(aliceJira, 'none');
  await login(alice, jira, 'none');
  await aliceDetail.locator('[data-resource-id="DEMO-3"]').getByRole('button', { name: '刷新个人预览' }).click();
  await expect(aliceDetail.locator('[data-resource-id="DEMO-3"] .error-text')).toHaveText('需要登录原系统');
  await expect(aliceDetail.locator('[data-resource-id="DEMO-3"] .jira-summary')).toHaveCount(0);
});

test('untrusted site receives no injection and options page saves/restores Focalboard, Kaneo, and Jira prefixes', async ({ alice }) => {
  const jiraPage = await login(alice, jira, 'alice');
  const before = (await inspect(jiraPage)).requests.length;

  const foreign = await alice.newPage();
  await foreign.goto(untrusted);
  await foreign.waitForTimeout(300);
  await expect(foreign.locator('[data-worklog-overlay]')).toHaveCount(0);
  expect((await inspect(jiraPage)).requests.length).toBe(before);

  const extensionId = await waitForExtensionReady(alice);
  const options = await alice.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(options.locator('#focalboardBaseUrl')).toHaveValue(focalboard);
  await expect(options.locator('#kaneoBaseUrl')).toHaveValue('http://kaneo.localhost:4173');
  await expect(options.locator('#jiraProjectKeys')).toHaveValue('DEMO');

  // Save custom Jira project key prefix (remove DEMO -> OPS) and verify bare DEMO-1 is no longer matched on Kaneo card 1.
  await options.locator('#jiraProjectKeys').fill('OPS');
  await options.getByRole('button', { name: '保存' }).click();
  await expect(options.locator('#result')).toContainText('已保存');
  await expect(options.locator('#source')).toHaveText('自定义');

  await options.reload();
  await expect(options.locator('#jiraProjectKeys')).toHaveValue('OPS');

  const kaneoPage = await alice.newPage();
  await kaneoPage.goto(kaneo);
  await expect(kaneoPage.getByTestId('worklog-connection')).toHaveAttribute('data-state', 'connected');
  await kaneoPage.getByRole('switch', { name: '卡片预览' }).click();
  await kaneoPage.waitForTimeout(200);
  await expect(kaneoPage.locator('[data-task-id="1"] [data-worklog-overlay="card"]')).toHaveCount(0);

  // Restore deployment defaults and verify DEMO bare key works again after reload.
  await options.getByRole('button', { name: '恢复默认' }).click();
  await expect(options.locator('#result')).toContainText('已恢复默认');
  await expect(options.locator('#jiraProjectKeys')).toHaveValue('DEMO');
  await kaneoPage.reload();
  await expect(kaneoPage.locator('[data-task-id="1"] [data-worklog-overlay="card"] .jira-summary')).toHaveText('验证个人预览与共享工作记录');
});
