// pyodide: options (step-3 design §18.2). On HTML pages they combine key by
// key across the project and the page (F-79) through ctm-libs' settings
// reader, credential-like keys stop the render (A1), the on/off options keep
// the meaning of true, false, 1 and 0, and a value that broke the page's
// script before now warns and uses the default. PDF, docx and the other
// formats read Quarto's merged map as before; Markdown outputs show the cells
// as Python source, with one warning. Needs Quarto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const quarto = process.env.QUARTO_BIN || 'quarto';
const skip = spawnSync(quarto, ['--version']).error ? 'Quarto required' : false;
const repo = path.join(__dirname, '..');
const CELL = '\n```{pyodide-python}\nprint(6 * 7)\n```\n';

// A project as `quarto add Erasmus-CTM/pyodide-interaktiv` leaves it.
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyodide-settings-'));
  for (const name of ['pyodide-interaktiv', 'ctm-libs', 'ai-feedback']) fs.cpSync(path.join(repo, '_extensions', name), path.join(dir, '_extensions/Erasmus-CTM', name), { recursive: true });
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
  return dir;
}
function render(dir, args = []) {
  const r = spawnSync(quarto, ['render', ...args], { cwd: dir, encoding: 'utf8', timeout: 240000 });
  return { ...r, stderr: (r.stderr || '').replace(/\x1b\[[0-9;]*m/g, '') };
}
const yml = (pages, extra = '') => 'project:\n  type: default\n  render: [' + pages.join(', ') + ']\nfilters: [Erasmus-CTM/pyodide-interaktiv]\n' + extra;

test('exam output and shared stop-after reach the IDE without changing preload policy', {skip}, () => withProject({
  '_quarto.yml': yml(['page.qmd'], 'ctm-assessment:\n  stop-after: 0.1\npyodide:\n  output-mode: exam\n  preload-packages: false\n'),
  'page.qmd': '---\ntitle: Exam\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status,0,r.stderr);
  const s = settings(dir,'page.qmd');
  assert.equal(s.qpyodideExamOutput,true);
  assert.equal(s.qpyodideStopAfter,0.1);
  assert.equal(s.qpyodidePreloadPackages,false);
}));
// The page's settings script, evaluated: the globals it defines.
function settings(dir, page) {
  const html = fs.readFileSync(path.join(dir, page.replace(/\.qmd$/, '.html')), 'utf8');
  const script = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(text => text.includes('globalThis.qpyodideCellDetails ='));
  assert.ok(script, 'settings script on ' + page);
  const context = {}; context.globalThis = context;
  vm.runInNewContext(script, context);   // throws if the script is broken
  return context;
}
function withProject(files, run) {
  const dir = project(files);
  try { return run(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('F-79: a page\'s pyodide: map no longer drops the project\'s keys', { skip }, () => withProject({
  '_quarto.yml': yml(['page.qmd'], 'pyodide:\n  feedback: false\n  packages: [sympy, networkx]\n  home-dir: /home/learner\n'),
  'page.qmd': '---\ntitle: t\npyodide:\n  lang: de\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const s = settings(dir, 'page.qmd');
  assert.equal(s.qpyodideFeedbackOptions.enabled, false);
  assert.deepEqual([...s.qpyodideInstallPythonPackagesList], ['sympy', 'networkx']);
  assert.equal(s.qpyodideCustomizedPyodideOptions.env.HOME, '/home/learner');
  assert.equal(s.qpyodideLang, 'de');
  assert.equal(s.qpyodidePreloadPackages, 'auto', 'the default is auto: the packages the page imports');
}));

test('1 and 0 keep their meaning, as YAML numbers and as strings; empty values are unset', { skip }, () => withProject({
  '_quarto.yml': yml(['page.qmd']),
  'page.qmd': '---\ntitle: t\npyodide:\n  show-startup-message: 0\n  feedback: 1\n  feedback-hints: "0"\n  local-storage: 1\n  feedback-storage: ""\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const s = settings(dir, 'page.qmd');
  assert.equal(s.qpyodideShowStartupMessage, false);
  assert.deepEqual({ ...s.qpyodideFeedbackOptions }, { enabled: true, storage: 'session', hints: false, uiLanguage: 'en' });
  assert.equal(s.qpyodideLocalStorageOptions.enabled, true);
  assert.doesNotMatch(r.stderr, /must be true or false/);
}));

test('a value that broke the page\'s script warns once and uses the default; the script stays valid', { skip }, () => withProject({
  '_quarto.yml': yml(['page.qmd']),
  'page.qmd': '---\ntitle: t\npyodide:\n  feedback: yes please\n  show-startup-message: maybe\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const s = settings(dir, 'page.qmd');
  assert.equal(s.qpyodideFeedbackOptions.enabled, true);
  assert.equal(s.qpyodideShowStartupMessage, true);
  assert.equal(r.stderr.match(/pyodide: feedback must be true or false \(or 1 or 0\) \(found yes please in page\.qmd\); using true/g).length, 1, r.stderr);
  assert.match(r.stderr, /pyodide: show-startup-message must be true or false/);
}));

test('a credential-like key under pyodide: stops the render (A1)', { skip }, () => withProject({
  '_quarto.yml': yml(['page.qmd'], 'pyodide:\n  api-key: sk-123\n'),
  'page.qmd': '---\ntitle: t\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /pyodide: api-key in _quarto\.yml looks like a credential/);
}));

test('home-dir is escaped for its JavaScript string (M8)', { skip }, () => withProject({
  '_quarto.yml': yml(['page.qmd']),
  'page.qmd': '---\ntitle: t\npyodide:\n  home-dir: \'/home/a"b\\\\c\'\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(settings(dir, 'page.qmd').qpyodideCustomizedPyodideOptions.env.HOME, '/home/a"b\\\\c');
}));

test('a page without Pyodide cells or activities gets nothing of pyodide-interaktiv (E14)', { skip }, () => withProject({
  '_quarto.yml': yml(['plain.qmd'], 'pyodide:\n  feedback: true\n'),
  'plain.qmd': '---\ntitle: t\n---\n\nNo cells here.\n',
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(path.join(dir, 'plain.html'), 'utf8');
  assert.doesNotMatch(html, /qpyodide|feedback-core\.js|coi-serviceworker/);
}));

test('LaTeX/PDF: pdf-fallback (python) and pdf-autoexec from _quarto.yml reach the render, as before', { skip }, () => withProject({
  '_quarto.yml': yml(['fallback.qmd', 'run.qmd'], 'pyodide:\n  pdf-fallback: python\n'),
  'fallback.qmd': '---\ntitle: t\n---\n' + CELL,
  'run.qmd': '---\ntitle: t\npyodide:\n  pdf-autoexec: 1\n---\n' + CELL,
}, dir => {
  const r = render(dir, ['--to', 'latex']);
  assert.equal(r.status, 0, r.stderr);
  const fallback = fs.readFileSync(path.join(dir, 'fallback.tex'), 'utf8');
  assert.match(fallback, /\\begin\{Highlighting\}[\s\S]*\\BuiltInTok\{print\}|\\begin\{Highlighting\}[\s\S]*print/);
  assert.doesNotMatch(fallback, /pyodide-python/);
  const run = fs.readFileSync(path.join(dir, 'run.tex'), 'utf8');
  assert.match(run, /\b42\b/, 'the cell ran at render time');
}));

test('Markdown output (gfm): the non-HTML path, cells as highlighted Python source, one build warning (AC, 20 Oct)', { skip }, () => withProject({
  '_quarto.yml': yml(['cells.qmd', 'marker.qmd', 'none.qmd']),
  'cells.qmd': '---\ntitle: t\n---\n' + CELL + '\n```{pyodide-python}\n#| context: setup\nSETUP_VALUE = 5\n```\n'
    + '\n```{pyodide-python}\n#| include: false\nHIDDEN = 1\n```\n\n```{pyodide-python}\n#| pdf-fallback: false\nprint("ALWAYS")\n```\n',
  'marker.qmd': '---\ntitle: t\nexecute:\n  enabled: false\n---\n\n```{python}\n# pyodide: true\nprint("MARKED")\n```\n',
  'none.qmd': '---\ntitle: t\n---\n\nNo cells.\n',
}, dir => {
  const r = render(dir, ['--to', 'gfm']);
  assert.equal(r.status, 0, r.stderr);
  const warning = /pyodide-interaktiv: Markdown output shows this page's Pyodide cells as Python source; they run only in HTML output\./g;
  assert.equal((r.stderr.match(warning) || []).length, 2, 'one warning for each page with cells, none for the page without: ' + r.stderr);
  const cells = fs.readFileSync(path.join(dir, 'cells.md'), 'utf8');
  for (const code of ['print(6 * 7)', 'SETUP_VALUE = 5', 'print("ALWAYS")']) assert.match(cells, new RegExp('``` ?python\\n' + code.replace(/[()*]/g, '\\$&') + '\\n```'), code);
  assert.doesNotMatch(cells, /HIDDEN/, 'include: false shows nothing, as with pdf-fallback');
  assert.doesNotMatch(cells, /<script|<noscript|qpyodide|pyodide-python|#\|/, 'no dead markup, no options left');
  const marker = fs.readFileSync(path.join(dir, 'marker.md'), 'utf8');
  assert.match(marker, /``` ?python\nprint\("MARKED"\)\n```/);
  assert.doesNotMatch(marker, /# pyodide:|<script|qpyodide/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'none.md'), 'utf8'), /<script|qpyodide/);
}));

test('languages: pyodide: lang, ctm-assessment: lang, then lang; no and nn give Bokmål; noscript from the catalogue', { skip }, () => withProject({
  '_quarto.yml': yml(['own.qmd', 'shared.qmd', 'no.qmd', 'nn.qmd', 'other.qmd']),
  'own.qmd': '---\ntitle: t\nlang: de\nctm-assessment:\n  lang: en\npyodide:\n  lang: sv\n---\n' + CELL,
  'shared.qmd': '---\ntitle: t\nlang: en\nctm-assessment:\n  lang: de\n---\n' + CELL,
  'no.qmd': '---\ntitle: t\nlang: no\n---\n' + CELL,
  'nn.qmd': '---\ntitle: t\nlang: nn\n---\n' + CELL,
  'other.qmd': '---\ntitle: t\nlang: fr\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const langs = Object.fromEntries(['own', 'shared', 'no', 'nn', 'other'].map(page => [page, settings(dir, page + '.qmd').qpyodideLang]));
  assert.deepEqual(langs, { own: 'sv', shared: 'de', no: 'nb', nn: 'nb', other: 'en' });
  assert.equal(settings(dir, 'no.qmd').qpyodideFeedbackOptions.uiLanguage, 'nb');
  assert.match(fs.readFileSync(path.join(dir, 'nn.html'), 'utf8'), /<noscript>Slå på JavaScript for å kunne bruke de interaktive kodecellene på denne siden\.<\/noscript>/);
}));

test('preload-packages: false survives real shared settings; a page may opt back in', { skip }, () => withProject({
  '_quarto.yml': yml(['plain.qmd', 'plots.qmd'], 'pyodide:\n  preload-packages: false\n  packages: [networkx]\n'),
  'plain.qmd': '---\ntitle: Plain IDE\npyodide:\n  feedback: false\n---\n' + CELL,
  'plots.qmd': '---\ntitle: Plot course\npyodide:\n  preload-packages: true\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(settings(dir, 'plain.qmd').qpyodidePreloadPackages, false);
  assert.equal(settings(dir, 'plots.qmd').qpyodidePreloadPackages, true);
  assert.deepEqual([...settings(dir, 'plain.qmd').qpyodideInstallPythonPackagesList], ['networkx']);
}));

// The page's own list of Python packages (ctm.python), as written at render time.
function pageList(dir, page) {
  const html = fs.readFileSync(path.join(dir, page.replace(/\.qmd$/, '.html')), 'utf8');
  const m = html.match(/<script type="application\/json" id="ctm-python-preload">([^<]*)<\/script>/);
  return m ? JSON.parse(m[1]).packages : null;
}
const cellOf = code => '\n```{pyodide-python}\n' + code + '\n```\n';

test('preload-packages: auto is the default; true, false, 1, 0 and auto keep their meaning; anything else warns and uses auto', { skip }, () => withProject({
  '_quarto.yml': yml(['none.qmd', 'auto.qmd', 'yes.qmd', 'no.qmd', 'one.qmd', 'zero.qmd', 'text.qmd', 'bad.qmd']),
  'none.qmd': '---\ntitle: t\n---\n' + CELL,
  'auto.qmd': '---\ntitle: t\npyodide:\n  preload-packages: auto\n---\n' + CELL,
  'yes.qmd': '---\ntitle: t\npyodide:\n  preload-packages: true\n---\n' + CELL,
  'no.qmd': '---\ntitle: t\npyodide:\n  preload-packages: false\n---\n' + CELL,
  'one.qmd': '---\ntitle: t\npyodide:\n  preload-packages: 1\n---\n' + CELL,
  'zero.qmd': '---\ntitle: t\npyodide:\n  preload-packages: "0"\n---\n' + CELL,
  'text.qmd': '---\ntitle: t\npyodide:\n  preload-packages: "true"\n---\n' + CELL,
  'bad.qmd': '---\ntitle: t\npyodide:\n  preload-packages: maybe\n---\n' + CELL,
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  const got = Object.fromEntries(['none', 'auto', 'yes', 'no', 'one', 'zero', 'text', 'bad'].map(n => [n, settings(dir, n + '.qmd').qpyodidePreloadPackages]));
  assert.deepEqual(got, { none: 'auto', auto: 'auto', yes: true, no: false, one: true, zero: false, text: true, bad: 'auto' });
  // M1: the page-wide setting for the page worker: auto reads the page's list (this extension's own packages are stage 2),
  // true keeps its fixed set and false is a plain IDE, neither reads the list, whichever component asks for the worker first.
  const wide = Object.fromEntries(['none', 'auto', 'yes', 'no', 'one', 'zero'].map(n => [n, settings(dir, n + '.qmd').__ctmPagePackages]));
  assert.deepEqual(wide, { none: 'pyodide-interaktiv', auto: 'pyodide-interaktiv', yes: false, no: false, one: false, zero: false });
  assert.match(r.stderr, /preload-packages must be auto, true or false \(or 1 or 0\) \(found maybe in bad\.qmd\); using auto/);
}));

test('auto: the page\'s list holds the imports of its cells, packages: entries and nothing for stdlib or local modules; true and false add nothing of their own', { skip }, () => withProject({
  '_quarto.yml': yml(['numpy.qmd', 'plain.qmd', 'listed.qmd', 'yes.qmd', 'no.qmd']),
  'numpy.qmd': '---\ntitle: t\n---\n' + cellOf('import numpy as np\nimport json, os\nimport mymodule') + cellOf('from scipy import stats'),
  'plain.qmd': '---\ntitle: t\n---\n' + cellOf('import json\nprint(1)'),
  'listed.qmd': '---\ntitle: t\npyodide:\n  packages: [networkx]\n---\n' + CELL,
  'yes.qmd': '---\ntitle: t\npyodide:\n  preload-packages: true\n---\n' + cellOf('import numpy'),
  'no.qmd': '---\ntitle: t\npyodide:\n  preload-packages: false\n---\n' + cellOf('import numpy'),
}, dir => {
  const r = render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(pageList(dir, 'numpy.qmd'), ['numpy', 'scipy']);
  assert.equal(pageList(dir, 'plain.qmd'), null, 'no list when nothing is imported');
  assert.deepEqual(pageList(dir, 'listed.qmd'), ['networkx']);
  assert.equal(pageList(dir, 'yes.qmd'), null, 'true loads its fixed three and not the page\'s imports');
  assert.equal(pageList(dir, 'no.qmd'), null);
}));
