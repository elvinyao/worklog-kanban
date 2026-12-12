import { readFile, writeFile, mkdir, mkdtemp, rename, rm, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { build } from 'vite';

const JIRA_PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,31}$/;

function canonicalBase(value) {
  if (typeof value !== 'string' || !/^[\x21-\x7e]+$/.test(value) || /[\\%?#@]/.test(value)) throw new Error('Invalid site URL');
  const raw = /^(https?):\/\/([^/]+)(.*)$/i.exec(value);
  if (!raw) throw new Error('Invalid site URL');
  const authority = raw[2];
  const host = authority.split(':')[0].toLowerCase();
  if (!/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) throw new Error('Invalid hostname');
  if (/^[0-9.]+$/.test(host)) {
    if (!/^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(host) || host.split('.').some(p => Number(p) > 255)) throw new Error('Invalid address');
  } else if (!/[a-z]/.test(host.split('.').at(-1))) throw new Error('Invalid hostname');
  const url = new URL(value);
  if (url.hostname !== host || url.port === '0' || authority.endsWith(':')) throw new Error('Invalid host or port');
  const contextPath = raw[3];
  if (!/^(?:\/[A-Za-z0-9_-]+)*\/?$/.test(contextPath)) throw new Error('Invalid context path');
  return url.origin + contextPath.replace(/\/$/, '');
}

function validateConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid config object');
  const keys = ['mode', 'focalboardBaseUrl', 'kaneoBaseUrl', 'jiraBaseUrl', 'mattermostBaseUrl', 'jiraProjectKeys'];
  if (Object.keys(raw).some(k => !keys.includes(k)) || keys.some(k => !(k in raw))) throw new Error('Invalid config fields');
  if (raw.mode !== 'dummy' && raw.mode !== 'production') throw new Error('Invalid mode');
  const focalboardBaseUrl = raw.focalboardBaseUrl === null || raw.focalboardBaseUrl === '' ? null : canonicalBase(raw.focalboardBaseUrl);
  const kaneoBaseUrl = raw.kaneoBaseUrl === null || raw.kaneoBaseUrl === '' ? null : canonicalBase(raw.kaneoBaseUrl);
  if (!focalboardBaseUrl && !kaneoBaseUrl) throw new Error('At least one board URL is required');
  if (focalboardBaseUrl && kaneoBaseUrl && focalboardBaseUrl === kaneoBaseUrl) throw new Error('Board URLs must be distinct');
  if (!Array.isArray(raw.jiraProjectKeys) || raw.jiraProjectKeys.length > 30) throw new Error('Invalid jiraProjectKeys');
  const jiraProjectKeys = [];
  for (const key of raw.jiraProjectKeys) {
    if (typeof key !== 'string' || !JIRA_PROJECT_KEY.test(key)) throw new Error('Invalid Jira project key');
    if (!jiraProjectKeys.includes(key)) jiraProjectKeys.push(key);
  }
  const config = {
    mode: raw.mode,
    focalboardBaseUrl,
    kaneoBaseUrl,
    jiraBaseUrl: canonicalBase(raw.jiraBaseUrl),
    mattermostBaseUrl: canonicalBase(raw.mattermostBaseUrl),
    jiraProjectKeys,
  };
  if (config.mode === 'dummy') {
    const urls = [config.focalboardBaseUrl, config.kaneoBaseUrl, config.jiraBaseUrl, config.mattermostBaseUrl].filter(Boolean);
    if (new Set(urls.map(u => new URL(u).hostname)).size !== urls.length) throw new Error('Dummy services require distinct hostnames');
  }
  return config;
}

const args = process.argv.slice(2);
const options = new Map();
for (let index = 0; index < args.length; index++) {
  const option = args[index];
  if (!['--production', '--config', '--output'].includes(option)) throw new Error('Unknown build argument: ' + option);
  if (options.has(option)) throw new Error('Duplicate build argument: ' + option);
  if (option === '--config' || option === '--output') {
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(option + ' requires a path');
    options.set(option, value);
  } else {
    options.set(option, true);
  }
}

const production = options.has('--production');
if (!production && (options.has('--config') || options.has('--output'))) throw new Error('--config and --output require --production');
if (production && !options.has('--config')) throw new Error('Production configuration requires --config <file>');

const configPath = production ? options.get('--config') : 'config/dummy.json';
const destination = production ? path.resolve(options.get('--output') ?? 'dist/extension') : undefined;

if (production) {
  const root = await realpath('.');
  const contains = (parent, child) => {
    const relative = path.relative(parent, child);
    return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
  };
  let ancestor = destination;
  const missing = [];
  while (true) {
    try { ancestor = await realpath(ancestor); break; }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.unshift(path.basename(ancestor));
      ancestor = path.dirname(ancestor);
    }
  }
  const resolved = path.join(ancestor, ...missing);
  const relative = path.relative(root, resolved);
  if (contains(resolved, root)) throw new Error('Production output cannot replace the repository or its parents');
  if (contains(root, resolved) && (relative.split(path.sep).length < 2 || !['dist', '.tmp'].includes(relative.split(path.sep)[0]))) {
    throw new Error('Production output inside the repository must be under dist/ or .tmp/');
  }
  const existing = await lstat(destination).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (existing) {
    if (!existing.isDirectory() || existing.isSymbolicLink()) throw new Error('Production output must be a directory, not a file or symbolic link');
    try {
      for (const file of ['manifest.json', 'worker.js', 'content.js', 'options.html']) {
        await readFile(path.join(destination, file));
      }
    } catch {
      throw new Error('Existing production output is not an extension release directory');
    }
  }
}

let config;
try { config = validateConfig(JSON.parse(await readFile(configPath, 'utf8'))); }
catch { throw new Error('Invalid or missing site configuration'); }
if (production && config.mode !== 'production') throw new Error('Production configuration must use production mode');

await mkdir(production ? path.dirname(destination) : 'dist', { recursive: true });
const staging = production ? await mkdtemp(path.join(path.dirname(destination), '.' + path.basename(destination) + '-')) : undefined;

try {
  const define = { __SITE_CONFIG__: JSON.stringify(config), 'process.env.NODE_ENV': JSON.stringify('production') };
  if (!production) {
    await build({
      configFile: false,
      build: {
        outDir: path.resolve('dist/dummy'),
        emptyOutDir: true,
        sourcemap: false,
        lib: { entry: path.resolve('src/dummy/controls.ts'), formats: ['es'], fileName: () => 'controls.js' },
      },
    });
  }
  const extensionDir = production ? staging : path.resolve('dist/extension-dummy');
  for (const name of ['worker', 'content', 'options']) {
    await build({
      configFile: false,
      define,
      build: {
        outDir: extensionDir,
        emptyOutDir: name === 'worker',
        sourcemap: false,
        lib: {
          entry: path.resolve('src/extension/' + name + '.ts'),
          name: 'WorklogExtension',
          formats: [name === 'worker' ? 'es' : 'iife'],
          fileName: () => name + '.js',
        },
      },
    });
  }
  const manifest = JSON.parse(await readFile('src/extension/manifest.json', 'utf8'));
  const pattern = value => { const url = new URL(value); return url.protocol + '//' + url.hostname + '/*'; };
  const sites = [config.focalboardBaseUrl, config.kaneoBaseUrl, config.jiraBaseUrl, config.mattermostBaseUrl].filter(Boolean);
  manifest.host_permissions = [...new Set(sites.map(pattern))];
  await mkdir(extensionDir, { recursive: true });
  await writeFile(path.join(extensionDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const name of ['options.html', 'options.css']) {
    await writeFile(path.join(extensionDir, name), await readFile(path.join('src/extension', name)));
  }

  if (production) {
    const backup = destination + '.previous-' + randomUUID();
    let previous = false;
    try { await rename(destination, backup); previous = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await rename(staging, destination); } catch (error) { if (previous) await rename(backup, destination); throw error; }
    if (previous) console.log('Previous extension retained at ' + backup);
    console.log('Production extension: ' + destination);
  }
} finally {
  if (staging) await rm(staging, { recursive: true, force: true });
}
