import type { HostKind, SiteConfig } from '../contracts/config';
import { extractResourceFromUrl, parseResource, resourceKey, type Resource } from '../contracts/resource-links';

export const OVERLAY_ATTR = 'data-worklog-overlay';
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"]+$/;
const SKIP_TEXT_ANCESTOR = `script,style,noscript,template,[${OVERLAY_ATTR}]`;

// Verified against real Kaneo v2.52.0 (board card key, sheet header key, full-page breadcrumb key) + legacy test hooks.
const KANEO_OWN_KEY_SELECTOR = [
  'span.font-mono.text-board-id',
  '[data-slot="sheet-popup"] button[data-slot="tooltip-trigger"].font-mono',
  '[data-task-view="true"] header button[data-slot="menu-trigger"]',
  '[data-testid="task-key"]',
  '[data-kaneo-task-key]',
  '.task-key',
].join(',');

// Verified against real Focalboard v7.11.4: a single cardDialog .dialog wraps TWO sibling .CardDetail sections.
const FOCALBOARD_DIALOG_SELECTOR = '.cardDialog [role="dialog"].dialog,.CardDialog .dialog,.cardDialog .dialog';
const FOCALBOARD_DETAIL_FALLBACK = '.CardDetail,[data-testid="card-detail"],.octo-card-detail';
const FOCALBOARD_CARD_SELECTOR = '.KanbanCard,.kanbanCard,.octo-card,[data-testid="kanban-card"],[data-card-id]';

// Verified against real Kaneo v2.52.0: slide-over sheet ([data-slot="sheet-popup"]) & full-page ([data-task-view="true"]).
const KANEO_SHEET_SELECTOR = '[role="dialog"][data-slot="sheet-popup"],[data-testid="task-detail"],[data-kaneo-task-detail]';
const KANEO_DIALOG_FALLBACK = '[role="dialog"]';
const KANEO_PAGE_DETAIL_SELECTOR = '[data-task-view="true"],[data-testid="task-detail"],[data-kaneo-task-detail],main[data-slot="sidebar-inset"],main,[role="main"]';
const KANEO_CARD_SELECTOR = '[data-kaneo-sortable="true"][data-task-id],[data-task-id],[data-testid="task-card"],.task-card,[data-rbd-draggable-id],[aria-roledescription="sortable"]';

export interface MountTarget {
  scanRoot: Element;
  mountTarget: Element;
}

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

function focalboardMount(scanRoot: Element): Element {
  const blocks = scanRoot.querySelector('.CardDetail.content-blocks');
  if (blocks) return blocks;
  const details = scanRoot.querySelectorAll('.CardDetail');
  return details.length ? details[details.length - 1]! : scanRoot;
}

function kaneoDetailMount(scanRoot: Element): Element {
  // Mount inside the scrollable content column below Description/Subtasks/Activity (avoids breaking flex-row sheet layout).
  const description = scanRoot.querySelector('[data-task-action="description"]');
  if (description?.parentElement && scanRoot.contains(description.parentElement)) return description.parentElement;
  return scanRoot;
}

export function findDetailTargets(doc: Document, host: HostKind, pathname: string): MountTarget[] {
  if (host === 'focalboard') {
    const dialogs = [...doc.querySelectorAll(FOCALBOARD_DIALOG_SELECTOR)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
    if (dialogs.length) {
      return outermost(dialogs).map(scanRoot => ({ scanRoot, mountTarget: focalboardMount(scanRoot) }));
    }
    const fallback = [...doc.querySelectorAll(FOCALBOARD_DETAIL_FALLBACK)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
    return innermost(fallback).map(scanRoot => ({ scanRoot, mountTarget: scanRoot }));
  }

  const candidates = [
    ...doc.querySelectorAll(`${KANEO_SHEET_SELECTOR},${KANEO_DIALOG_FALLBACK},[data-task-view="true"]`),
  ].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el));
  if (!candidates.some(el => el.matches('[data-task-view="true"]')) && /\/task\/[^/]+/.test(pathname)) {
    candidates.push(
      ...[...doc.querySelectorAll(KANEO_PAGE_DETAIL_SELECTOR)].filter(el => !el.closest(`[${OVERLAY_ATTR}]`) && isVisibleElement(el)),
    );
  }
  return innermost([...new Set(candidates)]).map(scanRoot => ({ scanRoot, mountTarget: kaneoDetailMount(scanRoot) }));
}

export function findBoardCards(doc: Document, host: HostKind, pathname: string, detailTargets: readonly MountTarget[]): MountTarget[] {
  const insideDetail = (el: Element) => detailTargets.some(target => target.scanRoot.contains(el));
  if (host === 'focalboard') {
    const cards = [...doc.querySelectorAll(FOCALBOARD_CARD_SELECTOR)].filter(
      el => !el.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(el) && isVisibleElement(el),
    );
    return outermost(cards).map(scanRoot => ({ scanRoot, mountTarget: scanRoot }));
  }
  if (/\/task\/[^/]+/.test(pathname) && detailTargets.length) return [];
  const primary = [...doc.querySelectorAll(KANEO_CARD_SELECTOR)].filter(
    el => !el.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(el) && isVisibleElement(el),
  );
  if (primary.length) {
    return outermost(primary).map(scanRoot => ({
      scanRoot,
      mountTarget: scanRoot.querySelector('[data-slot="context-menu-trigger"]') ?? scanRoot,
    }));
  }
  const linked = [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="/task/"]')]
    .filter(a => !a.closest(`[${OVERLAY_ATTR}]`) && !insideDetail(a) && isVisibleElement(a))
    .map(a => a.closest('[draggable="true"],[role="button"],article,li') ?? a);
  return outermost([...new Set(linked)]).map(scanRoot => ({
    scanRoot,
    mountTarget: scanRoot.querySelector('[data-slot="context-menu-trigger"]') ?? scanRoot,
  }));
}
