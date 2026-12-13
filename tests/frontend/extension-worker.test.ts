import { afterEach, expect, it, vi } from 'vitest';
import dummy from '../../config/dummy.json';
import { siteSettings, validateConfig } from '../../src/contracts/config';

const defaults = validateConfig(dummy);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock('../../src/extension/settings');
  vi.doUnmock('../../src/extension/read');
});

async function worker() {
  let connect: (port: chrome.runtime.Port) => void = () => {};
  let message: (data: unknown, sender: chrome.runtime.MessageSender, reply: (value: unknown) => void) => unknown = () => {};
  let stored: unknown, permissions = true;
  let removed: (value: { origins: string[] }) => void = () => {};
  const platform = {
    load: async () => stored,
    persist: vi.fn(async (value: unknown) => { stored = value; }),
    hasPermissions: async () => permissions,
    register: vi.fn(async () => {}),
    cleanup: async () => {},
  };
  const read = vi.fn(async (_request: unknown, config: typeof defaults, _signal: AbortSignal) => ({
    kind: 'jira',
    key: 'DEMO-1',
    url: config.jiraBaseUrl + '/browse/DEMO-1',
    summary: 'Synthetic',
    assignee: null,
    status: 'Open',
    comment: null,
  }));
  const openOptionsPage = vi.fn(async () => {});
  vi.stubGlobal('__SITE_CONFIG__', defaults);
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'extension',
      getURL: (name: string) => 'chrome-extension://extension/' + name,
      openOptionsPage,
      onConnect: { addListener: (fn: typeof connect) => { connect = fn; } },
      onMessage: { addListener: (fn: typeof message) => { message = fn; } },
    },
    permissions: { onRemoved: { addListener: (fn: typeof removed) => { removed = fn; } } },
    action: { onClicked: { addListener: vi.fn() } },
  });
  vi.doMock('../../src/extension/settings', async importOriginal => ({ ...await importOriginal<object>(), settingsPlatform: () => platform }));
  vi.doMock('../../src/extension/read', async importOriginal => ({ ...await importOriginal<object>(), readPreview: read }));
  await import('../../src/extension/worker');
  await vi.waitFor(() => expect(platform.register).toHaveBeenCalled());

  const options = { id: 'extension', url: 'chrome-extension://extension/options.html' };
  const manage = (data: unknown, sender: chrome.runtime.MessageSender = options) =>
    new Promise<any>(resolve => { if (message(data, sender, resolve) !== true) resolve(undefined); });

  function port(url = defaults.focalboardBaseUrl + '/board/1') {
    let receive: (data: unknown) => void = () => {};
    const replies: unknown[] = [];
    const parsed = new URL(url);
    const sender = { id: 'extension', origin: parsed.origin, url, frameId: 0, tab: { id: 1 } } as chrome.runtime.MessageSender;
    const disconnect = vi.fn(), post = vi.fn((reply: unknown) => { replies.push(reply); });
    connect({
      name: 'worklog',
      sender,
      postMessage: post,
      disconnect,
      onMessage: { addListener: (fn: typeof receive) => { receive = fn; } },
      onDisconnect: { addListener: vi.fn() },
    } as unknown as chrome.runtime.Port);
    return { send: (data: unknown) => receive(data), replies, disconnect, sender, post };
  }
  return { port, manage, platform, read, openOptionsPage, revoke: () => { permissions = false; removed({ origins: ['http://jira.localhost/*'] }); } };
}

it('resolves Focalboard and Kaneo senders and rejects untrusted origins', async () => {
  const h = await worker();
  const fb = await h.manage({ op: 'settings.resolve' }, { id: 'extension', origin: 'http://focalboard.localhost:4173', url: 'http://focalboard.localhost:4173/team/1', frameId: 0, tab: { id: 1 } } as chrome.runtime.MessageSender);
  expect(fb).toMatchObject({ ok: true, host: 'focalboard' });
  const kaneo = await h.manage({ op: 'settings.resolve' }, { id: 'extension', origin: 'http://kaneo.localhost:4173', url: 'http://kaneo.localhost:4173/dashboard/workspace/1/project/2/board', frameId: 0, tab: { id: 2 } } as chrome.runtime.MessageSender);
  expect(kaneo).toMatchObject({ ok: true, host: 'kaneo' });
  const evil = await h.manage({ op: 'settings.resolve' }, { id: 'extension', origin: 'http://untrusted.localhost:4173', url: 'http://untrusted.localhost:4173/', frameId: 0, tab: { id: 3 } } as chrome.runtime.MessageSender);
  expect(evil).toMatchObject({ ok: false });
  expect(await h.manage({ op: 'settings.open' }, { id: 'extension', origin: 'http://untrusted.localhost:4173', url: 'http://untrusted.localhost:4173/', frameId: 0, tab: { id: 3 } } as chrome.runtime.MessageSender)).toMatchObject({ ok: false });
  expect(h.openOptionsPage).not.toHaveBeenCalled();
  expect(await h.manage({ op: 'settings.open' }, { id: 'extension', origin: 'http://kaneo.localhost:4173', url: 'http://kaneo.localhost:4173/dashboard/workspace/1/project/2/board', frameId: 0, tab: { id: 2 } } as chrome.runtime.MessageSender)).toMatchObject({ ok: true });
  expect(h.openOptionsPage).toHaveBeenCalledTimes(1);
});

it('requires a matching handshake before any external read on Focalboard or Kaneo', async () => {
  const h = await worker();
  const p = h.port(defaults.kaneoBaseUrl + '/dashboard/workspace/1/project/1/board');
  p.send({ version: 1, id: 'before', op: 'jira.preview', key: 'DEMO-1' });
  await vi.waitFor(() => expect(p.replies).toHaveLength(1));
  expect(h.read).not.toHaveBeenCalled();

  p.send({ version: 1, id: 'wrong', op: 'hello', sites: { ...siteSettings(defaults), jiraBaseUrl: defaults.jiraBaseUrl + '/other' } });
  await vi.waitFor(() => expect(p.replies).toHaveLength(2));
  expect(p.replies[1]).toMatchObject({ error: { code: 'configuration_mismatch' } });

  p.send({ version: 1, id: 'correct', op: 'hello', sites: siteSettings(defaults) });
  p.send({ version: 1, id: 'read', op: 'jira.preview', key: 'DEMO-1' });
  await vi.waitFor(() => expect(h.read).toHaveBeenCalledTimes(1));
});

it('permission removal immediately cancels reads and rejects new sessions', async () => {
  const h = await worker();
  const p = h.port();
  h.read.mockImplementationOnce(() => new Promise(() => {}));
  p.send({ version: 1, id: 'hello', op: 'hello', sites: siteSettings(defaults) });
  p.send({ version: 1, id: 'slow', op: 'jira.preview', key: 'DEMO-1' });
  await vi.waitFor(() => expect(h.read).toHaveBeenCalledTimes(1));
  const signal = h.read.mock.calls[0]![2];
  h.revoke();
  expect(signal.aborted).toBe(true);
  expect(p.disconnect).toHaveBeenCalled();
  const next = h.port();
  await vi.waitFor(() => expect(next.disconnect).toHaveBeenCalled());
  expect(h.platform.register).toHaveBeenLastCalledWith(null);
});

it('only the options page may write settings, and switching invalidates pending reads before late results', async () => {
  const h = await worker();
  const p = h.port();
  let finish: (data: unknown) => void = () => {};
  h.read.mockImplementationOnce((_request, config, signal) => new Promise(resolve => {
    finish = () => resolve({ kind: 'jira', key: 'DEMO-1', url: config.jiraBaseUrl + '/browse/DEMO-1', summary: 'Old content', assignee: null, status: 'Open', comment: null });
    expect(signal.aborted).toBe(false);
  }));
  expect(await h.manage({ op: 'settings.save', sites: siteSettings(defaults) }, p.sender)).toBeUndefined();
  expect(h.platform.persist).not.toHaveBeenCalled();

  p.send({ version: 1, id: 'hello', op: 'hello', sites: siteSettings(defaults) });
  p.send({ version: 1, id: 'slow', op: 'jira.preview', key: 'DEMO-1' });
  await vi.waitFor(() => expect(h.read).toHaveBeenCalledTimes(1));
  const signal = h.read.mock.calls[0]![2];
  expect((await h.manage({ op: 'settings.save', sites: { ...siteSettings(defaults), kaneoBaseUrl: 'http://kaneo.localhost:4192' } })).ok).toBe(true);
  expect(signal.aborted).toBe(true);
  expect(p.disconnect).toHaveBeenCalled();
  finish(undefined);
  await Promise.resolve();
  expect(p.replies).toHaveLength(2);
  expect(p.replies[1]).toEqual({ control: 'invalidate' });
});
