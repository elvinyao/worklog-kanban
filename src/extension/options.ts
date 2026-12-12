import {
  parseProjectKeysInput,
  parseSites,
  sitePermissions,
  siteSettings,
  validateConfig,
  type ExtensionSettingsState,
  type SiteSettings,
} from '../contracts/config';
import { browserLanguages, detectLocale, localeTags, messages, translate, type MessageKey } from '../shared/i18n';

const form = document.querySelector<HTMLFormElement>('form')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')];
const retry = document.querySelector<HTMLButtonElement>('#retry-load')!;
const output = document.querySelector<HTMLElement>('#result')!;
const openFocalboard = document.querySelector<HTMLAnchorElement>('#open-focalboard')!;
const openKaneo = document.querySelector<HTMLAnchorElement>('#open-kaneo')!;

let state: ExtensionSettingsState | undefined;
let result: MessageKey | undefined, error = false, busy = false, loadFailed = false;

const urlFields = ['focalboardBaseUrl', 'kaneoBaseUrl', 'jiraBaseUrl', 'mattermostBaseUrl'] as const;
const allFields = [...urlFields, 'jiraProjectKeys'] as const;
const input = (name: typeof allFields[number]) => document.getElementById(name) as HTMLInputElement;

function currentInputValue(name: typeof allFields[number]): string {
  if (!state) return '';
  if (name === 'jiraProjectKeys') return state.config.jiraProjectKeys.join(', ');
  return state.config[name] ?? '';
}

function render() {
  const locale = detectLocale(browserLanguages());
  const t = (key: MessageKey) => translate(locale, key);
  document.documentElement.lang = localeTags[locale];
  document.title = t('extension.title') + ' · Worklog';
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = element.dataset.i18n!;
    if (Object.hasOwn(messages, key)) element.textContent = t(key as MessageKey);
  }
  document.querySelector('#source')!.textContent = state ? t(state.custom ? 'extension.custom' : 'extension.defaults') : '';
  document.querySelector('#access')!.textContent = state ? t(state.permitted ? 'extension.ready' : 'extension.permissionNeeded') : '';
  output.textContent = result ? t(result) : '';
  output.dataset.error = String(error);
  for (const button of buttons) button.disabled = busy || (button !== retry && !state);
  retry.hidden = !loadFailed;
  for (const field of allFields) input(field).disabled = busy || !state;
  if (state?.config.focalboardBaseUrl) {
    openFocalboard.href = state.config.focalboardBaseUrl;
    openFocalboard.hidden = false;
  } else {
    openFocalboard.hidden = true;
  }
  if (state?.config.kaneoBaseUrl) {
    openKaneo.href = state.config.kaneoBaseUrl;
    openKaneo.hidden = false;
  } else {
    openKaneo.hidden = true;
  }
}

function accept(value: ExtensionSettingsState) {
  state = { ...value, config: validateConfig(value.config), defaults: validateConfig(value.defaults) };
  for (const field of allFields) input(field).value = currentInputValue(field);
}

function show(key: MessageKey, failed = false) { result = key; error = failed; render(); }

class SettingsTimeout extends Error {}

async function message(value: unknown) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      chrome.runtime.sendMessage(value),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SettingsTimeout()), 15000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

window.addEventListener('beforeunload', event => {
  if (busy || (state && allFields.some(field => input(field).value !== currentInputValue(field)))) event.preventDefault();
});

async function load() {
  if (busy) return;
  busy = true; loadFailed = false; result = undefined; render();
  try {
    const reply = await message({ op: 'settings.get' });
    if (!reply?.ok) throw new Error('Unavailable');
    accept(reply.state);
    if (state?.failed) show('extension.loadFailed', true);
  } catch {
    state = undefined; loadFailed = true; show('extension.readFailed', true);
  } finally {
    busy = false; render();
  }
}

async function save(reset: boolean) {
  if (busy || !state) return;
  let sites: SiteSettings;
  try {
    sites = reset
      ? siteSettings(state.defaults)
      : parseSites({
          focalboardBaseUrl: input('focalboardBaseUrl').value.trim() || null,
          kaneoBaseUrl: input('kaneoBaseUrl').value.trim() || null,
          jiraBaseUrl: input('jiraBaseUrl').value.trim(),
          mattermostBaseUrl: input('mattermostBaseUrl').value.trim(),
          jiraProjectKeys: parseProjectKeysInput(input('jiraProjectKeys').value),
        });
  } catch {
    show('extension.invalid', true);
    return;
  }
  busy = true; result = undefined; render();
  try {
    // Must be invoked directly from the click/submit gesture, before any asynchronous work.
    const permitted = await chrome.permissions.request({ origins: sitePermissions(sites) });
    if (!permitted) { show('extension.denied', true); return; }
    const reply = await message({ op: 'settings.save', sites: reset ? null : sites });
    if (!reply?.ok) {
      show(reply?.error === 'permission' ? 'extension.denied' : reply?.error === 'invalid' ? 'extension.invalid' : 'extension.failed', true);
      return;
    }
    accept(reply.state);
    show(reset ? 'extension.restored' : 'extension.saved');
  } catch (reason) {
    show(reason instanceof SettingsTimeout ? 'extension.saveTimeout' : 'extension.failed', true);
  } finally {
    busy = false; render();
  }
}

form.addEventListener('submit', event => { event.preventDefault(); void save(false); });
document.querySelector('#restore')!.addEventListener('click', () => { void save(true); });
retry.addEventListener('click', () => { void load(); });
window.addEventListener('languagechange', render);
render();
void load();
