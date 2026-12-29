// preload-packages in real pages (Chromium, real Pyodide, rendered by Quarto): which Pyodide
// packages a page fetches, and when. The packages come from the page's own code (auto, the
// default), from the fixed set of earlier versions (true), or not at all (false).
//
//   node tests/browser/preload.mjs [name ...]      (see preload-harness.mjs for what it needs)
//
// Prints one line per check and a table of requests, bytes and time to ready.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as H from './preload-harness.mjs';

const only = process.argv.slice(2);
// CTM_EXTENSIONS: another folder of extensions (a checkout of an earlier version: what the tests say about it).
const EXTENSIONS = process.env.CTM_EXTENSIONS || path.join(H.ROOT, '_extensions');
const COMPONENTS = {'pyodide-interaktiv': path.join(EXTENSIONS, 'pyodide-interaktiv'), 'ai-feedback': path.join(EXTENSIONS, 'ai-feedback')};
const packages = await H.lockPackages();
const names = list => Object.keys(H.closure(packages, list)).sort();
const START = ['pyodide_http', 'micropip'];                       // every page's start stage in auto
const fetched = handle => Object.keys(H.fetchedPackages(handle.log, packages)).sort();
// Use static output except on pages that exercise the toolbar.
const flat = code => H.cell(code, '#| canvas: false\n');
const header = (options = '') => '---\ntitle: t\n' + (options ? 'pyodide:\n' + options : '') + '---\n';

// Cells. The indirect ones build the module's name, so that a reading of the page's code does not see it.
const CELLS = {
  none: 'print(6 * 7)',
  numpy: 'import numpy as np\nprint(int(np.arange(5).sum()))',
  scipy: 'from scipy import stats\nprint(round(float(stats.norm.cdf(0)), 2))',
  plot: 'import numpy as np\nimport matplotlib.pyplot as plt\nplt.plot(np.arange(5))\nplt.show()',
  networkx: 'import networkx as nx\nimport importlib\nplt = importlib.import_module("mat" + "plotlib.pyplot")\nnx.draw(nx.path_graph(4))\nplt.show()',
  indirect: 'import importlib\nplt = importlib.import_module("mat" + "plotlib.pyplot")\nplt.plot([1, 2, 3])\nplt.show()'
};
const PAGES = {
  'none': header() + H.cell(CELLS.none),
  'files': header('  allowed-extensions: [csv, npy, bin]\n  max-file-size: 1\n  max-total-size: 3\n') + H.cell([
    'import numpy as np',
    'data = np.genfromtxt("måling.csv", delimiter=";", skip_header=1)',
    'print(data.shape)',
    'np.savetxt("result.csv", data * 2, delimiter=";", fmt="%.1f")',
    'np.save("result.npy", data)',
    'np.savez("excluded.npz", data)',
    'np.zeros(1048577, dtype="uint8").tofile("large.bin")'
  ].join('\n'), '#| files: true\n') + H.cell('import numpy as np\nprint(np.load("copy.NPY").tolist())') +
    H.cell([
      'import os, errno',
      'os.mkdir("out")',
      'with open("out/more.bin", "wb") as f:',
      '    f.write(b"abc")',
      '    try:',
      '        f.truncate(3 * 1024 * 1024)',
      '    except OSError as e:',
      '        assert e.errno == errno.ENOSPC',
      '        print("quota enforced")',
      'os.rename("out/more.bin", "moved.bin")',
      'os.symlink("moved.bin", "link.bin")',
      'with open(".hidden.bin", "wb") as f: f.write(b"skip")'
    ].join('\n')),
  'persistent': header('  persist-files: true\n  allowed-extensions: [bin, csv]\n') +
    H.cell([
      'from pathlib import Path',
      'print(list(Path("måling.bin").read_bytes()))',
      'Path("out").mkdir(exist_ok=True)',
      'Path("out/result.csv").write_text("1,2")',
      'Path("excluded.txt").write_text("skip")',
      'Path(".hidden.bin").write_bytes(b"x")',
      'Path("alias.bin").symlink_to("måling.bin")',
      'Path("empty.bin").touch()'
    ].join('\n'), '#| files: true\n') +
    H.cell([
      'from pathlib import Path',
      'print(Path("out/result.csv").read_text())',
      'print(sorted(str(p) for p in Path().iterdir() if p.name in ["empty.bin", "måling.bin", ".hidden.bin", "excluded.txt", "alias.bin"]))',
      'Path("out/result.csv").write_text("3,4")',
      'Path("empty.bin").unlink()'
    ].join('\n')),
  'numpy': header() + H.cell(CELLS.numpy),
  'scipy': header() + H.cell(CELLS.scipy),
  'plot': header() + flat(CELLS.plot),
  'numpy-plot': header() + H.cell(CELLS.numpy) + flat(CELLS.plot),
  'plot-canvas': header() + H.cell(CELLS.plot + '\ndict = 42'),
  'indirect-canvas': header() + H.cell(CELLS.indirect),
  'networkx': header() + flat(CELLS.networkx),
  'indirect': header() + flat(CELLS.indirect),
  'indirect-de': header('  lang: de\n') + flat(CELLS.indirect),
  'indirect-nn': header('  lang: nn\n') + flat(CELLS.indirect),
  'indirect-sv': header('  lang: sv\n') + flat(CELLS.indirect),
  'true-none': header('  preload-packages: true\n') + H.cell(CELLS.none),
  'true-scipy': header('  preload-packages: true\n') + H.cell(CELLS.scipy),
  'true-indirect': header('  preload-packages: true\n') + flat(CELLS.indirect),
  'false-numpy': header('  preload-packages: false\n') + H.cell(CELLS.numpy),
  'false-none': header('  preload-packages: false\n') + H.cell(CELLS.none),
  'packages-listed': header('  packages: [networkx]\n') + H.cell(CELLS.none),
  'nothing-to-load': header() + H.cell('import json, os\nimport mymodule\nfrom js import document\nimport pyodide.ffi\nprint(os.sep)', '#| context: output\n') + H.cell('print("no import here")'),
  'comment': header() + H.cell('# import numpy\nprint("a comment names numpy")')
};

async function choose(panel, files, accept) {
  const pending = panel.page().waitForEvent('filechooser');
  await panel.locator('button').first().click();
  const chooser = await pending;
  assert.ok(chooser.isMultiple());
  if (accept) assert.equal(await chooser.element().getAttribute('accept'), accept);
  await chooser.setFiles(files);
}

const results = [];
const failures = [];
let site = null, browser = null, cdn = null, lastHandle = null;
async function check(name, fn) {
  if (only.length && !only.some(o => name.startsWith(o))) return;
  try { await fn(); console.log('ok   ' + name); } catch (error) {
    failures.push(name); console.log('FAIL ' + name + '\n' + (error.stack || error));
    // What the page said and which files it asked for last, to tell a race from a wrong list.
    if (lastHandle) console.log('  page: ' + JSON.stringify(await lastHandle.page.evaluate(() => ({restarts: globalThis.__restarts, ready: globalThis.qpyodideCellsReady, status: document.querySelector('#qpyodide-status-message-area')?.innerText || null})).catch(e => String(e))));
    if (lastHandle) console.log('  console: ' + JSON.stringify(lastHandle.log.console.slice(-12)) + '\n  requests: ' + lastHandle.log.requests.filter(r => /\.whl$/.test(r.name)).map(r => Math.round(r.t / 100) / 10 + 's ' + r.name.replace(/-.*/, '') + ':' + r.bytes + (r.range ? '@' + r.range : '')).join(' '));
  }
}
// Opens a page and waits for stage 2; remembers the numbers for the table.
async function ready(name, label = name) {
  const handle = await H.open(browser, site.base, name + '.html');
  lastHandle = handle;
  const t = await H.whenReady(handle);
  const row = {label, ready: t, requests: handle.log.requests.length, bytes: H.totalBytes(handle.log),
    pyodide: H.sum(handle.log.requests.filter(r => /\/pyodide\//.test(r.url)).map(r => r.bytes)), packages: Object.keys(H.fetchedPackages(handle.log, packages)).length,
    packageBytes: H.sum(Object.values(H.fetchedPackages(handle.log, packages)))};
  results.push(row);
  handle.row = row;
  handle.atReady = fetched(handle);
  handle.requestsAtReady = handle.log.requests.length;
  return handle;
}
// A package file is fetched in full once (by ranges or at once), however the worker went about it.
async function once(handle) {
  for (const [name, bytes] of Object.entries(H.fetchedPackages(handle.log, packages))) {
    const entry = Object.values(packages).find(p => p.name.toLowerCase().replace(/[-_.]+/g, '-') === name);
    const size = (await H.pyodideFile(entry.file_name)).length;
    assert.ok(bytes <= size, name + ' was fetched ' + bytes + ' bytes, its file has ' + size);
  }
}
const noErrors = handle => assert.deepEqual(handle.log.errors, [], 'page errors');
const newPackageRequests = (handle, from) => handle.log.requests.slice(from).filter(r => Object.values(packages).some(p => p.file_name === r.name)).map(r => r.name);

// --- The pages ---------------------------------------------------------------------
cdn = await H.serveCdn();
const dir = H.renderProject(Object.fromEntries(Object.entries(PAGES).map(([name, text]) => [name + '.qmd', text])), {components: COMPONENTS, filters: ['pyodide-interaktiv']});
H.renderQuarto(dir);
site = await H.serve(dir);
browser = await H.launch(cdn);
console.log('browser: chromium ' + browser.version() + '; Pyodide ' + H.VERSION);

await check('a page without imports (the default, auto) fetches pyodide_http and micropip and nothing else, and runs', async () => {
  const h = await ready('none');
  assert.deepEqual(h.atReady, names(START));
  assert.equal((await H.run(h)).text, '42');
  assert.deepEqual(fetched(h), names(START), 'nothing more for the run');
  noErrors(h); await once(h); await h.context.close();
});

await check('Text and binary files round-trip through the real worker without overwriting the first import', async () => {
  const h = await ready('files');
  const panel = h.page.locator('.qpyodide-files');
  assert.equal(await panel.count(), 1, 'only the first cell opted in');
  await panel.locator('summary').click();
  const upload = async (name, data) => {
    await choose(panel, {name, mimeType: 'application/octet-stream', buffer: Buffer.from(data)}, '.csv,.npy,.bin');
  };
  const row = name => panel.getByRole('checkbox', {name, exact: true});
  const download = async name => {
    await row(name).check();
    const pending = h.page.waitForEvent('download');
    await panel.getByRole('button', {name: 'Download file'}).click();
    const file = await pending;
    await row(name).uncheck();
    assert.equal(file.suggestedFilename(), name);
    return fs.readFileSync(await file.path());
  };
  const input = 't;h\r\n0;12.5\r\n1;13.0\r\n';
  await upload('måling.csv', input);
  assert.equal((await download('måling.csv')).toString(), input);
  await upload('måling.csv', 't;h\n0;1');
  assert.equal((await download('måling-2.csv')).toString(), 't;h\n0;1');
  assert.equal((await H.run(h)).text, '(2, 2)');
  assert.equal((await download('result.csv')).toString(), '0.0;25.0\n2.0;26.0\n');
  assert.equal(await row('excluded.npz').count(), 0);
  const array = await download('result.npy');
  await upload('copy.NPY', array);
  assert.deepEqual(await download('copy.NPY'), array);
  assert.equal((await H.run(h, 2)).text, '[[0.0, 12.5], [1.0, 13.0]]');
  const full = Buffer.alloc(1048576, 0xff);
  full[1] = 0;
  await upload('full.bin', full);
  assert.deepEqual(await download('full.bin'), full);
  const status = panel.locator('[role=status]');
  await upload('large-input.bin', Buffer.alloc(1048577));
  assert.match(await status.innerText(), /1 MiB/);
  await upload('excluded.txt', 'text');
  assert.match(await status.innerText(), /allowed extension/);
  await row('large.bin').check();
  await panel.getByRole('button', {name:'Download file'}).click();
  await status.filter({hasText: '1 MiB'}).waitFor();
  await row('large.bin').uncheck();
  assert.equal(await row('large-input.bin').count(), 0);
  assert.equal(await row('excluded.txt').count(), 0);

  const size = () => panel.locator('meter').evaluate(el => el.value);
  const before = await size();
  const batch = ['one.bin', 'two.bin'].map(name => ({name, mimeType:'application/octet-stream', buffer:full}));
  await choose(panel, batch);
  await status.filter({hasText: 'Not enough space'}).waitFor();
  assert.equal(await row('one.bin').count(), 0);
  assert.equal(await size(), before);
  await choose(panel, batch.map(file => ({...file, buffer: full.subarray(0, 10)})));
  await row('two.bin').waitFor();
  assert.equal(await size(), before + 20);
  const transfer = await h.page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['123'], 'slipp.csv'));
    data.items.add(new File([], 'empty.bin'));
    return data;
  });
  await panel.dispatchEvent('dragover', {dataTransfer: transfer});
  await panel.dispatchEvent('drop', {dataTransfer: transfer});
  await row('empty.bin').waitFor();
  assert.equal(await size(), before + 23);
  for (const name of ['måling.csv','one.bin','empty.bin']) await row(name).check();
  const archive = h.page.waitForEvent('download');
  await panel.getByRole('button', {name:/Download ZIP/}).click();
  const zip = await archive;
  assert.equal(zip.suggestedFilename(), 'files.zip');
  const {execFileSync} = await import('node:child_process');
  execFileSync('python3', ['-c', [
    'import sys, zipfile',
    'z = zipfile.ZipFile(sys.argv[1])',
    'assert sorted(z.namelist()) == ["empty.bin", "måling.csv", "one.bin"]',
    'assert z.testzip() is None and z.read("empty.bin") == b""',
    'assert z.read("måling.csv") == sys.argv[2].encode()',
    'assert z.read("one.bin") == bytes([255, 0] + [255]*8)'
  ].join('\n'), await zip.path(), input]);
  const remove = panel.getByRole('button', {name:'Delete'});
  h.page.once('dialog', d => d.dismiss());
  await remove.click();
  assert.equal(await size(), before + 23);
  h.page.once('dialog', d => d.accept());
  await remove.click();
  await row('one.bin').waitFor({state:'detached'});
  assert.equal(await size(), before + 13 - Buffer.byteLength(input));
  assert.deepEqual(await download('two.bin'), full.subarray(0, 10));
  const afterDelete = await size();
  assert.equal((await H.run(h, 3)).text, 'quota enforced');
  await row('moved.bin').waitFor();
  assert.equal(await row('link.bin').count(), 0);
  assert.equal(await row('.hidden.bin').count(), 0);
  assert.equal(await size(), afterDelete + 3);
  assert.deepEqual(await download('moved.bin'), Buffer.from('abc'));
  await h.page.reload();
  await H.whenReady(h);
  await h.page.waitForFunction(() => globalThis.qpyodideStartupPhaseDone);
  assert.equal(await h.page.evaluate(async () =>
    (await mainPyodide.transferFiles('list', qpyodideCellDetails[0].options.files)).used), 0);
  noErrors(h); await h.context.close();
});

await check('Opt-in file storage restores imports and Python results across restart and reload', async () => {
  const h = await ready('persistent');
  const {page} = h;
  const panel = page.locator('.qpyodide-files');
  const row = name => panel.getByRole('checkbox', {name, exact:true});
  const opened = async () => {
    await page.waitForFunction(() => globalThis.qpyodideStartupPhaseDone);
    if (!await panel.evaluate(p => p.open)) await panel.locator('summary').click();
    assert.match(await panel.innerText(), /saved in this browser/);
  };
  await opened();
  await choose(panel, {
    name:'måling.bin', mimeType:'application/octet-stream', buffer:Buffer.from([255,0,7])
  });
  await row('måling.bin').waitFor();
  await page.evaluate(async () => { await mainPyodide.restart(); });
  await H.whenReady(h);
  await opened();
  await row('måling.bin').waitFor();
  assert.equal((await H.run(h)).text, '[255, 0, 7]');
  await row('empty.bin').waitFor();
  await page.reload();
  await H.whenReady(h);
  await opened();
  await row('empty.bin').waitFor();
  assert.equal((await H.run(h, 2)).text, "1,2\n['empty.bin', 'måling.bin']");
  await row('måling.bin').check();
  page.once('dialog', dialog => dialog.accept());
  await panel.getByRole('button', {name:'Delete'}).click();
  await row('måling.bin').waitFor({state:'detached'});
  await page.reload();
  await H.whenReady(h);
  await opened();
  assert.equal(await page.evaluate(async () =>
    (await mainPyodide.runCell('from pathlib import Path\nprint(Path("out/result.csv").read_text(), Path("måling.bin").exists(), Path("empty.bin").exists())'))
      .entries.find(e => e.type === 'stdout').message.trim()), '3,4 False False');
  noErrors(h); await h.context.close();
});

await check('narrow screens keep the notebook controls in view and editors have distinct names', async () => {
  const h = await ready('none');
  const page = h.page;
  await page.locator('.qpyodide-button-codeblock').click();
  await page.waitForSelector('.qpyodide-extra-codeblock .monaco-editor textarea', {state: 'attached'});
  const labels = await page.locator('.qpyodide-editor .monaco-editor textarea.inputarea')
    .evaluateAll(fields => fields.map(field => field.getAttribute('aria-label')));
  assert.equal(labels.length, 2);
  assert.match(labels[0], /^Python 1\b/);
  assert.match(labels[1], /^Python 1\.2\b/);
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 680});
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.qpyodide-editor-toolbar button')]
      .every(button => button.getBoundingClientRect().right <= document.documentElement.clientWidth)));
  }
  noErrors(h); await h.context.close();
});

await check('a numpy page: numpy is fetched in the start stage, matplotlib is not', async () => {
  const h = await ready('numpy');
  assert.deepEqual(h.atReady, names([...START, 'numpy']));
  assert.ok(!h.atReady.includes('matplotlib'));
  const at = h.log.requests.length;
  assert.equal((await H.run(h)).text, '10');
  assert.deepEqual(newPackageRequests(h, at), [], 'the run fetches no package: numpy came with the start');
  noErrors(h); await once(h); await h.context.close();
});

await check('a scipy page: the scipy closure arrives in the start stage, not matplotlib', async () => {
  const h = await ready('scipy');
  assert.deepEqual(h.atReady, names([...START, 'scipy']));
  assert.ok(!h.atReady.includes('matplotlib'));
  const at = h.log.requests.length;
  assert.equal((await H.run(h)).text, '0.5');
  assert.deepEqual(newPackageRequests(h, at), []);
  noErrors(h); await once(h); await h.context.close();
});

await check('a matplotlib page: matplotlib arrives in the start stage and the run needs nothing more', async () => {
  const h = await ready('plot');
  assert.deepEqual(h.atReady, names([...START, 'matplotlib']));
  const at = h.log.requests.length;
  const out = await H.run(h);
  assert.equal(out.images + out.canvases > 0, true, 'a figure');
  assert.deepEqual(newPackageRequests(h, at).filter(name => !name.startsWith('matplotlib')), [], 'the run needs no other package');
  noErrors(h); await once(h); await h.context.close();
});

await check('a matplotlib page with the canvas: the PNG appears, then the interactive canvas', async () => {
  const h = await ready('plot-canvas');
  assert.deepEqual(h.atReady, names([...START, 'matplotlib']));
  const out = await H.run(h);
  assert.equal(out.images + out.canvases > 0, true, 'a figure');
  await h.page.waitForSelector('#qpyodide-output-graph-area-1 canvas', {timeout: 120000});
  noErrors(h); await h.context.close();
});

// Drawing a plot should reuse both the notebook interpreter and its packages.
const CORE = ['pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json', 'pyodide.asm.js', 'pyodide.mjs'];
const coreCount = handle => Object.fromEntries(CORE.map(name => [name, handle.log.requests.filter(r => r.name === name).length]));
await check('M3: the notebook draws WebAgg plots without a second runtime', async () => {
  const h = await ready('plot-canvas');
  assert.deepEqual(h.atReady, names([...START, 'matplotlib']));
  const before = h.log.requests.length;
  const coreAtReady = coreCount(h);
  await H.run(h);
  await h.page.waitForSelector('#qpyodide-output-graph-area-1 canvas', {timeout: 120000});
  const area = h.page.locator('#qpyodide-output-graph-area-1');
  const toolbar = area.locator('.mpl-toolbar');
  await toolbar.waitFor();
  assert.equal(await h.page.evaluate(() => qpyodideCanvasPlots.pyodide), null);
  await toolbar.getByRole('button', {name:/Zoom to rectangle/}).click();
  await toolbar.locator('button.active').waitFor();
  const picker = toolbar.locator('select');
  assert.equal(await picker.evaluate(el => [...el.options].some(o => o.value === 'pgf')), false);
  // A failed export must leave the connection usable for the next one.
  await picker.evaluate(el => el.add(new Option('unsupported', 'unsupported', true, true)));
  await toolbar.getByRole('button', {name:'Download plot'}).click();
  await h.page.waitForFunction(() => document.querySelector('.mpl-toolbar [role=alert]')?.textContent.includes('unsupported'));
  await picker.selectOption('png');
  const download = h.page.waitForEvent('download');
  await toolbar.getByRole('button', {name:'Download plot'}).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'figure.png');
  assert.ok(fs.statSync(await file.path()).size > 100);
  // Identical output on a rerun has the same image count and text.
  // Wait for replacement of the actual toolbar instead.
  const previous = await toolbar.elementHandle();
  await h.page.locator('#qpyodide-button-run-1').click();
  await previous.waitForElementState('hidden');
  await toolbar.waitFor();
  assert.equal(await toolbar.count(), 1);
  assert.deepEqual(newPackageRequests(h, before), []);
  assert.deepEqual(coreCount(h), coreAtReady);
  noErrors(h);
  await h.context.close();
});

await check('M3: an indirect import can draw an interactive plot on the second run', async () => {
  const h = await ready('indirect-canvas');
  const first = await H.run(h);
  assert.match(first.text, /ModuleNotFoundError/);
  const second = await H.run(h);
  assert.ok(second.images + second.canvases > 0, second.text);
  await h.page.waitForSelector('#qpyodide-output-graph-area-1 canvas', {timeout: 120000});
  noErrors(h); await h.context.close();
});

await check('a page with numpy and matplotlib cells loads each wheel once', async () => {
  const h = await ready('numpy-plot');
  assert.deepEqual(h.atReady, names([...START, 'numpy', 'matplotlib']));
  await once(h);
  assert.equal(h.log.requests.filter(r => r.name.startsWith('numpy-')).length >= 1, true);
  await h.context.close();
});

await check('a networkx page: matplotlib is preloaded (networkx needs it), the first run plots', async () => {
  const h = await ready('networkx');
  assert.deepEqual(h.atReady, names([...START, 'networkx']));
  assert.ok(h.atReady.includes('matplotlib'), 'matplotlib is in the closure of networkx');
  const out = await H.run(h);
  assert.ok(out.images + out.canvases > 0, 'a figure on the first run');
  assert.ok(!/ModuleNotFoundError/.test(out.text), out.text);
  noErrors(h); await h.context.close();
});

// The names are read from the page's own code; an import the reading cannot see falls back to loading on demand.
for (const [name, lang] of [['indirect', 'en'], ['indirect-de', 'de'], ['indirect-nn', 'nn'], ['indirect-sv', 'sv']]) {
  await check(`an indirect import (${lang}): the first run says matplotlib was loaded and the cell is not run again; the second run plots`, async () => {
    const h = await ready(name);
    assert.deepEqual(h.atReady, names(START), 'matplotlib is not preloaded: the page does not name it');
    const note = (await h.page.evaluate(() => QP_L.lateLoaded)).replace('{names}', 'matplotlib');
    assert.ok(note.includes('matplotlib'), note);
    const first = await H.run(h);
    assert.match(first.text, /ModuleNotFoundError/);
    assert.ok(first.text.includes(note), 'the note: ' + note + '\n' + first.text);
    assert.equal(first.images + first.canvases, 0, 'the cell is not run again by itself');
    await h.page.waitForTimeout(1500);
    assert.equal((await h.page.evaluate(() => document.querySelectorAll('#qpyodide-output-graph-area-1 img, #qpyodide-output-graph-area-1 canvas').length)), 0, 'still no run after a moment');
    assert.ok(fetched(h).includes('matplotlib'), 'matplotlib was loaded for the next run');
    const second = await H.run(h);
    assert.ok(second.images + second.canvases > 0, 'the second run plots: ' + second.text);
    assert.ok(!second.text.includes(note) || second.images + second.canvases > 0);
    // the language of the note
    const language = {en: 'en', de: 'de', nn: 'nb', sv: 'sv'}[lang];
    const text = await h.page.evaluate(() => QP_L.lateLoaded);
    if (language === 'de') assert.match(text, /geladen/);
    if (language === 'nb') assert.match(text, /lastet/);
    if (language === 'en') assert.match(text, /loaded/);
    noErrors(h); await once(h); await h.context.close();
  });
}

await check('preload-packages: true is as before: pyodide_http, micropip and matplotlib at the start, nothing from the page\'s code', async () => {
  const none = await ready('true-none');
  assert.deepEqual(none.atReady, names([...START, 'matplotlib']));
  assert.equal((await H.run(none)).text, '42');
  await none.context.close();
  const scipy = await ready('true-scipy');
  assert.deepEqual(scipy.atReady, names([...START, 'matplotlib']), 'scipy is not preloaded in true');
  assert.equal((await H.run(scipy)).text, '0.5');
  assert.ok(fetched(scipy).includes('scipy'), 'scipy loads when the cell runs');
  await scipy.context.close();
});

await check('preload-packages: true, an indirect import: matplotlib is there, the first run plots, no note', async () => {
  const h = await ready('true-indirect');
  assert.ok(h.atReady.includes('matplotlib'));
  const out = await H.run(h);
  assert.ok(out.images + out.canvases > 0, out.text);
  assert.ok(!/ModuleNotFoundError/.test(out.text));
  await h.context.close();
});

await check('preload-packages: false is as before: no package at the start, packages load when a cell imports them, no note', async () => {
  const none = await ready('false-none');
  assert.deepEqual(none.atReady, [], 'a plain Python IDE');
  assert.equal((await H.run(none)).text, '42');
  assert.deepEqual(fetched(none), []);
  await none.context.close();
  const numpy = await ready('false-numpy');
  assert.deepEqual(numpy.atReady, []);
  assert.equal((await H.run(numpy)).text, '10');
  assert.ok(fetched(numpy).includes('numpy'), 'numpy loaded when the cell ran');
  await numpy.context.close();
});

await check('packages: [networkx] in the page\'s options arrive in the start stage with their dependencies', async () => {
  const h = await ready('packages-listed');
  assert.deepEqual(h.atReady, names([...START, 'networkx']));
  await h.context.close();
});

await check('stdlib, js, pyodide and local modules load nothing', async () => {
  const h = await ready('nothing-to-load');
  assert.deepEqual(h.atReady, names(START));
  await h.context.close();
});

await check('the reading is textual: an import in a comment counts', async () => {
  const h = await ready('comment');
  assert.deepEqual(h.atReady, names([...START, 'numpy']));
  await h.context.close();
});

// --- A local assets build (offline): the subset lock, nothing from a CDN or PyPI ------------------
const SUBSET = ['pyodide_http', 'micropip', 'numpy', 'matplotlib'];
const LOCAL_PAGES = {
  'local-none': header() + H.cell(CELLS.none),
  'local-numpy': header() + H.cell(CELLS.numpy),
  'local-scipy': header() + H.cell(CELLS.scipy),
  'local-indirect': header() + flat(CELLS.indirect),
  'local-plot': header() + H.cell(CELLS.plot),
  'local-unknown': header() + H.cell('import json\nimport importlib\nimportlib.import_module("not" + "_a_package")')
};
const localDir = H.renderProject(Object.fromEntries(Object.entries(LOCAL_PAGES).map(([name, text]) => [name + '.qmd', text])), {components: COMPONENTS, filters: ['pyodide-interaktiv'], local: true});
const bundle = await H.localBundle(localDir, SUBSET);
H.renderQuarto(localDir);
const localSite = await H.serve(localDir);
async function readyLocal(name) {
  const handle = await H.open(browser, localSite.base, name + '.html', {local: true});
  lastHandle = handle;
  const t = await H.whenReady(handle);
  const found = H.fetchedPackages(handle.log, packages);
  results.push({label: name, ready: t, requests: handle.log.requests.length, bytes: H.totalBytes(handle.log),
    pyodide: H.sum(handle.log.requests.filter(r => /\/pyodide\//.test(r.url)).map(r => r.bytes)), packages: Object.keys(found).length, packageBytes: H.sum(Object.values(found))});
  handle.atReady = fetched(handle);
  return handle;
}
// Nothing leaves the machine, every Pyodide file comes from the build's own folder, and micropip never asks PyPI.
const offline = handle => {
  assert.deepEqual(handle.log.external, [], 'requests to other hosts');
  const outside = handle.log.requests.filter(r => !r.url.startsWith(localSite.base));
  assert.deepEqual(outside.map(r => r.url), [], 'requests outside the page\'s own site');
  assert.ok(handle.log.requests.filter(r => /\.whl$/.test(r.name)).every(r => r.url.includes('/_ctm-assets/pyodide/')), 'wheels come from the local folder');
  // R4: the page's own origin needs no byte ranges: one whole-file request for each wheel, as a page without the preload makes.
  const wheelRequests = handle.log.requests.filter(r => /\.whl$/.test(r.name));
  assert.deepEqual(wheelRequests.filter(r => r.range).map(r => r.name), [], 'wheels from the local folder are not asked for in ranges');
  assert.equal(new Set(wheelRequests.map(r => r.name)).size, wheelRequests.length, 'each wheel is requested once');
  noErrors(handle);
};

await check('local assets: the page\'s package arrives in the start stage, from the local files', async () => {
  const none = await readyLocal('local-none');
  assert.deepEqual(none.atReady, names(START));
  assert.equal((await H.run(none)).text, '42');
  offline(none); await none.context.close();
  const numpy = await readyLocal('local-numpy');
  assert.deepEqual(numpy.atReady, names([...START, 'numpy']));
  assert.equal((await H.run(numpy)).text, '10');
  offline(numpy); await numpy.context.close();
});

await check('M3, local assets: the interactive canvas downloads no wheel again, and nothing leaves the build\'s folder', async () => {
  const h = await readyLocal('local-plot');
  assert.deepEqual(h.atReady, names([...START, 'matplotlib']));
  const before = h.log.requests.length;
  await H.run(h);
  await h.page.waitForSelector('#qpyodide-output-graph-area-1 canvas', {timeout: 120000});
  await h.page.waitForTimeout(1500);
  assert.deepEqual(newPackageRequests(h, before), []);
  offline(h); await h.context.close();
});

await check('local assets: a package outside the subset is not preloaded, not fetched from anywhere, and a cell that imports it fails with no note', async () => {
  const h = await readyLocal('local-scipy');
  assert.deepEqual(h.atReady, names(START));
  const out = await H.run(h);
  assert.match(out.text, /ModuleNotFoundError|No module named|scipy/);
  assert.ok(!out.text.includes(await h.page.evaluate(() => QP_L.lateLoaded.slice(0, 12))), 'no note: the subset cannot provide it');
  assert.ok(!fetched(h).includes('scipy'));
  offline(h); await h.context.close();
});

await check('local assets, an indirect import: the first run loads matplotlib from the local files and says so; the second run plots', async () => {
  const h = await readyLocal('local-indirect');
  assert.deepEqual(h.atReady, names(START));
  const note = (await h.page.evaluate(() => QP_L.lateLoaded)).replace('{names}', 'matplotlib');
  const first = await H.run(h);
  assert.ok(first.text.includes(note), first.text);
  assert.equal(first.images + first.canvases, 0);
  const second = await H.run(h);
  assert.ok(second.images + second.canvases > 0, second.text);
  assert.ok(fetched(h).includes('matplotlib'));
  offline(h); await h.context.close();
});

await check('local assets: a module that no package provides gets no note and loads nothing', async () => {
  const h = await readyLocal('local-unknown');
  const out = await H.run(h);
  assert.match(out.text, /ModuleNotFoundError/);
  assert.ok(!out.text.includes('was loaded just now'));
  assert.deepEqual(fetched(h), names(START));
  offline(h); await h.context.close();
});

await browser.close();
localSite.server.close();
fs.rmSync(localDir, {recursive: true, force: true});
site.server.close();
cdn.server.close();
fs.rmSync(dir, {recursive: true, force: true});

const mb = bytes => (bytes / 1e6).toFixed(2) + ' MB';
console.log('\n' + 'page'.padEnd(18) + 'requests'.padStart(9) + 'all bytes'.padStart(12) + 'Pyodide'.padStart(12) + 'packages'.padStart(10) + 'pkg bytes'.padStart(12) + 'ready'.padStart(9));
for (const r of results) console.log(r.label.padEnd(18) + String(r.requests).padStart(9) + mb(r.bytes).padStart(12) + mb(r.pyodide).padStart(12) + String(r.packages).padStart(10) + mb(r.packageBytes).padStart(12) + (r.ready + ' ms').padStart(9));
if (failures.length) { console.log('\nFailed: ' + failures.join('; ')); process.exit(1); }
