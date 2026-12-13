import type { PreviewError } from '../contracts/preview-messages';
import { resourceKey, type Resource } from '../contracts/resource-links';
import { formatDate, formatTime, translate, type Locale, type MessageKey } from '../shared/i18n';
import type { Connection, PreviewView } from '../shared/preview-store';
import { avatarUrl, releaseAvatar, safeMarkdown } from '../shared/safe-content';
import { OVERLAY_ATTR } from './hosts';

export type ThemeMode = 'light' | 'dark';

const OVERLAY_CSS = `
:host {
  all: initial;
  --wl-bg: #ffffff;
  --wl-glass: rgba(255, 255, 255, 0.88);
  --wl-subtle: #f8fafc;
  --wl-hover: rgba(15, 23, 42, 0.055);
  --wl-border: rgba(15, 23, 42, 0.09);
  --wl-border-strong: rgba(15, 23, 42, 0.16);
  --wl-text: #0f172a;
  --wl-text-2: #334155;
  --wl-muted: #64748b;
  --wl-accent: #0f766e;
  --wl-jira: #2563eb;
  --wl-jira-bg: rgba(37, 99, 235, 0.10);
  --wl-done: #15803d;
  --wl-done-bg: rgba(22, 163, 74, 0.11);
  --wl-neutral-bg: rgba(100, 116, 139, 0.11);
  --wl-warn: #b45309;
  --wl-warn-bg: rgba(217, 119, 6, 0.11);
  --wl-err: #b91c1c;
  --wl-err-bg: rgba(220, 38, 38, 0.08);
  --wl-code-bg: rgba(15, 23, 42, 0.05);
  --wl-shimmer-a: rgba(15, 23, 42, 0.06);
  --wl-shimmer-b: rgba(15, 23, 42, 0.12);
  --wl-shadow: 0 8px 24px rgba(15, 23, 42, 0.11), 0 1px 3px rgba(15, 23, 42, 0.06);
  --wl-shadow-pop: 0 16px 40px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.08);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: var(--wl-text);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  box-sizing: border-box;
}
:host([data-theme="dark"]) {
  --wl-bg: #181b21;
  --wl-glass: rgba(24, 27, 33, 0.86);
  --wl-subtle: #1f232b;
  --wl-hover: rgba(255, 255, 255, 0.07);
  --wl-border: rgba(255, 255, 255, 0.09);
  --wl-border-strong: rgba(255, 255, 255, 0.16);
  --wl-text: #f1f5f9;
  --wl-text-2: #cbd5e1;
  --wl-muted: #94a3b8;
  --wl-accent: #14b8a6;
  --wl-jira: #60a5fa;
  --wl-jira-bg: rgba(96, 165, 250, 0.14);
  --wl-done: #4ade80;
  --wl-done-bg: rgba(74, 222, 128, 0.14);
  --wl-neutral-bg: rgba(148, 163, 184, 0.14);
  --wl-warn: #fbbf24;
  --wl-warn-bg: rgba(251, 191, 36, 0.14);
  --wl-err: #f87171;
  --wl-err-bg: rgba(248, 113, 113, 0.12);
  --wl-code-bg: rgba(255, 255, 255, 0.07);
  --wl-shimmer-a: rgba(255, 255, 255, 0.06);
  --wl-shimmer-b: rgba(255, 255, 255, 0.12);
  --wl-shadow: 0 10px 28px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.28);
  --wl-shadow-pop: 0 20px 48px rgba(0, 0, 0, 0.56), 0 2px 8px rgba(0, 0, 0, 0.32);
}
*, *::before, *::after { box-sizing: border-box; }
a { color: inherit; text-decoration: none; }
button {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  padding: 0;
  cursor: pointer;
}
button:disabled { opacity: 0.38; cursor: not-allowed; }
button:focus-visible, a:focus-visible { outline: 2px solid var(--wl-accent); outline-offset: 2px; border-radius: 6px; }

@keyframes wl-spin { to { transform: rotate(360deg); } }
@keyframes wl-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
@keyframes wl-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
@keyframes wl-pop { from { opacity: 0; transform: translateY(4px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }

.icon-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--wl-muted);
  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;
  flex: none;
}
.icon-btn:hover:not(:disabled) { background: var(--wl-hover); color: var(--wl-text); }
.icon-btn.spinning svg { animation: wl-spin 0.8s linear infinite; }

.toolbar {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 2147483640;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 6px 0 10px;
  background: var(--wl-glass);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--wl-border-strong);
  border-radius: 999px;
  box-shadow: var(--wl-shadow);
  font-size: 12px;
  opacity: 0.92;
  transition: opacity 150ms ease, transform 150ms ease, box-shadow 150ms ease;
}
.toolbar:hover, .toolbar:focus-within { opacity: 1; }
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--wl-muted);
  font-size: 11.5px;
  font-weight: 500;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--wl-muted);
  flex: none;
}
.dot[data-state="connected"] { background: #16a34a; box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.18); }
.dot[data-state="connecting"], .dot[data-state="reconnecting"] { background: #d97706; animation: wl-pulse 1.2s ease infinite; }
.dot[data-state="unavailable"], .dot[data-state="configuration_mismatch"] { background: #dc2626; }
.status-label { max-width: 150px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.divider { width: 1px; height: 14px; background: var(--wl-border-strong); margin: 0 2px; flex: none; }

.switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 999px;
  color: var(--wl-text-2);
  font-size: 12px;
  font-weight: 500;
  transition: background-color 120ms ease, color 120ms ease;
}
.switch:hover { background: var(--wl-hover); color: var(--wl-text); }
.switch-track {
  width: 24px;
  height: 14px;
  border-radius: 999px;
  background: var(--wl-border-strong);
  padding: 2px;
  display: inline-flex;
  align-items: center;
  transition: background-color 160ms ease;
}
.switch-thumb {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.switch[aria-checked="true"] .switch-track { background: var(--wl-accent); }
.switch[aria-checked="true"] .switch-thumb { transform: translateX(10px); }

.detail-panel {
  margin: 18px 0 6px;
  padding-top: 12px;
  border-top: 1px solid var(--wl-border);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.panel-head.collapsed { margin-bottom: 0; }
.panel-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px 3px 2px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--wl-muted);
  transition: background-color 120ms ease, color 120ms ease;
}
.panel-toggle:hover { background: var(--wl-hover); color: var(--wl-text); }
.panel-toggle .chevron { transition: transform 150ms ease; }
.panel-toggle[aria-expanded="false"] .chevron { transform: rotate(-90deg); }
.count-pill {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 0 6px;
  height: 18px;
  line-height: 18px;
  border-radius: 999px;
  background: var(--wl-neutral-bg);
  color: var(--wl-muted);
}
.preview-list { display: flex; flex-direction: column; gap: 8px; }

.card-strip {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.popover {
  position: fixed;
  z-index: 2147483645;
  width: min(368px, calc(100vw - 24px));
  max-height: min(400px, calc(100vh - 24px));
  overflow: auto;
  border-radius: 12px;
  box-shadow: var(--wl-shadow-pop);
  animation: wl-pop 120ms cubic-bezier(0.16, 1, 0.3, 1);
}
.popover .preview { border-color: var(--wl-border-strong); border-radius: 12px; padding: 11px 13px; }

.preview {
  background: var(--wl-bg);
  border: 1px solid var(--wl-border);
  border-radius: 10px;
  padding: 10px 12px;
  transition: border-color 120ms ease;
}
.preview:hover { border-color: var(--wl-border-strong); }
.preview.compact {
  background: var(--wl-subtle);
  border-radius: 7px;
  padding: 6px 8px;
  font-size: 12px;
}

.card-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 22px;
}
.card-main-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  flex: 1;
}
.source-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
  font-size: 12px;
  font-weight: 650;
  color: var(--wl-text);
  border-radius: 4px;
}
.source-link:hover { color: var(--wl-jira); }
.source-link .ext-icon { opacity: 0.45; transition: opacity 120ms ease, transform 120ms ease; }
.source-link:hover .ext-icon { opacity: 1; transform: translate(1px, -1px); }
.source-icon { display: inline-flex; align-items: center; color: var(--wl-jira); flex: none; }
.source-icon.mm { color: var(--wl-accent); }

.tag {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: var(--wl-neutral-bg);
  color: var(--wl-text-2);
  white-space: nowrap;
}
.tag[data-tone="progress"] { background: var(--wl-jira-bg); color: var(--wl-jira); }
.tag[data-tone="done"] { background: var(--wl-done-bg); color: var(--wl-done); }
.assignee {
  font-size: 11.5px;
  color: var(--wl-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}

.preview .row-refresh { opacity: 0.48; }
.preview:hover .row-refresh, .preview:focus-within .row-refresh, .row-refresh.spinning { opacity: 1; }

.jira-summary {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 550;
  color: var(--wl-text);
  overflow-wrap: anywhere;
}
.preview.compact .jira-summary {
  margin-top: 3px;
  font-size: 12px;
  font-weight: 500;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.jira-comment {
  margin-top: 8px;
  padding: 4px 0 4px 9px;
  border-left: 2px solid var(--wl-border-strong);
  font-size: 12px;
  color: var(--wl-text-2);
}
.jira-comment-meta {
  display: block;
  font-size: 11px;
  color: var(--wl-muted);
  margin-bottom: 2px;
}
.jira-comment p {
  margin: 0;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.message-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}
.avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
}
.preview.compact .avatar { width: 16px; height: 16px; font-size: 10px; }
.avatar.placeholder {
  display: inline-grid;
  place-items: center;
  background: var(--wl-jira-bg);
  color: var(--wl-jira);
  font-weight: 700;
  font-size: 10.5px;
}
.message-author-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--wl-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.meta-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: var(--wl-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.meta-link:hover { color: var(--wl-text); }
.safe-markdown {
  margin-top: 6px;
  overflow-wrap: anywhere;
  font-size: 12.5px;
  color: var(--wl-text-2);
}
.preview.compact .safe-markdown {
  margin-top: 3px;
  font-size: 12px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.safe-markdown p { margin: 0 0 4px; }
.safe-markdown p:last-child { margin-bottom: 0; }
.safe-markdown ul, .safe-markdown ol { margin: 4px 0; padding-left: 16px; }
.safe-markdown pre, .safe-markdown code {
  background: var(--wl-code-bg);
  border-radius: 4px;
  padding: 1px 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
}
.safe-markdown a { color: var(--wl-jira); text-decoration: underline; text-underline-offset: 2px; }

.skeleton { margin-top: 6px; display: flex; flex-direction: column; gap: 6px; }
.skeleton-line {
  height: 10px;
  border-radius: 5px;
  background: linear-gradient(90deg, var(--wl-shimmer-a) 25%, var(--wl-shimmer-b) 50%, var(--wl-shimmer-a) 75%);
  background-size: 200% 100%;
  animation: wl-shimmer 1.3s ease-in-out infinite;
}
.skeleton-line.short { width: 58%; height: 9px; }

.error-text {
  margin: 6px 0 0;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--wl-err-bg);
  color: var(--wl-err);
  font-size: 11.5px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.error-text.stale { background: var(--wl-warn-bg); color: var(--wl-warn); }
.old-label {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(217, 119, 6, 0.16);
}
.hint { margin: 5px 0 0; font-size: 11px; color: var(--wl-muted); }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(size: number, paths: readonly string[], className?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
}

const ICONS = {
  jira: () => svgIcon(13, ['M8 2.2 13.8 8 8 13.8 2.2 8 8 2.2Z', 'M5.8 8 8 10.2 10.2 8']),
  mm: () => svgIcon(13, ['M3.2 4.2A1.7 1.7 0 0 1 4.9 2.5h6.2a1.7 1.7 0 0 1 1.7 1.7v5a1.7 1.7 0 0 1-1.7 1.7H6.8L4 13.2v-2.3h-.1a.7.7 0 0 1-.7-.7v-6Z']),
  refresh: () => svgIcon(13, ['M13 8a5 5 0 1 1-1.4-3.5', 'M13 2.8v2.6h-2.6']),
  external: () => svgIcon(11, ['M6 3.5h6.5V10', 'M12.5 3.5 5 11'], 'ext-icon'),
  chevron: () => svgIcon(13, ['M4.2 6.2 8 10l3.8-3.8'], 'chevron'),
  settings: () => svgIcon(13, ['M2.5 5h11', 'M2.5 11h11', 'M6 3.2v3.6', 'M10.5 9.2v3.6']),
  reconnect: () => svgIcon(13, ['M8.8 2.2 4.2 8.6H8l-.8 5.2 4.6-6.4H8l.8-5.2Z']),
};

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

function statusTone(status: string): 'done' | 'progress' | 'neutral' {
  const s = status.toLowerCase();
  if (/done|closed|resolved|complete|完了|完成|解決/.test(s)) return 'done';
  if (/progress|review|test|active|doing|進行|対応|確認|实装|测试/.test(s)) return 'progress';
  return 'neutral';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createShadowHost(kind: string, theme: ThemeMode): { host: HTMLDivElement; shadow: ShadowRoot; root: HTMLDivElement } {
  const host = document.createElement('div');
  host.setAttribute(OVERLAY_ATTR, kind);
  host.dataset.theme = theme;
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

  const refreshBtn = el('button', 'icon-btn row-refresh' + (state.status === 'loading' ? ' spinning' : ''));
  refreshBtn.type = 'button';
  refreshBtn.setAttribute('aria-label', t('preview.refresh'));
  refreshBtn.title = 'lastSuccess' in state ? t('preview.lastLoaded', { time: formatTime(locale, state.lastSuccess) }) : t('preview.refresh');
  refreshBtn.disabled = connection !== 'connected' || state.status === 'loading' || now < retryAt;
  refreshBtn.append(ICONS.refresh());
  refreshBtn.addEventListener('click', () => actions.refresh(key));

  const topRow = el('div', 'card-row');

  if (data?.kind === 'mattermost') {
    const head = el('div', 'message-head');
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
      head.append(img);
    } else {
      const placeholder = el('span', 'avatar placeholder', data.author.slice(0, 1) || '?');
      placeholder.setAttribute('aria-hidden', 'true');
      head.append(placeholder);
    }
    head.append(el('span', 'message-author-name', data.author || t('preview.unknownUser')));
    const metaLink = el('a', 'meta-link');
    metaLink.href = resource.url;
    metaLink.target = '_blank';
    metaLink.rel = 'noopener noreferrer';
    metaLink.title = t('preview.openOriginal');
    const channelLabel = data.channel ? '#' + data.channel : t('preview.channelUnavailable');
    metaLink.append(
      document.createTextNode(compact ? channelLabel : `${channelLabel} · ${formatDate(locale, data.createdAt)}`),
      ICONS.external(),
    );
    head.append(metaLink);
    topRow.append(head, refreshBtn);
  } else {
    const mainMeta = el('div', 'card-main-meta');
    const link = el('a', 'source-link');
    link.href = resource.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = t('preview.openOriginal');
    const iconWrap = el('span', 'source-icon' + (resource.kind === 'mattermost' ? ' mm' : ''));
    iconWrap.append(resource.kind === 'jira' ? ICONS.jira() : ICONS.mm());
    link.append(
      iconWrap,
      document.createTextNode(resource.kind === 'jira' ? resource.id : resource.team),
      ICONS.external(),
    );
    mainMeta.append(link);
    if (data?.kind === 'jira') {
      const statusTag = el('span', 'tag', data.status);
      statusTag.dataset.tone = statusTone(data.status);
      mainMeta.append(statusTag);
      if (data.assignee) mainMeta.append(el('span', 'assignee', data.assignee));
    }
    topRow.append(mainMeta, refreshBtn);
  }
  section.append(topRow);

  if (state.status === 'loading' && !data) {
    const skel = el('div', 'skeleton');
    skel.setAttribute('aria-label', t('preview.loading'));
    skel.append(el('div', 'skeleton-line'), el('div', 'skeleton-line short'));
    section.append(skel);
  } else if (state.status === 'error' || state.status === 'stale') {
    const statusLine = el('p', 'error-text' + (state.status === 'stale' ? ' stale' : ''));
    if (state.status === 'stale') statusLine.append(el('strong', 'old-label', t('preview.outdated')));
    statusLine.append(document.createTextNode(t(errorKey(state.error))));
    if (now < retryAt) statusLine.append(el('span', undefined, '· ' + t('preview.retryAfter', { time: formatTime(locale, retryAt) })));
    section.append(statusLine);
  }

  if (data?.kind === 'jira') {
    section.append(el('p', 'jira-summary', data.summary));
    if (data.commentUnavailable) {
      section.append(el('p', 'hint', t('preview.commentsUnavailable')));
    } else if (!compact && data.comment) {
      const comment = el('div', 'jira-comment');
      comment.append(el('span', 'jira-comment-meta', (data.comment.author || t('preview.unknownUser')) + ' · ' + formatDate(locale, data.comment.created)));
      comment.append(el('p', undefined, data.comment.excerpt));
      section.append(comment);
    }
  } else if (data?.kind === 'mattermost') {
    const parsed = safeMarkdown(data.text);
    const body = el('div', 'safe-markdown');
    body.innerHTML = parsed.html;
    section.append(body);
    if (parsed.truncated && !compact) section.append(el('p', 'hint', t('preview.contentTruncated')));
  }

  return section;
}

export function renderToolbar(
  root: HTMLElement,
  connection: Connection,
  showCardPreviews: boolean,
  locale: Locale,
  actions: { toggleCards: () => void; refreshAll: () => void; reconnect: () => void; openSettings: () => void },
): void {
  const t = (key: MessageKey) => translate(locale, key);
  const bar = el('aside', 'toolbar');
  bar.setAttribute('aria-label', t('overlay.title'));

  const statusChip = el('span', 'status-chip');
  const statusText = t(connectionKey(connection));
  const dot = el('span', 'dot');
  dot.dataset.state = connection;
  dot.dataset.testid = 'worklog-connection';
  dot.setAttribute('role', 'status');
  dot.setAttribute('aria-label', statusText);
  dot.title = statusText;
  statusChip.append(dot);
  // Keep healthy state whisper-quiet; surface status text only when connecting/degraded.
  if (connection !== 'connected') statusChip.append(el('span', 'status-label', statusText));

  const toggle = el('button', 'switch');
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(showCardPreviews));
  const track = el('span', 'switch-track');
  track.setAttribute('aria-hidden', 'true');
  track.append(el('span', 'switch-thumb'));
  toggle.append(track, document.createTextNode(t('overlay.cardToggle')));
  toggle.addEventListener('click', actions.toggleCards);

  const needsReconnect = connection === 'unavailable' || connection === 'configuration_mismatch';
  const primaryAction = el('button', 'icon-btn');
  primaryAction.type = 'button';
  if (needsReconnect) {
    primaryAction.setAttribute('aria-label', t('preview.reconnect'));
    primaryAction.title = t('preview.reconnect');
    primaryAction.append(ICONS.reconnect());
    primaryAction.addEventListener('click', actions.reconnect);
  } else {
    primaryAction.setAttribute('aria-label', t('preview.refreshAll'));
    primaryAction.title = t('preview.refreshAll');
    primaryAction.disabled = connection !== 'connected';
    primaryAction.append(ICONS.refresh());
    primaryAction.addEventListener('click', actions.refreshAll);
  }

  const settingsBtn = el('button', 'icon-btn');
  settingsBtn.type = 'button';
  settingsBtn.setAttribute('aria-label', t('extension.openSettings'));
  settingsBtn.title = t('extension.openSettings');
  settingsBtn.append(ICONS.settings());
  settingsBtn.addEventListener('click', actions.openSettings);

  bar.append(statusChip, toggle, el('span', 'divider'), primaryAction, settingsBtn);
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
  const t = (key: MessageKey) => translate(locale, key);
  const panel = el('section', 'detail-panel');
  panel.setAttribute('aria-label', t('overlay.title'));

  const head = el('div', 'panel-head' + (collapsed ? ' collapsed' : ''));
  const toggleBtn = el('button', 'panel-toggle');
  toggleBtn.type = 'button';
  toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  toggleBtn.setAttribute('aria-label', t(collapsed ? 'overlay.expand' : 'overlay.collapse'));
  toggleBtn.append(ICONS.chevron(), document.createTextNode(t('overlay.title')), el('span', 'count-pill', String(resources.length)));
  toggleBtn.addEventListener('click', actions.toggleCollapse);

  const refresh = el('button', 'icon-btn');
  refresh.type = 'button';
  refresh.setAttribute('aria-label', t('preview.refreshAll'));
  refresh.title = t('preview.refreshAll');
  refresh.disabled = connection !== 'connected';
  refresh.append(ICONS.refresh());
  refresh.addEventListener('click', actions.refreshAll);

  head.append(toggleBtn, refresh);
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
  actions: PreviewRenderActions,
  ownedAvatars: string[],
): void {
  const t = (key: MessageKey) => translate(locale, key);
  const popover = el('aside', 'popover');
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', t('overlay.title'));

  const maxW = Math.min(368, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - maxW - 12));
  const preferBelow = rect.bottom + 220 < window.innerHeight || rect.top < 220;
  popover.style.left = `${left}px`;
  if (preferBelow) popover.style.top = `${Math.min(window.innerHeight - 80, rect.bottom + 8)}px`;
  else popover.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;

  popover.append(renderPreviewCard(resource, views.get(resourceKey(resource)), connection, locale, actions, false, ownedAvatars));
  root.replaceChildren(popover);
}
