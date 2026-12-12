export type HostKind = 'focalboard' | 'kaneo';

export interface SiteConfig {
  mode: 'dummy' | 'production';
  focalboardBaseUrl: string | null;
  kaneoBaseUrl: string | null;
  jiraBaseUrl: string;
  mattermostBaseUrl: string;
  jiraProjectKeys: string[];
}

export type SiteSettings = Omit<SiteConfig, 'mode'>;
export const SETTINGS_KEY = 'worklog.sites.v2';
export const JIRA_PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,31}$/;
export const MAX_PROJECT_KEYS = 30;

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid object');
  return value as Record<string, unknown>;
}

export function exact(value: Record<string, unknown>, keys: string[]): void {
  if (Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !(key in value))) throw new Error('Invalid fields');
}

export function canonicalBase(value: unknown, originOnly = false): string {
  if (typeof value !== 'string' || !/^[\x21-\x7e]+$/.test(value) || /[\\%?#@]/.test(value)) throw new Error('Invalid site URL');
  const raw = /^(https?):\/\/([^/]+)(.*)$/i.exec(value);
  if (!raw) throw new Error('Invalid site URL');
  const authority = raw[2]!;
  const host = authority.split(':')[0]!.toLowerCase();
  if (!/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) throw new Error('Invalid hostname');
  if (/^[0-9.]+$/.test(host)) {
    if (!/^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(host) || host.split('.').some(p => Number(p) > 255)) throw new Error('Invalid address');
  } else if (!/[a-z]/.test(host.split('.').at(-1)!)) throw new Error('Invalid hostname');
  const url = new URL(value);
  if (url.hostname !== host || url.port === '0' || authority.endsWith(':')) throw new Error('Invalid host or port');
  const path = raw[3]!;
  if (!/^(?:\/[A-Za-z0-9_-]+)*\/?$/.test(path) || (originOnly && path !== '' && path !== '/')) throw new Error('Invalid context path');
  return url.origin + path.replace(/\/$/, '');
}

function optionalBase(value: unknown): string | null {
  if (value === null || value === '') return null;
  return canonicalBase(value);
}

export function parseProjectKeys(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_PROJECT_KEYS) throw new Error('Invalid Jira project keys');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !JIRA_PROJECT_KEY.test(item)) throw new Error('Invalid Jira project key');
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export function parseProjectKeysInput(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/[\s,，;；]+/).filter(Boolean).map(item => item.toUpperCase());
  return parseProjectKeys(parts);
}

export function validateConfig(value: unknown): SiteConfig {
  const v = record(value);
  exact(v, ['mode', 'focalboardBaseUrl', 'kaneoBaseUrl', 'jiraBaseUrl', 'mattermostBaseUrl', 'jiraProjectKeys']);
  if (v.mode !== 'dummy' && v.mode !== 'production') throw new Error('Invalid mode');
  const focalboardBaseUrl = optionalBase(v.focalboardBaseUrl);
  const kaneoBaseUrl = optionalBase(v.kaneoBaseUrl);
  if (!focalboardBaseUrl && !kaneoBaseUrl) throw new Error('At least one board URL is required');
  if (focalboardBaseUrl && kaneoBaseUrl && focalboardBaseUrl === kaneoBaseUrl) throw new Error('Board URLs must be distinct');
  const config: SiteConfig = {
    mode: v.mode,
    focalboardBaseUrl,
    kaneoBaseUrl,
    jiraBaseUrl: canonicalBase(v.jiraBaseUrl),
    mattermostBaseUrl: canonicalBase(v.mattermostBaseUrl),
    jiraProjectKeys: parseProjectKeys(v.jiraProjectKeys),
  };
  if (config.mode === 'dummy') {
    const urls = [config.focalboardBaseUrl, config.kaneoBaseUrl, config.jiraBaseUrl, config.mattermostBaseUrl].filter((u): u is string => u !== null);
    if (new Set(urls.map(u => new URL(u).hostname)).size !== urls.length) throw new Error('Dummy services require distinct hostnames');
  }
  return config;
}

export const siteSettings = ({focalboardBaseUrl, kaneoBaseUrl, jiraBaseUrl, mattermostBaseUrl, jiraProjectKeys}: SiteSettings): SiteSettings => ({
  focalboardBaseUrl,
  kaneoBaseUrl,
  jiraBaseUrl,
  mattermostBaseUrl,
  jiraProjectKeys: [...jiraProjectKeys],
});

export function parseSites(value: unknown): SiteSettings {
  const input = record(value);
  exact(input, ['focalboardBaseUrl', 'kaneoBaseUrl', 'jiraBaseUrl', 'mattermostBaseUrl', 'jiraProjectKeys']);
  return siteSettings(validateConfig({...input, mode: 'production'}));
}

export function sameSites(a: SiteSettings, b: SiteSettings): boolean {
  return a.focalboardBaseUrl === b.focalboardBaseUrl
    && a.kaneoBaseUrl === b.kaneoBaseUrl
    && a.jiraBaseUrl === b.jiraBaseUrl
    && a.mattermostBaseUrl === b.mattermostBaseUrl
    && a.jiraProjectKeys.length === b.jiraProjectKeys.length
    && a.jiraProjectKeys.every((key, i) => key === b.jiraProjectKeys[i]);
}

export const hostPattern = (value: string): string => {
  const url = new URL(value);
  return url.protocol + '//' + url.hostname + '/*';
};

export const boardUrls = (sites: Pick<SiteSettings, 'focalboardBaseUrl' | 'kaneoBaseUrl'>): string[] =>
  [sites.focalboardBaseUrl, sites.kaneoBaseUrl].filter((u): u is string => u !== null);

export const boardPermissions = (sites: Pick<SiteSettings, 'focalboardBaseUrl' | 'kaneoBaseUrl'>): string[] =>
  [...new Set(boardUrls(sites).map(hostPattern))];

export const sitePermissions = (sites: SiteSettings): string[] =>
  [...new Set([...boardUrls(sites), sites.jiraBaseUrl, sites.mattermostBaseUrl].map(hostPattern))];

function matchesBase(url: URL, base: string): boolean {
  const target = new URL(base);
  if (url.origin !== target.origin) return false;
  const basePath = target.pathname.replace(/\/$/, '');
  if (!basePath) return true;
  return url.pathname === basePath || url.pathname.startsWith(basePath + '/');
}

export function matchHost(rawUrl: string, config: Pick<SiteSettings, 'focalboardBaseUrl' | 'kaneoBaseUrl'>): HostKind | null {
  let url: URL;
  try { url = new URL(rawUrl); } catch { return null; }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return null;
  const candidates: Array<{kind: HostKind; base: string}> = [];
  if (config.focalboardBaseUrl) candidates.push({kind: 'focalboard', base: config.focalboardBaseUrl});
  if (config.kaneoBaseUrl) candidates.push({kind: 'kaneo', base: config.kaneoBaseUrl});
  // Match longer context paths first when both boards share an origin.
  candidates.sort((left, right) => right.base.length - left.base.length);
  for (const candidate of candidates) {
    if (matchesBase(url, candidate.base)) return candidate.kind;
  }
  return null;
}

export interface ExtensionSettingsState {
  config: SiteConfig;
  defaults: SiteConfig;
  custom: boolean;
  permitted: boolean;
  failed: boolean;
}
