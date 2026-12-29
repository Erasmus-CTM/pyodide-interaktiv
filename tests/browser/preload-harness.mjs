// The canonical copy of this file is Erasmus-CTM/pyodide-interaktiv tests/browser/preload-harness.mjs.
// py-exercise and math-exercise carry byte-identical copies; each repository's
// tests/preload-harness-copy.test.* checks the SHA-256 of its copy. Change the file in
// pyodide-interaktiv first, copy it to the other two, and update the hash in all three tests.
// A harness for the browser tests of the page-wide package preload: real Quarto
// pages, real Chromium, real Pyodide. Every request is recorded, with its size.
//
//   Quarto 1.8 on the PATH (QUARTO_BIN), Playwright, network for the first run:
//     Pyodide:      PYODIDE_DIST=<folder with pyodide.mjs, the lock file and the wheels>,
//                   or each file is fetched from jsDelivr once and kept in the cache folder
//     npm assets:   Monaco, MathJax and Font Awesome come from `npm pack` (kept in the cache folder)
//   CTM_TEST_CACHE=<cache folder> (default .browser-cache/ in the repository, git-ignored)
//
// The page comes from a local server with COOP and COEP headers. cdn.jsdelivr.net is a second local
// server (HTTPS with a certificate made for the run, the browser told to find the host there) that
// answers as jsDelivr does for Pyodide and the npm assets: CORS, CORP, immutable caching, byte ranges.
// So a run is the same with and without a network, the browser's cache works as it does on the real
// CDN, and the bytes are the files' own sizes. Every other host is refused and listed (a page that
// works offline asks for none, and a local assets build not even for jsDelivr).
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as playwright from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// The ctm-libs under test: CTM_LIBS_EXTENSION (a folder; CI sets it for a review build of ctm-libs), else the
// copy in the checkout's _extensions.
export const LIBS = process.env.CTM_LIBS_EXTENSION || path.join(ROOT, '_extensions', 'ctm-libs');
export const VERSION = fs.readFileSync(path.join(LIBS, 'runtime/pyodide-runtime.js'), 'utf8').match(/var indexURL = 'https:\/\/cdn\.jsdelivr\.net\/pyodide\/v([\d.]+)\/full\/';/)[1];
const CACHE = process.env.CTM_TEST_CACHE || path.join(ROOT, '.browser-cache');
export const QUARTO = process.env.QUARTO_BIN || 'quarto';

// --- The files the CDN would send --------------------------------------------
export async function pyodideFile(name) {
  if (!/^[\w.+-]+$/.test(name)) return null;
  if (process.env.PYODIDE_DIST) {
    const file = path.join(process.env.PYODIDE_DIST, name);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }
  const target = path.join(CACHE, 'pyodide', VERSION, name);
  if (!fs.existsSync(target)) {
    const response = await fetch(`https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/${name}`);
    if (!response.ok) return null;
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target + '.part', Buffer.from(await response.arrayBuffer()));
    fs.renameSync(target + '.part', target);
  }
  return fs.readFileSync(target);
}
// A file of an npm package at a version, as jsDelivr serves it.
export function npmFile(pkg, version, relative) {
  const folder = path.join(CACHE, 'npm', pkg.replace('/', '__') + '@' + version);
  if (!fs.existsSync(path.join(folder, 'package'))) {
    fs.mkdirSync(folder, {recursive: true});
    const pack = spawnSync('npm', ['pack', `${pkg}@${version}`, '--silent'], {cwd: folder, encoding: 'utf8'});
    if (pack.status !== 0) throw new Error('npm pack ' + pkg + ': ' + pack.stderr);
    const tgz = path.join(folder, pack.stdout.trim().split('\n').pop());
    const untar = spawnSync('tar', ['-xzf', tgz, '-C', folder], {encoding: 'utf8'});
    if (untar.status !== 0) throw new Error('tar ' + tgz + ': ' + untar.stderr);
  }
  const file = path.join(folder, 'package', relative);
  return file.startsWith(path.join(folder, 'package') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
}
export const NPM_ASSETS = [['monaco-editor', '0.46.0'], ['mathjax', '3.2.2'], ['@fortawesome/fontawesome-free', '6.5.1']];

// --- The lock: what a package needs ------------------------------------------
export async function lockPackages() { return JSON.parse((await pyodideFile('pyodide-lock.json')).toString('utf8')).packages; }
const canonical = name => name.toLowerCase().replace(/[-_.]+/g, '-');
// {name: file} of the packages and everything they depend on.
export function closure(packages, names) {
  const byName = Object.fromEntries(Object.values(packages).map(entry => [canonical(entry.name), entry]));
  const seen = new Map();
  const visit = name => {
    const key = canonical(name);
    if (seen.has(key)) return;
    if (!byName[key]) throw new Error('not in the lock: ' + name);
    seen.set(key, byName[key].file_name);
    byName[key].depends.forEach(visit);
  };
  names.forEach(visit);
  return Object.fromEntries([...seen].map(([name, file]) => [name, file]));
}

// --- A project, rendered by Quarto ---------------------------------------------
const THEME = '/*-- scss:defaults --*/\n$web-font-path: false;\n';
// files: {'page.qmd': text, ...}
// components: {name: folder} of the extensions the pages use (ctm-libs is always there), filters: their names in the order
// of the project's filters; local: a local assets project; yaml: more project YAML.
export function renderProject(files, {components, filters = Object.keys(components), local = false, yaml = '', pages} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpy-preload-'));
  const sources = {...components, 'ctm-libs': LIBS};
  for (const [name, source] of Object.entries(sources)) fs.cpSync(source, path.join(dir, '_extensions', name), {recursive: true});
  const names = pages || Object.keys(files).filter(name => name.endsWith('.qmd'));
  fs.writeFileSync(path.join(dir, '_quarto.yml'), 'project:\n  type: default\n  render: [' + names.join(', ') + ']\n' + (local ? '  resources: ["_ctm-assets/**"]\n' : '')
    + 'filters: [' + (local ? 'collector.lua, ' : '') + filters.join(', ') + ']\n'
    + 'format:\n  html:\n    theme: [default, ' + (local ? 'offline-system.scss' : 'system.scss') + ']\nai-feedback:\n  enabled: false\n'
    + (local ? 'ctm-assessment:\n  assets: local\n' : '') + yaml);
  // A local build needs CTM Assessment's collector of the authors' imports (it checks them against the subset); a stand-in that takes them.
  if (local) fs.writeFileSync(path.join(dir, 'collector.lua'), 'return {{Meta=function(meta)\n_G.__ctmAuthorImports={add=function(item) end}\nreturn meta end}}\n');
  fs.writeFileSync(path.join(dir, local ? 'offline-system.scss' : 'system.scss'), THEME);
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, name)), {recursive: true}); fs.writeFileSync(path.join(dir, name), text); }
  return dir;
}
export function renderQuarto(dir) {
  const r = spawnSync(QUARTO, ['render'], {cwd: dir, encoding: 'utf8', timeout: 300000, env: {...process.env, CTM_COMPONENT_DEV: '1'}});
  if (r.status !== 0) throw new Error('quarto render failed\n' + (r.stdout || '') + (r.stderr || ''));
  return (r.stderr || '').replace(/\x1b\[[0-9;]*m/g, '');
}
export const fence = String.fromCharCode(96).repeat(3);
export const cell = (code, options = '') => '\n' + fence + '{pyodide-python}\n' + options + code + '\n' + fence + '\n';

// A local assets bundle (ctm-assessment: assets: local) in `dir`: the manifest, the npm assets,
// Pyodide's core files and the subset: a lock with only `names` and their dependencies, and their files.
export async function localBundle(dir, names) {
  const table = JSON.parse(fs.readFileSync(path.join(LIBS, 'assets.json'), 'utf8')).assets;
  const versions = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.version]));
  versions.pyodide = VERSION;
  const base = path.join(dir, '_ctm-assets');
  fs.mkdirSync(base, {recursive: true});
  fs.writeFileSync(path.join(base, 'manifest.json'), JSON.stringify({v: 1, versions, files: {}}));
  for (const [pkg, version] of NPM_ASSETS) {
    npmFile(pkg, version, 'package.json');   // fetches and unpacks the pack once
    const folder = path.join(base, 'npm', pkg + '@' + version);
    fs.mkdirSync(folder, {recursive: true});
    fs.cpSync(path.join(CACHE, 'npm', pkg.replace('/', '__') + '@' + version, 'package'), folder, {recursive: true});
  }
  const lock = JSON.parse((await pyodideFile('pyodide-lock.json')).toString('utf8'));
  const keep = closure(lock.packages, names);
  const subset = {...lock, packages: Object.fromEntries(Object.entries(lock.packages).filter(([, entry]) => canonical(entry.name) in keep))};
  const out = path.join(base, 'pyodide', VERSION);
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'pyodide-lock.json'), JSON.stringify(subset));
  for (const name of ['pyodide.mjs', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'package.json', ...Object.values(keep)]) {
    const body = await pyodideFile(name);
    if (!body) throw new Error('missing Pyodide file ' + name);
    fs.writeFileSync(path.join(out, name), body);
  }
  return {subset: Object.keys(keep), files: Object.values(keep)};
}

// --- The page server and the browser -------------------------------------------
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.zip': 'application/zip', '.whl': 'application/zip', '.map': 'application/json'};
export function serve(root) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
      const body = fs.readFileSync(file);
      const headers = {'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'accept-ranges': 'bytes'};
      // The local Pyodide and npm files never change: cached as a CDN would have them.
      if (file.includes(path.sep + '_ctm-assets' + path.sep)) headers['cache-control'] = 'public, max-age=31536000, immutable';
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        res.writeHead(206, {...headers, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1});
        res.end(body.subarray(start, end + 1));
        return;
      }
      res.writeHead(200, {...headers, 'content-length': body.length});
      res.end(body);
    });
    server.listen(0, '127.0.0.1', () => resolve({server, base: `http://127.0.0.1:${server.address().port}`}));
  });
}

// jsDelivr as far as the pages use it: /pyodide/v<version>/full/<file> and /npm/<package>@<version>/<file>
// CTM_CDN_RATE (bytes per second, shared by all responses) and CTM_CDN_LATENCY (ms) slow it down, for measuring.
export async function serveCdn() {
  const rate = Number(process.env.CTM_CDN_RATE) || 0, latency = Number(process.env.CTM_CDN_LATENCY) || 0;
  const active = new Set();
  if (rate) setInterval(() => {
    if (!active.size) return;
    const share = Math.max(1, Math.floor(rate / 20 / active.size));
    for (const job of [...active]) job.pump(share);
  }, 50).unref();
  // Sends `slice` as the response, at the rate.
  const send = (res, status, headers, slice) => setTimeout(() => {
    res.writeHead(status, headers);
    if (!rate) { res.end(slice); return; }
    let sent = 0;
    const job = {pump(budget) {
      if (res.destroyed) { active.delete(job); return; }
      const n = Math.min(budget, slice.length - sent);
      if (n > 0) res.write(slice.subarray(sent, sent + n));
      sent += n;
      if (sent >= slice.length) { active.delete(job); res.end(); }
    }};
    active.add(job);
  }, latency);
  const folder = path.join(CACHE, 'cert');
  const key = path.join(folder, 'cdn.key'), crt = path.join(folder, 'cdn.crt');
  if (!fs.existsSync(crt)) {
    fs.mkdirSync(folder, {recursive: true});
    const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '30', '-subj', '/CN=cdn.jsdelivr.net',
      '-addext', 'subjectAltName=DNS:cdn.jsdelivr.net'], {encoding: 'utf8'});
    if (made.status !== 0) throw new Error('openssl: ' + made.stderr);
  }
  return new Promise(resolve => {
    const server = https.createServer({key: fs.readFileSync(key), cert: fs.readFileSync(crt)}, async (req, res) => {
      const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*'};
      const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let body = null, m;
      if ((m = pathname.match(/^\/pyodide\/v([\d.]+)\/full\/([\w.+-]+)$/)) && m[1] === VERSION) body = await pyodideFile(m[2]);
      else if ((m = pathname.match(/^\/npm\/((?:@[^/@]+\/)?[^/@]+)@([^/]+)\/(.+)$/)) && NPM_ASSETS.some(([pkg, version]) => pkg === m[1] && version === m[2])) body = npmFile(m[1], m[2], m[3]);
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      if (!body) { res.writeHead(404, cors); res.end(); return; }
      const headers = {...cors, 'content-type': TYPES[path.extname(pathname)] || 'application/octet-stream', 'cross-origin-resource-policy': 'cross-origin',
        'cache-control': 'public, max-age=31536000, immutable', 'etag': `"${body.length}"`, 'accept-ranges': 'bytes'};
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        send(res, 206, {...headers, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1}, req.method === 'HEAD' ? Buffer.alloc(0) : body.subarray(start, end + 1));
        return;
      }
      send(res, 200, {...headers, 'content-length': body.length}, req.method === 'HEAD' ? Buffer.alloc(0) : body);
    });
    server.listen(0, '127.0.0.1', () => resolve({server, port: server.address().port}));
  });
}

// cdn: what serveCdn returned; without it cdn.jsdelivr.net is not reachable (a local assets build).
export async function launch(cdn = null) {
  return playwright.chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}),
    // CTM_TEST_NO_PROXY=1 (a machine whose environment sends everything through a proxy, which Chromium
    // would also ask for cdn.jsdelivr.net, the stand-in's host): a proxy that goes nowhere, bypassed for
    // everything the tests serve.
    ...(process.env.CTM_TEST_NO_PROXY ? {proxy: {server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost,cdn.jsdelivr.net'}} : {}),
    args: cdn ? [`--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1:${cdn.port}`] : []});
}

// One page load: the page, and the log of what it asked for.
// log.requests: {t (ms since the load began), url, name (last path part), bytes, range}
// log.external: URLs of other hosts (refused unless they are the CDN's files above), log.errors: page errors.
export async function open(browser, base, relative, {local = false} = {}) {
  const context = await browser.newContext({viewport: {width: 1280, height: 900}, serviceWorkers: 'block', ignoreHTTPSErrors: true});
  const log = {requests: [], external: [], errors: [], console: []};
  let began = Date.now();
  // Whatever is not this machine's own (and not the CDN stand-in) is refused and listed.
  await context.route(url => { const host = new URL(url).hostname; return host !== '127.0.0.1' && !(host === 'cdn.jsdelivr.net' && !local); },
    route => { log.external.push(route.request().url()); return route.abort(); });
  await context.addInitScript(() => { globalThis.__restarts = 0; addEventListener('qpyodide-runtime-restart', () => { globalThis.__restarts++; }); });
  const page = await context.newPage();
  page.on('pageerror', error => log.errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) log.console.push(message.type() + ': ' + message.text()); });
  const pending = new Map();
  page.on('request', request => pending.set(request, Date.now()));
  page.on('requestfinished', async request => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    let bytes = 0;
    try { bytes = (await request.sizes()).responseBodySize; } catch { /* the page was closed */ }
    log.requests.push({t: pending.get(request) - began, url, name: decodeURIComponent(new URL(url).pathname.split('/').pop()), bytes, range: request.headers().range || null});
  });
  began = Date.now();
  await page.goto(base + '/' + relative, {waitUntil: 'load'});
  return {context, page, log, elapsed: () => Date.now() - began, restart: () => { began = Date.now(); }};
}

// --- Reading a load ------------------------------------------------------------
// The wheels (and other package files) of the lock that a load fetched: {package: bytes}.
export function fetchedPackages(log, packages) {
  const byFile = Object.fromEntries(Object.values(packages).map(entry => [entry.file_name, canonical(entry.name)]));
  const bytes = {};
  for (const request of log.requests) if (byFile[request.name]) bytes[byFile[request.name]] = (bytes[byFile[request.name]] || 0) + request.bytes;
  return bytes;
}
export const sum = list => list.reduce((a, b) => a + b, 0);
export const totalBytes = log => sum(log.requests.map(request => request.bytes));

// The page is ready for its first Run (stage 2 of the worker is over).
export async function whenReady(handle, timeout = 180000) {
  await handle.page.waitForFunction(() => globalThis.qpyodideCellsReady === true, null, {timeout, polling: 100});
  return handle.elapsed();
}
// Click Run on cell n and wait for the run to end: the page is not busy (output streams in before the
// end of a run) and the output, a text or a figure, no longer changes.
export async function run(handle, n = 1, timeout = 180000) {
  const page = handle.page;
  const snapshot = () => page.evaluate(n => {
    const button = document.querySelector('#qpyodide-button-run-' + n);
    const area = document.querySelector('#qpyodide-output-code-area-' + n);
    return {
      busy: !button || button.disabled || button.dataset.queued === '1' || globalThis.__runs.started !== globalThis.__runs.done,
      started: globalThis.__runs.started,
      text: (area?.innerText ?? '').trim(),
      images: document.querySelectorAll('#qpyodide-output-graph-area-' + n + ' img').length,
      canvases: document.querySelectorAll('#qpyodide-output-graph-area-' + n + ' canvas').length
    };
  }, n);
  // Count the commands the cells send to the worker, to know when one is under way.
  await page.evaluate(() => {
    if (globalThis.__runs) return;
    globalThis.__runs = {started: 0, done: 0};
    const original = mainPyodide.runCell;
    mainPyodide.runCell = (...args) => {
      globalThis.__runs.started++;
      return original.apply(mainPyodide, args).finally(() => { globalThis.__runs.done++; });
    };
  });
  const before = await snapshot();
  await page.evaluate(n => document.querySelector('#qpyodide-button-run-' + n).click(), n);
  const began = Date.now();
  let last = null;
  for (;;) {
    await page.waitForTimeout(150);
    const now = await snapshot();
    const changed = now.text !== before.text || now.images + now.canvases > before.images + before.canvases;
    if (!now.busy && now.started > before.started && changed && last && JSON.stringify(last) === JSON.stringify(now)) { const {busy, started, ...out} = now; return out; }
    last = now;
    if (Date.now() - began > timeout) throw new Error('the run did not end: ' + JSON.stringify(now));
  }
}
