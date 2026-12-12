import type { HostKind } from '../contracts/config';
import type { PreviewError } from '../contracts/preview-messages';
import { resourceKey, type Resource } from '../contracts/resource-links';
import { formatDate, formatTime, translate, type Locale, type MessageKey } from '../shared/i18n';
import type { Connection, PreviewView } from '../shared/preview-store';
import { avatarUrl, releaseAvatar, safeMarkdown } from '../shared/safe-content';
import { OVERLAY_ATTR } from './hosts';

const OVERLAY_CSS = `
:host {
  all: initial;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #1f3730;
  font-size: 13px;
  line-height: 1.45;
  box-sizing: border-box;
}
*, *::before, *::after { box-sizing: border-box; }
a { color: #205c47; text-decoration: none; }
a:hover { text-decoration: underline; }
button {
  font: inherit;
  cursor: pointer;
  border: 1px solid #cbd7cc;
  border-radius: 8px;
  background: #f7faf5;
  color: #26483c;
  padding: 4px 9px;
  line-height: 1.3;
}
button:hover:not(:disabled) { background: #ebf3e8; }
button:disabled { opacity: .48; cursor: not-allowed; }
button:focus-visible, a:focus-visible { outline: 2px solid #4c856b; outline-offset: 2px; }

.toolbar {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 2147483640;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  background: #ffffff;
  border: 1px solid #d2ddd3;
  border-radius: 999px;
  box-shadow: 0 8px 26px rgba(17, 41, 32, .14);
  font-size: 12px;
}
.brand { font-weight: 700; color: #1f4f3e; display: inline-flex; align-items: center; gap: 5px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #8ea396; display: inline-block; }
.dot[data-state="connected"] { background: #2d8a5b; }
.dot[data-state="connecting"], .dot[data-state="reconnecting"] { background: #d18c27; }
.dot[data-state="unavailable"], .dot[data-state="configuration_mismatch"] { background: #b84438; }
.status-text { color: #456156; max-width: 190px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.switch {
  display: inline-flex; align-items: center; gap: 5px; border-radius: 999px;
  padding: 3px 9px; font-size: 12px; font-weight: 600;
}
.switch[aria-checked="true"] { background: #235340; border-color: #235340; color: #ffffff; }

.detail-panel {
  margin: 14px 0 8px;
  padding: 12px 14px;
  background: #f6f9f4;
  border: 1px solid #d4dfd5;
  border-radius: 12px;
  color: #1f3730;
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}
.panel-head.collapsed { margin-bottom: 0; }
.panel-title { font-weight: 700; font-size: 13px; color: #1f4f3e; display: inline-flex; align-items: center; gap: 8px; }
.badge {
  font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
  background: #e5efe3; color: #2b5946;
}
.panel-actions { display: inline-flex; gap: 6px; }
.preview-list { display: flex; flex-direction: column; gap: 9px; }

.card-strip {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px dashed #d4dfd5;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.popover {
  position: fixed;
  z-index: 2147483645;
  width: min(380px, calc(100vw - 24px));
  max-height: min(420px, calc(100vh - 24px));
  overflow: auto;
  background: #ffffff;
  border: 1px solid #cbd8cc;
  border-radius: 12px;
  box-shadow: 0 14px 36px rgba(17, 41, 32, .22);
  padding: 10px;
}
.popover-head {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 6px; font-size: 11px; color: #546e63; font-weight: 600;
}

.preview {
  background: #ffffff;
  border: 1px solid #d9e3da;
  border-radius: 10px;
  padding: 9px 11px;
}
.preview.compact { padding: 6px 8px; font-size: 12px; }
.preview-heading {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-weight: 700; color: #204c3c; margin-bottom: 4px;
}
.preview-status { margin: 4px 0; color: #516a60; font-size: 12px; }
.error-text { color: #a13a30; }
.old-label {
  display: inline-block; margin-right: 6px; padding: 1px 5px; border-radius: 4px;
  background: #f6e7c8; color: #764c0d; font-size: 11px;
}
.jira-summary { margin: 2px 0 6px; font-weight: 600; color: #162a23; overflow-wrap: anywhere; }
.jira-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; color: #4a6359; }
.tag {
  display: inline-block; padding: 1px 7px; border-radius: 999px;
  background: #e7f0e6; color: #21513e; font-weight: 600; font-size: 11px;
}
.jira-comment {
  margin-top: 7px; padding-top: 6px; border-top: 1px solid #edf2ed;
  font-size: 12px; color: #364f45;
}
.jira-comment-meta { display: block; font-size: 11px; color: #60786e; margin-bottom: 2px; }
.jira-comment p {
  margin: 0; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.hint { margin: 5px 0 0; font-size: 11px; color: #5b7268; }
.message-author { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.avatar { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; flex: none; }
.avatar.placeholder {
  display: inline-grid; place-items: center; background: #dce8dc; color: #25503f;
  font-weight: 700; font-size: 11px;
}
.message-meta { display: flex; flex-direction: column; min-width: 0; }
.message-meta strong { font-size: 12px; color: #193129; }
.message-meta span { font-size: 11px; color: #5b7268; }
.safe-markdown { overflow-wrap: anywhere; font-size: 12px; color: #20372f; }
.safe-markdown p { margin: 0 0 4px; }
.safe-markdown p:last-child { margin-bottom: 0; }
.safe-markdown ul, .safe-markdown ol { margin: 4px 0; padding-left: 18px; }
.safe-markdown pre, .safe-markdown code { background: #f0f5ef; border-radius: 4px; padding: 1px 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.preview-footer {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 7px; padding-top: 5px; border-top: 1px solid #eff3ee; font-size: 11px; color: #60786e;
}
.icon-btn { padding: 2px 7px; font-size: 12px; }
`;

function errorKey(error: PreviewError): MessageKey {
  return ({
    login_required: 'preview.loginRequired',
    unavailable: 'preview.unavailable',
    network: 'preview.networkFailed',
    rate_limited: 'preview.rateLimited',
    protocol: 'preview.unreadableResponse',
    disconnected: 'preview.disconnected',
    configuration_mismatch: 'preview.configurationMismatch',
  } as const)[error.code];
}

function connectionKey(connection: Connection): MessageKey {
  return ({
    connected: 'preview.connected',
    connecting: 'preview.connecting',
    reconnecting: 'preview.reconnecting',
    unavailable: 'preview.disconnected',
    configuration_mismatch: 'preview.configurationMismatch',
  } as const)[connection];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createShadowHost(kind: string): { host: HTMLDivElement; shadow: ShadowRoot; root: HTMLDivElement } {
  const host = document.createElement('div');
  host.setAttribute(OVERLAY_ATTR, kind);
  // Prevent preview interactions from triggering Focalboard/Kaneo card clicks or drags.
  for (const eventName of ['click', 'mousedown', 'pointerdown', 'dragstart'] as const) {
    host.addEventListener(eventName, event => { event.stopPropagation(); });
  }
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = OVERLAY_CSS;
  const root = document.createElement('div');
  shadow.append(style, root);
  return { host, shadow, root };
}

export interface PreviewRenderActions {
  refresh: (key: string) => void;
}

export function renderPreviewCard(
  resource: Resource,
  view: PreviewView | undefined,
  connection: Connection,
  locale: Locale,
  actions: PreviewRenderActions,
  compact: boolean,
  ownedAvatars: string[],
): HTMLElement {
  const t = (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params);
  const key = resourceKey(resource);
  const state = view?.state ?? { status: 'idle' as const };
  const retryAt = view?.retryAt ?? 0;
  const now = Date.now();
  const data = 'data' in state ? state.data : undefined;

  const section = el('section', 'preview' + (compact ? ' compact' : ''));
  section.setAttribute('aria-label', t('preview.ariaLabel', { source: resource.kind === 'jira' ? 'Jira' : 'Mattermost', id: resource.id }));
  section.dataset.resourceKind = resource.kind;
  section.dataset.resourceId = resource.id;

  const heading = el('div', 'preview-heading');
  heading.append(el('span', undefined, resource.kind === 'jira' ? resource.id : t('preview.message')));
  const refreshBtn = el('button', 'icon-btn', '↻');
  refreshBtn.type = 'button';
  refreshBtn.setAttribute('aria-label', t('preview.refresh'));
  refreshBtn.title = t('preview.refresh');
  refreshBtn.disabled = connection !== 'connected' || state.status === 'loading' || now < retryAt;
  refreshBtn.addEventListener('click', () => actions.refresh(key));
  heading.append(refreshBtn);
  section.append(heading);

  if (state.status === 'loading') {
    section.append(el('p', 'preview-status', t('preview.loading')));
  } else if (state.status === 'idle') {
    section.append(el('p', 'preview-status', t(connection === 'connected' ? 'preview.waiting' : 'preview.disconnected')));
  } else if (state.status === 'error' || state.status === 'stale') {
    const statusLine = el('p', 'preview-status error-text');
    if (state.status === 'stale') statusLine.append(el('strong', 'old-label', t('preview.outdated')));
    statusLine.append(document.createTextNode(t(errorKey(state.error))));
    if (now < retryAt) statusLine.append(el('span', undefined, ' · ' + t('preview.retryAfter', { time: formatTime(locale, retryAt) })));
    section.append(statusLine);
  }

  if (data?.kind === 'jira') {
    section.append(el('p', 'jira-summary', data.summary));
    const meta = el('div', 'jira-meta');
    meta.append(el('span', 'tag', data.status));
    meta.append(el('span', undefined, data.assignee ?? t('preview.unassigned')));
    section.append(meta);
    if (data.commentUnavailable) {
      section.append(el('p', 'hint', t('preview.commentsUnavailable')));
    } else if (!compact) {
      if (data.comment) {
        const comment = el('div', 'jira-comment');
        comment.append(el('span', 'jira-comment-meta', (data.comment.author || t('preview.unknownUser')) + ' · ' + formatDate(locale, data.comment.created)));
        comment.append(el('p', undefined, data.comment.excerpt));
        section.append(comment);
      } else {
        section.append(el('p', 'hint', t('preview.noComments')));
      }
    }
  } else if (data?.kind === 'mattermost') {
    const authorRow = el('div', 'message-author');
    const url = avatarUrl(data.avatar);
    if (url) {
      ownedAvatars.push(url);
      const img = el('img', 'avatar');
      img.src = url;
      img.alt = '';
      img.addEventListener('error', () => {
        releaseAvatar(url);
        img.replaceWith(el('span', 'avatar placeholder', data.author.slice(0, 1) || '?'));
      });
      authorRow.append(img);
    } else {
      const placeholder = el('span', 'avatar placeholder', data.author.slice(0, 1) || '?');
      placeholder.setAttribute('aria-hidden', 'true');
      authorRow.append(placeholder);
    }
    const meta = el('div', 'message-meta');
    meta.append(el('strong', undefined, data.author || t('preview.unknownUser')));
    meta.append(el('span', undefined, (data.channel ?? t('preview.channelUnavailable')) + ' · ' + formatDate(locale, data.createdAt)));
    authorRow.append(meta);
    section.append(authorRow);

    const parsed = safeMarkdown(data.text);
    const body = el('div', 'safe-markdown');
    body.innerHTML = parsed.html;
    section.append(body);
    if (parsed.truncated) section.append(el('p', 'hint', t('preview.contentTruncated')));
  }

  const footer = el('div', 'preview-footer');
  if ('lastSuccess' in state) {
    const loaded = el('span', undefined, t('preview.lastLoaded', { time: formatTime(locale, state.lastSuccess) }));
    loaded.dataset.testid = 'preview-time';
    footer.append(loaded);
  }
  const original = el('a', undefined, t('preview.openOriginal'));
  original.href = resource.url;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  footer.append(original);
  section.append(footer);
  return section;
}

export function renderToolbar(
  root: HTMLElement,
  hostKind: HostKind,
  connection: Connection,
  showCardPreviews: boolean,
  locale: Locale,
  actions: { toggleCards: () => void; refreshAll: () => void; reconnect: () => void },
): void {
  const t = (key: MessageKey) => translate(locale, key);
  const bar = el('aside', 'toolbar');
  bar.setAttribute('aria-label', t('overlay.title'));

  const brand = el('span', 'brand');
  const dot = el('span', 'dot');
  dot.dataset.state = connection;
  brand.append(dot, document.createTextNode('w. ' + t(hostKind === 'focalboard' ? 'overlay.hostFocalboard' : 'overlay.hostKaneo')));

  const status = el('span', 'status-text', t(connectionKey(connection)));
  status.dataset.testid = 'worklog-connection';

  const toggle = el('button', 'switch', t('overlay.cardToggle'));
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(showCardPreviews));
  toggle.addEventListener('click', actions.toggleCards);

  const refreshAll = el('button', undefined, t('preview.refreshAll'));
  refreshAll.type = 'button';
  refreshAll.disabled = connection !== 'connected';
  refreshAll.addEventListener('click', actions.refreshAll);

  const reconnect = el('button', undefined, t('preview.reconnect'));
  reconnect.type = 'button';
  reconnect.disabled = connection === 'connecting' || connection === 'reconnecting';
  reconnect.addEventListener('click', actions.reconnect);

  bar.append(brand, status, toggle, refreshAll, reconnect);
  root.replaceChildren(bar);
}

export function renderDetailPanel(
  root: HTMLElement,
  resources: Resource[],
  views: ReadonlyMap<string, PreviewView>,
  connection: Connection,
  collapsed: boolean,
  locale: Locale,
  actions: PreviewRenderActions & { toggleCollapse: () => void; refreshAll: () => void },
  ownedAvatars: string[],
): void {
  const t = (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params);
  const panel = el('section', 'detail-panel');
  panel.setAttribute('aria-label', t('overlay.title'));

  const head = el('div', 'panel-head' + (collapsed ? ' collapsed' : ''));
  const title = el('div', 'panel-title', t('overlay.title'));
  title.append(el('span', 'badge', t('overlay.count', { count: resources.length })));

  const btnGroup = el('div', 'panel-actions');
  const refresh = el('button', 'icon-btn', t('preview.refreshAll'));
  refresh.type = 'button';
  refresh.disabled = connection !== 'connected';
  refresh.addEventListener('click', actions.refreshAll);

  const collapseBtn = el('button', 'icon-btn', t(collapsed ? 'overlay.expand' : 'overlay.collapse'));
  collapseBtn.type = 'button';
  collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  collapseBtn.addEventListener('click', actions.toggleCollapse);

  btnGroup.append(refresh, collapseBtn);
  head.append(title, btnGroup);
  panel.append(head);

  if (!collapsed) {
    const list = el('div', 'preview-list');
    for (const resource of resources) {
      list.append(renderPreviewCard(resource, views.get(resourceKey(resource)), connection, locale, actions, false, ownedAvatars));
    }
    panel.append(list);
  }
  root.replaceChildren(panel);
}

export function renderCardStrip(
  root: HTMLElement,
  resources: Resource[],
  views: ReadonlyMap<string, PreviewView>,
  connection: Connection,
  locale: Locale,
  actions: PreviewRenderActions,
  ownedAvatars: string[],
): void {
  const strip = el('div', 'card-strip');
  for (const resource of resources) {
    strip.append(renderPreviewCard(resource, views.get(resourceKey(resource)), connection, locale, actions, true, ownedAvatars));
  }
  root.replaceChildren(strip);
}

export function renderPopover(
  root: HTMLElement,
  resource: Resource,
  rect: DOMRect,
  views: ReadonlyMap<string, PreviewView>,
  connection: Connection,
  locale: Locale,
  actions: PreviewRenderActions & { close: () => void },
  ownedAvatars: string[],
): void {
  const t = (key: MessageKey) => translate(locale, key);
  const popover = el('aside', 'popover');
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', t('overlay.title'));

  const maxW = Math.min(380, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - maxW - 12));
  const preferBelow = rect.bottom + 220 < window.innerHeight || rect.top < 220;
  popover.style.left = `${left}px`;
  if (preferBelow) popover.style.top = `${Math.min(window.innerHeight - 80, rect.bottom + 8)}px`;
  else popover.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;

  const head = el('div', 'popover-head');
  head.append(el('span', undefined, t('overlay.title')));
  const closeBtn = el('button', 'icon-btn', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', t('overlay.close'));
  closeBtn.addEventListener('click', actions.close);
  head.append(closeBtn);

  popover.append(head, renderPreviewCard(resource, views.get(resourceKey(resource)), connection, locale, actions, false, ownedAvatars));
  root.replaceChildren(popover);
}
