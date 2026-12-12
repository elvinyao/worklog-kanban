import { describe, expect, it } from 'vitest';
import corpus from '../fixtures/resource-links.json';
import configs from '../fixtures/site-config.json';
import { matchHost, parseProjectKeysInput, validateConfig } from '../../src/contracts/config';
import { extractResourceFromUrl, parseResource } from '../../src/contracts/resource-links';
import { parseReply, parseRequest } from '../../src/contracts/preview-messages';

for (const sample of configs.cases) {
  it('shared configuration ' + JSON.stringify(sample.input), () => {
    if (sample.expected === null) expect(() => validateConfig(sample.input)).toThrow();
    else expect(validateConfig(sample.input)).toEqual(sample.expected);
  });
}

it('matches Focalboard (including Mattermost /boards subpath) and Kaneo hosts strictly', () => {
  const shared = validateConfig({
    mode: 'production',
    focalboardBaseUrl: 'https://suite.example/boards',
    kaneoBaseUrl: 'https://suite.example',
    jiraBaseUrl: 'https://jira.example/jira',
    mattermostBaseUrl: 'https://suite.example',
    jiraProjectKeys: ['DEMO'],
  });
  expect(matchHost('https://suite.example/boards', shared)).toBe('focalboard');
  expect(matchHost('https://suite.example/boards/team/abc', shared)).toBe('focalboard');
  expect(matchHost('https://suite.example/dashboard/workspace/1/project/2/board', shared)).toBe('kaneo');
  expect(matchHost('https://suite.example/boards-other', shared)).toBe('kaneo');

  const boardsOnly = validateConfig({
    mode: 'production',
    focalboardBaseUrl: 'https://mm.example/boards',
    kaneoBaseUrl: null,
    jiraBaseUrl: 'https://jira.example',
    mattermostBaseUrl: 'https://mm.example',
    jiraProjectKeys: [],
  });
  expect(matchHost('https://mm.example/boards/team/1', boardsOnly)).toBe('focalboard');
  expect(matchHost('https://mm.example/team/channels/town-square', boardsOnly)).toBeNull();
  expect(matchHost('https://user:pass@mm.example/boards', boardsOnly)).toBeNull();
});

it('parses optional Jira bare project keys input cleanly', () => {
  expect(parseProjectKeysInput('')).toEqual([]);
  expect(parseProjectKeysInput(' demo, ops ，CORE;demo ')).toEqual(['DEMO', 'OPS', 'CORE']);
  expect(() => parseProjectKeysInput('BAD-KEY')).toThrow();
  expect(() => parseProjectKeysInput('123')).toThrow();
});

it('accepts configured deployment contexts and extracts real-world Jira/Mattermost links with query/hash', () => {
  const config = validateConfig(configs.cases[0]!.input);
  expect(parseResource('jira', 'https://JIRA.EXAMPLE:443/team/jira/browse/demo-1', config).url).toBe('https://jira.example/team/jira/browse/DEMO-1');
  expect(parseResource('mattermost', 'https://chat.example/chat/demo/pl/' + 'a'.repeat(26), config).id).toBe('a'.repeat(26));
  expect(extractResourceFromUrl('https://jira.example/team/jira/browse/DEMO-9?focusedCommentId=5#comment-5', config)).toEqual({
    kind: 'jira',
    id: 'DEMO-9',
    url: 'https://jira.example/team/jira/browse/DEMO-9',
  });
  expect(extractResourceFromUrl('https://chat.example/chat/demo/pl/' + 'a'.repeat(26) + '/?utm=1', config)).toEqual({
    kind: 'mattermost',
    id: 'a'.repeat(26),
    team: 'demo',
    url: 'https://chat.example/chat/demo/pl/' + 'a'.repeat(26),
  });
  expect(extractResourceFromUrl('https://user:pass@jira.example/team/jira/browse/DEMO-9', config)).toBeNull();
  expect(extractResourceFromUrl('https://evil.example/team/jira/browse/DEMO-9', config)).toBeNull();
});

describe('resource link corpus', () => {
  for (const sample of corpus.cases) {
    it(sample.input, () => {
      const config = validateConfig(corpus.config);
      if (sample.expected === null) expect(() => parseResource(sample.kind, sample.input, config)).toThrow();
      else expect(parseResource(sample.kind, sample.input, config)).toEqual(sample.expected);
    });
  }
});

it('validates every fixed operation, including cancel and Mattermost', () => {
  const messages = [
    { version: 1, id: 'a', op: 'hello' },
    { version: 1, id: 'b', op: 'cancel', targetId: 'a' },
    { version: 1, id: 'c', op: 'mattermost.preview', postId: 'a'.repeat(26), team: 'demo' },
    { version: 1, id: 'd', op: 'jira.preview', key: 'DEMO-1' },
  ];
  for (const message of messages) {
    expect(parseRequest(message)).toEqual(message);
    for (const key of Object.keys(message)) {
      const missing: Record<string, unknown> = { ...message };
      delete missing[key];
      expect(() => parseRequest(missing)).toThrow();
      expect(() => parseRequest({ ...message, [key]: null })).toThrow();
    }
    expect(() => parseRequest({ ...message, url: 'https://evil.invalid' })).toThrow();
    expect(() => parseRequest({ ...message, id: 'x'.repeat(65) })).toThrow();
  }
  for (const team of ['..', 'a/b', 'a%2fb']) expect(() => parseRequest({ ...messages[2], team })).toThrow();
});

it('binds a handshake to exact sites without allowing extra credentials', () => {
  const sites = {
    focalboardBaseUrl: 'https://boards.example',
    kaneoBaseUrl: 'https://kaneo.example',
    jiraBaseUrl: 'https://jira.example/jira',
    mattermostBaseUrl: 'https://chat.example',
    jiraProjectKeys: ['DEMO'],
  };
  const hello = { version: 1, id: 'configured', op: 'hello', sites };
  expect(parseRequest(hello)).toEqual(hello);
  for (const invalid of [
    { ...sites, token: 'private' },
    { ...sites, focalboardBaseUrl: null, kaneoBaseUrl: null },
    { ...sites, jiraBaseUrl: 'https://user:pass@jira.example' },
  ]) expect(() => parseRequest({ ...hello, sites: invalid })).toThrow();
  expect(parseReply({ version: 1, id: 'configured', ok: false, error: { code: 'configuration_mismatch' } }, validateConfig(corpus.config))).toMatchObject({ error: { code: 'configuration_mismatch' } });
});

it('rejects raw private fields and malformed preview responses', () => {
  const data = { kind: 'jira', key: 'DEMO-1', url: corpus.config.jiraBaseUrl + '/browse/DEMO-1', summary: '合成', assignee: null, status: 'Open', comment: null };
  const reply = { version: 1, id: 'a', ok: true, data };
  expect(parseReply(reply, validateConfig(corpus.config))).toEqual(reply);
  for (const invalid of [
    { ...reply, data: { ...data, Cookie: 'synthetic' } },
    { ...reply, data: { ...data, comment: { body: 'raw' } } },
    { ...reply, data: { ...data, url: 'https://evil.invalid' } },
    { ...reply, ok: false },
    { version: 1, id: 'a', ok: false, error: { code: 'network', body: 'raw' } },
  ]) expect(() => parseReply(invalid, validateConfig(corpus.config))).toThrow();
  expect(parseReply({ version: 1, id: 'a', ok: false, error: { code: 'rate_limited', retryAfterMs: 2000 } }, validateConfig(corpus.config))).toEqual({ version: 1, id: 'a', ok: false, error: { code: 'rate_limited', retryAfterMs: 2000 } });
  expect(() => parseReply({ version: 1, id: 'a', ok: false, error: { code: ['network'] } }, validateConfig(corpus.config))).toThrow();
});

it('marks incomplete Jira comments explicitly without accepting a purported latest comment', () => {
  const config = validateConfig(corpus.config);
  const data = { kind: 'jira', key: 'DEMO-1', url: config.jiraBaseUrl + '/browse/DEMO-1', summary: 'Summary', assignee: null, status: 'Open', comment: null, commentUnavailable: true };
  const reply = { version: 1, id: 'partial', ok: true, data };
  expect(parseReply(reply, config)).toEqual(reply);
  for (const patch of [{ commentUnavailable: false }, { commentUnavailable: 'true' }, { comment: { author: 'Author', created: '2026-09-18T00:00:00Z', excerpt: 'Cannot claim latest' } }]) {
    expect(() => parseReply({ ...reply, data: { ...data, ...patch } }, config)).toThrow();
  }
});

it('rejects trailing controls before URL and identifier normalization', () => {
  const config = validateConfig(corpus.config);
  for (const suffix of ['\n', '\r', '\t']) {
    expect(() => parseResource('jira', 'DEMO-1' + suffix, config)).toThrow();
    expect(() => validateConfig({ ...corpus.config, jiraBaseUrl: corpus.config.jiraBaseUrl + suffix })).toThrow();
    expect(() => parseRequest({ version: 1, id: 'a' + suffix, op: 'hello' })).toThrow();
    expect(() => parseRequest({ version: 1, id: 'a', op: 'jira.preview', key: 'DEMO-1' + suffix })).toThrow();
  }
});
