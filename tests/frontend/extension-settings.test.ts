import { afterEach, expect, it, vi } from 'vitest';
import dummy from '../../config/dummy.json';
import { siteSettings, validateConfig } from '../../src/contracts/config';
import { ExtensionSettings, settingsPlatform, type SettingsPlatform } from '../../src/extension/settings';

const defaults = validateConfig(dummy);
afterEach(() => vi.unstubAllGlobals());
const other = {
  focalboardBaseUrl: 'https://boards.example/boards',
  kaneoBaseUrl: 'https://kaneo.example',
  jiraBaseUrl: 'https://jira.example/context/jira',
  mattermostBaseUrl: 'https://chat.example/chat',
  jiraProjectKeys: ['OPS'],
};

function harness(stored: unknown = undefined) {
  let value = stored, granted = true;
  const platform: SettingsPlatform = {
    load: vi.fn(async () => value),
    persist: vi.fn(async next => { value = next ?? undefined; }),
    hasPermissions: vi.fn(async () => granted),
    register: vi.fn(async () => {}),
    cleanup: vi.fn(async () => {}),
  };
  const invalidated = vi.fn();
  const settings = new ExtensionSettings(defaults, platform, invalidated);
  return { settings, platform, invalidated, value: () => value, grant: (next: boolean) => { granted = next; } };
}

it('uses deployment defaults, persists only sites/prefixes, restores defaults and reloads custom sites', async () => {
  const h = harness();
  await h.settings.ready;
  expect(h.settings.active).toEqual(defaults);
  expect(h.value()).toBeUndefined();
  await h.settings.save(other);
  expect(h.value()).toEqual(other);
  expect(h.settings.active).toEqual({ mode: 'production', ...other });
  const restarted = harness(h.value());
  await restarted.settings.ready;
  expect(restarted.settings.active).toEqual(h.settings.active);
  await h.settings.save(null);
  expect(h.value()).toBeUndefined();
  expect(h.settings.active).toEqual(defaults);
  expect(h.invalidated).toHaveBeenCalled();
});

it('normalizes configured paths and allows Mattermost Boards plugin sharing one host', async () => {
  const h = harness();
  await h.settings.ready;
  await h.settings.save({
    focalboardBaseUrl: 'https://ONE.EXAMPLE:443/boards/',
    kaneoBaseUrl: null,
    jiraBaseUrl: 'https://one.example/jira/',
    mattermostBaseUrl: 'https://one.example/chat/',
    jiraProjectKeys: ['CORE'],
  });
  expect(h.value()).toEqual({
    focalboardBaseUrl: 'https://one.example/boards',
    kaneoBaseUrl: null,
    jiraBaseUrl: 'https://one.example/jira',
    mattermostBaseUrl: 'https://one.example/chat',
    jiraProjectKeys: ['CORE'],
  });
});

it('invalid addresses and denied permissions preserve the active settings', async () => {
  const h = harness();
  await h.settings.ready;
  for (const patch of [
    { focalboardBaseUrl: null, kaneoBaseUrl: null },
    { jiraBaseUrl: 'https://jira.example/?token=x' },
    { jiraProjectKeys: ['bad-key'] },
    { cookie: 'secret' },
  ]) await expect(h.settings.save({ ...other, ...patch })).rejects.toMatchObject({ code: 'invalid' });
  h.grant(false);
  await expect(h.settings.save(other)).rejects.toMatchObject({ code: 'permission' });
  expect(h.value()).toBeUndefined();
  expect(h.settings.active).toEqual(defaults);
});

it('failed persistence rolls registration back and later saves can succeed', async () => {
  const h = harness();
  await h.settings.ready;
  vi.mocked(h.platform.persist).mockRejectedValueOnce(new Error('disk'));
  await expect(h.settings.save(other)).rejects.toMatchObject({ code: 'save' });
  expect(h.settings.active).toEqual(defaults);
  expect(h.platform.register).toHaveBeenLastCalledWith(defaults);
  expect(h.value()).toBeUndefined();
  await h.settings.save(other);
  expect(h.settings.active?.kaneoBaseUrl).toBe(other.kaneoBaseUrl);
});

it('corrupt storage and startup permission loss fail closed, with explicit reset available', async () => {
  const broken = harness({ ...other, token: 'secret' });
  await broken.settings.ready;
  expect(broken.settings.active).toBeNull();
  expect((await broken.settings.state()).failed).toBe(true);
  await broken.settings.save(null);
  expect(broken.settings.active).toEqual(defaults);
  const missing = harness(other);
  missing.grant(false);
  await missing.settings.ready;
  expect(missing.settings.active).toBeNull();
  expect(missing.platform.register).toHaveBeenLastCalledWith(null);
});

it('permission removal invalidates immediately before asynchronous reconciliation', async () => {
  const h = harness(siteSettings(defaults));
  await h.settings.ready;
  const version = h.settings.revision;
  h.grant(false);
  const pending = h.settings.permissionsRemoved();
  expect(h.settings.active).toBeNull();
  expect(h.settings.revision).toBeGreaterThan(version);
  expect(h.invalidated).toHaveBeenCalled();
  await pending;
  expect(h.settings.active).toBeNull();
  expect(h.platform.register).toHaveBeenLastCalledWith(null);
});

it('removes only retired grants, preserving defaults, queued sites and unrelated newly granted hosts', async () => {
  const grants = new Set(['http://focalboard.localhost/*', 'http://kaneo.localhost/*', 'https://retired.example/*', 'https://queued.example/*', 'https://new.example/*']);
  vi.stubGlobal('chrome', {
    permissions: {
      getAll: async () => ({ origins: [...grants] }),
      remove: vi.fn(async ({ origins }: { origins: string[] }) => { origins.forEach(origin => grants.delete(origin)); return true; }),
    },
  });
  const platform = settingsPlatform(defaults);
  const retired = { ...defaults, focalboardBaseUrl: 'https://retired.example', jiraBaseUrl: 'https://queued.example' };
  await platform.cleanup(retired, defaults, [{ ...defaults, jiraBaseUrl: 'https://queued.example' }]);
  expect([...grants]).toEqual(['http://focalboard.localhost/*', 'http://kaneo.localhost/*', 'https://queued.example/*', 'https://new.example/*']);
});
