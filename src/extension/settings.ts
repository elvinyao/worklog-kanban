import {
  boardPermissions,
  matchHost,
  parseSites,
  SETTINGS_KEY,
  sitePermissions,
  type ExtensionSettingsState,
  type SiteConfig,
  type SiteSettings,
} from '../contracts/config';

export function allowedSender(sender: chrome.runtime.MessageSender | undefined, id: string, config: SiteConfig): boolean {
  if (!sender || sender.id !== id || sender.frameId !== 0 || !Number.isInteger(sender.tab?.id) || !sender.url) return false;
  if (matchHost(sender.url, config) === null) return false;
  try {
    const parsed = new URL(sender.url);
    return sender.origin === undefined || sender.origin === parsed.origin;
  } catch {
    return false;
  }
}

const SCRIPT_ID = 'worklog-overlay';

export function settingsPlatform(defaults: SiteConfig): SettingsPlatform {
  return {
    load: async () => {
      await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
      return (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    },
    persist: async sites => {
      if (sites === null) await chrome.storage.local.remove(SETTINGS_KEY);
      else await chrome.storage.local.set({ [SETTINGS_KEY]: sites });
    },
    hasPermissions: config => chrome.permissions.contains({ origins: sitePermissions(config) }),
    register: async config => {
      const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
      if (!config) {
        if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
        return;
      }
      const script: chrome.scripting.RegisteredContentScript = {
        id: SCRIPT_ID,
        matches: boardPermissions(config),
        js: ['content.js'],
        runAt: 'document_idle',
        allFrames: false,
        persistAcrossSessions: true,
      };
      if (existing.length) await chrome.scripting.updateContentScripts([script]);
      else await chrome.scripting.registerContentScripts([script]);
    },
    cleanup: async (retired, config, reserved) => {
      // Never remove a new grant another options page has just requested.
      const keep = new Set([defaults, config, ...reserved].flatMap(sitePermissions));
      const obsolete = sitePermissions(retired).filter(origin => !keep.has(origin));
      if (obsolete.length) await chrome.permissions.remove({ origins: obsolete });
    },
  };
}

export interface SettingsPlatform {
  load: () => Promise<unknown>;
  persist: (sites: SiteSettings | null) => Promise<void>;
  hasPermissions: (config: SiteConfig) => Promise<boolean>;
  register: (config: SiteConfig | null) => Promise<void>;
  cleanup: (retired: SiteConfig, current: SiteConfig, reserved: SiteConfig[]) => Promise<void>;
}

export class SettingsError extends Error {
  constructor(public code: 'invalid' | 'permission' | 'save') { super(code); }
}

// Only site addresses and Jira key prefixes persist. Active requests are invalidated before any change.
export class ExtensionSettings {
  private config: SiteConfig;
  private custom = false;
  private permitted = false;
  private failed = false;
  private tail: Promise<void> = Promise.resolve();
  private candidates = new Map<symbol, SiteConfig>();
  revision = 0;
  readonly ready: Promise<void>;

  constructor(readonly defaults: SiteConfig, private platform: SettingsPlatform, private invalidated: () => void) {
    this.config = defaults;
    this.ready = this.enqueue(async () => {
      const revision = this.revision;
      try {
        const stored = await platform.load();
        this.config = stored === undefined ? defaults : { mode: 'production', ...parseSites(stored) };
        this.custom = stored !== undefined;
        const allowed = await platform.hasPermissions(this.config);
        await platform.register(allowed ? this.config : null);
        this.permitted = allowed && revision === this.revision;
      } catch {
        this.permitted = false;
        this.failed = true;
        await platform.register(null).catch(() => {});
      }
    });
  }

  get active(): SiteConfig | null { return this.permitted && !this.failed ? this.config : null; }
  get pendingSites(): SiteConfig[] { return [...this.candidates.values()]; }
  private snapshot(): ExtensionSettingsState {
    return { config: this.config, defaults: this.defaults, custom: this.custom, permitted: this.permitted, failed: this.failed };
  }
  async state(): Promise<ExtensionSettingsState> { await this.tail; return this.snapshot(); }
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.then(() => {}, () => {});
    return result;
  }
  private invalidate(): void { this.permitted = false; this.revision++; this.invalidated(); }

  async save(value: unknown): Promise<ExtensionSettingsState> {
    let sites: SiteSettings | null;
    try { sites = value === null ? null : parseSites(value); } catch { throw new SettingsError('invalid'); }
    const candidate: SiteConfig = sites === null ? this.defaults : { mode: 'production', ...sites };
    const reservation = Symbol();
    this.candidates.set(reservation, candidate);
    return this.enqueue(async () => {
      const checkedRevision = this.revision;
      if (!await this.platform.hasPermissions(candidate) || checkedRevision !== this.revision) throw new SettingsError('permission');
      const previous = this.active, retired = this.config;
      this.invalidate();
      const revision = this.revision;
      try {
        await this.platform.register(candidate);
        await this.platform.persist(sites);
      } catch {
        try {
          const allowed = previous && await this.platform.hasPermissions(previous);
          await this.platform.register(allowed ? previous : null);
          this.permitted = !!allowed && revision === this.revision;
        } catch {
          this.failed = true;
        }
        throw new SettingsError('save');
      }
      this.config = candidate;
      this.custom = sites !== null;
      this.failed = false;
      this.permitted = revision === this.revision;
      await this.platform.cleanup(retired, candidate, this.pendingSites).catch(() => {});
      return this.snapshot();
    }).finally(() => { this.candidates.delete(reservation); });
  }

  permissionsRemoved(): Promise<void> {
    this.invalidate();
    return this.enqueue(async () => {
      const revision = this.revision;
      try {
        const allowed = !this.failed && await this.platform.hasPermissions(this.config);
        await this.platform.register(allowed ? this.config : null);
        this.permitted = allowed && revision === this.revision;
      } catch {
        this.permitted = false;
        this.failed = true;
      }
    });
  }
}
