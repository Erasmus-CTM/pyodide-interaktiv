// pyodide-interaktiv's part of ctm-libs' worker (qpyodide-worker-plugin.js),
// with a fake Pyodide: runCell's output capture, the input() prompt hook at
// stage 1, and the plot setup at the first cell run (D2): run once, tried
// again only once matplotlib is loaded, and without it no figure collection
// (N4). The worker's queue and stages are ctm-libs' (its tests/worker*.cjs).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function plugin(pyodide) {
  const page = {}; page.globalThis = page;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../_extensions/pyodide-interaktiv/qpyodide-worker-plugin.js'), 'utf8'), page);
  let entries = [], prompt = null, factory = null;
  const posted = [];
  const worker = {registerPlugin: f => { factory = f; }, self: {postMessage: m => posted.push(m)}, console: {warn() {}}};
  vm.runInNewContext(page.QPYODIDE_WORKER_PLUGIN, worker);
  const api = {pyodide: () => pyodide, capture: {start() { entries = []; }, push(e) { entries.push(e); }, entries: () => entries}, setPrompt(p) { prompt = p; }};
  const registered = factory(api);
  return {registered, worker, posted, prompt: () => prompt, stdout: text => entries.push({message: text, type: 'stdout'})};
}
function fakePyodide({setupFails = false} = {}) {
  const ran = [], fake = {loadedPackages: {}, ran};
  fake.loadPackagesFromImports = async () => {};
  fake.runPythonAsync = async code => {
    ran.push(code.startsWith('import matplotlib\n') ? 'PY_SETUP' : code);
    if (code.startsWith('import matplotlib\n') && setupFails) throw new Error('No module named matplotlib');
    if (code === 'raise') throw new Error('Traceback: ValueError');
    if (code === '"<b>bold</b>"') return '<b>bold</b>';
    return undefined;
  };
  fake.globals = {set() {}, get: () => { const f = () => ({toJs: () => [['PNG'], [], [], [], []], destroy() {}}); f.destroy = () => {}; return f; }};
  return fake;
}

test('exam output keeps returned HTML as text and never requests plot pickles', async () => {
  const py = fakePyodide(), requests = [];
  py.loadedPackages.matplotlib = 'default channel';
  const original = py.globals.get;
  py.globals.get = name => {
    const collect = original(name);
    const tracked = wantPickle => { requests.push(wantPickle); return collect(wantPickle); };
    tracked.destroy = () => {};
    return tracked;
  };
  const p = plugin(py);
  const result = await p.registered.commands.runCell({code: '"<b>bold</b>"', wantPickle: true, examOutput: true});
  assert.equal(result.html, null);
  assert.deepEqual(result.entries.map(e => e.message), ['<b>bold</b>']);
  assert.deepEqual(requests, [false]);
});

test('stage 1: the input() hook sets the prompt through the worker\'s setPrompt', () => {
  const p = plugin(fakePyodide());
  assert.match(p.registered.stage1, /js\._qpyodide_set_prompt\(str\(prompt\)\)/);
  assert.doesNotMatch(p.registered.stage1, /matplotlib/);
  p.worker.self._qpyodide_set_prompt('Name? ');
  assert.equal(p.prompt(), 'Name? ');
});

test('runCell: the plot setup once, at the first run; output, HTML and figures as in 1.8', async () => {
  const py = fakePyodide();
  py.loadedPackages.matplotlib = 'default channel';
  const p = plugin(py);
  let result = await p.registered.commands.runCell({code: 'print(1)', wantPickle: false});
  assert.deepEqual(py.ran, ['PY_SETUP', 'print(1)']);
  assert.deepEqual([...result.images], ['PNG']);
  result = await p.registered.commands.runCell({code: '"<b>bold</b>"'});
  assert.equal(result.html, '<b>bold</b>');
  assert.deepEqual(py.ran.filter(c => c === 'PY_SETUP'), ['PY_SETUP']);
  result = await p.registered.commands.runCell({code: 'raise'});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr']);
  assert.deepEqual(JSON.parse(JSON.stringify(p.posted)), [], 'errors use owned capture, never an unowned stream');
});

test('a failed plot setup: cells run without figure collection, and it is tried again once matplotlib is there (N4)', async () => {
  const py = fakePyodide({setupFails: true});
  py.loadedPackages.matplotlib = 'default channel';
  const p = plugin(py);
  let result = await p.registered.commands.runCell({code: 'print(1)'});
  assert.deepEqual([...result.entries], []);
  assert.deepEqual([...result.images], []);
  delete py.loadedPackages.matplotlib;
  await p.registered.commands.runCell({code: 'print(2)'});
  assert.deepEqual(py.ran, ['PY_SETUP', 'print(1)', 'print(2)'], 'not tried again without matplotlib');
  py.loadedPackages.matplotlib = 'default channel';
  await p.registered.commands.runCell({code: 'print(3)'});
  assert.deepEqual(py.ran.slice(-2), ['PY_SETUP', 'print(3)']);
});

test('plain Python skips plot setup; a later import loads matplotlib before setup and figures', async () => {
  const py = fakePyodide();
  const imported = [];
  py.loadPackagesFromImports = async code => {
    imported.push(code);
    if (code.includes('import matplotlib')) py.loadedPackages.matplotlib = 'imported on demand';
  };
  const p = plugin(py);
  const first = await p.registered.commands.runCell({code: 'print(42)'});
  assert.deepEqual(py.ran, ['print(42)']);
  assert.deepEqual([...first.images], []);
  const plotted = await p.registered.commands.runCell({code: 'import matplotlib.pyplot as plt\nplt.plot([1, 2]); plt.show()'});
  assert.deepEqual(py.ran.slice(-2), ['PY_SETUP', 'import matplotlib.pyplot as plt\nplt.plot([1, 2]); plt.show()']);
  assert.deepEqual([...plotted.images], ['PNG']);
  await p.registered.commands.runCell({code: 'print(7)'});
  assert.equal(py.ran.filter(code => code === 'PY_SETUP').length, 1);
  assert.equal(imported.length, 3, 'every edited run still resolves its own imports');
});

// The safety net of preload-packages "auto": a ModuleNotFoundError for a module
// of a Pyodide package loads the package, says so, and does not run the cell again.
function missingModulePyodide({provides = {matplotlib: ['matplotlib', 'numpy']}} = {}) {
  const py = fakePyodide(), imports = [];
  py.runPythonAsync = async code => {
    py.ran.push(code.startsWith('import matplotlib\n') ? 'PY_SETUP' : code);
    if (code === 'raise') throw new Error('Traceback: ValueError');
    const match = /^IMPORT (\S+)$/.exec(code);
    if (match) {
      const root = match[1].split('.')[0];
      if (!Object.keys(py.loadedPackages).includes(root)) {
        throw new Error("Traceback (most recent call last):\n  File \"<exec>\", line 1, in <module>\nModuleNotFoundError: No module named '" + match[1] + "'\n");
      }
    }
    return undefined;
  };
  py.loadPackagesFromImports = async code => {
    if (!/^import /.test(code)) return;   // the cell's own import resolution (runCell's first step); the safety net asks with "import <module>"
    imports.push(code);
    const root = /^import (\w+)$/.exec(code);
    for (const name of (root && provides[root[1]]) || []) py.loadedPackages[name] = 'default channel';
  };
  py.imports = imports;
  return py;
}
const NOTE = 'Note: the package for “{names}” was loaded just now. Run the cell again.';

test('auto: a missing module of a Pyodide package is loaded, the note follows the traceback, the cell does not run again', async () => {
  const py = missingModulePyodide(), p = plugin(py);
  let result = await p.registered.commands.runCell({code: 'IMPORT matplotlib.pyplot', wantPickle: false, examOutput: false, lateNote: NOTE});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr', 'stderr']);
  assert.match(result.entries[0].message, /ModuleNotFoundError: No module named 'matplotlib.pyplot'/);
  assert.equal(result.entries[1].message, 'Note: the package for “matplotlib” was loaded just now. Run the cell again.');
  assert.deepEqual(py.ran.filter(code => code.startsWith('IMPORT')), ['IMPORT matplotlib.pyplot'], 'run once, not again');
  assert.ok(py.loadedPackages.matplotlib, 'the package is loaded');
  // The next run applies the plot setup before the cell, as for any run once matplotlib is there.
  result = await p.registered.commands.runCell({code: 'IMPORT matplotlib.pyplot', wantPickle: false, examOutput: false, lateNote: NOTE});
  assert.deepEqual(py.ran.slice(-2), ['PY_SETUP', 'IMPORT matplotlib.pyplot']);
  assert.deepEqual([...result.entries], []);
  assert.deepEqual([...result.images], ['PNG'], 'figures are collected');
});

test('auto: no note for a module the lock does not provide, or when the cell fails for another reason', async () => {
  const py = missingModulePyodide(), p = plugin(py);
  let result = await p.registered.commands.runCell({code: 'IMPORT mymodule', lateNote: NOTE});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr'], 'a learner\'s own module: the traceback only');
  assert.deepEqual(py.imports, ['import mymodule']);
  result = await p.registered.commands.runCell({code: 'raise', lateNote: NOTE});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr']);
  assert.deepEqual(py.imports, ['import mymodule'], 'nothing asked for another error');
});

test('true, false and a page without the note: no package is loaded after a failure, as before', async () => {
  for (const lateNote of [undefined, null]) {
    const py = missingModulePyodide(), p = plugin(py);
    const result = await p.registered.commands.runCell({code: 'IMPORT matplotlib', lateNote});
    assert.deepEqual(result.entries.map(e => e.type), ['stderr']);
    assert.deepEqual(py.imports, [], 'loadPackagesFromImports is not called for the failure');
    assert.ok(!py.loadedPackages.matplotlib);
  }
});

test('L3: an empty note (a cell the learner cannot run again) loads the package silently and says which module, so the page can run the cell once more', async () => {
  const py = missingModulePyodide(), p = plugin(py);
  const result = await p.registered.commands.runCell({code: 'IMPORT matplotlib', lateNote: ''});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr'], 'the traceback only, no note');
  assert.equal(result.loaded, 'matplotlib');
  assert.ok(py.loadedPackages.matplotlib);
  assert.equal((await p.registered.commands.runCell({code: 'IMPORT mymodule', lateNote: ''})).loaded, null);
});

test('auto: the module name in the note is a plain name (never markup), and a failed load adds nothing', async () => {
  const py = missingModulePyodide(), p = plugin(py);
  py.loadPackagesFromImports = async () => { throw new Error('network'); };
  const result = await p.registered.commands.runCell({code: 'IMPORT matplotlib', lateNote: NOTE});
  assert.deepEqual(result.entries.map(e => e.type), ['stderr']);
});

test('File transfers keep the original bytes and choose a free name, even for a repeated import', () => {
  const files = new Map([['folder.csv', 'dir'], ['alias.csv', 'link'], ['.hidden.csv', 'file'], ['data.txt', 'file']]);
  const py = {FS: {
    readdir(dir) { assert.equal(dir, '.'); return [...files.keys()]; },
    lstat(name) { return {mode: files.get(name), size: files.get(name)?.length}; },
    isFile(mode) { return mode !== 'dir' && mode !== 'link'; },
    readFile(name) { return files.get(name); },
    writeFile(name, data) {
      assert.equal(files.has(name), false);
      files.set(name, data);
    }
  }};
  const {registered,worker} = plugin(py);
  const transfer = registered.commands.transferFiles;
  const policy = {extensions: ['csv', 'jpeg', 'h5'], maxMiB: 7 / 1048576};
  const bytes = vm.runInNewContext('new Uint8Array([239,187,191,10,13,0,255])', worker);
  const add = filename => transfer({policy, action: 'import', filename, bytes});
  const get = filename => transfer({policy, action: 'download', filename});
  assert.equal(add('måling.CSV').name, 'måling.CSV');
  assert.equal(add('måling.CSV').name, 'måling-2.CSV');
  assert.equal(add('måling.CSV').name, 'måling-3.CSV');
  assert.equal(get('måling.CSV'), bytes);
  for (const name of ['../file.csv', 'dir/file.csv', 'dir\\file.csv', '.hidden.csv', 'log.txt', 'a\0b.csv']) {
    assert.equal(add(name).error, 'name');
    assert.equal(get(name).error, 'name');
  }
  for (const name of ['folder.csv', 'alias.csv', 'gone.csv']) assert.equal(get(name).error, 'missing');
  assert.deepEqual(transfer({policy, action:'list'}), ['måling-2.CSV','måling-3.CSV','måling.CSV']);
  for (const name of ['img.one.JPEG', 'a.h5']) {
    assert.equal(add(name).name, name);
    assert.equal(add(name).name, name.replace(/\.(?=[^.]+$)/, '-2.'));
    assert.equal(get(name), bytes);
  }
  const unrestricted = name => transfer({policy: {maxMiB: 10}, action: 'import', filename: name, bytes});
  assert.equal(unrestricted('LICENSE').name, 'LICENSE');
  assert.equal(unrestricted('LICENSE').name, 'LICENSE-2');
  assert.equal(unrestricted('archive.tar.gz').name, 'archive.tar.gz');
  for (const name of ['.', '..', '.config', '../LICENSE', 'd:/file', 'a\\file', 'a\nb', '']) {
    assert.equal(unrestricted(name).error, 'name');
  }
  const large = vm.runInNewContext('new Uint8Array(8)', worker);
  assert.equal(transfer({policy, action:'import',filename:'big.csv',bytes:large}).error,'size');
  files.set('big.csv', large);
  assert.equal(get('big.csv').error,'size');
});
