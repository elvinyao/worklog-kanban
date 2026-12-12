import type { HostKind, SiteConfig } from '../contracts/config';
import { extractResourceFromUrl, parseResource, resourceKey, type Resource } from '../contracts/resource-links';

export const OVERLAY_ATTR = 'data-worklog-overlay';
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"]+$/;
const SKIP_TEXT_ANCESTOR = `script,style,noscript,template,[${OVERLAY_ATTR}]`;
const KANEO_OWN_KEY_SELECTOR = '[data-testid="task-key"],[data-kaneo-task-key],.task-key';

const FOCALBOARD_DETAIL_SELECTOR = '.CardDetail,.CardDialog .dialog,[data-testid="card-detail"],.octo-card-detail';
const FOCALBOARD_CARD_SELECTOR = '.KanbanCard,.kanbanCard,.octo-card,[data-testid="kanban-card"],[data-card-id]';

const KANEO_DIALOG_SELECTOR = '[data-testid="task-detail"],[data-kaneo-task-detail],[role="dialog"]';
const KANEO_PAGE_DETAIL_SELECTOR = '[data-testid="task-detail"],[data-kaneo-task-detail],main,[role="main"]';
const KANEO_CARD_SELECTOR = '[data-testid="task-card"],[data-task-id],.task-card,[data-rbd-draggable-id],[aria-roledescription="sortable"]';

export function isOwnKeyElement(element: Element | null, host: HostKind): boolean {
  if (!element || host !== 'kaneo') return false;
  return !!element.closest(KANEO_OWN_KEY_SELECTOR);
}

function buildBareKeyRegex(projectKeys: readonly string[]): RegExp | null {
  if (!projectKeys.length) return null;
  // Project keys are already validated against /^[A-Z][A-Z0-9_]{0,31}$/.
  return new RegExp(`(?<![A-Za-z0-9_/-])((?:${projectKeys.join('|')})-[1-9][0-9]*)(?![A-Za-z0-9_-])`, 'g');
}

function scanText(
  text: string,
  config: SiteConfig,
  bareKeyRegex: RegExp | null,
  allowBareKeys: boolean,
  add: (resource: Resource) => void,
): void {
  if (!text) return;
  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_PATTERN.exec(text)) !== null) {
    const cleaned = match[0].replace(TRAILING_PUNCTUATION, '');
    const resource = extractResourceFromUrl(cleaned, config);
    if (resource) add(resource);
  }
  if (allowBareKeys && bareKeyRegex) {
    bareKeyRegex.lastIndex = 0;
    while ((match = bareKeyRegex.exec(text)) !== null) {
      try { add(parseResource('jira', match[1]!, config)); } catch { /* Ignore invalid keys. */ }
    }
  }
}

export function extractResources(root: Element, config: SiteConfig, host: HostKind, limit = 50): Resource[] {
  const seen = new Set<string>();
  const resources: Resource[] = [];
  const bareKeyRegex = buildBareKeyRegex(config.jiraProjectKeys);
  const add = (resource: Resource) => {
    if (resources.length >= limit) return;
    const key = resourceKey(resource);
    if (seen.has(key)) return;
    seen.add(key);
    resources.push(resource);
  };

  for (const anchor of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (anchor.closest(`[${OVERLAY_ATTR}]`)) continue;
    const resource = extractResourceFromUrl(anchor.href, config);
    if (resource) add(resource);
  }

  // Read values from inputs/textareas without mutating host form controls.
  for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea')) {
    if (field.closest(`[${OVERLAY_ATTR}]`)) continue;
    if (field.tagName === 'INPUT') {
      const type = (field as HTMLInputElement).type.toLowerCase();
      if (type && !['text', 'url', 'search'].includes(type)) continue;
    }
    scanText(field.value, config, bareKeyRegex, !isOwnKeyElement(field, host), add);
  }

  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode()) !== null && resources.length < limit) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP_TEXT_ANCESTOR)) continue;
    scanText(node.nodeValue ?? '', config, bareKeyRegex, !isOwnKeyElement(parent, host), add);
  }

  return resources;
}

function innermost(elements: Element[]): Element[] {
  return elements.filter(el => !elements.some(other => other !== el && el.contains(other)));
}

function outermost(elements: Element[]): Element[] {
  return elements.filter(el => !elements.some(other => other !== el && other.contains(el)));
}

function isVisibleElement(el: Element): boolean {
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return false;
  if (el instanceof HTMLElement && el.style.display === 'none') return false;
  return true;
}

export function findDetailContainers(doc: Document, host: HostKind, pathname: string): Element[] {
  if (host === 'focalboard') {
    const matches = [...doc.querySelectorAll(FOCALBOARD_DETAIL_SELECTOR)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
    return innermost(matches);
  }
  const dialogs = [...doc.querySelectorAll(KANEO_DIALOG_SELECTOR)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
  if (dialogs.length) return innermost(dialogs);
  if (/\/task\/[^/]+/.test(pathname)) {
    const pages = [...doc.querySelectorAll(KANEO_PAGE_DETAIL_SELECTOR)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
    return innermost(pages);
  }
  return [];
}

export function findBoardCards(doc: Document, host: HostKind, pathname: string, detailContainers: readonly Element[]): Element[] {
  const insideDetail = (el: Element) => detailContainers.some(container => container.contains(el));
  if (host === 'focalboard') {
    const cards = [...doc.querySelectorAll(FOCALBOARD_CARD_SELECTOR)].filter(
      el => !el.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(el) && isVisibleElement(el),
    );
    return outermost(cards);
  }
  if (/\/task\/[^/]+/.test(pathname) && detailContainers.length) return [];
  const primary = [...doc.querySelectorAll(KANEO_CARD_SELECTOR)].filter(
    el => !el.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(el) && isVisibleElement(el),
  );
  if (primary.length) return outermost(primary);
  // Fallback for Tailwind-only Kaneo cards identified by task links.
  const linked = [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="/task/"]')]
    .filter(a => !a.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(a) && isVisibleElement(a))
    .map(a => a.closest('[draggable="true"],[role="button"],article,li') ?? a);
  return outermost([...new Set(linked)]);
}
