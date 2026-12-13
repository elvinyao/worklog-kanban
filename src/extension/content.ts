import { matchHost, record, validateConfig, type HostKind, type SiteConfig } from '../contracts/config';
import { extractResourceFromUrl, resourceKey, type Resource } from '../contracts/resource-links';
import { browserLanguages, detectLocale } from '../shared/i18n';
import { PreviewSession, type Connection, type PreviewView } from '../shared/preview-store';
import { releaseAvatar, releaseAvatars } from '../shared/safe-content';
import { extractResources, findBoardCards, findDetailTargets, OVERLAY_ATTR } from './hosts';
import { createShadowHost, renderCardStrip, renderDetailPanel, renderPopover, renderToolbar, type ThemeMode } from './overlay-ui';

const PREVIEW_PREF_KEY = 'worklog.cardPreviews';

function readCardPreviewPref(): boolean {
  try { return localStorage.getItem(PREVIEW_PREF_KEY) === 'true'; } catch { return false; }
}
function writeCardPreviewPref(enabled: boolean): void {
  try { localStorage.setItem(PREVIEW_PREF_KEY, String(enabled)); } catch { /* Non-fatal if storage is blocked. */ }
}

function detectHostTheme(): ThemeMode {
  const roots = [document.documentElement, document.body].filter((n): n is HTMLElement => !!n);
  for (const node of roots) {
    const attr = (node.dataset.theme ?? node.getAttribute('data-color-scheme') ?? '').toLowerCase();
    if (attr.includes('dark')) return 'dark';
    if (attr.includes('light')) return 'light';
    if (node.classList.contains('dark') || node.classList.contains('dark-theme')) return 'dark';
  }
  for (const node of roots) {
    const bg = getComputedStyle(node).backgroundColor;
    const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(bg);
    if (!rgb) continue;
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
    if (alpha < 0.2) continue;
    const lum = (0.2126 * Number(rgb[1]) + 0.7152 * Number(rgb[2]) + 0.0722 * Number(rgb[3])) / 255;
    return lum < 0.45 ? 'dark' : 'light';
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface MountedHost {
  host: HTMLDivElement;
  root: HTMLDivElement;
  resources: Resource[];
  avatars: string[];
  collapsed?: boolean;
}

function releaseList(urls: string[]): void {
  for (const url of urls) releaseAvatar(url);
  urls.length = 0;
}

class OverlayController {
  private session: PreviewSession;
  private views: ReadonlyMap<string, PreviewView> = new Map();
  private connection: Connection = 'connecting';
  private showCardPreviews = readCardPreviewPref();
  private theme: ThemeMode = detectHostTheme();
  private toolbar: { host: HTMLDivElement; root: HTMLDivElement } | null = null;
  private details = new Map<Element, MountedHost>();
  private cards = new Map<Element, MountedHost>();
  private popoverHost: { host: HTMLDivElement; root: HTMLDivElement; avatars: string[] } | null = null;
  private hoverTarget: { anchor: HTMLAnchorElement; resource: Resource } | null = null;
  private hoverOpenTimer: ReturnType<typeof setTimeout> | undefined;
  private hoverCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private scanTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private observer: MutationObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private mediaQuery: MediaQueryList | null = null;
  private disposed = false;

  constructor(private config: SiteConfig, private hostKind: HostKind, private onReconnect: () => void) {
    this.session = new PreviewSession(
      config,
      views => {
        this.views = views;
        this.renderAll();
        this.scheduleRetryTick();
      },
      connection => {
        this.connection = connection;
        this.renderAll();
      },
    );
  }

  start(): void {
    if (this.disposed) return;
    this.theme = detectHostTheme();
    this.mountToolbar();
    this.session.start();
    this.observer = new MutationObserver(records => {
      if (this.disposed) return;
      const relevant = records.some(item => {
        if (item.target instanceof Element && item.target.closest(`[${OVERLAY_ATTR}]`)) return false;
        const nodes = [...item.addedNodes, ...item.removedNodes];
        if (!nodes.length) return true;
        return nodes.some(node => !(node instanceof Element && node.hasAttribute(OVERLAY_ATTR)));
      });
      if (relevant) this.scheduleScan();
    });
    if (document.body) this.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    this.themeObserver = new MutationObserver(() => this.syncTheme());
    if (document.documentElement) this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    if (document.body) this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    this.mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
    this.mediaQuery?.addEventListener('change', this.onThemeChange);
    document.addEventListener('input', this.onInput, true);
    document.addEventListener('change', this.onInput, true);
    document.addEventListener('pointerover', this.onPointerOver, true);
    document.addEventListener('pointerout', this.onPointerOut, true);
    document.addEventListener('focusin', this.onFocusIn, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('pointerdown', this.onOutsidePointerDown, true);
    window.addEventListener('scroll', this.onScroll, true);
    window.addEventListener('languagechange', this.onLanguageChange);
    this.scan();
  }

  private locale = () => detectLocale(browserLanguages());

  private syncTheme(): void {
    const next = detectHostTheme();
    if (next === this.theme) return;
    this.theme = next;
    if (this.toolbar) this.toolbar.host.dataset.theme = next;
    if (this.popoverHost) this.popoverHost.host.dataset.theme = next;
    for (const mounted of this.details.values()) mounted.host.dataset.theme = next;
    for (const mounted of this.cards.values()) mounted.host.dataset.theme = next;
  }

  private mountToolbar(): void {
    if (this.toolbar || !document.body) return;
    const created = createShadowHost('toolbar', this.theme);
    this.toolbar = { host: created.host, root: created.root };
    document.body.append(created.host);
    this.renderToolbarOnly();
  }

  private renderToolbarOnly(): void {
    if (!this.toolbar) return;
    renderToolbar(this.toolbar.root, this.connection, this.showCardPreviews, this.locale(), {
      toggleCards: () => {
        this.showCardPreviews = !this.showCardPreviews;
        writeCardPreviewPref(this.showCardPreviews);
        this.scan();
        this.renderToolbarOnly();
      },
      refreshAll: () => this.session.store.refreshAll(),
      reconnect: () => {
        if (this.connection === 'unavailable' || this.connection === 'configuration_mismatch') this.onReconnect();
        else this.session.reconnect();
      },
      openSettings: () => { void chrome.runtime.sendMessage({ op: 'settings.open' }).catch(() => {}); },
    });
  }

  private scheduleScan(): void {
    if (this.disposed || this.scanTimer !== undefined) return;
    this.scanTimer = setTimeout(() => {
      this.scanTimer = undefined;
      if (!this.disposed) this.scan();
    }, 60);
  }

  private scheduleRetryTick(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    const now = Date.now();
    let earliest = Infinity;
    for (const view of this.views.values()) {
      if (view.retryAt > now && view.retryAt < earliest) earliest = view.retryAt;
    }
    if (Number.isFinite(earliest)) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        if (!this.disposed) this.renderAll();
      }, Math.min(earliest - now + 20, 2147483647));
    }
  }

  private sameResources(left: readonly Resource[], right: readonly Resource[]): boolean {
    return left.length === right.length && left.every((item, i) => item.url === right[i]!.url && item.kind === right[i]!.kind);
  }

  scan(): void {
    if (this.disposed || !document.body) return;
    let changed = false;
    if (this.toolbar && !this.toolbar.host.isConnected) {
      this.toolbar = null;
      this.mountToolbar();
    }

    const detailTargets = findDetailTargets(document, this.hostKind, location.pathname);
    const activeDetails = new Set<Element>();
    for (const target of detailTargets) {
      const resources = extractResources(target.scanRoot, this.config, this.hostKind);
      if (!resources.length) continue;
      activeDetails.add(target.scanRoot);
      let mounted = this.details.get(target.scanRoot);
      if (!mounted || !mounted.host.isConnected || mounted.host.parentElement !== target.mountTarget) {
        if (mounted) { releaseList(mounted.avatars); mounted.host.remove(); }
        const created = createShadowHost('detail', this.theme);
        target.mountTarget.append(created.host);
        mounted = { host: created.host, root: created.root, resources, avatars: [], collapsed: false };
        this.details.set(target.scanRoot, mounted);
        changed = true;
      } else if (!this.sameResources(mounted.resources, resources)) {
        mounted.resources = resources;
        changed = true;
      }
    }
    for (const [container, mounted] of this.details) {
      if (!activeDetails.has(container) || !container.isConnected) {
        releaseList(mounted.avatars);
        mounted.host.remove();
        this.details.delete(container);
        changed = true;
      }
    }

    const activeCards = new Set<Element>();
    if (this.showCardPreviews) {
      const boardCards = findBoardCards(document, this.hostKind, location.pathname, detailTargets);
      for (const target of boardCards) {
        const resources = extractResources(target.scanRoot, this.config, this.hostKind, 10);
        if (!resources.length) continue;
        activeCards.add(target.scanRoot);
        let mounted = this.cards.get(target.scanRoot);
        if (!mounted || !mounted.host.isConnected || mounted.host.parentElement !== target.mountTarget) {
          if (mounted) { releaseList(mounted.avatars); mounted.host.remove(); }
          const created = createShadowHost('card', this.theme);
          target.mountTarget.append(created.host);
          mounted = { host: created.host, root: created.root, resources, avatars: [] };
          this.cards.set(target.scanRoot, mounted);
          changed = true;
        } else if (!this.sameResources(mounted.resources, resources)) {
          mounted.resources = resources;
          changed = true;
        }
      }
    }
    for (const [card, mounted] of this.cards) {
      if (!activeCards.has(card) || !card.isConnected) {
        releaseList(mounted.avatars);
        mounted.host.remove();
        this.cards.delete(card);
        changed = true;
      }
    }

    if (this.hoverTarget && !this.hoverTarget.anchor.isConnected) this.closePopover();
    if (changed) {
      this.syncResources();
      this.renderAll();
    }
  }

  private syncResources(): void {
    const combined: Resource[] = [];
    for (const mounted of this.details.values()) combined.push(...mounted.resources);
    if (this.showCardPreviews) {
      for (const mounted of this.cards.values()) combined.push(...mounted.resources);
    }
    if (this.hoverTarget) combined.push(this.hoverTarget.resource);
    this.session.store.setResources(combined);
  }

  private renderAll(): void {
    if (this.disposed) return;
    this.renderToolbarOnly();
    const locale = this.locale();
    const refresh = (key: string) => this.session.store.refresh(key);

    for (const mounted of this.details.values()) {
      releaseList(mounted.avatars);
      renderDetailPanel(
        mounted.root,
        mounted.resources,
        this.views,
        this.connection,
        !!mounted.collapsed,
        locale,
        {
          refresh,
          refreshAll: () => {
            for (const resource of mounted.resources) this.session.store.refresh(resourceKey(resource));
          },
          toggleCollapse: () => {
            mounted.collapsed = !mounted.collapsed;
            this.renderAll();
          },
        },
        mounted.avatars,
      );
    }

    for (const mounted of this.cards.values()) {
      releaseList(mounted.avatars);
      renderCardStrip(mounted.root, mounted.resources, this.views, this.connection, locale, { refresh }, mounted.avatars);
    }

    this.renderPopoverOnly();
  }

  private renderPopoverOnly(): void {
    if (!this.hoverTarget || !document.body) return;
    if (!this.hoverTarget.anchor.isConnected) { this.closePopover(); return; }
    if (!this.popoverHost || !this.popoverHost.host.isConnected) {
      const created = createShadowHost('popover', this.theme);
      created.host.addEventListener('pointerenter', () => { clearTimeout(this.hoverCloseTimer); });
      created.host.addEventListener('pointerleave', () => { this.scheduleClosePopover(); });
      document.body.append(created.host);
      this.popoverHost = { host: created.host, root: created.root, avatars: [] };
    }
    releaseList(this.popoverHost.avatars);
    renderPopover(
      this.popoverHost.root,
      this.hoverTarget.resource,
      this.hoverTarget.anchor.getBoundingClientRect(),
      this.views,
      this.connection,
      this.locale(),
      { refresh: key => this.session.store.refresh(key) },
      this.popoverHost.avatars,
    );
  }

  private openPopover(anchor: HTMLAnchorElement, resource: Resource): void {
    clearTimeout(this.hoverOpenTimer);
    clearTimeout(this.hoverCloseTimer);
    this.hoverTarget = { anchor, resource };
    this.syncResources();
    this.renderPopoverOnly();
  }

  private scheduleClosePopover(): void {
    clearTimeout(this.hoverOpenTimer);
    clearTimeout(this.hoverCloseTimer);
    this.hoverCloseTimer = setTimeout(() => this.closePopover(), 240);
  }

  private closePopover(): void {
    clearTimeout(this.hoverOpenTimer);
    clearTimeout(this.hoverCloseTimer);
    if (!this.hoverTarget && !this.popoverHost) return;
    this.hoverTarget = null;
    if (this.popoverHost) {
      releaseList(this.popoverHost.avatars);
      this.popoverHost.host.remove();
      this.popoverHost = null;
    }
    this.syncResources();
  }

  private resolveAnchor(target: EventTarget | null): { anchor: HTMLAnchorElement; resource: Resource } | null {
    if (!(target instanceof Element)) return null;
    if (target.closest(`[${OVERLAY_ATTR}]`)) return null;
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return null;
    const resource = extractResourceFromUrl(anchor.href, this.config);
    return resource ? { anchor, resource } : null;
  }

  private onThemeChange = () => { this.syncTheme(); };
  private onInput = () => { this.scheduleScan(); };

  private onPointerOver = (event: PointerEvent) => {
    const hit = this.resolveAnchor(event.target);
    if (!hit) return;
    clearTimeout(this.hoverCloseTimer);
    if (this.hoverTarget?.anchor === hit.anchor) return;
    clearTimeout(this.hoverOpenTimer);
    this.hoverOpenTimer = setTimeout(() => this.openPopover(hit.anchor, hit.resource), 180);
  };

  private onPointerOut = (event: PointerEvent) => {
    const hit = this.resolveAnchor(event.target);
    if (!hit) return;
    clearTimeout(this.hoverOpenTimer);
    if (this.hoverTarget?.anchor === hit.anchor) this.scheduleClosePopover();
  };

  private onFocusIn = (event: FocusEvent) => {
    const hit = this.resolveAnchor(event.target);
    if (hit) this.openPopover(hit.anchor, hit.resource);
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.hoverTarget) this.closePopover();
  };

  private onOutsidePointerDown = (event: PointerEvent) => {
    if (!this.hoverTarget) return;
    const target = event.target;
    if (target instanceof Node && (this.popoverHost?.host.contains(target) || this.hoverTarget.anchor.contains(target))) return;
    this.closePopover();
  };

  private onScroll = () => {
    if (this.hoverTarget) this.renderPopoverOnly();
  };

  private onLanguageChange = () => { this.renderAll(); };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.scanTimer);
    clearTimeout(this.retryTimer);
    clearTimeout(this.hoverOpenTimer);
    clearTimeout(this.hoverCloseTimer);
    this.observer?.disconnect();
    this.observer = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.mediaQuery?.removeEventListener('change', this.onThemeChange);
    this.mediaQuery = null;
    document.removeEventListener('input', this.onInput, true);
    document.removeEventListener('change', this.onInput, true);
    document.removeEventListener('pointerover', this.onPointerOver, true);
    document.removeEventListener('pointerout', this.onPointerOut, true);
    document.removeEventListener('focusin', this.onFocusIn, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('pointerdown', this.onOutsidePointerDown, true);
    window.removeEventListener('scroll', this.onScroll, true);
    window.removeEventListener('languagechange', this.onLanguageChange);
    for (const mounted of this.details.values()) { releaseList(mounted.avatars); mounted.host.remove(); }
    this.details.clear();
    for (const mounted of this.cards.values()) { releaseList(mounted.avatars); mounted.host.remove(); }
    this.cards.clear();
    if (this.popoverHost) { releaseList(this.popoverHost.avatars); this.popoverHost.host.remove(); this.popoverHost = null; }
    this.toolbar?.host.remove();
    this.toolbar = null;
    this.session.close();
    releaseAvatars();
  }
}

if (window.top === window) {
  let controller: OverlayController | null = null;
  let activeConfig: SiteConfig | null = null;
  let activeHost: HostKind | null = null;
  let lastHref = location.href;
  let resolving = false;

  const stop = () => {
    controller?.dispose();
    controller = null;
    activeConfig = null;
    activeHost = null;
  };

  const bootstrap = async () => {
    if (resolving) return;
    resolving = true;
    try {
      const reply: unknown = await chrome.runtime.sendMessage({ op: 'settings.resolve' });
      const response = record(reply);
      if (response.ok !== true) { stop(); return; }
      const config = validateConfig(response.config);
      const host = matchHost(location.href, config);
      if (!host) { stop(); return; }
      if (controller && activeHost === host && activeConfig && JSON.stringify(activeConfig) === JSON.stringify(config)) {
        controller.scan();
        return;
      }
      stop();
      activeConfig = config;
      activeHost = host;
      controller = new OverlayController(config, host, () => { stop(); void bootstrap(); });
      controller.start();
    } catch {
      stop();
    } finally {
      resolving = false;
    }
  };

  const checkLocation = () => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    if (activeConfig) {
      const nextHost = matchHost(location.href, activeConfig);
      if (!nextHost) { stop(); return; }
      if (nextHost === activeHost && controller) { controller.scan(); return; }
    }
    void bootstrap();
  };

  // Detect Main World SPA transitions (Focalboard / Kaneo client-side routers) without injecting page scripts.
  const routeObserver = new MutationObserver(checkLocation);
  if (document.documentElement) routeObserver.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', checkLocation);
  window.addEventListener('hashchange', checkLocation);
  window.addEventListener('click', () => queueMicrotask(checkLocation), true);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => { if (event.persisted) void bootstrap(); });
  void bootstrap();
}
